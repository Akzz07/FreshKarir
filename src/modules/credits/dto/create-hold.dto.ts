import { IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from 'class-validator';

export class CreateHoldDto {
  @IsInt({ message: 'Amount must be an integer' })
  @Min(1, { message: 'Hold amount must be at least 1 credit' })
  readonly amount!: number;

  @IsString({ message: 'Idempotency key must be a string' })
  @IsNotEmpty({ message: 'Idempotency key is required' })
  readonly idempotencyKey!: string;

  @IsString({ message: 'Task type must be a string' })
  @IsNotEmpty({ message: 'Task type is required' })
  readonly taskType!: string;

  @IsString({ message: 'Reference ID must be a string' })
  @IsOptional()
  readonly referenceId?: string;

  @IsInt({ message: 'TTL seconds must be an integer' })
  @Min(30, { message: 'TTL must be at least 30 seconds' })
  @Max(3600, { message: 'TTL cannot exceed 3600 seconds' })
  @IsOptional()
  readonly ttlSeconds?: number;
}
