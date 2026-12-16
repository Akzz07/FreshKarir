import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { EmploymentType } from '@prisma/client';

export class CreateExperienceDto {
  @IsString()
  @IsNotEmpty()
  readonly companyName!: string;

  @IsString()
  @IsNotEmpty()
  readonly jobTitle!: string;

  @IsEnum(EmploymentType)
  @IsOptional()
  readonly employmentType?: EmploymentType;

  @IsString()
  @IsOptional()
  readonly location?: string;

  @IsBoolean()
  @IsOptional()
  readonly isCurrent?: boolean;

  @IsDateString()
  @IsNotEmpty()
  readonly startDate!: string;

  @IsDateString()
  @IsOptional()
  readonly endDate?: string;

  @IsString()
  @IsOptional()
  readonly description?: string;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  readonly skillsUsed?: string[];
}
