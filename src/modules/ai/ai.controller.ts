import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AiOrchestratorService, ExecuteAiTaskResult } from './services/ai-orchestrator.service';
import { ExecuteAiTaskDto } from './dto/execute-ai-task.dto';
import { AiTelemetryQueryDto } from './dto/ai-telemetry-query.dto';

@UseGuards(JwtAuthGuard)
@Controller('ai')
export class AiController {
  constructor(private readonly orchestratorService: AiOrchestratorService) {}

  /**
   * Endpoint internal terproteksi untuk mengeksekusi task AI terstandarisasi.
   */
  @Post('execute-task')
  @HttpCode(HttpStatus.OK)
  async executeTask(
    @CurrentUser('id') userId: string,
    @Body() dto: ExecuteAiTaskDto,
  ): Promise<ExecuteAiTaskResult<Record<string, unknown>>> {
    return this.orchestratorService.executeTask({
      userId,
      taskType: dto.taskType,
      promptVariables: dto.promptVariables,
      idempotencyKey: dto.idempotencyKey,
      referenceId: dto.referenceId,
      provider: dto.provider,
      responseFormat: dto.responseFormat,
    });
  }

  /**
   * Endpoint histori penggunaan AI dan token candidate (Layar W02/W09).
   */
  @Get('telemetry')
  @HttpCode(HttpStatus.OK)
  async getTelemetry(
    @CurrentUser('id') userId: string,
    @Query() query: AiTelemetryQueryDto,
  ): Promise<{
    items: Record<string, unknown>[];
    pagination: { total: number; page: number; limit: number; totalPages: number };
  }> {
    return this.orchestratorService.getUserTelemetry(userId, query.limit, query.page);
  }

  /**
   * Daftar katalog model dan tarif estimasi per 1k token.
   */
  @Get('models')
  @HttpCode(HttpStatus.OK)
  getModelsCatalog(): Array<{
    provider: string;
    model: string;
    taskTier: string;
    costPer1kInputUsd: number;
    costPer1kOutputUsd: number;
  }> {
    return [
      {
        provider: 'gemini',
        model: 'gemini-1.5-flash',
        taskTier: 'Fast / Lightweight (CV Parsing)',
        costPer1kInputUsd: 0.000075,
        costPer1kOutputUsd: 0.0003,
      },
      {
        provider: 'gemini',
        model: 'gemini-1.5-pro',
        taskTier: 'High Reasoning (CV Audit & Job Match)',
        costPer1kInputUsd: 0.00125,
        costPer1kOutputUsd: 0.005,
      },
      {
        provider: 'openai',
        model: 'gpt-4o-mini',
        taskTier: 'Economy Reasoning',
        costPer1kInputUsd: 0.00015,
        costPer1kOutputUsd: 0.0006,
      },
      {
        provider: 'openai',
        model: 'gpt-4o',
        taskTier: 'Ultra Reasoning',
        costPer1kInputUsd: 0.0025,
        costPer1kOutputUsd: 0.01,
      },
    ];
  }
}
