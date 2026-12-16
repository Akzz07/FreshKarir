import { IsArray, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateStarStoryDto {
  @IsString()
  @IsNotEmpty({ message: 'Title is required' })
  readonly title!: string;

  @IsString()
  @IsNotEmpty({ message: 'Situation (S in STAR) is required' })
  readonly situation!: string;

  @IsString()
  @IsNotEmpty({ message: 'Task (T in STAR) is required' })
  readonly task!: string;

  @IsString()
  @IsNotEmpty({ message: 'Action (A in STAR) is required' })
  readonly action!: string;

  @IsString()
  @IsNotEmpty({ message: 'Result (R in STAR) is required' })
  readonly result!: string;

  @IsString()
  @IsOptional()
  readonly reflection?: string;

  @IsArray()
  @IsOptional()
  readonly verifiedMetrics?: Array<{ metricName: string; value: string | number }> | string[];

  @IsString()
  @IsOptional()
  readonly associatedExperienceId?: string;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  readonly tags?: string[];
}
