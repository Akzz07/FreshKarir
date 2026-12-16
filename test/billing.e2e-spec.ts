import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import {
  InvoiceStatus,
  LedgerEntryType,
  SubscriptionStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { BillingService } from '../src/modules/billing/billing.service';

describe('BillingModule & Payment Webhook (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let billingService: BillingService;

  const candidateUser = {
    id: 'user-billing-e2e',
    email: 'billing.candidate@freshcareer.id',
    fullName: 'Billing E2E Candidate',
    role: UserRole.CANDIDATE,
    status: UserStatus.ACTIVE,
  };

  // In-memory store untuk pengujian deterministik REQ-BSW-001 & REQ-BSW-002
  const memoryPlans = new Map<string, any>();
  const memorySubscriptions = new Map<string, any>();
  const memoryInvoices = new Map<string, any>();
  const memoryWebhookEvents = new Map<string, any>();
  const memoryAccounts = new Map<string, any>();
  const memoryLedgerEntries: any[] = [];
  const memoryAuditLogs: any[] = [];

  const hydrateSubscription = (sub: any) => {
    if (!sub) return null;
    const plan = Array.from(memoryPlans.values()).find((p) => p.id === sub.planId) || null;
    return { ...sub, plan };
  };

  const mockPrisma: Record<string, any> = {
    $connect: jest.fn().mockResolvedValue(undefined),
    $disconnect: jest.fn().mockResolvedValue(undefined),
    onModuleInit: jest.fn().mockResolvedValue(undefined),
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),

    user: {
      findUnique: jest.fn(({ where: { id } }: any) => {
        if (id === candidateUser.id) return Promise.resolve(candidateUser);
        return Promise.resolve(null);
      }),
    },

    subscriptionPlan: {
      findMany: jest.fn(({ where }: any = {}) => {
        const items = Array.from(memoryPlans.values()).filter((p) =>
          where?.isActive === undefined ? true : p.isActive === where.isActive,
        );
        items.sort((a, b) => Number(a.price) - Number(b.price));
        return Promise.resolve(items.map((item) => ({ ...item })));
      }),
      findUnique: jest.fn(({ where: { code, id } }: any) => {
        for (const p of memoryPlans.values()) {
          if ((code && p.code === code) || (id && p.id === id)) {
            return Promise.resolve({ ...p });
          }
        }
        return Promise.resolve(null);
      }),
      upsert: jest.fn(({ where: { code }, create, update }: any) => {
        const existing = Array.from(memoryPlans.values()).find((p) => p.code === code);
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return Promise.resolve({ ...existing });
        }
        const plan = {
          id: `plan-${code.toLowerCase()}`,
          ...create,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        memoryPlans.set(plan.id, plan);
        return Promise.resolve({ ...plan });
      }),
    },

    subscription: {
      findFirst: jest.fn(({ where, include }: any) => {
        const matches = Array.from(memorySubscriptions.values())
          .filter(
            (s) =>
              (!where?.userId || s.userId === where.userId) &&
              (!where?.status || s.status === where.status),
          )
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

        if (matches.length === 0) return Promise.resolve(null);
        const target = matches[0];
        return Promise.resolve(include?.plan ? hydrateSubscription(target) : { ...target });
      }),
      create: jest.fn(({ data }: any) => {
        const id = `sub-${Math.random().toString(36).substring(2, 9)}`;
        const sub = {
          id,
          ...data,
          createdAt: new Date(Date.now() + memorySubscriptions.size),
          updatedAt: new Date(),
        };
        memorySubscriptions.set(id, sub);
        return Promise.resolve({ ...sub });
      }),
      update: jest.fn(({ where: { id }, data, include }: any) => {
        const sub = memorySubscriptions.get(id);
        if (!sub) return Promise.resolve(null);
        Object.assign(sub, data, { updatedAt: new Date() });
        return Promise.resolve(include?.plan ? hydrateSubscription(sub) : { ...sub });
      }),
      updateMany: jest.fn(({ where, data }: any) => {
        let count = 0;
        for (const sub of memorySubscriptions.values()) {
          const matchesUser = !where?.userId || sub.userId === where.userId;
          const matchesStatus = !where?.status || sub.status === where.status;
          const matchesNotId = !where?.id?.not || sub.id !== where.id.not;
          if (matchesUser && matchesStatus && matchesNotId) {
            Object.assign(sub, data, { updatedAt: new Date() });
            count += 1;
          }
        }
        return Promise.resolve({ count });
      }),
    },

    paymentInvoice: {
      findUnique: jest.fn(({ where: { id, invoiceNumber }, include }: any) => {
        let found: any = null;
        for (const inv of memoryInvoices.values()) {
          if ((id && inv.id === id) || (invoiceNumber && inv.invoiceNumber === invoiceNumber)) {
            found = inv;
            break;
          }
        }
        if (!found) return Promise.resolve(null);
        const result = { ...found };
        if (include?.subscription && found.subscriptionId) {
          const sub = memorySubscriptions.get(found.subscriptionId);
          result.subscription = include.subscription?.include?.plan
            ? hydrateSubscription(sub)
            : sub
              ? { ...sub }
              : null;
        }
        return Promise.resolve(result);
      }),
      findMany: jest.fn(({ where, include }: any) => {
        const list = Array.from(memoryInvoices.values())
          .filter((inv) => (!where?.userId ? true : inv.userId === where.userId))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map((inv) => {
            const copy = { ...inv };
            if (include?.subscription && inv.subscriptionId) {
              const sub = memorySubscriptions.get(inv.subscriptionId);
              copy.subscription = include.subscription?.include?.plan
                ? hydrateSubscription(sub)
                : sub
                  ? { ...sub }
                  : null;
            }
            return copy;
          });
        return Promise.resolve(list);
      }),
      create: jest.fn(({ data }: any) => {
        const id = `inv-${Math.random().toString(36).substring(2, 9)}`;
        const invoice = {
          id,
          ...data,
          createdAt: new Date(Date.now() + memoryInvoices.size),
          updatedAt: new Date(),
        };
        memoryInvoices.set(id, invoice);
        return Promise.resolve({ ...invoice });
      }),
      update: jest.fn(({ where: { id }, data }: any) => {
        const inv = memoryInvoices.get(id);
        if (!inv) return Promise.resolve(null);
        Object.assign(inv, data, { updatedAt: new Date() });
        return Promise.resolve({ ...inv });
      }),
    },

    webhookEvent: {
      findUnique: jest.fn(({ where: { eventId } }: any) => {
        const existing = memoryWebhookEvents.get(eventId);
        return Promise.resolve(existing ? { ...existing } : null);
      }),
      upsert: jest.fn(({ where: { eventId }, update, create }: any) => {
        const existing = memoryWebhookEvents.get(eventId);
        if (existing) {
          Object.assign(existing, update);
          return Promise.resolve({ ...existing });
        }
        const event = {
          id: `we-${Math.random().toString(36).substring(2, 9)}`,
          ...create,
          createdAt: new Date(),
        };
        memoryWebhookEvents.set(eventId, event);
        return Promise.resolve({ ...event });
      }),
      update: jest.fn(({ where: { eventId }, data }: any) => {
        const existing = memoryWebhookEvents.get(eventId);
        if (!existing) return Promise.resolve(null);
        Object.assign(existing, data);
        return Promise.resolve({ ...existing });
      }),
    },

    creditAccount: {
      findUnique: jest.fn(({ where: { userId, id } }: any) => {
        for (const acc of memoryAccounts.values()) {
          if ((userId && acc.userId === userId) || (id && acc.id === id)) {
            return Promise.resolve({ ...acc });
          }
        }
        return Promise.resolve(null);
      }),
      create: jest.fn(({ data }: any) => {
        const id = `acc-${Math.random().toString(36).substring(2, 9)}`;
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
        if (!acc) return Promise.resolve(null);
        Object.assign(acc, data, { updatedAt: new Date() });
        return Promise.resolve({ ...acc });
      }),
    },

    creditLedgerEntry: {
      findFirst: jest.fn(({ where }: any) => {
        const found = memoryLedgerEntries.find(
          (e) =>
            (!where?.accountId || e.accountId === where.accountId) &&
            (!where?.idempotencyKey || e.idempotencyKey === where.idempotencyKey),
        );
        return Promise.resolve(found ? { ...found } : null);
      }),
      findMany: jest.fn(({ where }: any) => {
        const list = memoryLedgerEntries
          .filter((e) => e.accountId === where.accountId)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return Promise.resolve([...list]);
      }),
      count: jest.fn(({ where }: any) => {
        const filtered = memoryLedgerEntries.filter((e) => e.accountId === where.accountId);
        return Promise.resolve(filtered.length);
      }),
      create: jest.fn(({ data }: any) => {
        const id = `ledger-${Math.random().toString(36).substring(2, 9)}`;
        const entry = {
          id,
          ...data,
          createdAt: new Date(Date.now() + memoryLedgerEntries.length),
        };
        memoryLedgerEntries.push(entry);
        return Promise.resolve({ ...entry });
      }),
    },

    auditLog: {
      create: jest.fn(({ data }: any) => {
        const entry = {
          id: `audit-${memoryAuditLogs.length + 1}`,
          ...data,
          createdAt: new Date(),
        };
        memoryAuditLogs.push(entry);
        return Promise.resolve(entry);
      }),
    },

    $queryRaw: jest.fn(async (_strings: any, ...values: any[]) => {
      const targetUserId = values[0];
      for (const acc of memoryAccounts.values()) {
        if (!targetUserId || acc.userId === targetUserId) {
          return [{ ...acc }];
        }
      }
      return [];
    }),

    $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => cb(mockPrisma)),
  };

  let bearerToken = '';

  beforeAll(async () => {
    process.env['NODE_ENV'] = 'test';
    process.env['JWT_ACCESS_SECRET'] = 'enterprise_super_secret_jwt_access_token_key_123';
    process.env['JWT_REFRESH_SECRET'] = 'enterprise_super_secret_jwt_refresh_token_key_456';
    process.env['PAYMENT_WEBHOOK_SECRET'] = 'freshcareer_e2e_webhook_secret_key';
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
    billingService = moduleFixture.get<BillingService>(BillingService);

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

    bearerToken = jwtService.sign(
      { sub: candidateUser.id, email: candidateUser.email, role: candidateUser.role },
      { secret: process.env['JWT_ACCESS_SECRET'] },
    );
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  describe('REQ-BSW Billing, Checkout & Idempotent Webhook Lifecycle', () => {
    let createdInvoiceNumber = '';
    const webhookEventId = 'evt-midtrans-e2e-001';

    it('1. GET /api/v1/billing/plans & /status should return canonical 3 plans and initial status', async () => {
      const plansRes = await request(app.getHttpServer())
        .get('/api/v1/billing/plans')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(plansRes.body.data).toHaveLength(3);
      expect(plansRes.body.data.map((p: any) => p.code)).toEqual([
        'FREE',
        'PRO_MONTHLY',
        'CAREER_PASS',
      ]);

      const statusRes = await request(app.getHttpServer())
        .get('/api/v1/billing/status')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(statusRes.body.data.activeSubscription).toBeNull();
      expect(statusRes.body.data.invoices).toEqual([]);
    });

    it('2. POST /api/v1/billing/checkout creates PENDING invoice for PRO_MONTHLY and rejects FREE', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/billing/checkout')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({ planCode: 'FREE' })
        .expect(400);

      const checkoutRes = await request(app.getHttpServer())
        .post('/api/v1/billing/checkout')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({ planCode: 'PRO_MONTHLY', paymentMethod: 'QRIS' })
        .expect(201);

      createdInvoiceNumber = checkoutRes.body.data.invoice.invoiceNumber;
      expect(createdInvoiceNumber).toMatch(/^INV-FC-/);
      expect(checkoutRes.body.data.invoice.status).toBe(InvoiceStatus.PENDING);
      expect(checkoutRes.body.data.plan.code).toBe('PRO_MONTHLY');
    });

    it('3. POST /api/v1/billing/webhook rejects missing or invalid HMAC signature with 401 (bypassing JWT)', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/billing/webhook')
        .send({
          provider: 'MIDTRANS',
          eventId: webhookEventId,
          eventType: 'invoice.paid',
          invoiceNumber: createdInvoiceNumber,
        })
        .expect(401);

      await request(app.getHttpServer())
        .post('/api/v1/billing/webhook')
        .set(
          'x-webhook-signature',
          '0000000000000000000000000000000000000000000000000000000000000000',
        )
        .send({
          provider: 'MIDTRANS',
          eventId: webhookEventId,
          eventType: 'invoice.paid',
          invoiceNumber: createdInvoiceNumber,
        })
        .expect(401);
    });

    it('4. POST /api/v1/billing/webhook with valid HMAC signature activates subscription and grants 30 credits', async () => {
      const signature = billingService.computeWebhookSignature(
        webhookEventId,
        createdInvoiceNumber,
        'invoice.paid',
      );

      const res = await request(app.getHttpServer())
        .post('/api/v1/billing/webhook')
        .set('x-webhook-signature', signature)
        .send({
          provider: 'MIDTRANS',
          eventId: webhookEventId,
          eventType: 'invoice.paid',
          invoiceNumber: createdInvoiceNumber,
          paymentMethod: 'QRIS',
        })
        .expect(200);

      expect(res.body.data).toEqual({
        received: true,
        deduplicated: false,
        creditsGranted: 30,
        subscriptionStatus: SubscriptionStatus.ACTIVE,
      });

      const balanceRes = await request(app.getHttpServer())
        .get('/api/v1/credits/balance')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(balanceRes.body.data.totalBalance).toBe(30);
      expect(balanceRes.body.data.availableBalance).toBe(30);
    });

    it('5. Replay POST /api/v1/billing/webhook with same eventId deduplicates cleanly without double credit', async () => {
      const signature = billingService.computeWebhookSignature(
        webhookEventId,
        createdInvoiceNumber,
        'invoice.paid',
      );

      const replayRes = await request(app.getHttpServer())
        .post('/api/v1/billing/webhook')
        .set('x-webhook-signature', signature)
        .send({
          provider: 'MIDTRANS',
          eventId: webhookEventId,
          eventType: 'invoice.paid',
          invoiceNumber: createdInvoiceNumber,
          paymentMethod: 'QRIS',
        })
        .expect(200);

      expect(replayRes.body.data).toEqual({
        received: true,
        deduplicated: true,
        eventId: webhookEventId,
      });

      const balanceRes = await request(app.getHttpServer())
        .get('/api/v1/credits/balance')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(balanceRes.body.data.totalBalance).toBe(30);
    });

    it('6. GET /api/v1/credits/ledger lists PLAN_ALLOWANCE entry with SUBSCRIPTION referenceType', async () => {
      const ledgerRes = await request(app.getHttpServer())
        .get('/api/v1/credits/ledger')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      const planEntry = ledgerRes.body.data.items.find(
        (item: any) => item.entryType === LedgerEntryType.PLAN_ALLOWANCE,
      );
      expect(planEntry).toBeDefined();
      expect(planEntry.amount).toBe(30);
      expect(planEntry.referenceType).toBe('SUBSCRIPTION');
      expect(planEntry.idempotencyKey).toBe(`invoice:${createdInvoiceNumber}:allowance`);
    });

    it('7. POST /api/v1/billing/cancel schedules cancelAtPeriodEnd and records audit trail', async () => {
      const cancelRes = await request(app.getHttpServer())
        .post('/api/v1/billing/cancel')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({ reason: 'Sudah diterima bekerja' })
        .expect(200);

      expect(cancelRes.body.data.cancelAtPeriodEnd).toBe(true);

      const statusRes = await request(app.getHttpServer())
        .get('/api/v1/billing/status')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(statusRes.body.data.activeSubscription.plan.code).toBe('PRO_MONTHLY');
      expect(statusRes.body.data.activeSubscription.cancelAtPeriodEnd).toBe(true);

      const cancelAudit = memoryAuditLogs.find(
        (log) => log.action === 'BILLING.SUBSCRIPTION_CANCEL_SCHEDULED',
      );
      expect(cancelAudit).toBeDefined();
    });

    it('8. POST /api/v1/billing/invoices/:id/simulate-paid upgrades to CAREER_PASS and grants 480 annual credits', async () => {
      const checkoutRes = await request(app.getHttpServer())
        .post('/api/v1/billing/checkout')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({ planCode: 'CAREER_PASS', paymentMethod: 'VA_BCA' })
        .expect(201);

      const invoiceId = checkoutRes.body.data.invoice.id;

      const simRes = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${invoiceId}/simulate-paid`)
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(simRes.body.data.creditsGranted).toBe(480);
      expect(simRes.body.data.subscriptionStatus).toBe(SubscriptionStatus.ACTIVE);

      const statusRes = await request(app.getHttpServer())
        .get('/api/v1/billing/status')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(statusRes.body.data.activeSubscription.plan.code).toBe('CAREER_PASS');
      expect(statusRes.body.data.activeSubscription.cancelAtPeriodEnd).toBe(false);

      const balanceRes = await request(app.getHttpServer())
        .get('/api/v1/credits/balance')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(balanceRes.body.data.totalBalance).toBe(510);
    });
  });
});
