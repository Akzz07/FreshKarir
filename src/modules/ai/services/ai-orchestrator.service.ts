import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AiExecutionStatus, AiTaskType, Prisma } from '@prisma/client';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { CreditHoldService } from '../../credits/services/credit-hold.service';
import { AiPromptService, RESUME_TAILORING_PROMPT_CONFIG } from './ai-prompt.service';
import { AiRouterService } from './ai-router.service';
import { AiProviderFactory } from '../../../infrastructure/ai-providers/ai-provider.factory';

export interface ExecuteAiTaskParams<T> {
  readonly userId: string;
  readonly taskType: AiTaskType;
  readonly promptVariables: Record<string, string>;
  readonly idempotencyKey: string;
  readonly referenceId?: string;
  readonly provider?: string;
  readonly userTier?: string;
  readonly responseFormat?: 'json' | 'text';
  readonly outputValidator?: (data: unknown) => T;
  readonly customSystemPrompt?: string;
  readonly customUserTemplate?: string;
}

export interface ExecuteAiTaskResult<T> {
  readonly success: boolean;
  readonly data: T;
  readonly telemetryId: string;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly costUsd: number;
  readonly latencyMs: number;
}

@Injectable()
export class AiOrchestratorService {
  private readonly logger = new Logger(AiOrchestratorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly holdService: CreditHoldService,
    private readonly promptService: AiPromptService,
    private readonly routerService: AiRouterService,
    private readonly providerFactory: AiProviderFactory,
  ) {}

  /**
   * Eksekusi task AI terstandarisasi dengan siklus 2-phase kredit atomik.
   * Menjamin Zero Credit Loss jika terjadi error, timeout, atau corrupt output.
   */
  async executeTask<T = Record<string, unknown>>(
    params: ExecuteAiTaskParams<T>,
  ): Promise<ExecuteAiTaskResult<T>> {
    const startTime = Date.now();

    // 1. Estimasi Kuota Kredit
    const requiredCredits = this.routerService.estimateRequiredCredits(params.taskType);

    // 2. Fase 1 (Credit Hold)
    // Jika saldo tidak cukup, createHold langsung melempar BadRequestException sebelum AI dipanggil
    const hold = await this.holdService.createHold(
      params.userId,
      requiredCredits,
      params.idempotencyKey,
      params.taskType,
      params.referenceId,
    );

    // 3. Resolusi Prompt & Sanitasi PII
    let promptVersion = 'v1.0.0';
    let systemPrompt = params.customSystemPrompt;
    let userTemplate = params.customUserTemplate;

    if (!systemPrompt || !userTemplate) {
      if (
        params.taskType === AiTaskType.CV_ANALYSIS &&
        (params.promptVariables?.companyName || params.promptVariables?.roleTitle)
      ) {
        systemPrompt = RESUME_TAILORING_PROMPT_CONFIG.systemPrompt;
        userTemplate = RESUME_TAILORING_PROMPT_CONFIG.userTemplate;
        promptVersion = RESUME_TAILORING_PROMPT_CONFIG.version;
      } else {
        const promptTemplate = await this.promptService.getPromptTemplate(params.taskType);
        systemPrompt = systemPrompt || promptTemplate.systemPrompt;
        userTemplate = userTemplate || promptTemplate.userTemplate;
        promptVersion = promptTemplate.version;
      }
    }

    const userPrompt = this.promptService.compilePrompt(userTemplate, params.promptVariables);

    // 4. Resolusi Model & Provider
    const route = this.routerService.resolveModel(params.taskType, params.userTier);
    const providerAdapter = this.providerFactory.getProvider(params.provider || route.provider);

    try {
      // 5. Eksekusi AI Generator
      this.logger.debug(
        `Executing task [${params.taskType}] using provider [${providerAdapter.providerName}], model [${route.model}]`,
      );

      const aiResult = await providerAdapter.generate({
        taskType: params.taskType,
        model: route.model,
        systemPrompt,
        userPrompt,
        responseFormat: params.responseFormat || 'json',
      });

      // 6. Validasi Output AI
      let parsedData: T;
      if (params.responseFormat === 'text') {
        parsedData = aiResult.content as unknown as T;
      } else {
        try {
          const sanitizedContent = this.stripMarkdownJsonFence(aiResult.content);
          const rawJson = JSON.parse(sanitizedContent);
          parsedData = params.outputValidator ? params.outputValidator(rawJson) : (rawJson as T);
        } catch (jsonErr) {
          throw new BadRequestException(
            `Corrupt or invalid AI JSON response structure: ${(jsonErr as Error).message}`,
          );
        }
      }

      // 7. Hitung Biaya Moneter
      const costUsd = await this.routerService.calculateCost(
        providerAdapter.providerName,
        route.model,
        aiResult.inputTokens,
        aiResult.outputTokens,
      );

      // 8. Fase 2 (Credit Commit)
      const commitResult = await this.holdService.commitHold(
        hold.id,
        params.idempotencyKey,
        requiredCredits,
        params.referenceId,
        `AI Execution for ${params.taskType}`,
      );

      // 9. Pencatatan Telemetri Sukses
      const telemetry = await this.prisma.aiUsageTelemetry.create({
        data: {
          userId: params.userId,
          taskType: params.taskType,
          provider: providerAdapter.providerName,
          modelName: route.model,
          promptVersion,
          inputTokens: aiResult.inputTokens,
          outputTokens: aiResult.outputTokens,
          totalTokens: aiResult.totalTokens,
          costUsd: new Prisma.Decimal(costUsd),
          latencyMs: aiResult.latencyMs,
          status: AiExecutionStatus.SUCCESS,
          idempotencyKey: params.idempotencyKey,
          creditLedgerId: commitResult.ledgerEntry.id,
        },
      });

      return {
        success: true,
        data: parsedData,
        telemetryId: telemetry.id,
        inputTokens: aiResult.inputTokens,
        outputTokens: aiResult.outputTokens,
        totalTokens: aiResult.totalTokens,
        costUsd,
        latencyMs: aiResult.latencyMs,
      };
    } catch (error) {
      const latencyMs = Date.now() - startTime;
      const errMsg = (error as Error).message?.toLowerCase() || '';
      const isTimeout =
        errMsg.includes('timeout') ||
        errMsg.includes('timed out') ||
        (error as Error).name === 'AbortError';

      this.logger.error(
        `AI Task execution failed: ${(error as Error).message}. Initiating automated credit refund...`,
      );

      // 10. Penanganan Error & Refund Kuota Kredit Utuh (Zero Credit Loss)
      try {
        await this.holdService.releaseHold(
          hold.id,
          `Automated refund: AI Task failed [${(error as Error).message}]`,
        );
      } catch (releaseErr) {
        this.logger.error(
          `Failed to release hold [${hold.id}] on AI error: ${(releaseErr as Error).message}`,
        );
      }

      // Catat Telemetri Status FAILED
      await this.prisma.aiUsageTelemetry.create({
        data: {
          userId: params.userId,
          taskType: params.taskType,
          provider: providerAdapter.providerName,
          modelName: route.model,
          promptVersion,
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          costUsd: new Prisma.Decimal(0),
          latencyMs,
          status: isTimeout ? AiExecutionStatus.TIMEOUT : AiExecutionStatus.FAILED,
          errorCode: (error as Error).name || 'AI_ERROR',
          idempotencyKey: `${params.idempotencyKey}-failed`,
        },
      });

      if (error instanceof HttpException) {
        throw error;
      }

      const rawMessage = error instanceof Error ? error.message : String(error);
      const safeMessage = rawMessage.replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]');
      throw new ServiceUnavailableException(safeMessage);
    }
  }

  /**
   * Mengambil riwayat telemetri penggunaan AI milik pengguna.
   */
  async getUserTelemetry(
    userId: string,
    limit = 20,
    page = 1,
  ): Promise<{
    items: Record<string, unknown>[];
    pagination: { total: number; page: number; limit: number; totalPages: number };
  }> {
    const skip = (page - 1) * limit;

    const [total, items] = await Promise.all([
      this.prisma.aiUsageTelemetry.count({ where: { userId } }),
      this.prisma.aiUsageTelemetry.findMany({
        where: { userId },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      items,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  /**
   * Membersihkan wrapper markdown fence (misal ```json ... ```) sebelum JSON.parse.
   */
  private stripMarkdownJsonFence(raw: string): string {
    const trimmed = raw.trim();
    const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    if (fenceMatch && fenceMatch[1] !== undefined) {
      return fenceMatch[1].trim();
    }
    return trimmed;
  }
}
