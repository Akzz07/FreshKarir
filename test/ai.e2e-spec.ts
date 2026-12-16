import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import {
  AiExecutionStatus,
  AiTaskType,
  ReservationStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { AppModule } from '../src/app.module';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/infrastructure/database/prisma.service';

describe('AiModule (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const testUser = {
    id: 'user-ai-e2e',
    email: 'ai.engineer@freshcareer.id',
    fullName: 'AI Platform Engineer',
    role: UserRole.CANDIDATE,
    status: UserStatus.ACTIVE,
  };

  // In-memory data store for deterministic test execution
  const memoryAccounts = new Map<string, any>();
  const memoryLedgerEntries: any[] = [];
  const memoryHolds = new Map<string, any>();
  const memoryTelemetries: any[] = [];

  const mockPrisma: Record<string, any> = {
    $connect: jest.fn().mockResolvedValue(undefined),
    $disconnect: jest.fn().mockResolvedValue(undefined),
    onModuleInit: jest.fn().mockResolvedValue(undefined),
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),

    user: {
      findUnique: jest.fn(({ where: { id } }: any) => {
        if (id === testUser.id) return Promise.resolve(testUser);
        return Promise.resolve(null);
      }),
    },

    creditAccount: {
      findUnique: jest.fn(({ where: { userId, id } }: any) => {
        if (userId) {
          for (const acc of memoryAccounts.values()) {
            if (acc.userId === userId) return Promise.resolve({ ...acc });
          }
        }
        if (id && memoryAccounts.has(id)) {
          return Promise.resolve({ ...memoryAccounts.get(id) });
        }
        return Promise.resolve(null);
      }),
      create: jest.fn(({ data }: any) => {
        const id = 'acc-' + Math.random().toString(36).substring(7);
        const account = {
          id,
          userId: data.userId,
          balance: data.balance || 0,
          reservedBalance: data.reservedBalance || 0,
          version: data.version || 1,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        memoryAccounts.set(id, account);
        return Promise.resolve({ ...account });
      }),
      update: jest.fn(({ where: { id }, data }: any) => {
        const acc = memoryAccounts.get(id);
        if (acc) {
          Object.assign(acc, data);
          return Promise.resolve({ ...acc });
        }
        return Promise.resolve(null);
      }),
    },

    creditLedgerEntry: {
      findFirst: jest.fn(({ where }: any) => {
        for (const entry of memoryLedgerEntries) {
          if (
            entry.accountId === where.accountId &&
            entry.idempotencyKey === where.idempotencyKey
          ) {
            return Promise.resolve({ ...entry });
          }
        }
        return Promise.resolve(null);
      }),
      create: jest.fn(({ data }: any) => {
        const id = 'ledger-' + Math.random().toString(36).substring(7);
        const entry = { id, ...data, createdAt: new Date() };
        memoryLedgerEntries.push(entry);
        return Promise.resolve({ ...entry });
      }),
      findMany: jest.fn(({ where }: any) => {
        const filtered = memoryLedgerEntries.filter((e) => e.accountId === where.accountId);
        return Promise.resolve([...filtered]);
      }),
      count: jest.fn(({ where }: any) => {
        const filtered = memoryLedgerEntries.filter((e) => e.accountId === where.accountId);
        return Promise.resolve(filtered.length);
      }),
    },

    creditReservationHold: {
      findUnique: jest.fn(({ where: { id, idempotencyKey } }: any) => {
        if (id && memoryHolds.has(id)) return Promise.resolve({ ...memoryHolds.get(id) });
        if (idempotencyKey) {
          for (const hold of memoryHolds.values()) {
            if (hold.idempotencyKey === idempotencyKey) return Promise.resolve({ ...hold });
          }
        }
        return Promise.resolve(null);
      }),
      findMany: jest.fn(({ where }: any) => {
        const holds = Array.from(memoryHolds.values()).filter(
          (h) => h.accountId === where.accountId && h.status === where.status,
        );
        return Promise.resolve([...holds]);
      }),
      create: jest.fn(({ data }: any) => {
        const id = 'hold-' + Math.random().toString(36).substring(7);
        const hold = {
          id,
          ...data,
          status: ReservationStatus.ACTIVE,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        memoryHolds.set(id, hold);
        return Promise.resolve({ ...hold });
      }),
      update: jest.fn(({ where: { id }, data }: any) => {
        const hold = memoryHolds.get(id);
        if (hold) {
          Object.assign(hold, data);
          return Promise.resolve({ ...hold });
        }
        return Promise.resolve(null);
      }),
    },

    aiPromptVersion: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
    modelCostCard: {
      findUnique: jest.fn().mockResolvedValue(null),
    },

    aiUsageTelemetry: {
      create: jest.fn(({ data }: any) => {
        const id = 'telemetry-' + Math.random().toString(36).substring(7);
        const record = { id, ...data, createdAt: new Date() };
        memoryTelemetries.push(record);
        return Promise.resolve({ ...record });
      }),
      findMany: jest.fn(({ where }: any) => {
        const filtered = memoryTelemetries.filter((t) => t.userId === where.userId);
        return Promise.resolve([...filtered]);
      }),
      count: jest.fn(({ where }: any) => {
        const filtered = memoryTelemetries.filter((t) => t.userId === where.userId);
        return Promise.resolve(filtered.length);
      }),
    },

    auditLog: {
      create: jest.fn().mockResolvedValue({ id: 'audit-log-1' }),
    },

    $queryRaw: jest.fn(async () => {
      for (const acc of memoryAccounts.values()) {
        if (acc.userId === testUser.id) return [{ ...acc }];
      }
      return [];
    }),

    $transaction: jest.fn(async (cb: any) => cb(mockPrisma)),
  };

  let bearerToken = '';

  beforeAll(async () => {
    process.env['NODE_ENV'] = 'test';
    process.env['JWT_ACCESS_SECRET'] = 'enterprise_super_secret_jwt_access_token_key_123';
    process.env['JWT_REFRESH_SECRET'] = 'enterprise_super_secret_jwt_refresh_token_key_456';
    process.env['DATABASE_URL'] =
      'postgresql://freshcareer_user:freshcareer_password@localhost:5432/freshcareer_db';
    process.env['REDIS_URL'] = 'redis://localhost:6379';
    process.env['AI_DEFAULT_PROVIDER'] = 'mock';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .compile();

    app = moduleFixture.createNestApplication();
    jwtService = moduleFixture.get<JwtService>(JwtService);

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

    bearerToken = jwtService.sign(
      { sub: testUser.id, email: testUser.email, role: testUser.role },
      { secret: process.env['JWT_ACCESS_SECRET'] },
    );
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  describe('Full AI Gateway & Credit Cycle (e2e)', () => {
    it('1. POST /api/v1/ai/execute-task should fail with 400 when credit balance is zero', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/ai/execute-task')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          taskType: AiTaskType.JOB_ANALYSIS,
          promptVariables: {
            candidateProfile: 'Senior Engineer',
            jobDescription: 'Senior Backend Role',
          },
          idempotencyKey: 'idemp-ai-zero-balance',
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Insufficient available credits');
    });

    it('2. POST /api/v1/credits/topup-mock should add 10 credits to account', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/credits/topup-mock')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          amount: 10,
          idempotencyKey: 'idemp-topup-for-ai-test',
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.amount).toBe(10);
    });

    it('3. POST /api/v1/ai/execute-task should execute Job Analysis, deduct 3 credits, and return structured output', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/ai/execute-task')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          taskType: AiTaskType.JOB_ANALYSIS,
          promptVariables: {
            candidateProfile: 'Senior Engineer with NestJS and PostgreSQL experience',
            jobDescription: 'Fintech startup hiring Senior Backend Engineer',
          },
          idempotencyKey: 'idemp-ai-e2e-job-analysis',
          referenceId: 'ref-job-001',
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.finalDecision).toBe('STRONG_APPLY');
      expect(response.body.data.cvMatchScore).toBe(4.6);
    });

    it('4. GET /api/v1/credits/balance should reflect 3 credits consumed (balance: 7)', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/credits/balance')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(response.body.data.totalBalance).toBe(7); // 10 - 3
      expect(response.body.data.heldBalance).toBe(0);
      expect(response.body.data.availableBalance).toBe(7);
    });

    it('5. GET /api/v1/ai/telemetry should return recorded telemetry logs', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/ai/telemetry?page=1&limit=10')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.items.length).toBeGreaterThanOrEqual(1);
      expect(response.body.data.items[0].taskType).toBe(AiTaskType.JOB_ANALYSIS);
      expect(response.body.data.items[0].status).toBe(AiExecutionStatus.SUCCESS);
    });

    it('6. GET /api/v1/ai/models should return models catalog with cost cards', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/ai/models')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.length).toBe(4);
      expect(response.body.data[0].model).toBe('gemini-1.5-flash');
      expect(response.body.data[1].model).toBe('gemini-1.5-pro');
    });
  });
});
