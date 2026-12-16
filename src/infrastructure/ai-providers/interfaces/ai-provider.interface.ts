import { AiTaskType } from '@prisma/client';

export interface AiGenerationRequest {
  readonly taskType: AiTaskType;
  readonly model: string;
  readonly systemPrompt: string;
  readonly userPrompt: string;
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly responseFormat?: 'json' | 'text';
}

export interface AiGenerationResult {
  readonly content: string;
  readonly provider: string;
  readonly model: string;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly latencyMs: number;
  readonly finishReason?: string;
}

export interface AiProviderAdapter {
  readonly providerName: string;
  generate(request: AiGenerationRequest): Promise<AiGenerationResult>;
}
