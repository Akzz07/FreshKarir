import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class GoogleAuthDto {
  @IsOptional()
  @IsString({ message: 'idToken must be a string' })
  @MinLength(20, { message: 'idToken is too short' })
  @MaxLength(4096, { message: 'idToken is too long' })
  idToken?: string;

  @IsOptional()
  @IsString({ message: 'accessToken must be a string' })
  @MinLength(20, { message: 'accessToken is too short' })
  @MaxLength(4096, { message: 'accessToken is too long' })
  accessToken?: string;
}
