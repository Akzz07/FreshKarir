import { IsArray, IsNumber, IsOptional, IsString } from 'class-validator';

export class UpdateProfileDto {
  @IsString()
  @IsOptional()
  readonly headline?: string;

  @IsString()
  @IsOptional()
  readonly summary?: string;

  @IsString()
  @IsOptional()
  readonly phone?: string;

  @IsString()
  @IsOptional()
  readonly locationCity?: string;

  @IsString()
  @IsOptional()
  readonly locationCountry?: string;

  @IsString()
  @IsOptional()
  readonly linkedinUrl?: string;

  @IsString()
  @IsOptional()
  readonly githubUrl?: string;

  @IsString()
  @IsOptional()
  readonly portfolioUrl?: string;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  readonly desiredRoles?: string[];

  @IsNumber()
  @IsOptional()
  readonly targetSalaryMin?: number;

  @IsNumber()
  @IsOptional()
  readonly targetSalaryMax?: number;

  @IsString()
  @IsOptional()
  readonly currency?: string;
}
