import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApplicationStage } from '@prisma/client';

export class CreateApplicationDto {
  @IsString()
  @IsNotEmpty({ message: 'Nama perusahaan wajib diisi' })
  @MaxLength(150)
  company!: string;

  @IsString()
  @IsNotEmpty({ message: 'Posisi jabatan wajib diisi' })
  @MaxLength(150)
  position!: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  location?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  salaryRange?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(5)
  matchScore?: number;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  decision?: string;

  @IsOptional()
  @IsEnum(ApplicationStage, { message: 'Stage lamaran tidak valid' })
  stage?: ApplicationStage;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  appliedDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  interviewDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  deadlineDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  linkedResumeVersion?: string;

  @IsOptional()
  @IsBoolean()
  linkedCoverLetter?: boolean;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  portalUrl?: string;

  @IsOptional()
  @IsString()
  jobAnalysisEvaluationId?: string;

  @IsOptional()
  @IsString()
  resumeId?: string;

  @IsOptional()
  @IsString()
  coverLetterId?: string;
}

export class UpdateApplicationStageDto {
  @IsEnum(ApplicationStage, { message: 'Stage lamaran tidak valid' })
  stage!: ApplicationStage;
}

export class UpdateApplicationDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  company?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  position?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  location?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  salaryRange?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(5)
  matchScore?: number;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  decision?: string;

  @IsOptional()
  @IsEnum(ApplicationStage, { message: 'Stage lamaran tidak valid' })
  stage?: ApplicationStage;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  appliedDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  interviewDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  deadlineDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  linkedResumeVersion?: string;

  @IsOptional()
  @IsBoolean()
  linkedCoverLetter?: boolean;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  portalUrl?: string;

  @IsOptional()
  @IsString()
  jobAnalysisEvaluationId?: string;

  @IsOptional()
  @IsString()
  resumeId?: string;

  @IsOptional()
  @IsString()
  coverLetterId?: string;
}
