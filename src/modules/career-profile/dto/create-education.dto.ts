import { IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';

export class CreateEducationDto {
  @IsString()
  @IsNotEmpty()
  readonly institution!: string;

  @IsString()
  @IsNotEmpty()
  readonly degree!: string;

  @IsString()
  @IsNotEmpty()
  readonly fieldOfStudy!: string;

  @IsString()
  @IsNotEmpty()
  readonly startDate!: string;

  @IsString()
  @IsOptional()
  readonly endDate?: string;

  @IsNumber()
  @IsOptional()
  readonly gpa?: number;
}
