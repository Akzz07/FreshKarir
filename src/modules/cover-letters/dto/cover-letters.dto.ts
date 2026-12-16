import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class GenerateCoverLetterDto {
  @IsString()
  @IsNotEmpty()
  readonly companyName!: string;

  @IsString()
  @IsNotEmpty()
  readonly jobTitle!: string;

  @IsString()
  @IsOptional()
  readonly jobDescription?: string;

  @IsString()
  @IsOptional()
  readonly jobAnalysisEvaluationId?: string;

  @IsString()
  @IsOptional()
  readonly recipientName?: string;

  @IsString()
  @IsOptional()
  readonly recipientTitle?: string;

  @IsString()
  @IsOptional()
  readonly toneStyle?: string;

  @IsString({ message: 'Idempotency key is required' })
  @IsNotEmpty()
  readonly idempotencyKey!: string;
}

export class UpdateCoverLetterDto {
  @IsString()
  @IsOptional()
  readonly title?: string;

  @IsString()
  @IsOptional()
  readonly contentBody?: string;

  @IsString()
  @IsOptional()
  readonly angleWhyCompany?: string;

  @IsString()
  @IsOptional()
  readonly angleProblemSolving?: string;

  @IsString()
  @IsOptional()
  readonly angleUniqueApproach?: string;
}
