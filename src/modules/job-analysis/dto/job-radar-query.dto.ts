import { IsIn, IsOptional, IsString } from 'class-validator';

export class JobRadarQueryDto {
  @IsOptional()
  @IsString()
  readonly q?: string;

  @IsOptional()
  @IsString()
  readonly provider?: string;

  @IsOptional()
  @IsString()
  readonly decision?: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  readonly refresh?: 'true' | 'false';
}
