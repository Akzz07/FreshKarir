import { IsOptional, IsString } from 'class-validator';

export class ReleaseHoldDto {
  @IsString({ message: 'Reason must be a string' })
  @IsOptional()
  readonly reason?: string;
}
