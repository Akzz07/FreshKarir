import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiTaskType } from '@prisma/client';
import { PrismaService } from '../../../infrastructure/database/prisma.service';

export interface ModelRoute {
  readonly provider: string;
  readonly model: string;
}

@Injectable()
export class AiRouterService {
  private readonly logger = new Logger(AiRouterService.name);

  // Tarif default per 1.000 token (USD) jika belum tercatat di database
  private readonly defaultRates: Record<
    string,
    { inputCostPer1k: number; outputCostPer1k: number }
  > = {
    'gemini-3.1-flash-lite': { inputCostPer1k: 0.0001, outputCostPer1k: 0.0004 },
    'gemini-3.1-flash-lite-preview': { inputCostPer1k: 0.0001, outputCostPer1k: 0.0004 },
    'gemini-3-flash-preview': { inputCostPer1k: 0.00015, outputCostPer1k: 0.0006 },
    'gemini-3.5-flash-lite': { inputCostPer1k: 0.0001, outputCostPer1k: 0.0004 },
    'gemini-3.5-flash': { inputCostPer1k: 0.00015, outputCostPer1k: 0.0006 },
    'gemini-2.5-flash': { inputCostPer1k: 0.00015, outputCostPer1k: 0.0006 },
    'gemini-2.5-pro': { inputCostPer1k: 0.00125, outputCostPer1k: 0.01 },
    'gemini-2.0-flash': { inputCostPer1k: 0.0001, outputCostPer1k: 0.0004 },
    'gemini-3.8-flash': { inputCostPer1k: 0.00015, outputCostPer1k: 0.0006 },
    'gemini-1.5-flash': { inputCostPer1k: 0.000075, outputCostPer1k: 0.0003 },
    'gemini-1.5-pro': { inputCostPer1k: 0.00125, outputCostPer1k: 0.005 },
    'gpt-4o-mini': { inputCostPer1k: 0.00015, outputCostPer1k: 0.0006 },
    'gpt-4o': { inputCostPer1k: 0.0025, outputCostPer1k: 0.01 },
  };

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  /**
   * Merutekan task AI ke model optimal berdasarkan beban komputasi dan tier pengguna.
   */
  resolveModel(taskType: AiTaskType, userTier = 'FREE'): ModelRoute {
    const fastModel =
      this.configService?.get<string>('app.ai.geminiModelFast', 'gemini-3.1-flash-lite') ||
      'gemini-3.1-flash-lite';
    const proModel =
      this.configService?.get<string>('app.ai.geminiModelPro', 'gemini-3-flash-preview') ||
      'gemini-3-flash-preview';

    switch (taskType) {
      case AiTaskType.CV_PARSING:
        // Task parsing teks / ekstraksi entitas -> Fast & Cost-effective model
        return {
          provider: 'gemini',
          model: fastModel,
        };

      case AiTaskType.CV_ANALYSIS:
      case AiTaskType.JOB_ANALYSIS:
      case AiTaskType.COVER_LETTER:
      default:
        // Task penalaran tinggi & rekomendasi strategis -> High-reasoning model
        return {
          provider: 'gemini',
          model: userTier === 'FREE' ? fastModel : proModel,
        };
    }
  }

  /**
   * Menghitung estimasi kuota kredit yang dibutuhkan per task AI.
   */
  estimateRequiredCredits(taskType: AiTaskType): number {
    switch (taskType) {
      case AiTaskType.CV_PARSING:
        return 1;
      case AiTaskType.CV_ANALYSIS:
        return 2;
      case AiTaskType.JOB_ANALYSIS:
        return 3;
      case AiTaskType.COVER_LETTER:
        return 2;
      default:
        return 1;
    }
  }

  /**
   * Menghitung biaya moneter riil pemanggilan AI dalam USD berdasarkan token input/output.
   */
  async calculateCost(
    provider: string,
    modelName: string,
    inputTokens: number,
    outputTokens: number,
  ): Promise<number> {
    try {
      const costCard = await this.prisma.modelCostCard.findUnique({
        where: {
          provider_modelName: {
            provider,
            modelName,
          },
        },
      });

      if (costCard) {
        const inputCost = (inputTokens / 1000) * Number(costCard.costPer1kInputToken);
        const outputCost = (outputTokens / 1000) * Number(costCard.costPer1kOutputToken);
        return Number((inputCost + outputCost).toFixed(6));
      }
    } catch (err) {
      this.logger.debug(
        `Failed to fetch cost card for ${provider}/${modelName}, using fallback rates: ${(err as Error).message}`,
      );
    }

    const rates = this.defaultRates[modelName] || {
      inputCostPer1k: 0.0005,
      outputCostPer1k: 0.0015,
    };

    const inputCost = (inputTokens / 1000) * rates.inputCostPer1k;
    const outputCost = (outputTokens / 1000) * rates.outputCostPer1k;

    return Number((inputCost + outputCost).toFixed(6));
  }
}
