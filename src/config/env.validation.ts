import 'reflect-metadata';
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  validateSync,
  ValidationError,
} from 'class-validator';

export enum Environment {
  Development = 'development',
  Production = 'production',
  Test = 'test',
  Staging = 'staging',
}

export class EnvironmentVariables {
  @IsEnum(Environment, {
    message: 'NODE_ENV must be one of: development, production, test, staging',
  })
  NODE_ENV: Environment = Environment.Development;

  @Type(() => Number)
  @IsNumber({}, { message: 'PORT must be a number' })
  @Min(1, { message: 'PORT must be >= 1' })
  @Max(65535, { message: 'PORT must be <= 65535' })
  PORT: number = 3000;

  @IsString({ message: 'API_PREFIX must be a string' })
  @IsNotEmpty({ message: 'API_PREFIX is required' })
  API_PREFIX: string = 'api/v1';

  @IsString({ message: 'APP_NAME must be a string' })
  @IsNotEmpty({ message: 'APP_NAME is required' })
  APP_NAME: string = 'FreshCareer-Backend';

  @IsString({ message: 'DATABASE_URL must be a string' })
  @IsNotEmpty({ message: 'DATABASE_URL is required' })
  DATABASE_URL!: string;

  @IsString({ message: 'REDIS_URL must be a string' })
  @IsNotEmpty({ message: 'REDIS_URL is required' })
  REDIS_URL!: string;

  @IsString({ message: 'JWT_ACCESS_SECRET must be a string' })
  @IsNotEmpty({ message: 'JWT_ACCESS_SECRET is required' })
  JWT_ACCESS_SECRET!: string;

  @IsString({ message: 'JWT_REFRESH_SECRET must be a string' })
  @IsNotEmpty({ message: 'JWT_REFRESH_SECRET is required' })
  JWT_REFRESH_SECRET!: string;

  @IsOptional()
  @IsString({ message: 'AI_DEFAULT_PROVIDER must be a string' })
  AI_DEFAULT_PROVIDER: string = 'mock';

  @IsOptional()
  @IsString({ message: 'GEMINI_API_KEY must be a string' })
  GEMINI_API_KEY?: string;

  @IsOptional()
  @IsString({ message: 'GEMINI_MODEL_FAST must be a string' })
  GEMINI_MODEL_FAST: string = 'gemini-3.1-flash-lite';

  @IsOptional()
  @IsString({ message: 'GEMINI_MODEL_PRO must be a string' })
  GEMINI_MODEL_PRO: string = 'gemini-3-flash-preview';

  @IsOptional()
  @IsString({ message: 'OPENAI_API_KEY must be a string' })
  OPENAI_API_KEY?: string;

  @IsOptional()
  @IsString({ message: 'PAYMENT_WEBHOOK_SECRET must be a string' })
  PAYMENT_WEBHOOK_SECRET?: string;

  @IsOptional()
  @IsString({ message: 'CORS_ORIGINS must be a string' })
  CORS_ORIGINS?: string;

  @IsOptional()
  @Transform(({ obj }: { obj: Record<string, unknown> }) => {
    const raw = obj['JOB_RADAR_LIVE_ENABLED'];
    if (raw === undefined || raw === null || raw === '') return false;
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'string') {
      const normalized = raw.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') return true;
      if (normalized === 'false' || normalized === '0') return false;
    }
    return raw;
  })
  @IsBoolean({ message: 'JOB_RADAR_LIVE_ENABLED must be a boolean (true or false)' })
  JOB_RADAR_LIVE_ENABLED: boolean = false;

  @IsOptional()
  @Transform(({ obj }: { obj: Record<string, unknown> }) => {
    const raw = obj['JOB_RADAR_DIRECT_SOURCES_ENABLED'];
    if (raw === undefined || raw === null || raw === '') return true;
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'string') {
      const normalized = raw.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') return true;
      if (normalized === 'false' || normalized === '0') return false;
    }
    return raw;
  })
  @IsBoolean({ message: 'JOB_RADAR_DIRECT_SOURCES_ENABLED must be a boolean (true or false)' })
  JOB_RADAR_DIRECT_SOURCES_ENABLED: boolean = true;

  @IsOptional()
  @Transform(({ obj }: { obj: Record<string, unknown> }) => {
    const raw = obj['JOB_RADAR_LIVENESS_CHECK_ENABLED'];
    if (raw === undefined || raw === null || raw === '') return true;
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'string') {
      const normalized = raw.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') return true;
      if (normalized === 'false' || normalized === '0') return false;
    }
    return raw;
  })
  @IsBoolean({ message: 'JOB_RADAR_LIVENESS_CHECK_ENABLED must be a boolean (true or false)' })
  JOB_RADAR_LIVENESS_CHECK_ENABLED: boolean = true;

  @Type(() => Number)
  @IsOptional()
  @IsNumber({}, { message: 'JOB_RADAR_CACHE_TTL_SECONDS must be a number' })
  @Min(10, { message: 'JOB_RADAR_CACHE_TTL_SECONDS must be >= 10' })
  @Max(86400, { message: 'JOB_RADAR_CACHE_TTL_SECONDS must be <= 86400' })
  JOB_RADAR_CACHE_TTL_SECONDS: number = 900;

  @IsOptional()
  @IsString({ message: 'JSEARCH_RAPIDAPI_KEY must be a string' })
  JSEARCH_RAPIDAPI_KEY?: string;

  @IsOptional()
  @IsString({ message: 'SERPAPI_API_KEY must be a string' })
  SERPAPI_API_KEY?: string;

  @IsOptional()
  @IsString({ message: 'JOB_RADAR_DEFAULT_COUNTRY must be a string' })
  JOB_RADAR_DEFAULT_COUNTRY: string = 'id';

  @IsOptional()
  @IsString({ message: 'JOB_RADAR_DEFAULT_LOCATION must be a string' })
  JOB_RADAR_DEFAULT_LOCATION: string = 'Indonesia';

  @IsOptional()
  @Transform(({ obj }: { obj: Record<string, unknown> }) => {
    const raw = obj['AUTH_AUTO_ACTIVATE_ON_REGISTER'];
    if (raw === undefined || raw === null || raw === '') return true;
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'string') {
      const normalized = raw.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') return true;
      if (normalized === 'false' || normalized === '0') return false;
    }
    return raw;
  })
  @IsBoolean({
    message: 'AUTH_AUTO_ACTIVATE_ON_REGISTER must be a boolean (true or false)',
  })
  AUTH_AUTO_ACTIVATE_ON_REGISTER: boolean = true;

  @IsOptional()
  @Transform(({ obj }: { obj: Record<string, unknown> }) => {
    const raw = obj['AUTH_SIGNUP_BONUS_CREDITS'];
    if (raw === undefined || raw === null || raw === '') return 10;
    const parsed = typeof raw === 'number' ? raw : Number(String(raw).trim());
    return Number.isNaN(parsed) ? raw : parsed;
  })
  @IsInt({ message: 'AUTH_SIGNUP_BONUS_CREDITS must be an integer' })
  @Min(0, { message: 'AUTH_SIGNUP_BONUS_CREDITS must be >= 0' })
  @Max(100, { message: 'AUTH_SIGNUP_BONUS_CREDITS must be <= 100' })
  AUTH_SIGNUP_BONUS_CREDITS: number = 10;

  @IsOptional()
  @IsString({ message: 'GOOGLE_CLIENT_ID must be a string' })
  GOOGLE_CLIENT_ID?: string;
}

function formatValidationErrors(errors: ValidationError[], prefix = ''): string[] {
  const messages: string[] = [];
  for (const err of errors) {
    const property = prefix ? `${prefix}.${err.property}` : err.property;
    if (err.constraints) {
      for (const message of Object.values(err.constraints)) {
        messages.push(`- [${property}]: ${message}`);
      }
    }
    if (err.children && err.children.length > 0) {
      messages.push(...formatValidationErrors(err.children, property));
    }
  }
  return messages;
}

export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
    stopAtFirstError: false,
  });

  if (errors.length > 0) {
    const errorDetails = formatValidationErrors(errors).join('\n');
    const failureMessage =
      `\n=======================================================\n` +
      `CRITICAL APPLICATION BOOTSTRAP FAILURE: ENVIRONMENT VALIDATION FAILED\n` +
      `The application cannot start because mandatory environment variables are missing or invalid.\n` +
      `Please check your .env or container environment variables.\n\n` +
      `Violations:\n${errorDetails}\n` +
      `=======================================================\n`;

    throw new Error(failureMessage);
  }

  return validatedConfig;
}
