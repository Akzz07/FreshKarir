import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiProviderAdapter } from './interfaces/ai-provider.interface';
import { MockAiProviderAdapter } from './adapters/mock-ai-provider.adapter';
import { GeminiAiProviderAdapter } from './adapters/gemini-ai-provider.adapter';

@Injectable()
export class AiProviderFactory {
  private readonly logger = new Logger(AiProviderFactory.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly mockAdapter: MockAiProviderAdapter,
    private readonly geminiAdapter: GeminiAiProviderAdapter,
  ) {}

  getProvider(providerName?: string): AiProviderAdapter {
    const defaultProvider = this.configService
      .get<string>('app.ai.defaultProvider', 'mock')
      .toLowerCase();

    // Jika AI_DEFAULT_PROVIDER=mock (mode offline/CI/test), selalu gunakan mock adapter
    if (defaultProvider === 'mock') {
      return this.mockAdapter;
    }

    const selected = (providerName || defaultProvider).toLowerCase();

    switch (selected) {
      case 'gemini':
      case 'google':
        return this.geminiAdapter;
      case 'mock':
      case 'local':
      default:
        this.logger.debug(`Selected AI provider: [mock]`);
        return this.mockAdapter;
    }
  }
}
