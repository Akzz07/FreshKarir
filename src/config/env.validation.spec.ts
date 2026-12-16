import { validateEnv, Environment } from './env.validation';

describe('Environment Validation (Fail-Fast)', () => {
  const validConfig = {
    NODE_ENV: 'development',
    PORT: '3000',
    API_PREFIX: 'api/v1',
    APP_NAME: 'FreshCareer-Backend',
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/freshcareer_db',
    REDIS_URL: 'redis://localhost:6379',
    JWT_ACCESS_SECRET: 'test_access_secret_key_at_least_32_characters_long',
    JWT_REFRESH_SECRET: 'test_refresh_secret_key_at_least_32_characters_long',
  };

  it('should pass and coerce values for valid configuration', () => {
    const result = validateEnv(validConfig);
    expect(result.NODE_ENV).toBe(Environment.Development);
    expect(result.PORT).toBe(3000);
    expect(result.API_PREFIX).toBe('api/v1');
    expect(result.DATABASE_URL).toContain('postgresql://');
    expect(result.JWT_ACCESS_SECRET).toBeDefined();
    expect(result.JWT_REFRESH_SECRET).toBeDefined();
  });

  it('should FAIL-FAST and throw explicit error when mandatory DATABASE_URL is missing', () => {
    const invalidConfig = { ...validConfig };
    delete (invalidConfig as Record<string, unknown>)['DATABASE_URL'];

    expect(() => validateEnv(invalidConfig)).toThrow(
      /CRITICAL APPLICATION BOOTSTRAP FAILURE: ENVIRONMENT VALIDATION FAILED/,
    );
  });

  it('should FAIL-FAST when JWT_ACCESS_SECRET is missing', () => {
    const invalidConfig = { ...validConfig };
    delete (invalidConfig as Record<string, unknown>)['JWT_ACCESS_SECRET'];

    expect(() => validateEnv(invalidConfig)).toThrow(/JWT_ACCESS_SECRET is required/);
  });

  it('should FAIL-FAST when JWT_ACCESS_SECRET is missing', () => {
    const invalidConfig = { ...validConfig };
    delete (invalidConfig as Record<string, unknown>)['JWT_ACCESS_SECRET'];

    expect(() => validateEnv(invalidConfig)).toThrow(/JWT_ACCESS_SECRET is required/);
  });

  it('should FAIL-FAST when PORT is not a valid number or out of bounds', () => {
    const invalidConfig = {
      ...validConfig,
      PORT: '999999',
    };

    expect(() => validateEnv(invalidConfig)).toThrow(/PORT must be <= 65535/);
  });

  it('should FAIL-FAST when NODE_ENV is not an accepted environment', () => {
    const invalidConfig = {
      ...validConfig,
      NODE_ENV: 'hacked_env',
    };

    expect(() => validateEnv(invalidConfig)).toThrow(/NODE_ENV must be one of/);
  });

  it('should default and parse JOB_RADAR_LIVE_ENABLED and JOB_RADAR_CACHE_TTL_SECONDS safely', () => {
    const defaultEnv = validateEnv(validConfig);
    expect(defaultEnv.JOB_RADAR_LIVE_ENABLED).toBe(false);
    expect(defaultEnv.JOB_RADAR_DIRECT_SOURCES_ENABLED).toBe(true);
    expect(defaultEnv.JOB_RADAR_LIVENESS_CHECK_ENABLED).toBe(true);
    expect(defaultEnv.JOB_RADAR_CACHE_TTL_SECONDS).toBe(900);
    expect(defaultEnv.JOB_RADAR_DEFAULT_COUNTRY).toBe('id');
    expect(defaultEnv.JOB_RADAR_DEFAULT_LOCATION).toBe('Indonesia');
    expect(defaultEnv.JSEARCH_RAPIDAPI_KEY).toBeUndefined();
    expect(defaultEnv.SERPAPI_API_KEY).toBeUndefined();

    const explicitFalse = validateEnv({
      ...validConfig,
      JOB_RADAR_LIVE_ENABLED: 'false',
      JOB_RADAR_DIRECT_SOURCES_ENABLED: 'false',
    });
    expect(explicitFalse.JOB_RADAR_LIVE_ENABLED).toBe(false);
    expect(explicitFalse.JOB_RADAR_DIRECT_SOURCES_ENABLED).toBe(false);

    const explicitTrue = validateEnv({
      ...validConfig,
      JOB_RADAR_LIVE_ENABLED: 'true',
      JOB_RADAR_DIRECT_SOURCES_ENABLED: '1',
      JOB_RADAR_CACHE_TTL_SECONDS: '300',
    });
    expect(explicitTrue.JOB_RADAR_LIVE_ENABLED).toBe(true);
    expect(explicitTrue.JOB_RADAR_DIRECT_SOURCES_ENABLED).toBe(true);
    expect(explicitTrue.JOB_RADAR_CACHE_TTL_SECONDS).toBe(300);

    expect(() => validateEnv({ ...validConfig, JOB_RADAR_LIVE_ENABLED: 'not-a-bool' })).toThrow(
      /JOB_RADAR_LIVE_ENABLED must be a boolean/,
    );
    expect(() =>
      validateEnv({ ...validConfig, JOB_RADAR_DIRECT_SOURCES_ENABLED: 'invalid-bool' }),
    ).toThrow(/JOB_RADAR_DIRECT_SOURCES_ENABLED must be a boolean/);
  });

  it('should default and parse AUTH_AUTO_ACTIVATE_ON_REGISTER and AUTH_SIGNUP_BONUS_CREDITS safely', () => {
    const defaultEnv = validateEnv(validConfig);
    expect(defaultEnv.AUTH_AUTO_ACTIVATE_ON_REGISTER).toBe(true);
    expect(defaultEnv.AUTH_SIGNUP_BONUS_CREDITS).toBe(10);

    const explicit = validateEnv({
      ...validConfig,
      AUTH_AUTO_ACTIVATE_ON_REGISTER: 'false',
      AUTH_SIGNUP_BONUS_CREDITS: '25',
    });
    expect(explicit.AUTH_AUTO_ACTIVATE_ON_REGISTER).toBe(false);
    expect(explicit.AUTH_SIGNUP_BONUS_CREDITS).toBe(25);

    const zeroBonus = validateEnv({
      ...validConfig,
      AUTH_SIGNUP_BONUS_CREDITS: '0',
    });
    expect(zeroBonus.AUTH_SIGNUP_BONUS_CREDITS).toBe(0);

    expect(() =>
      validateEnv({ ...validConfig, AUTH_AUTO_ACTIVATE_ON_REGISTER: 'invalid-bool' }),
    ).toThrow(/AUTH_AUTO_ACTIVATE_ON_REGISTER must be a boolean/);

    expect(() => validateEnv({ ...validConfig, AUTH_SIGNUP_BONUS_CREDITS: '-1' })).toThrow(
      /AUTH_SIGNUP_BONUS_CREDITS must be >= 0/,
    );

    expect(() => validateEnv({ ...validConfig, AUTH_SIGNUP_BONUS_CREDITS: '101' })).toThrow(
      /AUTH_SIGNUP_BONUS_CREDITS must be <= 100/,
    );
  });

  it('should accept optional GOOGLE_CLIENT_ID when provided', () => {
    const withoutGoogle = validateEnv(validConfig);
    expect(withoutGoogle.GOOGLE_CLIENT_ID).toBeUndefined();

    const withGoogle = validateEnv({
      ...validConfig,
      GOOGLE_CLIENT_ID: '123456-abc.apps.googleusercontent.com',
    });
    expect(withGoogle.GOOGLE_CLIENT_ID).toBe('123456-abc.apps.googleusercontent.com');
  });

  it('should default REDIS_URL when omitted for managed PaaS setups', () => {
    const withoutRedis = { ...validConfig };
    delete (withoutRedis as Record<string, unknown>)['REDIS_URL'];

    const result = validateEnv(withoutRedis);
    expect(result.REDIS_URL).toBe('redis://localhost:6379');
  });
});
