import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateBulletPointDto {
  @IsString()
  @IsNotEmpty()
  readonly primaryText!: string;

  @IsString()
  @IsOptional()
  readonly secondaryText?: string;

  @IsString()
  @IsOptional()
  readonly provenanceStoryId?: string;

  @IsInt()
  @IsOptional()
  readonly orderIndex?: number;
}

export class CreateSectionDto {
  @IsString()
  @IsNotEmpty()
  readonly sectionType!: string;

  @IsString()
  @IsNotEmpty()
  readonly displayTitle!: string;

  @IsInt()
  readonly orderIndex!: number;

  @IsBoolean()
  @IsOptional()
  readonly isVisible?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateBulletPointDto)
  @IsOptional()
  readonly bulletPoints?: CreateBulletPointDto[];
}

export class CreateResumeDto {
  @IsString()
  @IsNotEmpty()
  readonly title!: string;

  @IsString()
  @IsOptional()
  readonly targetRole?: string;

  @IsString()
  @IsOptional()
  readonly templateIdentifier?: string;

  @IsString()
  @IsOptional()
  readonly primaryLanguage?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateSectionDto)
  @IsOptional()
  readonly sections?: CreateSectionDto[];
}

export class ReorderSectionsDto {
  @IsArray()
  @IsString({ each: true })
  @IsNotEmpty()
  readonly sectionIdsOrder!: string[];
}

export class ExportResumeDto {
  @IsString()
  @IsOptional()
  readonly exportFormat?: 'PDF' | 'DOCX' | 'TXT';
}

export class TailorResumeDto {
  @IsString()
  @IsNotEmpty()
  readonly jobDescription!: string;

  @IsString()
  @IsOptional()
  readonly companyName?: string;

  @IsString()
  @IsOptional()
  readonly roleTitle?: string;

  @IsString()
  @IsOptional()
  readonly targetTemplate?: string;

  @IsString()
  @IsOptional()
  readonly resumeId?: string;

  @IsString()
  @IsOptional()
  readonly language?: 'id' | 'en';
}
