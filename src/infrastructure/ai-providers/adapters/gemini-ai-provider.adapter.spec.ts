import { ConfigService } from '@nestjs/config';
import { AiTaskType } from '@prisma/client';
import { GeminiAiProviderAdapter, NonRetryableAiProviderError } from './gemini-ai-provider.adapter';

describe('GeminiAiProviderAdapter Unit Tests', () => {
  let adapter: GeminiAiProviderAdapter;
  const originalFetch = global.fetch;

  const mockConfigService = {
    get: jest.fn((key: string, defaultValue?: string) => {
      if (key === 'app.ai.geminiApiKey') return 'AIzaSyTestLiveGeminiKey123456';
      if (key === 'app.ai.geminiModelFast') return 'gemini-2.5-flash';
      return defaultValue;
    }),
  } as unknown as ConfigService;

  beforeEach(() => {
    adapter = new GeminiAiProviderAdapter(mockConfigService);
    jest.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('should send separated system_instruction and contents payload cleanly', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: { parts: [{ text: '{"status":"ok"}' }] },
            finishReason: 'STOP',
          },
        ],
        usageMetadata: { promptTokenCount: 150, candidatesTokenCount: 40 },
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await adapter.generate({
      taskType: AiTaskType.JOB_ANALYSIS,
      model: 'gemini-2.5-flash',
      systemPrompt: 'STRICT SYSTEM PROMPT',
      userPrompt: 'TARGET USER PROMPT',
      responseFormat: 'json',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toContain('/models/gemini-2.5-flash:generateContent');
    const body = JSON.parse(init.body as string);
    expect(body.system_instruction).toEqual({
      parts: [{ text: 'STRICT SYSTEM PROMPT' }],
    });
    expect(body.contents).toEqual([{ role: 'user', parts: [{ text: 'TARGET USER PROMPT' }] }]);
    expect(result.content).toBe('{"status":"ok"}');
    expect(result.inputTokens).toBe(150);
    expect(result.outputTokens).toBe(40);
  });

  it('should fail fast on HTTP 401 and HTTP 404 without retrying', async () => {
    const fetch401 = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => 'Invalid API key',
    });
    global.fetch = fetch401 as unknown as typeof fetch;

    await expect(
      adapter.generate({
        taskType: AiTaskType.CV_ANALYSIS,
        model: 'gemini-2.5-flash',
        systemPrompt: 'sys',
        userPrompt: 'usr',
        responseFormat: 'json',
      }),
    ).rejects.toThrow(NonRetryableAiProviderError);
    expect(fetch401).toHaveBeenCalledTimes(1);

    const fetch404 = jest.fn().mockResolvedValue({
      ok: false,
      status: 404,
      text: async () => 'Model not found',
    });
    global.fetch = fetch404 as unknown as typeof fetch;

    await expect(
      adapter.generate({
        taskType: AiTaskType.CV_ANALYSIS,
        model: 'gemini-nonexistent',
        systemPrompt: 'sys',
        userPrompt: 'usr',
        responseFormat: 'json',
      }),
    ).rejects.toThrow(NonRetryableAiProviderError);
    expect(fetch404).toHaveBeenCalledTimes(1);
  });

  it('should retry on HTTP 429 rate limit with backoff and succeed on subsequent attempt', async () => {
    const realSetTimeout = global.setTimeout;
    jest.spyOn(global, 'setTimeout').mockImplementation(((cb: (...args: any[]) => void) => {
      return realSetTimeout(cb, 0);
    }) as typeof setTimeout);

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        text: async () => 'Quota exceeded',
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: { parts: [{ text: '{"recovered":true}' }] },
              finishReason: 'STOP',
            },
          ],
          usageMetadata: { promptTokenCount: 80, candidatesTokenCount: 20 },
        }),
      });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await adapter.generate({
      taskType: AiTaskType.COVER_LETTER,
      model: 'gemini-2.5-pro',
      systemPrompt: 'sys',
      userPrompt: 'usr',
      responseFormat: 'json',
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.content).toBe('{"recovered":true}');
  });

  it('should rotate to fallback model on HTTP 503 high-demand error and prefer non-thought text part', async () => {
    const realSetTimeout = global.setTimeout;
    jest.spyOn(global, 'setTimeout').mockImplementation(((cb: (...args: any[]) => void) => {
      return realSetTimeout(cb, 0);
    }) as typeof setTimeout);

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        text: async () =>
          JSON.stringify({
            error: {
              code: 503,
              message: 'This model is currently experiencing high demand.',
              status: 'UNAVAILABLE',
            },
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  { text: 'internal reasoning', thought: true },
                  { text: '{"overallScore":86}' },
                ],
              },
              finishReason: 'STOP',
            },
          ],
          usageMetadata: { promptTokenCount: 110, candidatesTokenCount: 45 },
        }),
      });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await adapter.generate({
      taskType: AiTaskType.CV_ANALYSIS,
      model: 'gemini-3.5-flash-lite',
      systemPrompt: 'sys',
      userPrompt: 'usr',
      responseFormat: 'json',
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [firstUrl] = fetchMock.mock.calls[0] as [string];
    const [secondUrl] = fetchMock.mock.calls[1] as [string];
    expect(firstUrl).toContain('/models/gemini-3.5-flash-lite:generateContent');
    expect(secondUrl).toContain('/models/gemini-3.1-flash-lite:generateContent');
    expect(result.model).toBe('gemini-3.1-flash-lite');
    expect(result.content).toBe('{"overallScore":86}');
  });
});
