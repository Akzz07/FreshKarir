import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';

export class TopupCreditDto {
  @IsInt({ message: 'Amount must be an integer' })
  @Min(1, { message: 'Amount must be at least 1 credit' })
  readonly amount!: number;

  @IsString({ message: 'Idempotency key must be a string' })
  @IsNotEmpty({ message: 'Idempotency key is required' })
  readonly idempotencyKey!: string;

  @IsString({ message: 'Reference ID must be a string' })
  @IsOptional()
  readonly referenceId?: string;

  @IsString({ message: 'Description must be a string' })
  @IsOptional()
  readonly description?: string;
}
