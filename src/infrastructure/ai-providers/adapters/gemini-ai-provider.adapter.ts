import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AiGenerationRequest,
  AiGenerationResult,
  AiProviderAdapter,
} from '../interfaces/ai-provider.interface';

const NON_RETRYABLE_STATUS_CODES = new Set([400, 401, 403, 404]);
const FALLBACK_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.1-flash-lite-preview',
  'gemini-3-flash-preview',
  'gemini-3.5-flash-lite',
] as const;

interface GeminiResponsePart {
  text?: string;
  thought?: boolean;
}

interface GeminiApiResponse {
  candidates?: Array<{
    content?: { parts?: GeminiResponsePart[] };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
}

export class NonRetryableAiProviderError extends Error {
  constructor(
    message: string,
    readonly statusCode?: number,
  ) {
    super(message);
    this.name = 'NonRetryableAiProviderError';
  }
}

@Injectable()
export class GeminiAiProviderAdapter implements AiProviderAdapter {
  readonly providerName = 'gemini';
  private readonly logger = new Logger(GeminiAiProviderAdapter.name);

  constructor(private readonly configService: ConfigService) {}

  private buildCandidateModels(primaryModel: string): string[] {
    return Array.from(new Set([primaryModel, ...FALLBACK_MODELS]));
  }

  private extractErrorDetail(errorBody: string): string {
    const trimmed = errorBody.trim();
    if (!trimmed) {
      return 'Empty error response';
    }

    try {
      const parsed = JSON.parse(trimmed) as { error?: { message?: unknown } };
      if (typeof parsed?.error?.message === 'string' && parsed.error.message.trim().length > 0) {
        return parsed.error.message.replace(/\s+/g, ' ').trim().slice(0, 240);
      }
    } catch {
      // Bukan JSON valid; gunakan teks mentah yang dipadatkan.
    }

    return trimmed.replace(/\s+/g, ' ').slice(0, 240);
  }

  private extractResponseText(
    parts: GeminiResponsePart[] | undefined,
    responseFormat?: 'json' | 'text',
  ): string {
    const directText = parts?.find((part) => !part.thought && typeof part.text === 'string')?.text;
    const text = directText ?? parts?.[0]?.text;
    if (typeof text === 'string') {
      return text;
    }
    return responseFormat === 'json' ? '{}' : '';
  }

  async generate(request: AiGenerationRequest): Promise<AiGenerationResult> {
    const apiKey = this.configService.get<string>('app.ai.geminiApiKey');
    if (!apiKey || apiKey.includes('your_gemini_api_key')) {
      throw new NonRetryableAiProviderError(
        'Gemini API Key is not configured. Please set GEMINI_API_KEY in environment variables.',
      );
    }

    const maxRetries = 3;
    const timeoutMs = 12000;
    const defaultModel =
      this.configService.get<string>('app.ai.geminiModelFast', 'gemini-3.1-flash-lite') ||
      'gemini-3.1-flash-lite';
    const primaryModel = request.model || defaultModel;
    const candidateModels = this.buildCandidateModels(primaryModel);

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const startTime = Date.now();
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      const modelName =
        candidateModels[Math.min(attempt - 1, candidateModels.length - 1)] ?? primaryModel;

      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;

        const payload = {
          system_instruction: {
            parts: [{ text: request.systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: request.userPrompt }],
            },
          ],
          generationConfig: {
            temperature: request.temperature ?? 0.2,
            maxOutputTokens: request.maxTokens ?? 4096,
            responseMimeType: request.responseFormat === 'json' ? 'application/json' : 'text/plain',
          },
        };

        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
          const errorDetail = this.extractErrorDetail(await response.text());
          const shouldFailFast =
            NON_RETRYABLE_STATUS_CODES.has(response.status) &&
            (attempt === 1 || response.status !== 404);

          if (shouldFailFast) {
            throw new NonRetryableAiProviderError(
              `Gemini API client error (HTTP ${response.status}): ${errorDetail}`,
              response.status,
            );
          }
          if (response.status === 429) {
            throw new Error(`Rate limit exceeded from Gemini API (HTTP 429): ${errorDetail}`);
          }
          if (response.status >= 500 || response.status === 404) {
            throw new Error(
              `Gemini model ${modelName} unavailable (HTTP ${response.status}): ${errorDetail}`,
            );
          }
          throw new Error(
            `Gemini API request failed with status ${response.status}: ${errorDetail}`,
          );
        }

        const data = (await response.json()) as GeminiApiResponse;
        const latencyMs = Date.now() - startTime;

        const candidate = data.candidates?.[0];
        const content = this.extractResponseText(candidate?.content?.parts, request.responseFormat);

        const inputTokens = data.usageMetadata?.promptTokenCount ?? 100;
        const outputTokens = data.usageMetadata?.candidatesTokenCount ?? 50;

        return {
          content,
          provider: this.providerName,
          model: modelName,
          inputTokens,
          outputTokens,
          totalTokens: inputTokens + outputTokens,
          latencyMs,
          finishReason: candidate?.finishReason ?? 'STOP',
        };
      } catch (error) {
        clearTimeout(timeoutId);
        if (error instanceof NonRetryableAiProviderError) {
          this.logger.error(`Gemini non-retryable failure: ${error.message}`);
          throw error;
        }

        const isAbort = (error as Error).name === 'AbortError';
        const errMsg = isAbort
          ? `Gemini API request timed out after ${timeoutMs}ms (${modelName})`
          : (error as Error).message;

        this.logger.warn(
          `Gemini generation attempt ${attempt}/${maxRetries} (${modelName}) failed: ${errMsg}`,
        );

        if (attempt === maxRetries) {
          throw new Error(`Gemini Provider Failure after ${maxRetries} attempts: ${errMsg}`);
        }

        const hasDistinctFallback =
          candidateModels[attempt] && candidateModels[attempt] !== modelName;
        const delayMs = hasDistinctFallback
          ? 200
          : Math.pow(2, attempt) * 500 + Math.floor(Math.random() * 200);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    throw new Error('Unexpected provider state: loop finished without response or error');
  }
}
