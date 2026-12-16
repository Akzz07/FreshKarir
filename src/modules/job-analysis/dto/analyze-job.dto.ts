import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class AnalyzeJobDto {
  @IsString()
  @IsNotEmpty()
  readonly jobTitle!: string;

  @IsString()
  @IsNotEmpty()
  readonly companyName!: string;

  @IsString()
  @IsNotEmpty()
  readonly rawDescription!: string;

  @IsString()
  @IsOptional()
  readonly sourceUrl?: string;

  @IsString({ message: 'Idempotency key is required' })
  @IsNotEmpty()
  readonly idempotencyKey!: string;

  @IsString()
  @IsOptional()
  readonly resumeId?: string;

  @IsString()
  @IsOptional()
  readonly rawCvDocumentId?: string;
}
