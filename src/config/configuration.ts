import { registerAs } from '@nestjs/config';
import { Environment } from './env.validation';

export interface AppConfig {
  readonly env: Environment;
  readonly port: number;
  readonly apiPrefix: string;
  readonly appName: string;
  readonly database: {
    readonly url: string;
  };
  readonly redis: {
    readonly url: string;
  };
  readonly jwt: {
    readonly accessSecret: string;
    readonly refreshSecret: string;
    readonly accessExpiresIn: string;
    readonly refreshExpiresIn: string;
  };
  readonly ai: {
    readonly defaultProvider: string;
    readonly geminiApiKey?: string;
    readonly geminiModelFast: string;
    readonly geminiModelPro: string;
    readonly openaiApiKey?: string;
  };
  readonly billing: {
    readonly webhookSecret: string;
  };
  readonly auth: {
    readonly autoActivateOnRegister: boolean;
    readonly signupBonusCredits: number;
    readonly googleClientId?: string;
  };
  readonly jobRadar: {
    readonly liveEnabled: boolean;
    readonly directSourcesEnabled: boolean;
    readonly livenessCheckEnabled: boolean;
    readonly cacheTtlSeconds: number;
    readonly jsearchApiKey?: string;
    readonly serpapiApiKey?: string;
    readonly defaultCountry: string;
    readonly defaultLocation: string;
  };
}

export default registerAs('app', (): AppConfig => {
  const env = (process.env.NODE_ENV as Environment) ?? Environment.Development;
  return Object.freeze({
    env,
    port: parseInt(process.env.PORT ?? '3000', 10),
    apiPrefix: process.env.API_PREFIX ?? 'api/v1',
    appName: process.env.APP_NAME ?? 'FreshCareer-Backend',
    database: Object.freeze({
      url: process.env.DATABASE_URL ?? '',
    }),
    redis: Object.freeze({
      url: process.env.REDIS_URL ?? '',
    }),
    jwt: Object.freeze({
      accessSecret: process.env.JWT_ACCESS_SECRET ?? '',
      refreshSecret: process.env.JWT_REFRESH_SECRET ?? '',
      accessExpiresIn: '15m',
      refreshExpiresIn: '7d',
    }),
    ai: Object.freeze({
      defaultProvider: ((): string => {
        const explicit = process.env.AI_DEFAULT_PROVIDER?.trim();
        if (explicit) return explicit;
        const geminiKey = process.env.GEMINI_API_KEY?.trim();
        if (env !== Environment.Test && geminiKey && !geminiKey.includes('your_gemini_api_key')) {
          return 'gemini';
        }
        return 'mock';
      })(),
      geminiApiKey: process.env.GEMINI_API_KEY,
      geminiModelFast: process.env.GEMINI_MODEL_FAST || 'gemini-3.1-flash-lite',
      geminiModelPro: process.env.GEMINI_MODEL_PRO || 'gemini-3-flash-preview',
      openaiApiKey: process.env.OPENAI_API_KEY,
    }),
    billing: Object.freeze({
      webhookSecret: process.env.PAYMENT_WEBHOOK_SECRET ?? 'freshcareer_dev_webhook_secret_key',
    }),
    auth: Object.freeze({
      autoActivateOnRegister: !['false', '0'].includes(
        (process.env.AUTH_AUTO_ACTIVATE_ON_REGISTER ?? 'true').trim().toLowerCase(),
      ),
      signupBonusCredits: ((): number => {
        const parsed = parseInt(process.env.AUTH_SIGNUP_BONUS_CREDITS ?? '10', 10);
        if (!Number.isFinite(parsed) || parsed < 0) return 10;
        return Math.min(100, parsed);
      })(),
      googleClientId: process.env.GOOGLE_CLIENT_ID?.trim() || undefined,
    }),
    jobRadar: Object.freeze({
      liveEnabled: (process.env.JOB_RADAR_LIVE_ENABLED ?? 'false').trim().toLowerCase() === 'true',
      directSourcesEnabled: !['false', '0'].includes(
        (process.env.JOB_RADAR_DIRECT_SOURCES_ENABLED ?? 'true').trim().toLowerCase(),
      ),
      livenessCheckEnabled: !['false', '0'].includes(
        (process.env.JOB_RADAR_LIVENESS_CHECK_ENABLED ?? 'true').trim().toLowerCase(),
      ),
      cacheTtlSeconds: Math.max(
        10,
        parseInt(process.env.JOB_RADAR_CACHE_TTL_SECONDS ?? '900', 10) || 900,
      ),
      jsearchApiKey: process.env.JSEARCH_RAPIDAPI_KEY?.trim() || undefined,
      serpapiApiKey: process.env.SERPAPI_API_KEY?.trim() || undefined,
      defaultCountry: (process.env.JOB_RADAR_DEFAULT_COUNTRY || 'id').trim(),
      defaultLocation: (process.env.JOB_RADAR_DEFAULT_LOCATION || 'Indonesia').trim(),
    }),
  });
});
