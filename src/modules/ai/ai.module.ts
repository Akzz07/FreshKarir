import { Module } from '@nestjs/common';
import { PrismaModule } from '../../infrastructure/database/prisma.module';
import { CreditsModule } from '../credits/credits.module';
import { MockAiProviderAdapter } from '../../infrastructure/ai-providers/adapters/mock-ai-provider.adapter';
import { GeminiAiProviderAdapter } from '../../infrastructure/ai-providers/adapters/gemini-ai-provider.adapter';
import { AiProviderFactory } from '../../infrastructure/ai-providers/ai-provider.factory';
import { AiPromptService } from './services/ai-prompt.service';
import { AiRouterService } from './services/ai-router.service';
import { AiOrchestratorService } from './services/ai-orchestrator.service';
import { AiController } from './ai.controller';

@Module({
  imports: [PrismaModule, CreditsModule],
  controllers: [AiController],
  providers: [
    MockAiProviderAdapter,
    GeminiAiProviderAdapter,
    AiProviderFactory,
    AiPromptService,
    AiRouterService,
    AiOrchestratorService,
  ],
  exports: [AiOrchestratorService, AiPromptService, AiRouterService, AiProviderFactory],
})
export class AiModule {}
