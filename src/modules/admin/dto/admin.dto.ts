import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { UserRole, UserStatus } from '@prisma/client';

function parseOptionalBooleanQuery(raw: unknown, fallback: boolean): unknown {
  if (raw === undefined || raw === null || raw === '') return fallback;
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    const normalized = raw.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  return raw;
}

function emptyStringToUndefined(value: unknown): unknown {
  if (typeof value === 'string' && value.trim() === '') return undefined;
  return value;
}

export class AdjustCreditDto {
  @Type(() => Number)
  @IsInt({ message: 'Nominal perubahan kredit harus berupa bilangan bulat' })
  @Min(-1000)
  @Max(10000)
  readonly amount!: number;

  @IsString()
  @IsNotEmpty({ message: 'Alasan penyesuaian kredit wajib diisi (SOC2)' })
  @MinLength(5, { message: 'Alasan audit minimal 5 karakter' })
  readonly reason!: string;

  @IsOptional()
  @IsString()
  readonly idempotencyKey?: string;
}

export class UpdateUserStatusDto {
  @IsEnum(UserStatus, { message: 'Status pengguna tidak valid' })
  readonly status!: UserStatus;

  @IsOptional()
  @IsString()
  readonly reason?: string;
}

export class AuditLogQueryDto {
  @IsOptional()
  @IsString()
  readonly search?: string;

  @IsOptional()
  @IsIn(['ALL', 'ADMIN', 'AUTH', 'CREDIT', 'BILLING', 'USER'], {
    message: 'Kategori audit tidak valid',
  })
  readonly category?: 'ALL' | 'ADMIN' | 'AUTH' | 'CREDIT' | 'BILLING' | 'USER';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  readonly page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  readonly limit?: number = 25;

  @IsOptional()
  @Transform(({ obj, value }: { obj: Record<string, unknown>; value: unknown }) =>
    parseOptionalBooleanQuery(obj['includeReconciliation'] ?? value, true),
  )
  @IsBoolean({ message: 'includeReconciliation harus berupa boolean' })
  readonly includeReconciliation?: boolean = true;
}

export class AdminUsersQueryDto {
  @IsOptional()
  @IsString()
  readonly search?: string;

  @IsOptional()
  @Transform(({ value }) => emptyStringToUndefined(value))
  @IsEnum(UserRole, { message: 'Filter role pengguna tidak valid' })
  readonly role?: UserRole;

  @IsOptional()
  @Transform(({ value }) => emptyStringToUndefined(value))
  @IsEnum(UserStatus, { message: 'Filter status pengguna tidak valid' })
  readonly status?: UserStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  readonly page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  readonly limit?: number = 25;

  @IsOptional()
  @Transform(({ obj, value }: { obj: Record<string, unknown>; value: unknown }) =>
    parseOptionalBooleanQuery(obj['paginated'] ?? value, false),
  )
  @IsBoolean({ message: 'paginated harus berupa boolean' })
  readonly paginated?: boolean = false;
}

export class UpdateUserPlanDto {
  @IsIn(['FREE', 'PRO_MONTHLY', 'CAREER_PASS'], {
    message: 'Kode paket harus bernilai FREE, PRO_MONTHLY, atau CAREER_PASS',
  })
  readonly planCode!: 'FREE' | 'PRO_MONTHLY' | 'CAREER_PASS';

  @IsOptional()
  @IsBoolean({ message: 'grantPlanCredits harus berupa boolean' })
  readonly grantPlanCredits?: boolean = true;

  @IsOptional()
  @IsString()
  readonly reason?: string;
}

export class TelemetryQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  readonly page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  readonly limit?: number = 20;
}
