import { IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';
import { ProficiencyLevel, SkillCategory } from '@prisma/client';

export class CreateSkillDto {
  @IsString()
  @IsNotEmpty()
  readonly name!: string;

  @IsEnum(SkillCategory)
  @IsOptional()
  readonly category?: SkillCategory;

  @IsEnum(ProficiencyLevel)
  @IsOptional()
  readonly proficiencyLevel?: ProficiencyLevel;

  @IsNumber()
  @IsOptional()
  readonly yearsOfExperience?: number;
}
