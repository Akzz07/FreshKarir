import { IsEnum, IsNotEmpty, IsObject, IsOptional, IsString } from 'class-validator';
import { AiTaskType } from '@prisma/client';

export class ExecuteAiTaskDto {
  @IsEnum(AiTaskType, {
    message: 'Task type must be one of: CV_PARSING, CV_ANALYSIS, JOB_ANALYSIS, COVER_LETTER',
  })
  readonly taskType!: AiTaskType;

  @IsObject({ message: 'Prompt variables must be a valid key-value object' })
  readonly promptVariables!: Record<string, string>;

  @IsString({ message: 'Idempotency key must be a string' })
  @IsNotEmpty({ message: 'Idempotency key is required' })
  readonly idempotencyKey!: string;

  @IsString({ message: 'Reference ID must be a string' })
  @IsOptional()
  readonly referenceId?: string;

  @IsString({ message: 'Provider must be a string' })
  @IsOptional()
  readonly provider?: string;

  @IsString({ message: 'Response format must be either json or text' })
  @IsOptional()
  readonly responseFormat?: 'json' | 'text';
}
