import { IsInt, IsNotEmpty, IsString, NotEquals } from 'class-validator';

export class AdminAdjustCreditDto {
  @IsInt({ message: 'Amount must be an integer' })
  @NotEquals(0, { message: 'Amount cannot be zero' })
  readonly amount!: number;

  @IsString({ message: 'Idempotency key must be a string' })
  @IsNotEmpty({ message: 'Idempotency key is required' })
  readonly idempotencyKey!: string;

  @IsString({ message: 'Reason must be a string' })
  @IsNotEmpty({ message: 'Reason is required for audit compliance' })
  readonly reason!: string;
}
