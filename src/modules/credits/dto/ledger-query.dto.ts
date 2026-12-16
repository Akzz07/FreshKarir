import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { LedgerEntryType } from '@prisma/client';

export class LedgerQueryDto {
  @Type(() => Number)
  @IsInt({ message: 'Page must be an integer' })
  @Min(1, { message: 'Page must be at least 1' })
  @IsOptional()
  readonly page: number = 1;

  @Type(() => Number)
  @IsInt({ message: 'Limit must be an integer' })
  @Min(1, { message: 'Limit must be at least 1' })
  @Max(100, { message: 'Limit cannot exceed 100' })
  @IsOptional()
  readonly limit: number = 20;

  @IsEnum(LedgerEntryType, { message: 'Invalid ledger entry type filter' })
  @IsOptional()
  readonly entryType?: LedgerEntryType;
}
