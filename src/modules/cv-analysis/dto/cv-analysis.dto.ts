import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class AuditCvDto {
  @IsString({ message: 'Idempotency key is required' })
  @IsNotEmpty()
  readonly idempotencyKey!: string;

  @IsString()
  @IsOptional()
  readonly customInstructions?: string;
}

export class ExtractProfileFromCvDto {
  @IsString({ message: 'Idempotency key is required' })
  @IsNotEmpty()
  readonly idempotencyKey!: string;

  @IsBoolean()
  @IsOptional()
  readonly overwriteProfileFields?: boolean;
}

export class MockUploadCvDto {
  @IsString()
  @IsNotEmpty()
  readonly filename!: string;

  @IsString()
  @IsNotEmpty()
  readonly mimeType!: string;

  @IsString()
  @IsOptional()
  readonly rawText?: string;
}
