import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import {
  AiExecutionStatus,
  AiTaskType,
  InvoiceStatus,
  LedgerEntryType,
  ReservationStatus,
  SubscriptionStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { AppModule } from '../src/app.module';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/infrastructure/database/prisma.service';

describe('Admin RBAC, Telemetry, Credit Adjustment & SOC2 Audit E2E', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const candidateUser = {
    id: 'user-e2e-candidate-1',
    email: 'candidate.rbac@freshcareer.id',
    fullName: 'Aulia Kandidat',
    role: UserRole.CANDIDATE,
    status: UserStatus.ACTIVE,
    deletedAt: null,
    lastLoginAt: new Date('2026-12-01T08:00:00Z'),
    createdAt: new Date('2026-11-01T00:00:00Z'),
  };

  const regularAdminUser = {
    id: 'user-e2e-admin-1',
    email: 'admin.staff.rbac@freshcareer.id',
    fullName: 'Staff Administrator',
    role: UserRole.ADMIN,
    status: UserStatus.ACTIVE,
    deletedAt: null,
    lastLoginAt: new Date('2026-12-01T08:30:00Z'),
    createdAt: new Date('2026-11-01T00:00:00Z'),
  };

  const superAdminUser = {
    id: 'user-e2e-superadmin-1',
    email: 'superadmin.rbac@freshcareer.id',
    fullName: 'Super Administrator',
    role: UserRole.SUPER_ADMIN,
    status: UserStatus.ACTIVE,
    deletedAt: null,
    lastLoginAt: new Date('2026-12-01T09:00:00Z'),
    createdAt: new Date('2026-11-01T00:00:00Z'),
  };

  const memoryUsers = new Map<string, any>([
    [candidateUser.id, { ...candidateUser }],
    [regularAdminUser.id, { ...regularAdminUser }],
    [superAdminUser.id, { ...superAdminUser }],
  ]);

  const memoryAccounts = new Map<string, any>([
    [
      'acc-cand-1',
      {
        id: 'acc-cand-1',
        userId: candidateUser.id,
        balance: 20,
        reservedBalance: 0,
        version: 1,
        createdAt: new Date('2026-11-01T00:00:00Z'),
        updatedAt: new Date('2026-11-01T00:00:00Z'),
      },
    ],
    [
      'acc-staff-admin-1',
      {
        id: 'acc-staff-admin-1',
        userId: regularAdminUser.id,
        balance: 100,
        reservedBalance: 0,
        version: 1,
        createdAt: new Date('2026-11-01T00:00:00Z'),
        updatedAt: new Date('2026-11-01T00:00:00Z'),
      },
    ],
    [
      'acc-admin-1',
      {
        id: 'acc-admin-1',
        userId: superAdminUser.id,
        balance: 999,
        reservedBalance: 0,
        version: 1,
        createdAt: new Date('2026-11-01T00:00:00Z'),
        updatedAt: new Date('2026-11-01T00:00:00Z'),
      },
    ],
  ]);

  const memoryLedgerEntries: any[] = [
    {
      id: 'led-init-cand',
      accountId: 'acc-cand-1',
      amount: 20,
      balanceAfter: 20,
      entryType: LedgerEntryType.TOPUP,
      idempotencyKey: 'init-cand-20',
      referenceType: 'SEED',
      description: 'Initial candidate credits',
      createdAt: new Date('2026-11-01T00:00:00Z'),
    },
    {
      id: 'led-init-staff-admin',
      accountId: 'acc-staff-admin-1',
      amount: 100,
      balanceAfter: 100,
      entryType: LedgerEntryType.TOPUP,
      idempotencyKey: 'init-staff-admin-100',
      referenceType: 'SEED',
      description: 'Initial staff admin credits',
      createdAt: new Date('2026-11-01T00:00:00Z'),
    },
    {
      id: 'led-init-admin',
      accountId: 'acc-admin-1',
      amount: 999,
      balanceAfter: 999,
      entryType: LedgerEntryType.TOPUP,
      idempotencyKey: 'init-admin-999',
      referenceType: 'SEED',
      description: 'Initial admin credits',
      createdAt: new Date('2026-11-01T00:00:00Z'),
    },
  ];

  const memoryAuditLogs: any[] = [
    {
      id: 'audit-billing-seed-1',
      actorUserId: candidateUser.id,
      actorRole: UserRole.CANDIDATE,
      action: 'BILLING.SUBSCRIPTION_ACTIVATED',
      targetEntity: 'PaymentInvoice',
      targetId: 'inv-e2e-1',
      ipAddress: '127.0.0.1',
      userAgent: 'Webhook',
      oldState: { invoiceStatus: InvoiceStatus.PENDING },
      newState: { invoiceStatus: InvoiceStatus.PAID },
      createdAt: new Date('2026-12-01T09:30:00Z'),
    },
  ];

  const memoryInvoices: any[] = [
    {
      id: 'inv-e2e-1',
      userId: candidateUser.id,
      subscriptionId: 'sub-e2e-1',
      invoiceNumber: 'INV-FC-E2E-001',
      amount: 49000,
      currency: 'IDR',
      status: InvoiceStatus.PAID,
      paymentMethod: 'QRIS',
      paidAt: new Date('2026-12-01T09:30:00Z'),
      expiresAt: new Date('2026-12-02T09:30:00Z'),
      createdAt: new Date('2026-12-01T09:20:00Z'),
    },
  ];

  const memorySubscriptions: any[] = [
    {
      id: 'sub-e2e-1',
      userId: candidateUser.id,
      planId: 'plan-pro-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date('2026-12-01T09:30:00Z'),
    },
  ];

  const memoryHolds: any[] = [
    {
      id: 'hold-e2e-1',
      accountId: 'acc-cand-1',
      amount: 3,
      status: ReservationStatus.ACTIVE,
      taskType: AiTaskType.JOB_ANALYSIS,
    },
  ];

  const memoryWebhooks: any[] = [];
  const memoryRefreshTokens: any[] = [
    {
      id: 'rt-cand-1',
      userId: candidateUser.id,
      isRevoked: false,
    },
  ];

  const memoryTelemetries: any[] = [
    {
      id: 'tel-e2e-1',
      userId: candidateUser.id,
      taskType: AiTaskType.CV_ANALYSIS,
      provider: 'gemini',
      modelName: 'gemini-1.5-flash',
      promptVersion: 'v1.0.0',
      inputTokens: 500,
      outputTokens: 300,
      totalTokens: 800,
      costUsd: 0.000128,
      latencyMs: 320,
      status: AiExecutionStatus.SUCCESS,
      errorCode: null,
      createdAt: new Date('2026-12-01T10:00:00Z'),
    },
  ];

  const memoryPlans = [
    {
      id: 'plan-pro-1',
      code: 'PRO_MONTHLY',
      name: 'Pro Bulanan',
      price: 99000,
      currency: 'IDR',
      monthlyCredits: 50,
      isActive: true,
    },
  ];

  const matchesAuditWhere = (log: any, where: any): boolean => {
    if (!where || Object.keys(where).length === 0) return true;

    if (Array.isArray(where.OR)) {
      const ok = where.OR.some((clause: any) => matchesAuditWhere(log, clause));
      if (!ok) return false;
    }

    if (Array.isArray(where.AND)) {
      const ok = where.AND.every((clause: any) => matchesAuditWhere(log, clause));
      if (!ok) return false;
    }

    if (where.createdAt?.gte && new Date(log.createdAt) < new Date(where.createdAt.gte)) {
      return false;
    }

    if (typeof where.action === 'string') {
      if (log.action !== where.action) return false;
    } else if (where.action && typeof where.action === 'object') {
      if (where.action.startsWith && !log.action?.startsWith(where.action.startsWith)) {
        return false;
      }
      if (
        where.action.contains &&
        !String(log.action || '')
          .toLowerCase()
          .includes(String(where.action.contains).toLowerCase())
      ) {
        return false;
      }
    }
    if (
      where.targetEntity?.contains &&
      !String(log.targetEntity || '')
        .toLowerCase()
        .includes(String(where.targetEntity.contains).toLowerCase())
    ) {
      return false;
    }
    if (
      where.targetId?.contains &&
      !String(log.targetId || '')
        .toLowerCase()
        .includes(String(where.targetId.contains).toLowerCase())
    ) {
      return false;
    }
    if (where.actor?.fullName?.contains) {
      const actor = memoryUsers.get(log.actorUserId);
      if (
        !String(actor?.fullName || '')
          .toLowerCase()
          .includes(String(where.actor.fullName.contains).toLowerCase())
      ) {
        return false;
      }
    }
    if (where.actor?.email?.contains) {
      const actor = memoryUsers.get(log.actorUserId);
      if (
        !String(actor?.email || '')
          .toLowerCase()
          .includes(String(where.actor.email.contains).toLowerCase())
      ) {
        return false;
      }
    }

    return true;
  };

  const matchesUserWhere = (u: any, where: any = {}): boolean => {
    if (where.deletedAt === null && u.deletedAt !== null) return false;
    if (where.role && u.role !== where.role) return false;
    if (where.status && u.status !== where.status) return false;
    if (Array.isArray(where.OR)) {
      const ok = where.OR.some((clause: any) => {
        if (clause.fullName?.contains) {
          return String(u.fullName || '')
            .toLowerCase()
            .includes(String(clause.fullName.contains).toLowerCase());
        }
        if (clause.email?.contains) {
          return String(u.email || '')
            .toLowerCase()
            .includes(String(clause.email.contains).toLowerCase());
        }
        return false;
      });
      if (!ok) return false;
    }
    return true;
  };

  const mockPrisma: Record<string, any> = {
    $connect: jest.fn().mockResolvedValue(undefined),
    $disconnect: jest.fn().mockResolvedValue(undefined),
    onModuleInit: jest.fn().mockResolvedValue(undefined),
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),

    user: {
      findUnique: jest.fn(({ where: { id } }: any) => {
        const user = memoryUsers.get(id);
        if (!user) return Promise.resolve(null);
        const activeSubs = memorySubscriptions
          .filter((s) => s.userId === id && s.status === SubscriptionStatus.ACTIVE)
          .map((s) => ({
            ...s,
            plan: memoryPlans.find((p) => p.id === s.planId) || memoryPlans[0],
          }));
        return Promise.resolve({ ...user, subscriptions: activeSubs });
      }),
      count: jest.fn(({ where }: any = {}) => {
        const users = Array.from(memoryUsers.values()).filter((u) => matchesUserWhere(u, where));
        return Promise.resolve(users.length);
      }),
      findMany: jest.fn(({ where, skip = 0, take = 100 }: any = {}) => {
        const users = Array.from(memoryUsers.values())
          .filter((u) => matchesUserWhere(u, where))
          .slice(skip, skip + take)
          .map((u) => {
            const creditAccount = Array.from(memoryAccounts.values()).find(
              (acc) => acc.userId === u.id,
            );
            const activeSubs = memorySubscriptions
              .filter((s) => s.userId === u.id && s.status === SubscriptionStatus.ACTIVE)
              .map((s) => ({
                ...s,
                plan: memoryPlans.find((p) => p.id === s.planId) || memoryPlans[0],
              }));
            const aiCount = memoryTelemetries.filter((t) => t.userId === u.id).length;
            return {
              ...u,
              creditAccount: creditAccount ? { ...creditAccount } : null,
              subscriptions: activeSubs,
              _count: { aiUsageTelemetries: aiCount },
            };
          });
        return Promise.resolve(users);
      }),
      update: jest.fn(({ where: { id }, data }: any) => {
        const user = memoryUsers.get(id);
        if (!user) return Promise.resolve(null);
        Object.assign(user, data);
        return Promise.resolve({ ...user });
      }),
    },

    refreshToken: {
      updateMany: jest.fn(({ where, data }: any) => {
        let count = 0;
        for (const rt of memoryRefreshTokens) {
          if (
            (!where?.userId || rt.userId === where.userId) &&
            (where?.isRevoked === undefined || rt.isRevoked === where.isRevoked)
          ) {
            Object.assign(rt, data);
            count++;
          }
        }
        return Promise.resolve({ count });
      }),
    },

    creditAccount: {
      findUnique: jest.fn(({ where: { userId, id } }: any) => {
        if (id && memoryAccounts.has(id)) {
          return Promise.resolve({ ...memoryAccounts.get(id) });
        }
        if (userId) {
          for (const acc of memoryAccounts.values()) {
            if (acc.userId === userId) return Promise.resolve({ ...acc });
          }
        }
        return Promise.resolve(null);
      }),
      findMany: jest.fn(() => {
        const accounts = Array.from(memoryAccounts.values()).map((acc) => ({
          ...acc,
          ledgerEntries: memoryLedgerEntries
            .filter((e) => e.accountId === acc.id)
            .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
        }));
        return Promise.resolve(accounts);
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
        const found = memoryLedgerEntries.find(
          (e) => e.accountId === where.accountId && e.idempotencyKey === where.idempotencyKey,
        );
        return Promise.resolve(found ? { ...found } : null);
      }),
      create: jest.fn(({ data }: any) => {
        const entry = {
          id: 'led-' + (memoryLedgerEntries.length + 1),
          ...data,
          createdAt: new Date(),
        };
        memoryLedgerEntries.push(entry);
        return Promise.resolve({ ...entry });
      }),
    },

    aiUsageTelemetry: {
      aggregate: jest.fn(() => {
        const total = memoryTelemetries.length;
        const totalTokens = memoryTelemetries.reduce((s, t) => s + (t.totalTokens || 0), 0);
        const totalCost = memoryTelemetries.reduce((s, t) => s + Number(t.costUsd || 0), 0);
        const avgLatency =
          total > 0 ? memoryTelemetries.reduce((s, t) => s + (t.latencyMs || 0), 0) / total : 0;
        return Promise.resolve({
          _count: { id: total },
          _sum: { totalTokens, costUsd: totalCost },
          _avg: { latencyMs: avgLatency },
        });
      }),
      groupBy: jest.fn(({ by }: any) => {
        const keyField = by[0];
        const grouped = new Map<string, any[]>();
        for (const t of memoryTelemetries) {
          const key = String(t[keyField]);
          const list = grouped.get(key) || [];
          list.push(t);
          grouped.set(key, list);
        }
        return Promise.resolve(
          Array.from(grouped.entries()).map(([k, list]) => ({
            [keyField]: k,
            _count: { id: list.length },
            _sum: {
              totalTokens: list.reduce((s, item) => s + item.totalTokens, 0),
              costUsd: list.reduce((s, item) => s + Number(item.costUsd), 0),
            },
            _avg: {
              latencyMs: list.reduce((s, item) => s + item.latencyMs, 0) / list.length,
            },
          })),
        );
      }),
      count: jest.fn(({ where }: any = {}) => {
        if (where?.status?.in) {
          const count = memoryTelemetries.filter((t) => where.status.in.includes(t.status)).length;
          return Promise.resolve(count);
        }
        return Promise.resolve(memoryTelemetries.length);
      }),
      findMany: jest.fn(({ skip = 0, take = 20 }: any = {}) => {
        const items = [...memoryTelemetries]
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          .slice(skip, skip + take)
          .map((t) => ({
            ...t,
            user: memoryUsers.get(t.userId) || null,
          }));
        return Promise.resolve(items);
      }),
    },

    subscriptionPlan: {
      findMany: jest.fn(() => Promise.resolve([...memoryPlans])),
      findUnique: jest.fn(({ where: { code } }: any) => {
        const found = memoryPlans.find((p) => p.code === code);
        return Promise.resolve(found ? { ...found } : null);
      }),
      upsert: jest.fn(({ where: { code }, create }: any) => {
        let found = memoryPlans.find((p) => p.code === code);
        if (!found) {
          found = { id: 'plan-' + code.toLowerCase(), ...create };
          memoryPlans.push(found as any);
        }
        return Promise.resolve({ ...found });
      }),
    },

    subscription: {
      groupBy: jest.fn(() => Promise.resolve([])),
      count: jest.fn(({ where }: any = {}) => {
        const list = where?.status
          ? memorySubscriptions.filter((s) => s.status === where.status)
          : memorySubscriptions;
        return Promise.resolve(list.length);
      }),
      updateMany: jest.fn(({ where, data }: any) => {
        let count = 0;
        for (const sub of memorySubscriptions) {
          if (
            (!where?.userId || sub.userId === where.userId) &&
            (!where?.status || sub.status === where.status)
          ) {
            Object.assign(sub, data);
            count++;
          }
        }
        return Promise.resolve({ count });
      }),
      create: jest.fn(({ data }: any) => {
        const created = {
          id: 'sub-e2e-' + (memorySubscriptions.length + 1),
          ...data,
          createdAt: new Date(),
        };
        memorySubscriptions.push(created);
        return Promise.resolve({ ...created });
      }),
    },

    paymentInvoice: {
      aggregate: jest.fn(({ where }: any = {}) => {
        const list = where?.status
          ? memoryInvoices.filter((inv) => inv.status === where.status)
          : memoryInvoices;
        return Promise.resolve({
          _sum: { amount: list.reduce((s, inv) => s + Number(inv.amount || 0), 0) },
        });
      }),
      count: jest.fn(({ where }: any = {}) => {
        let list = memoryInvoices;
        if (where?.status?.in) {
          list = list.filter((inv) => where.status.in.includes(inv.status));
        } else if (where?.status) {
          list = list.filter((inv) => inv.status === where.status);
        }
        return Promise.resolve(list.length);
      }),
      findMany: jest.fn(({ take = 20 }: any = {}) =>
        Promise.resolve(
          memoryInvoices.slice(0, take).map((inv) => ({
            ...inv,
            user: memoryUsers.get(inv.userId) || null,
            subscription: {
              plan: memoryPlans[0],
            },
          })),
        ),
      ),
    },

    creditReservationHold: {
      aggregate: jest.fn(({ where }: any = {}) => {
        const list = where?.status
          ? memoryHolds.filter((h) => h.status === where.status)
          : memoryHolds;
        return Promise.resolve({
          _count: { id: list.length },
          _sum: { amount: list.reduce((s, h) => s + Number(h.amount || 0), 0) },
        });
      }),
      count: jest.fn(({ where }: any = {}) => {
        const list = where?.status
          ? memoryHolds.filter((h) => h.status === where.status)
          : memoryHolds;
        return Promise.resolve(list.length);
      }),
    },

    webhookEvent: {
      count: jest.fn(({ where }: any = {}) => {
        let list = memoryWebhooks;
        if (where?.processingError?.not === null) {
          list = list.filter((w) => w.processingError !== null);
        }
        return Promise.resolve(list.length);
      }),
    },

    auditLog: {
      create: jest.fn(({ data }: any) => {
        const record = {
          id: 'audit-' + (memoryAuditLogs.length + 1),
          ...data,
          createdAt: new Date(),
        };
        memoryAuditLogs.push(record);
        return Promise.resolve({ ...record });
      }),
      count: jest.fn(({ where }: any = {}) => {
        const count = memoryAuditLogs.filter((log) => matchesAuditWhere(log, where)).length;
        return Promise.resolve(count);
      }),
      findMany: jest.fn(({ where, skip = 0, take = 25 }: any = {}) => {
        const items = memoryAuditLogs
          .filter((log) => matchesAuditWhere(log, where))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          .slice(skip, skip + take)
          .map((log) => ({
            ...log,
            actor: log.actorUserId ? memoryUsers.get(log.actorUserId) || null : null,
          }));
        return Promise.resolve(items);
      }),
    },

    $queryRaw: jest.fn(async (_strings: TemplateStringsArray, ...values: unknown[]) => {
      const targetKey = values[0];
      for (const acc of memoryAccounts.values()) {
        if (acc.userId === targetKey || acc.id === targetKey) {
          return [{ ...acc }];
        }
      }
      return [];
    }),

    $transaction: jest.fn(async (cb: any) => cb(mockPrisma)),
  };

  let candidateToken = '';
  let regularAdminToken = '';
  let superAdminToken = '';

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
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    app.useGlobalInterceptors(new TransformInterceptor());
    app.useGlobalFilters(new HttpExceptionFilter());

    await app.init();

    candidateToken = jwtService.sign(
      { sub: candidateUser.id, email: candidateUser.email, role: candidateUser.role },
      { secret: process.env['JWT_ACCESS_SECRET'] },
    );

    regularAdminToken = jwtService.sign(
      { sub: regularAdminUser.id, email: regularAdminUser.email, role: regularAdminUser.role },
      { secret: process.env['JWT_ACCESS_SECRET'] },
    );

    superAdminToken = jwtService.sign(
      { sub: superAdminUser.id, email: superAdminUser.email, role: superAdminUser.role },
      { secret: process.env['JWT_ACCESS_SECRET'] },
    );
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  describe('SOC2 Admin RBAC & Operational Governance Journey', () => {
    it('1. Auth Boundary (401 Unauthorized) when calling admin endpoints without JWT', async () => {
      await request(app.getHttpServer()).get('/api/v1/admin/overview').expect(401);
    });

    it('2. RBAC Boundary (403 Forbidden) for CANDIDATE on all admin endpoints', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/admin/overview')
        .set('Authorization', `Bearer ${candidateToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .get('/api/v1/admin/audit-logs')
        .set('Authorization', `Bearer ${candidateToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${candidateUser.id}/adjust-credits`)
        .set('Authorization', `Bearer ${candidateToken}`)
        .send({ amount: 50, reason: 'Unauthorized attempt' })
        .expect(403);
    });

    it('3. Admin Telemetry, Overview & Users Directory (200 OK for SUPER_ADMIN)', async () => {
      const overviewRes = await request(app.getHttpServer())
        .get('/api/v1/admin/overview')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);

      expect(overviewRes.body.success).toBe(true);
      expect(overviewRes.body.data.kpis.totalUsers).toBe(3);
      expect(overviewRes.body.data.kpis.ledgerDiscrepancy).toBe(0);

      const telemetryRes = await request(app.getHttpServer())
        .get('/api/v1/admin/telemetry?limit=10')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);

      expect(telemetryRes.body.success).toBe(true);
      expect(Array.isArray(telemetryRes.body.data.items)).toBe(true);
      expect(Array.isArray(telemetryRes.body.data.taskBreakdown)).toBe(true);
      expect(telemetryRes.body.data.pagination).toEqual(
        expect.objectContaining({ page: 1, limit: 10 }),
      );

      const usersRes = await request(app.getHttpServer())
        .get('/api/v1/admin/users')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);

      expect(usersRes.body.success).toBe(true);
      expect(usersRes.body.data.length).toBe(3);
      const candRow = usersRes.body.data.find((u: any) => u.id === candidateUser.id);
      expect(candRow.balance).toBe(20);

      const paginatedUsersRes = await request(app.getHttpServer())
        .get('/api/v1/admin/users?paginated=true&page=1&limit=10&search=Kandidat')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);

      expect(paginatedUsersRes.body.success).toBe(true);
      expect(Array.isArray(paginatedUsersRes.body.data.items)).toBe(true);
      expect(paginatedUsersRes.body.data.items.length).toBe(1);
      expect(paginatedUsersRes.body.data.pagination).toEqual({
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
      });
    });

    it('4. DTO Strict Validation (400 Bad Request) on short reason & non-whitelisted fields', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${candidateUser.id}/adjust-credits`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ amount: 10, reason: 'ok' })
        .expect(400);

      await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${candidateUser.id}/adjust-credits`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ amount: 10, reason: 'alasan valid', extraField: 'hack' })
        .expect(400);
    });

    it('5. Single Audit Entry + Atomic Credit Adjustment & Zero-Discrepancy Ledger Reconciliation', async () => {
      const ledgerBefore = memoryLedgerEntries.length;
      const auditBefore = memoryAuditLogs.length;

      const adjustRes = await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${candidateUser.id}/adjust-credits`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ amount: 15, reason: 'Kompensasi E2E timeout' })
        .expect(200);

      expect(adjustRes.body.success).toBe(true);
      expect(adjustRes.body.data.newBalance).toBe(35);

      // Tepat 1 baris baru di creditLedgerEntries (+15)
      expect(memoryLedgerEntries.length).toBe(ledgerBefore + 1);
      const latestLedger = memoryLedgerEntries[memoryLedgerEntries.length - 1];
      expect(latestLedger.amount).toBe(15);
      expect(latestLedger.balanceAfter).toBe(35);

      // Tepat 1 baris ADMIN.CREDIT_ADJUSTMENT di auditLogs (zero duplication)
      expect(memoryAuditLogs.length).toBe(auditBefore + 1);
      const latestAudit = memoryAuditLogs[memoryAuditLogs.length - 1];
      expect(latestAudit.action).toBe('ADMIN.CREDIT_ADJUSTMENT');
      expect(latestAudit.actorRole).toBe(UserRole.SUPER_ADMIN);
      expect(latestAudit.actorUserId).toBe(superAdminUser.id);

      // Rekonsiliasi Ledger harus 0 selisih
      const reconRes = await request(app.getHttpServer())
        .get('/api/v1/admin/ledger-reconciliation')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);

      expect(reconRes.body.data.discrepancyCount).toBe(0);
      expect(reconRes.body.data.totalAccountsChecked).toBe(3);
    });

    it('6. Self-Suspend Protection, Status Update, Token Revocation & SOC2 Audit Trail Query', async () => {
      // Dilarang suspend diri sendiri
      await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${superAdminUser.id}/status`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ status: UserStatus.SUSPENDED })
        .expect(400);

      // Suspend kandidat target berhasil & mencabut refresh token aktif + tercatat ke AuditLog
      const statusRes = await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${candidateUser.id}/status`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ status: UserStatus.SUSPENDED, reason: 'E2E compliance check' })
        .expect(200);

      expect(statusRes.body.data.status).toBe(UserStatus.SUSPENDED);
      expect(memoryRefreshTokens[0].isRevoked).toBe(true);

      // No-op status ke SUSPENDED lagi harus ditolak 400
      await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${candidateUser.id}/status`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ status: UserStatus.SUSPENDED, reason: 'Duplicate status test' })
        .expect(400);

      // Aktifkan kembali kandidat agar uji RolesGuard 403 berikutnya tetap valid
      const reactivateRes = await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${candidateUser.id}/status`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ status: UserStatus.ACTIVE, reason: 'Reactivate after compliance review' })
        .expect(200);

      expect(reactivateRes.body.data.status).toBe(UserStatus.ACTIVE);

      // Query SOC2 audit logs kategori ADMIN
      const logsRes = await request(app.getHttpServer())
        .get('/api/v1/admin/audit-logs?category=ADMIN&page=1&limit=20')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);

      expect(logsRes.body.success).toBe(true);
      const actions = logsRes.body.data.items.map((i: any) => i.action);
      expect(actions).toContain('ADMIN.CREDIT_ADJUSTMENT');
      expect(actions).toContain('ADMIN.USER_STATUS_CHANGE');
      expect(logsRes.body.data.kpis.ledgerDiscrepancy).toBe(0);
    });

    it('7. Hierarchy Hardening (ADMIN vs SUPER_ADMIN), Self-Credit Rejection, Billing Summary & BILLING/CREDIT Audit Filters', async () => {
      // ADMIN biasa dilarang suspend SUPER_ADMIN (403)
      await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${superAdminUser.id}/status`)
        .set('Authorization', `Bearer ${regularAdminToken}`)
        .send({ status: UserStatus.SUSPENDED, reason: 'Privilege escalation test' })
        .expect(403);

      // ADMIN biasa dilarang menyesuaikan kredit SUPER_ADMIN (403)
      await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${superAdminUser.id}/adjust-credits`)
        .set('Authorization', `Bearer ${regularAdminToken}`)
        .send({ amount: 25, reason: 'Privilege escalation credit test' })
        .expect(403);

      // Admin/Superadmin dilarang menyesuaikan kredit akunnya sendiri (400)
      await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${superAdminUser.id}/adjust-credits`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ amount: 25, reason: 'Self credit test' })
        .expect(400);

      // Billing summary: 403 untuk CANDIDATE, 200 untuk SUPER_ADMIN
      await request(app.getHttpServer())
        .get('/api/v1/admin/billing-summary')
        .set('Authorization', `Bearer ${candidateToken}`)
        .expect(403);

      const billingRes = await request(app.getHttpServer())
        .get('/api/v1/admin/billing-summary')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);

      expect(billingRes.body.success).toBe(true);
      expect(billingRes.body.data.kpis).toEqual(
        expect.objectContaining({
          paidRevenueIdr: 49000,
          paidInvoicesCount: 1,
          activeSubscriptionsCount: 1,
          activeHoldsCount: 1,
          totalCreditsHeld: 3,
          failedWebhooksCount: 0,
        }),
      );
      expect(billingRes.body.data.recentInvoices[0].invoiceNumber).toBe('INV-FC-E2E-001');

      // Audit log filters: BILLING & CREDIT dengan includeReconciliation=false
      const billingLogsRes = await request(app.getHttpServer())
        .get('/api/v1/admin/audit-logs?category=BILLING&includeReconciliation=false')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);

      expect(billingLogsRes.body.data.items.map((i: any) => i.action)).toContain(
        'BILLING.SUBSCRIPTION_ACTIVATED',
      );

      const creditLogsRes = await request(app.getHttpServer())
        .get('/api/v1/admin/audit-logs?category=CREDIT&includeReconciliation=false')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);

      expect(creditLogsRes.body.data.items.map((i: any) => i.action)).toContain(
        'ADMIN.CREDIT_ADJUSTMENT',
      );
    });

    it('8. Admin Jadikan Pro (POST /users/:id/subscription) upgrades/downgrades candidate plan with RBAC & audit trail', async () => {
      // ADMIN biasa dilarang mengubah paket SUPER_ADMIN (403)
      await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${superAdminUser.id}/subscription`)
        .set('Authorization', `Bearer ${regularAdminToken}`)
        .send({ planCode: 'PRO_MONTHLY' })
        .expect(403);

      // Kembalikan candidateUser ke FREE terlebih dahulu
      const freeRes = await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${candidateUser.id}/subscription`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ planCode: 'FREE', reason: 'Reset ke gratis untuk pengujian upgrade Pro' })
        .expect(200);

      expect(freeRes.body.data.planCode).toBe('FREE');
      expect(freeRes.body.data.creditsGranted).toBe(0);

      // Aktifkan kandidat menjadi PRO_MONTHLY + grant kredit paket
      const proRes = await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${candidateUser.id}/subscription`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          planCode: 'PRO_MONTHLY',
          grantPlanCredits: true,
          reason: 'Aktivasi akun Pro via Admin',
        })
        .expect(200);

      expect(proRes.body.data).toEqual(
        expect.objectContaining({
          success: true,
          userId: candidateUser.id,
          planCode: 'PRO_MONTHLY',
          planName: 'Pro Bulanan',
        }),
      );
      expect(proRes.body.data.creditsGranted).toBeGreaterThan(0);

      // Permintaan duplikat ke PRO_MONTHLY ditolak 400
      await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${candidateUser.id}/subscription`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ planCode: 'PRO_MONTHLY' })
        .expect(400);

      // Direktori pengguna menampilkan planCode PRO_MONTHLY & plan Pro Bulanan
      const usersAfterRes = await request(app.getHttpServer())
        .get('/api/v1/admin/users')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);

      const upgradedCand = usersAfterRes.body.data.find((u: any) => u.id === candidateUser.id);
      expect(upgradedCand.planCode).toBe('PRO_MONTHLY');
      expect(upgradedCand.plan).toBe('Pro Bulanan');
    });
  });
});
