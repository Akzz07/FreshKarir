import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';

export class CommitHoldDto {
  @IsString({ message: 'Idempotency key must be a string' })
  @IsNotEmpty({ message: 'Idempotency key is required' })
  readonly idempotencyKey!: string;

  @IsInt({ message: 'Actual cost must be an integer' })
  @Min(0, { message: 'Actual cost cannot be negative' })
  @IsOptional()
  readonly actualCost?: number;

  @IsString({ message: 'Reference ID must be a string' })
  @IsOptional()
  readonly referenceId?: string;

  @IsString({ message: 'Description must be a string' })
  @IsOptional()
  readonly description?: string;
}
