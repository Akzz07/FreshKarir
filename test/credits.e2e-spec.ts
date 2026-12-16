import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import { ReservationStatus, UserRole, UserStatus } from '@prisma/client';
import { AppModule } from '../src/app.module';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/infrastructure/database/prisma.service';

describe('CreditsModule (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const testUser = {
    id: 'user-credits-e2e',
    email: 'fintech.test@freshcareer.id',
    fullName: 'Fintech Engineer',
    role: UserRole.CANDIDATE,
    status: UserStatus.ACTIVE,
  };

  // In-memory data store for deterministic e2e test execution
  const memoryAccounts = new Map<string, any>();
  const memoryLedgerEntries: any[] = [];
  const memoryHolds = new Map<string, any>();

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
      findMany: jest.fn(({ where }: any) => {
        const filtered = memoryLedgerEntries.filter((e) => e.accountId === where.accountId);
        return Promise.resolve([...filtered]);
      }),
      count: jest.fn(({ where }: any) => {
        const filtered = memoryLedgerEntries.filter((e) => e.accountId === where.accountId);
        return Promise.resolve(filtered.length);
      }),
      create: jest.fn(({ data }: any) => {
        const id = 'ledger-' + Math.random().toString(36).substring(7);
        const entry = { id, ...data, createdAt: new Date() };
        memoryLedgerEntries.push(entry);
        return Promise.resolve({ ...entry });
      }),
    },

    creditReservationHold: {
      findUnique: jest.fn(({ where: { id, idempotencyKey } }: any) => {
        if (id && memoryHolds.has(id)) {
          return Promise.resolve({ ...memoryHolds.get(id) });
        }
        if (idempotencyKey) {
          for (const hold of memoryHolds.values()) {
            if (hold.idempotencyKey === idempotencyKey) {
              return Promise.resolve({ ...hold });
            }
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

    auditLog: {
      create: jest.fn().mockResolvedValue({ id: 'audit-log-1' }),
    },

    $queryRaw: jest.fn(async () => {
      // Return account for user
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

    // Generate valid Bearer JWT Token for authenticated tests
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

  describe('Full Credit & Ledger Engine Lifecycle (e2e)', () => {
    let createdHoldId = '';

    it('1. GET /api/v1/credits/balance should return initial zero tri-metric balance', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/credits/balance')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.totalBalance).toBe(0);
      expect(response.body.data.heldBalance).toBe(0);
      expect(response.body.data.availableBalance).toBe(0);
      expect(response.body.data.currency).toBe('CREDIT');
    });

    it('2. POST /api/v1/credits/topup-mock should add credits to balance and ledger', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/credits/topup-mock')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          amount: 50,
          idempotencyKey: 'idemp-topup-e2e-1',
          referenceId: 'ref-invoice-001',
          description: 'Initial Mock Topup',
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.amount).toBe(50);
      expect(response.body.data.balanceAfter).toBe(50);
    });

    it('3. POST /api/v1/credits/topup-mock with duplicate idempotencyKey should replay without double balance', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/credits/topup-mock')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          amount: 50,
          idempotencyKey: 'idemp-topup-e2e-1', // same key
          description: 'Duplicate replay attempt',
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.amount).toBe(50);
      expect(response.body.data.balanceAfter).toBe(50); // NOT 100!
    });

    it('4. GET /api/v1/credits/balance should reflect 50 available credits', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/credits/balance')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(response.body.data.totalBalance).toBe(50);
      expect(response.body.data.heldBalance).toBe(0);
      expect(response.body.data.availableBalance).toBe(50);
    });

    it('5. POST /api/v1/credits/holds should create 2-phase hold reservation', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/credits/holds')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          amount: 20,
          idempotencyKey: 'idemp-hold-e2e-1',
          taskType: 'CV_ANALYSIS',
          referenceId: 'ref-cv-001',
          ttlSeconds: 300,
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.amount).toBe(20);
      expect(response.body.data.status).toBe(ReservationStatus.ACTIVE);
      createdHoldId = response.body.data.id;
    });

    it('6. GET /api/v1/credits/balance should reflect tri-metric: total=50, held=20, available=30', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/credits/balance')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(response.body.data.totalBalance).toBe(50);
      expect(response.body.data.heldBalance).toBe(20);
      expect(response.body.data.availableBalance).toBe(30);
    });

    it('7. GET /api/v1/credits/holds should list active reservations', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/credits/holds')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.length).toBeGreaterThanOrEqual(1);
      expect(response.body.data[0].id).toBe(createdHoldId);
    });

    it('8. POST /api/v1/credits/holds/:id/commit should commit hold with actual cost (15 credits)', async () => {
      const response = await request(app.getHttpServer())
        .post(`/api/v1/credits/holds/${createdHoldId}/commit`)
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          idempotencyKey: 'idemp-commit-e2e-1',
          actualCost: 15, // Cost less than 20 reserved
          description: 'CV analysis completed with 15 tokens cost',
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.hold.status).toBe(ReservationStatus.COMMITTED);
      expect(response.body.data.ledgerEntry.amount).toBe(-15);
      expect(response.body.data.ledgerEntry.balanceAfter).toBe(35); // 50 - 15
    });

    it('9. GET /api/v1/credits/balance should verify final balance: total=35, held=0, available=35', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/credits/balance')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(response.body.data.totalBalance).toBe(35);
      expect(response.body.data.heldBalance).toBe(0);
      expect(response.body.data.availableBalance).toBe(35);
    });

    it('10. GET /api/v1/credits/ledger should return paginated mutation history', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/credits/ledger?page=1&limit=10')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.items.length).toBeGreaterThanOrEqual(2); // 1 Topup + 1 Consume
      expect(response.body.data.pagination.total).toBeGreaterThanOrEqual(2);
    });

    it('11. Hold & Release flow should release held credit without deducting balance', async () => {
      // 11a. Create hold 10
      const holdRes = await request(app.getHttpServer())
        .post('/api/v1/credits/holds')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          amount: 10,
          idempotencyKey: 'idemp-hold-to-release',
          taskType: 'JOB_ANALYSIS',
        })
        .expect(201);

      const holdId = holdRes.body.data.id;

      // Check balance: total=35, held=10, available=25
      const balRes1 = await request(app.getHttpServer())
        .get('/api/v1/credits/balance')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);
      expect(balRes1.body.data.heldBalance).toBe(10);
      expect(balRes1.body.data.availableBalance).toBe(25);

      // 11b. Release hold
      await request(app.getHttpServer())
        .post(`/api/v1/credits/holds/${holdId}/release`)
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({ reason: 'Worker timeout' })
        .expect(200);

      // Check balance: total=35, held=0, available=35
      const balRes2 = await request(app.getHttpServer())
        .get('/api/v1/credits/balance')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);
      expect(balRes2.body.data.totalBalance).toBe(35);
      expect(balRes2.body.data.heldBalance).toBe(0);
      expect(balRes2.body.data.availableBalance).toBe(35);
    });
  });
});
