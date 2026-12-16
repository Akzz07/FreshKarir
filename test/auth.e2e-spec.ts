import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { LedgerEntryType, UserRole, UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { AppModule } from '../src/app.module';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { GoogleOAuthService } from '../src/modules/auth/google-oauth.service';

describe('AuthModule (e2e)', () => {
  let app: INestApplication;

  // In-memory mock storage for deterministic E2E test without real DB
  const memoryUsers = new Map<string, any>();
  const memoryIdentities = new Map<string, any>();
  const memoryCreditAccounts = new Map<string, any>();
  const memoryLedgerEntries: any[] = [];
  const memoryRefreshTokens = new Map<string, any>();
  const memoryAuditLogs: any[] = [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mockPrisma: Record<string, any> = {
    $connect: jest.fn().mockResolvedValue(undefined),
    $disconnect: jest.fn().mockResolvedValue(undefined),
    onModuleInit: jest.fn().mockResolvedValue(undefined),
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),
    user: {
      findUnique: jest.fn(({ where: { id, email } }: any) => {
        if (id) return Promise.resolve(memoryUsers.get(id) || null);
        if (email) {
          for (const u of memoryUsers.values()) {
            if (u.email === email) return Promise.resolve(u);
          }
        }
        return Promise.resolve(null);
      }),
      create: jest.fn(({ data }: any) => {
        const id = 'user-test-' + Math.random().toString(36).substring(7);
        const creditAccountId = 'acc-test-' + Math.random().toString(36).substring(7);
        const creditAccount = data.creditAccount?.create
          ? { id: creditAccountId, userId: id, ...data.creditAccount.create }
          : null;
        if (creditAccount) {
          memoryCreditAccounts.set(id, creditAccount);
        }
        const identity = data.identity?.create
          ? {
              id: 'ident-' + id,
              userId: id,
              failedAttempts: 0,
              lockoutUntil: null,
              ...data.identity.create,
            }
          : null;
        if (identity) {
          memoryIdentities.set(id, identity);
        }
        const user = {
          id,
          email: data.email,
          fullName: data.fullName,
          role: data.role || UserRole.CANDIDATE,
          status: data.status || UserStatus.ACTIVE,
          emailVerifiedAt: data.emailVerifiedAt ?? null,
          identity,
          creditAccount,
        };
        memoryUsers.set(id, user);
        return Promise.resolve(user);
      }),
      update: jest.fn(({ where: { id }, data }: any) => {
        const user = memoryUsers.get(id);
        if (user) {
          Object.assign(user, data);
        }
        return Promise.resolve(user);
      }),
    },
    userIdentity: {
      findFirst: jest.fn(({ where: { provider, providerId } }: any) => {
        for (const ident of memoryIdentities.values()) {
          if (ident.provider === provider && ident.providerId === providerId) {
            return Promise.resolve({
              ...ident,
              user: memoryUsers.get(ident.userId) || null,
            });
          }
        }
        return Promise.resolve(null);
      }),
      create: jest.fn(({ data }: any) => {
        memoryIdentities.set(data.userId, data);
        return Promise.resolve(data);
      }),
      update: jest.fn(({ where: { id }, data }: any) => {
        for (const ident of memoryIdentities.values()) {
          if (ident.id === id) {
            Object.assign(ident, data);
          }
        }
        return Promise.resolve(data);
      }),
    },
    profile: {
      create: jest.fn(({ data }: any) => Promise.resolve(data)),
    },
    creditAccount: {
      create: jest.fn(({ data }: any) => Promise.resolve(data)),
    },
    creditLedgerEntry: {
      create: jest.fn(({ data }: any) => {
        const entry = {
          id: 'led-' + (memoryLedgerEntries.length + 1),
          ...data,
          createdAt: new Date(),
        };
        memoryLedgerEntries.push(entry);
        return Promise.resolve(entry);
      }),
    },
    emailVerification: {
      create: jest.fn(({ data }: any) => Promise.resolve(data)),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    refreshToken: {
      create: jest.fn(({ data }: any) => {
        const id = 'rt-' + Math.random().toString(36).substring(7);
        const record = { id, ...data };
        memoryRefreshTokens.set(data.tokenHash, record);
        return Promise.resolve(record);
      }),
      findUnique: jest.fn(({ where: { tokenHash } }: any) => {
        const record = memoryRefreshTokens.get(tokenHash);
        if (record) {
          return Promise.resolve({
            ...record,
            user: memoryUsers.get(record.userId),
          });
        }
        return Promise.resolve(null);
      }),
      update: jest.fn(({ where: { id }, data }: any) => {
        for (const record of memoryRefreshTokens.values()) {
          if (record.id === id) {
            Object.assign(record, data);
            return Promise.resolve(record);
          }
        }
        return Promise.resolve(null);
      }),
      updateMany: jest.fn(({ where, data }: any) => {
        for (const record of memoryRefreshTokens.values()) {
          if (record.userId === where.userId) {
            Object.assign(record, data);
          }
        }
        return Promise.resolve({ count: 1 });
      }),
    },
    auditLog: {
      create: jest.fn(({ data }: any) => {
        memoryAuditLogs.push(data);
        return Promise.resolve(data);
      }),
    },
    $transaction: jest.fn(async (cb: any) => cb(mockPrisma)),
  };

  const mockGoogleOAuthService = {
    getClientConfig: jest.fn().mockReturnValue({
      enabled: true,
      clientId: 'e2e-google-client.apps.googleusercontent.com',
    }),
    verifyCredential: jest.fn(async (input: { idToken?: string; accessToken?: string }) => {
      if (!input.idToken && !input.accessToken) {
        throw new Error('Missing credential');
      }
      return {
        providerId: 'google-sub-e2e-01',
        email: 'google.e2e@gmail.com',
        fullName: 'Google E2E User',
        avatarUrl: 'https://lh3.googleusercontent.com/e2e',
      };
    }),
  };

  beforeAll(async () => {
    process.env['NODE_ENV'] = 'test';
    process.env['JWT_ACCESS_SECRET'] = 'enterprise_super_secret_jwt_access_token_key_123';
    process.env['JWT_REFRESH_SECRET'] = 'enterprise_super_secret_jwt_refresh_token_key_456';
    process.env['DATABASE_URL'] =
      'postgresql://freshcareer_user:freshcareer_password@localhost:5432/freshcareer_db';
    process.env['REDIS_URL'] = 'redis://localhost:6379';
    process.env['AUTH_AUTO_ACTIVATE_ON_REGISTER'] = 'true';
    process.env['AUTH_SIGNUP_BONUS_CREDITS'] = '10';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .overrideProvider(GoogleOAuthService)
      .useValue(mockGoogleOAuthService)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalInterceptors(new TransformInterceptor());
    app.useGlobalFilters(new HttpExceptionFilter());

    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  describe('Full Authentication Journey (e2e)', () => {
    const testEmail = 'candidate.aulia@freshcareer.id';
    const testPassword = 'Password2026!';
    let accessToken = '';
    let refreshToken = '';

    it('1. POST /api/v1/auth/register should create account with 201 Created', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: testEmail,
          password: testPassword,
          fullName: 'Aulia Rahma',
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.email).toBe(testEmail);
      expect(response.body.data.userId).toBeDefined();
      expect(response.body.data.autoActivated).toBe(true);
      expect(response.body.data.signupCreditsGranted).toBe(10);

      const userId = response.body.data.userId;
      const signupLedger = memoryLedgerEntries.find(
        (entry) =>
          entry.entryType === LedgerEntryType.SIGNUP_GRANT &&
          entry.idempotencyKey === `signup-grant:${userId}`,
      );
      expect(signupLedger).toEqual(
        expect.objectContaining({
          amount: 10,
          balanceAfter: 10,
          referenceType: 'SIGNUP_GRANT',
        }),
      );
    });

    it('2. POST /api/v1/auth/login should authenticate and return dual tokens with 200 OK', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: testEmail,
          password: testPassword,
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.tokens.accessToken).toBeDefined();
      expect(response.body.data.tokens.refreshToken).toBeDefined();
      expect(response.body.data.user.email).toBe(testEmail);

      accessToken = response.body.data.tokens.accessToken;
      refreshToken = response.body.data.tokens.refreshToken;
    });

    it('3. GET /api/v1/auth/me should allow access with valid Bearer token', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.email).toBe(testEmail);
      expect(response.body.data.role).toBe(UserRole.CANDIDATE);
    });

    it('4. POST /api/v1/auth/refresh should rotate refresh token and return new pair', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refreshToken })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.accessToken).toBeDefined();
      expect(response.body.data.refreshToken).toBeDefined();
      expect(response.body.data.refreshToken).not.toBe(refreshToken);

      // Save new rotated token, old refreshToken is now revoked!
      accessToken = response.body.data.accessToken;
      const newRefreshToken = response.body.data.refreshToken;
      expect(newRefreshToken).toBeDefined();

      // 5. CRITICAL: Test Token Reuse Detection
      // Replaying the old already-revoked refresh token must trigger 401 and fraud detection
      const fraudResponse = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refreshToken }) // Replay old token!
        .expect(401);

      expect(fraudResponse.body.success).toBe(false);
      expect(fraudResponse.body.message).toContain('compromise');
    });

    it('6. POST /api/v1/auth/logout should revoke active tokens', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.message).toContain('Successfully logged out');
    });

    it('7. Immediate login after auto-activated signup and 401 guard for PENDING_VERIFICATION accounts', async () => {
      const freshEmail = 'fresh.staging@freshcareer.id';
      const freshPassword = 'FreshPass2026!';

      const regRes = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: freshEmail,
          password: freshPassword,
          fullName: 'Kandidat Staging',
        })
        .expect(201);

      expect(regRes.body.data.autoActivated).toBe(true);

      // Langsung login tanpa manipulasi status DB manual
      const loginRes = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: freshEmail, password: freshPassword })
        .expect(200);

      expect(loginRes.body.data.tokens.accessToken).toBeDefined();
      expect(loginRes.body.data.user.role).toBe(UserRole.CANDIDATE);

      // Akun dengan status PENDING_VERIFICATION wajib ditolak saat login (401)
      const pendingId = 'user-pending-e2e';
      memoryUsers.set(pendingId, {
        id: pendingId,
        email: 'pending.user@freshcareer.id',
        fullName: 'Pending Candidate',
        role: UserRole.CANDIDATE,
        status: UserStatus.PENDING_VERIFICATION,
        identity: {
          id: 'ident-pending-e2e',
          passwordHash: await argon2.hash(freshPassword),
          failedAttempts: 0,
          lockoutUntil: null,
        },
      });

      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'pending.user@freshcareer.id', password: freshPassword })
        .expect(401);
    });

    it('8. GET /api/v1/auth/google/config and POST /api/v1/auth/google should auto-register & issue tokens', async () => {
      const cfgRes = await request(app.getHttpServer())
        .get('/api/v1/auth/google/config')
        .expect(200);

      expect(cfgRes.body.data).toEqual({
        enabled: true,
        clientId: 'e2e-google-client.apps.googleusercontent.com',
      });

      const firstGoogleLogin = await request(app.getHttpServer())
        .post('/api/v1/auth/google')
        .send({ accessToken: 'ya29.mock_google_access_token_e2e_123456' })
        .expect(200);

      expect(firstGoogleLogin.body.data.tokens.accessToken).toBeDefined();
      expect(firstGoogleLogin.body.data.tokens.refreshToken).toBeDefined();
      expect(firstGoogleLogin.body.data.user.email).toBe('google.e2e@gmail.com');

      const googleUserId = firstGoogleLogin.body.data.user.id;
      const grantEntries = memoryLedgerEntries.filter(
        (entry) => entry.idempotencyKey === `signup-grant:${googleUserId}`,
      );
      expect(grantEntries).toHaveLength(1);

      // Token Google harus bisa langsung mengakses /auth/me
      const meRes = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${firstGoogleLogin.body.data.tokens.accessToken}`)
        .expect(200);

      expect(meRes.body.data.email).toBe('google.e2e@gmail.com');

      // Login Google kedua memakai user yang sama tanpa menduplikasi akun / bonus kredit
      const secondGoogleLogin = await request(app.getHttpServer())
        .post('/api/v1/auth/google')
        .send({ accessToken: 'ya29.mock_google_access_token_e2e_123456' })
        .expect(200);

      expect(secondGoogleLogin.body.data.user.id).toBe(googleUserId);
      const grantEntriesAfter = memoryLedgerEntries.filter(
        (entry) => entry.idempotencyKey === `signup-grant:${googleUserId}`,
      );
      expect(grantEntriesAfter).toHaveLength(1);
    });
  });
});
