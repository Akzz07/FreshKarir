import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InvoiceStatus, LedgerEntryType, SubscriptionStatus } from '@prisma/client';
import { Environment } from '../../config/env.validation';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { CreditLedgerService } from '../credits/services/credit-ledger.service';
import { BillingService } from './billing.service';

describe('BillingService Unit Tests', () => {
  let service: BillingService;

  const mockConfigValues: Record<string, unknown> = {
    'app.billing.webhookSecret': 'test_billing_webhook_secret_key',
    'app.env': Environment.Development,
  };

  const mockConfigService = {
    get: jest.fn((key: string, defaultValue?: unknown) =>
      key in mockConfigValues ? mockConfigValues[key] : defaultValue,
    ),
  };

  const mockCreditLedgerService = {
    topup: jest.fn(),
  };

  const mockPrisma: Record<string, any> = {
    subscriptionPlan: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    subscription: {
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    paymentInvoice: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    webhookEvent: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
    },
    auditLog: {
      create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    },
    $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => cb(mockPrisma)),
  };

  const proPlan = {
    id: 'plan-pro-1',
    code: 'PRO_MONTHLY',
    name: 'Pro Bulanan',
    price: 49000,
    currency: 'IDR',
    billingPeriodDays: 30,
    monthlyCredits: 30,
    features: {},
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const careerPassPlan = {
    id: 'plan-career-1',
    code: 'CAREER_PASS',
    name: 'Career Pass',
    price: 399000,
    currency: 'IDR',
    billingPeriodDays: 365,
    monthlyCredits: 40,
    features: {},
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const freePlan = {
    id: 'plan-free-1',
    code: 'FREE',
    name: 'Gratis',
    price: 0,
    currency: 'IDR',
    billingPeriodDays: 30,
    monthlyCredits: 10,
    features: {},
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockConfigValues['app.env'] = Environment.Development;
    mockConfigValues['app.billing.webhookSecret'] = 'test_billing_webhook_secret_key';

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BillingService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: CreditLedgerService, useValue: mockCreditLedgerService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    service = module.get<BillingService>(BillingService);
  });

  describe('getPlans()', () => {
    it('should upsert missing canonical plans and return sorted plans', async () => {
      mockPrisma.subscriptionPlan.findMany
        .mockResolvedValueOnce([proPlan])
        .mockResolvedValueOnce([careerPassPlan, freePlan, proPlan]);
      mockPrisma.subscriptionPlan.upsert.mockResolvedValue({});

      const result = await service.getPlans();

      expect(mockPrisma.subscriptionPlan.upsert).toHaveBeenCalledTimes(2);
      expect(result.map((p) => p.code)).toEqual(['FREE', 'PRO_MONTHLY', 'CAREER_PASS']);
    });
  });

  describe('checkoutPlan()', () => {
    it('should reject FREE plan with BadRequestException', async () => {
      mockPrisma.subscriptionPlan.findUnique.mockResolvedValueOnce(freePlan);

      await expect(service.checkoutPlan('user-1', { planCode: 'FREE' })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw NotFoundException if plan does not exist', async () => {
      mockPrisma.subscriptionPlan.findUnique.mockResolvedValueOnce(null);

      await expect(service.checkoutPlan('user-1', { planCode: 'PRO_MONTHLY' })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should create TRIALING subscription, PENDING invoice, and audit log', async () => {
      mockPrisma.subscriptionPlan.findUnique.mockResolvedValueOnce(proPlan);
      mockPrisma.subscription.create.mockResolvedValueOnce({
        id: 'sub-trial-1',
        userId: 'user-1',
        planId: proPlan.id,
        status: SubscriptionStatus.TRIALING,
      });
      mockPrisma.paymentInvoice.create.mockImplementationOnce(({ data }: any) =>
        Promise.resolve({ id: 'inv-1', ...data }),
      );

      const res = await service.checkoutPlan('user-1', {
        planCode: 'PRO_MONTHLY',
        paymentMethod: 'QRIS',
      });

      expect(res.invoice.status).toBe(InvoiceStatus.PENDING);
      expect(res.invoice.invoiceNumber).toMatch(/^INV-FC-/);
      expect(mockPrisma.subscription.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: 'user-1',
            planId: proPlan.id,
            status: SubscriptionStatus.TRIALING,
          }),
        }),
      );
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'BILLING.CHECKOUT_CREATED',
          }),
        }),
      );
    });
  });

  describe('handleWebhook()', () => {
    it('should reject missing or spoofed HMAC signature with UnauthorizedException', async () => {
      await expect(
        service.handleWebhook(
          {
            provider: 'MIDTRANS',
            eventId: 'evt-fake-1',
            eventType: 'invoice.paid',
            invoiceNumber: 'INV-FC-123',
          },
          'forged_hmac_signature_hex',
        ),
      ).rejects.toThrow(UnauthorizedException);

      await expect(
        service.handleWebhook(
          {
            provider: 'MIDTRANS',
            eventId: 'evt-fake-2',
            eventType: 'invoice.paid',
            invoiceNumber: 'INV-FC-123',
          },
          undefined,
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should activate subscription and inject PLAN_ALLOWANCE credits for valid invoice.paid webhook', async () => {
      const eventId = 'evt-valid-1';
      const invoiceNumber = 'INV-FC-2026-001';
      const signature = service.computeWebhookSignature(eventId, invoiceNumber, 'invoice.paid');

      mockPrisma.webhookEvent.findUnique.mockResolvedValueOnce(null);
      mockPrisma.webhookEvent.upsert.mockResolvedValueOnce({ id: 'we-1', eventId });
      mockPrisma.paymentInvoice.findUnique.mockResolvedValueOnce({
        id: 'inv-1',
        userId: 'user-1',
        invoiceNumber,
        status: InvoiceStatus.PENDING,
        paymentMethod: 'QRIS',
        subscription: {
          id: 'sub-1',
          userId: 'user-1',
          status: SubscriptionStatus.TRIALING,
          plan: proPlan,
        },
      });
      mockPrisma.paymentInvoice.update.mockResolvedValueOnce({});
      mockPrisma.subscription.updateMany.mockResolvedValueOnce({ count: 0 });
      mockPrisma.subscription.update.mockResolvedValueOnce({
        id: 'sub-1',
        status: SubscriptionStatus.ACTIVE,
      });
      mockPrisma.webhookEvent.update.mockResolvedValueOnce({});
      mockCreditLedgerService.topup.mockResolvedValueOnce({ id: 'ledger-1', amount: 30 });

      const result = await service.handleWebhook(
        {
          provider: 'MIDTRANS',
          eventId,
          eventType: 'invoice.paid',
          invoiceNumber,
          paymentMethod: 'QRIS',
        },
        signature,
      );

      expect(result).toEqual({
        received: true,
        deduplicated: false,
        creditsGranted: 30,
        subscriptionStatus: SubscriptionStatus.ACTIVE,
      });
      expect(mockPrisma.subscription.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId: 'user-1',
            status: SubscriptionStatus.ACTIVE,
          }),
          data: { status: SubscriptionStatus.EXPIRED },
        }),
      );
      expect(mockCreditLedgerService.topup).toHaveBeenCalledWith(
        'user-1',
        30,
        `invoice:${invoiceNumber}:allowance`,
        'inv-1',
        'Kuota Paket Pro Bulanan',
        LedgerEntryType.PLAN_ALLOWANCE,
        'SUBSCRIPTION',
      );
    });

    it('should grant 12x monthlyCredits for 365-day CAREER_PASS annual plan', async () => {
      const eventId = 'evt-annual-1';
      const invoiceNumber = 'INV-FC-ANNUAL-1';
      const signature = service.computeWebhookSignature(
        eventId,
        invoiceNumber,
        'payment.succeeded',
      );

      mockPrisma.webhookEvent.findUnique.mockResolvedValueOnce(null);
      mockPrisma.webhookEvent.upsert.mockResolvedValueOnce({ id: 'we-2', eventId });
      mockPrisma.paymentInvoice.findUnique.mockResolvedValueOnce({
        id: 'inv-annual-1',
        userId: 'user-1',
        invoiceNumber,
        status: InvoiceStatus.PENDING,
        paymentMethod: 'VA_BCA',
        subscription: {
          id: 'sub-annual-1',
          userId: 'user-1',
          status: SubscriptionStatus.TRIALING,
          plan: careerPassPlan,
        },
      });
      mockCreditLedgerService.topup.mockResolvedValueOnce({ id: 'ledger-annual', amount: 480 });

      const result = await service.handleWebhook(
        {
          provider: 'XENDIT',
          eventId,
          eventType: 'payment.succeeded',
          invoiceNumber,
        },
        signature,
      );

      expect(result.creditsGranted).toBe(480);
      expect(mockCreditLedgerService.topup).toHaveBeenCalledWith(
        'user-1',
        480,
        `invoice:${invoiceNumber}:allowance`,
        'inv-annual-1',
        'Kuota Paket Career Pass',
        LedgerEntryType.PLAN_ALLOWANCE,
        'SUBSCRIPTION',
      );
    });

    it('should deduplicate replayed eventId without double credit injection', async () => {
      const eventId = 'evt-replay-1';
      const invoiceNumber = 'INV-FC-2026-001';
      const signature = service.computeWebhookSignature(eventId, invoiceNumber, 'invoice.paid');

      mockPrisma.webhookEvent.findUnique.mockResolvedValueOnce({
        id: 'we-existing',
        eventId,
        isProcessed: true,
      });

      const result = await service.handleWebhook(
        {
          provider: 'MIDTRANS',
          eventId,
          eventType: 'invoice.paid',
          invoiceNumber,
        },
        signature,
      );

      expect(result).toEqual({
        received: true,
        deduplicated: true,
        eventId,
      });
      expect(mockCreditLedgerService.topup).not.toHaveBeenCalled();
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('should mark invoice FAILED without granting credits on payment.failed', async () => {
      const eventId = 'evt-fail-1';
      const invoiceNumber = 'INV-FC-FAIL-1';
      const signature = service.computeWebhookSignature(eventId, invoiceNumber, 'payment.failed');

      mockPrisma.webhookEvent.findUnique.mockResolvedValueOnce(null);
      mockPrisma.webhookEvent.upsert.mockResolvedValueOnce({ id: 'we-fail', eventId });
      mockPrisma.paymentInvoice.findUnique.mockResolvedValueOnce({
        id: 'inv-fail-1',
        userId: 'user-1',
        invoiceNumber,
        status: InvoiceStatus.PENDING,
        subscription: null,
      });

      const result = await service.handleWebhook(
        {
          provider: 'MIDTRANS',
          eventId,
          eventType: 'payment.failed',
          invoiceNumber,
        },
        signature,
      );

      expect(result).toEqual({
        received: true,
        deduplicated: false,
        invoiceStatus: InvoiceStatus.FAILED,
      });
      expect(mockCreditLedgerService.topup).not.toHaveBeenCalled();
    });
  });

  describe('simulatePaidInvoice()', () => {
    it('should forbid payment simulation when NODE_ENV is production', async () => {
      mockConfigValues['app.env'] = Environment.Production;

      await expect(service.simulatePaidInvoice('user-1', 'inv-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should compute valid HMAC signature and invoke webhook flow in non-production', async () => {
      mockPrisma.paymentInvoice.findUnique
        .mockResolvedValueOnce({
          id: 'inv-sim-1',
          userId: 'user-1',
          invoiceNumber: 'INV-FC-SIM-1',
          amount: 49000,
          status: InvoiceStatus.PENDING,
          paymentMethod: 'QRIS',
        })
        .mockResolvedValueOnce({
          id: 'inv-sim-1',
          userId: 'user-1',
          invoiceNumber: 'INV-FC-SIM-1',
          status: InvoiceStatus.PENDING,
          paymentMethod: 'QRIS',
          subscription: {
            id: 'sub-sim-1',
            userId: 'user-1',
            status: SubscriptionStatus.TRIALING,
            plan: proPlan,
          },
        });
      mockPrisma.webhookEvent.findUnique.mockResolvedValueOnce(null);
      mockPrisma.webhookEvent.upsert.mockResolvedValueOnce({ id: 'we-sim' });
      mockCreditLedgerService.topup.mockResolvedValueOnce({ id: 'ledger-sim', amount: 30 });

      const result = await service.simulatePaidInvoice('user-1', 'inv-sim-1');

      expect(result.subscriptionStatus).toBe(SubscriptionStatus.ACTIVE);
      expect(result.creditsGranted).toBe(30);
    });
  });

  describe('cancelAutoRenew()', () => {
    it('should schedule cancelAtPeriodEnd and write audit log', async () => {
      mockPrisma.subscription.findFirst.mockResolvedValueOnce({
        id: 'sub-active-1',
        userId: 'user-1',
        status: SubscriptionStatus.ACTIVE,
        cancelAtPeriodEnd: false,
        plan: proPlan,
      });
      mockPrisma.subscription.update.mockResolvedValueOnce({
        id: 'sub-active-1',
        status: SubscriptionStatus.ACTIVE,
        cancelAtPeriodEnd: true,
        plan: proPlan,
      });

      const updated = await service.cancelAutoRenew('user-1', { reason: 'Ganti kebutuhan' });

      expect(updated.cancelAtPeriodEnd).toBe(true);
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'BILLING.SUBSCRIPTION_CANCEL_SCHEDULED',
            newState: { cancelAtPeriodEnd: true, reason: 'Ganti kebutuhan' },
          }),
        }),
      );
    });
  });
});
