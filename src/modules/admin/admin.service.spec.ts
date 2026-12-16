import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  InvoiceStatus,
  LedgerEntryType,
  ReservationStatus,
  SubscriptionStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { AdminService } from './admin.service';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { CreditLedgerService } from '../credits/services/credit-ledger.service';

describe('AdminService', () => {
  let service: AdminService;

  const mockPrismaService = {
    $transaction: jest.fn(),
    creditAccount: {
      findMany: jest.fn(),
    },
    user: {
      count: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    aiUsageTelemetry: {
      aggregate: jest.fn(),
      groupBy: jest.fn(),
      count: jest.fn(),
      findMany: jest.fn(),
    },
    subscriptionPlan: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    subscription: {
      groupBy: jest.fn(),
      count: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
    paymentInvoice: {
      aggregate: jest.fn(),
      count: jest.fn(),
      findMany: jest.fn(),
    },
    creditReservationHold: {
      aggregate: jest.fn(),
    },
    webhookEvent: {
      count: jest.fn(),
    },
    auditLog: {
      count: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
    },
  };

  const mockCreditLedgerService = {
    adjust: jest.fn(),
    topup: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: CreditLedgerService, useValue: mockCreditLedgerService },
      ],
    }).compile();

    service = module.get<AdminService>(AdminService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('reconcileLedgers()', () => {
    it('should return discrepancyCount 0 when balances and ledger chains are mathematically consistent', async () => {
      mockPrismaService.creditAccount.findMany.mockResolvedValue([
        {
          id: 'acc-1',
          userId: 'user-1',
          balance: 45,
          reservedBalance: 5,
          ledgerEntries: [
            { id: 'e-1', amount: 50, balanceAfter: 50, createdAt: new Date('2026-11-01') },
            { id: 'e-2', amount: -5, balanceAfter: 45, createdAt: new Date('2026-11-02') },
          ],
        },
      ]);

      const result = await service.reconcileLedgers();

      expect(result.totalAccountsChecked).toBe(1);
      expect(result.discrepancyCount).toBe(0);
      expect(result.anomalies).toHaveLength(0);
    });

    it('should detect discrepancy when account.balance does not match latest balanceAfter', async () => {
      mockPrismaService.creditAccount.findMany.mockResolvedValue([
        {
          id: 'acc-bad-1',
          userId: 'user-2',
          balance: 100,
          reservedBalance: 0,
          ledgerEntries: [
            { id: 'e-1', amount: 50, balanceAfter: 50, createdAt: new Date('2026-11-01') },
          ],
        },
      ]);

      const result = await service.reconcileLedgers();

      expect(result.discrepancyCount).toBe(1);
      expect(result.anomalies[0]?.accountId).toBe('acc-bad-1');
      expect(result.anomalies[0]?.expectedBalanceFromLatestLedger).toBe(50);
    });

    it('should detect invariant violation when reservedBalance exceeds balance', async () => {
      mockPrismaService.creditAccount.findMany.mockResolvedValue([
        {
          id: 'acc-bad-2',
          userId: 'user-3',
          balance: 10,
          reservedBalance: 15,
          ledgerEntries: [],
        },
      ]);

      const result = await service.reconcileLedgers();

      expect(result.discrepancyCount).toBe(1);
      expect(result.anomalies[0]?.issue).toContain('Invariant saldo dilanggar');
    });

    it('should detect broken sequential ledger chain math', async () => {
      mockPrismaService.creditAccount.findMany.mockResolvedValue([
        {
          id: 'acc-bad-3',
          userId: 'user-4',
          balance: 40,
          reservedBalance: 0,
          ledgerEntries: [
            { id: 'e-1', amount: 50, balanceAfter: 50, createdAt: new Date('2026-11-01') },
            { id: 'e-2', amount: -5, balanceAfter: 40, createdAt: new Date('2026-11-02') },
          ],
        },
      ]);

      const result = await service.reconcileLedgers();

      expect(result.discrepancyCount).toBe(1);
      expect(result.anomalies[0]?.issue).toContain('Putus rantai ledger');
    });
  });

  describe('adjustCredits()', () => {
    it('should forbid an admin from adjusting their own credits', async () => {
      await expect(
        service.adjustCredits('admin-1', 'admin-1', {
          amount: 10,
          reason: 'Self credit adjustment test',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if target user does not exist', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(null);

      await expect(
        service.adjustCredits('admin-1', 'missing-user', {
          amount: 10,
          reason: 'Kompensasi uji coba',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should forbid ADMIN from adjusting SUPER_ADMIN credits', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        id: 'superadmin-1',
        fullName: 'Super Administrator',
        role: UserRole.SUPER_ADMIN,
      });

      await expect(
        service.adjustCredits(
          'admin-staff-1',
          'superadmin-1',
          { amount: 10, reason: 'Unauthorized staff adjustment' },
          '127.0.0.1',
          'TestAgent',
          UserRole.ADMIN,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should delegate credit adjustment to CreditLedgerService and log ADMIN.CREDIT_ADJUSTMENT', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        id: 'user-1',
        fullName: 'Aulia Rahma',
        role: UserRole.CANDIDATE,
      });
      mockCreditLedgerService.adjust.mockResolvedValue({
        id: 'ledger-entry-1',
        accountId: 'acc-1',
        amount: 10,
        balanceAfter: 58,
      });
      mockPrismaService.auditLog.create.mockResolvedValue({ id: 'aud-1' });

      const res = await service.adjustCredits(
        'admin-1',
        'user-1',
        { amount: 10, reason: 'Kompensasi error AI', idempotencyKey: 'adj-key-1' },
        '203.0.113.5',
        'Mozilla/5.0 Test',
        UserRole.SUPER_ADMIN,
      );

      expect(res.success).toBe(true);
      expect(res.newBalance).toBe(58);
      expect(mockCreditLedgerService.adjust).toHaveBeenCalledWith(
        'user-1',
        10,
        'adj-key-1',
        'admin-1',
        'Kompensasi error AI',
        {
          actorRole: UserRole.SUPER_ADMIN,
          ipAddress: '203.0.113.5',
          userAgent: 'Mozilla/5.0 Test',
          actionName: 'ADMIN.CREDIT_ADJUSTMENT',
        },
      );
      expect(mockPrismaService.auditLog.create).not.toHaveBeenCalled();
    });
  });

  describe('updateUserStatus()', () => {
    it('should forbid an admin from modifying their own status', async () => {
      await expect(
        service.updateUserStatus('admin-1', 'admin-1', { status: UserStatus.SUSPENDED }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should forbid ADMIN from modifying status of SUPER_ADMIN or fellow ADMIN', async () => {
      mockPrismaService.user.findUnique.mockResolvedValueOnce({
        id: 'superadmin-1',
        status: UserStatus.ACTIVE,
        role: UserRole.SUPER_ADMIN,
        email: 'superadmin@freshcareer.id',
      });

      await expect(
        service.updateUserStatus(
          'admin-staff-1',
          'superadmin-1',
          { status: UserStatus.SUSPENDED },
          '127.0.0.1',
          'TestAgent',
          UserRole.ADMIN,
        ),
      ).rejects.toThrow(ForbiddenException);

      mockPrismaService.user.findUnique.mockResolvedValueOnce({
        id: 'admin-staff-2',
        status: UserStatus.ACTIVE,
        role: UserRole.ADMIN,
        email: 'admin2@freshcareer.id',
      });

      await expect(
        service.updateUserStatus(
          'admin-staff-1',
          'admin-staff-2',
          { status: UserStatus.SUSPENDED },
          '127.0.0.1',
          'TestAgent',
          UserRole.ADMIN,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should forbid no-op status update to the same status', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        id: 'user-2',
        status: UserStatus.ACTIVE,
        role: UserRole.CANDIDATE,
        email: 'user2@mail.com',
      });

      await expect(
        service.updateUserStatus('admin-1', 'user-2', { status: UserStatus.ACTIVE }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should update target user status, revoke refresh tokens on suspend, and write ADMIN.USER_STATUS_CHANGE audit log', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        id: 'user-2',
        status: UserStatus.ACTIVE,
        role: UserRole.CANDIDATE,
        email: 'user2@mail.com',
      });

      const txUserUpdate = jest.fn().mockResolvedValue({
        id: 'user-2',
        status: UserStatus.SUSPENDED,
      });
      const txRefreshTokenUpdateMany = jest.fn().mockResolvedValue({ count: 2 });
      const txAuditCreate = jest.fn().mockResolvedValue({ id: 'aud-status-1' });

      mockPrismaService.$transaction.mockImplementation(async (callback) =>
        callback({
          user: { update: txUserUpdate },
          refreshToken: { updateMany: txRefreshTokenUpdateMany },
          auditLog: { create: txAuditCreate },
        }),
      );

      const updated = await service.updateUserStatus(
        'admin-1',
        'user-2',
        { status: UserStatus.SUSPENDED, reason: 'Pelanggaran ToS' },
        '198.51.100.8',
        'AdminBrowser/1.0',
      );

      expect(updated.status).toBe(UserStatus.SUSPENDED);
      expect(txRefreshTokenUpdateMany).toHaveBeenCalledWith({
        where: { userId: 'user-2', isRevoked: false },
        data: { isRevoked: true },
      });
      expect(txAuditCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            actorUserId: 'admin-1',
            action: 'ADMIN.USER_STATUS_CHANGE',
            targetId: 'user-2',
            ipAddress: '198.51.100.8',
            oldState: { status: UserStatus.ACTIVE },
            newState: { status: UserStatus.SUSPENDED, reason: 'Pelanggaran ToS' },
          }),
        }),
      );
    });
  });

  describe('getUsers()', () => {
    const sampleUserRow = {
      id: 'user-1',
      fullName: 'Aulia Rahma',
      email: 'aulia@mail.com',
      role: UserRole.CANDIDATE,
      status: UserStatus.ACTIVE,
      lastLoginAt: new Date('2026-12-01T10:00:00Z'),
      createdAt: new Date('2026-11-01T00:00:00Z'),
      creditAccount: { balance: 25, reservedBalance: 5 },
      subscriptions: [{ plan: { name: 'Pro Bulanan' } }],
      _count: { aiUsageTelemetries: 3 },
    };

    it('should return AdminUser array by default for backward compatibility', async () => {
      mockPrismaService.user.findMany.mockResolvedValue([sampleUserRow]);

      const result = await service.getUsers();

      expect(Array.isArray(result)).toBe(true);
      expect((result as any)[0]).toEqual(
        expect.objectContaining({
          id: 'user-1',
          balance: 20,
          totalBalance: 25,
          heldBalance: 5,
          plan: 'Pro Bulanan',
        }),
      );
    });

    it('should return paginated items with search and status filters when paginated=true', async () => {
      mockPrismaService.user.count.mockResolvedValue(1);
      mockPrismaService.user.findMany.mockResolvedValue([sampleUserRow]);

      const result = (await service.getUsers({
        paginated: true,
        page: 1,
        limit: 10,
        search: 'Aulia',
        status: UserStatus.ACTIVE,
      })) as any;

      expect(mockPrismaService.user.count).toHaveBeenCalledWith({
        where: expect.objectContaining({
          deletedAt: null,
          status: UserStatus.ACTIVE,
          OR: [
            { fullName: { contains: 'Aulia', mode: 'insensitive' } },
            { email: { contains: 'Aulia', mode: 'insensitive' } },
          ],
        }),
      });
      expect(result.items).toHaveLength(1);
      expect(result.pagination).toEqual({
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
      });
    });
  });

  describe('getAuditLogs()', () => {
    it('should filter by category and return real aggregated KPIs and log items', async () => {
      mockPrismaService.auditLog.count
        .mockResolvedValueOnce(1) // filtered count
        .mockResolvedValueOnce(4) // adminAdjustmentsLast30Days
        .mockResolvedValueOnce(2); // tokenReuseBlockedCount

      mockPrismaService.auditLog.findMany.mockResolvedValue([
        {
          id: 'aud-log-1',
          createdAt: new Date('2026-12-01T10:00:00Z'),
          actorRole: UserRole.ADMIN,
          action: 'ADMIN.CREDIT_ADJUSTMENT',
          targetEntity: 'credit_accounts',
          targetId: 'acc-1',
          ipAddress: '127.0.0.1',
          userAgent: 'TestAgent',
          oldState: { balance: 10 },
          newState: { balance: 15, amount: 5 },
          actor: {
            id: 'admin-1',
            fullName: 'Super Administrator',
            email: 'admin@freshcareer.id',
            role: UserRole.SUPER_ADMIN,
          },
        },
      ]);

      mockPrismaService.creditAccount.findMany.mockResolvedValue([
        {
          id: 'acc-1',
          userId: 'user-1',
          balance: 15,
          reservedBalance: 0,
          ledgerEntries: [{ id: 'e-1', amount: 15, balanceAfter: 15, createdAt: new Date() }],
        },
      ]);

      const result = await service.getAuditLogs({ category: 'ADMIN', page: 1, limit: 25 });

      expect(mockPrismaService.auditLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            OR: [{ action: { startsWith: 'ADMIN' } }, { action: 'CREDIT_ADMIN_ADJUSTMENT' }],
          },
        }),
      );
      expect(result.kpis.ledgerDiscrepancy).toBe(0);
      expect(result.kpis.adminAdjustmentsLast30Days).toBe(4);
      expect(result.kpis.tokenReuseBlockedCount).toBe(2);
      expect(result.items).toHaveLength(1);
      expect(result.items[0]?.action).toBe('ADMIN.CREDIT_ADJUSTMENT');
    });

    it('should support BILLING, CREDIT (including ADMIN.CREDIT_ADJUSTMENT) filters and skip reconciliation when includeReconciliation=false', async () => {
      mockPrismaService.auditLog.count.mockResolvedValue(0);
      mockPrismaService.auditLog.findMany.mockResolvedValue([]);

      await service.getAuditLogs({
        category: 'BILLING',
        includeReconciliation: false,
      });

      expect(mockPrismaService.auditLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { action: { startsWith: 'BILLING' } },
        }),
      );
      expect(mockPrismaService.creditAccount.findMany).not.toHaveBeenCalled();

      await service.getAuditLogs({
        category: 'CREDIT',
        includeReconciliation: false,
      });

      expect(mockPrismaService.auditLog.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: {
            OR: [{ action: { startsWith: 'CREDIT' } }, { action: 'ADMIN.CREDIT_ADJUSTMENT' }],
          },
        }),
      );
    });
  });

  describe('getBillingSummary()', () => {
    it('should aggregate platform revenue, active holds, webhook failures, and recent invoices', async () => {
      mockPrismaService.paymentInvoice.aggregate.mockResolvedValue({ _sum: { amount: 497000 } });
      mockPrismaService.paymentInvoice.count
        .mockResolvedValueOnce(3)
        .mockResolvedValueOnce(1)
        .mockResolvedValueOnce(2);
      mockPrismaService.subscription.count.mockResolvedValue(2);
      mockPrismaService.creditReservationHold.aggregate.mockResolvedValue({
        _count: { id: 2 },
        _sum: { amount: 5 },
      });
      mockPrismaService.webhookEvent.count.mockResolvedValue(1);
      mockPrismaService.paymentInvoice.findMany.mockResolvedValue([
        {
          id: 'inv-1',
          invoiceNumber: 'INV-FC-2026-001',
          amount: 49000,
          currency: 'IDR',
          status: InvoiceStatus.PAID,
          paymentMethod: 'QRIS',
          paidAt: new Date('2026-12-01T10:00:00Z'),
          expiresAt: new Date('2026-12-02T10:00:00Z'),
          createdAt: new Date('2026-12-01T09:50:00Z'),
          user: { fullName: 'Aulia Rahma', email: 'aulia@mail.com' },
          subscription: { plan: { name: 'Pro Bulanan', code: 'PRO_MONTHLY' } },
        },
      ]);

      const summary = await service.getBillingSummary();

      expect(summary.kpis).toEqual({
        paidRevenueIdr: 497000,
        paidInvoicesCount: 3,
        pendingInvoicesCount: 1,
        failedOrExpiredInvoicesCount: 2,
        activeSubscriptionsCount: 2,
        activeHoldsCount: 2,
        totalCreditsHeld: 5,
        failedWebhooksCount: 1,
      });
      expect(summary.recentInvoices).toHaveLength(1);
      expect(summary.recentInvoices[0]).toEqual(
        expect.objectContaining({
          invoiceNumber: 'INV-FC-2026-001',
          userName: 'Aulia Rahma',
          planName: 'Pro Bulanan',
          amount: 49000,
          status: InvoiceStatus.PAID,
        }),
      );
      expect(mockPrismaService.creditReservationHold.aggregate).toHaveBeenCalledWith({
        where: { status: ReservationStatus.ACTIVE },
        _count: { id: true },
        _sum: { amount: true },
      });
      expect(mockPrismaService.subscription.count).toHaveBeenCalledWith({
        where: { status: SubscriptionStatus.ACTIVE },
      });
    });
  });

  describe('updateUserSubscription()', () => {
    it('should forbid ADMIN from modifying subscription of staff account', async () => {
      mockPrismaService.user.findUnique.mockResolvedValueOnce({
        id: 'admin-2',
        email: 'admin2@freshcareer.id',
        fullName: 'Other Admin',
        role: UserRole.ADMIN,
        subscriptions: [],
      });

      await expect(
        service.updateUserSubscription(
          'admin-1',
          'admin-2',
          { planCode: 'PRO_MONTHLY' },
          '127.0.0.1',
          'TestAgent',
          UserRole.ADMIN,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should upgrade a FREE candidate to PRO_MONTHLY, grant 30 credits, and write ADMIN.USER_PLAN_CHANGE audit log', async () => {
      mockPrismaService.user.findUnique.mockResolvedValueOnce({
        id: 'cand-1',
        email: 'aulia@mail.com',
        fullName: 'Aulia Rahma',
        role: UserRole.CANDIDATE,
        subscriptions: [],
      });

      mockPrismaService.subscriptionPlan.findUnique.mockResolvedValueOnce({
        id: 'plan-pro-1',
        code: 'PRO_MONTHLY',
        name: 'Pro Bulanan',
        billingPeriodDays: 30,
        monthlyCredits: 30,
      });

      const txSubUpdateMany = jest.fn().mockResolvedValue({ count: 0 });
      const txSubCreate = jest.fn().mockResolvedValue({ id: 'sub-new-1' });
      const txAuditCreate = jest.fn().mockResolvedValue({ id: 'aud-plan-1' });

      mockPrismaService.$transaction.mockImplementationOnce(async (cb) =>
        cb({
          subscription: { updateMany: txSubUpdateMany, create: txSubCreate },
          auditLog: { create: txAuditCreate },
        }),
      );
      mockCreditLedgerService.topup.mockResolvedValueOnce({ id: 'led-plan-1', balanceAfter: 40 });

      const res = await service.updateUserSubscription(
        'superadmin-1',
        'cand-1',
        { planCode: 'PRO_MONTHLY', grantPlanCredits: true, reason: 'Promo Aktivasi Pro' },
        '127.0.0.1',
        'AdminUI',
        UserRole.SUPER_ADMIN,
      );

      expect(res).toEqual({
        success: true,
        userId: 'cand-1',
        planCode: 'PRO_MONTHLY',
        planName: 'Pro Bulanan',
        creditsGranted: 30,
      });
      expect(txSubCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: 'cand-1',
            planId: 'plan-pro-1',
            status: SubscriptionStatus.ACTIVE,
          }),
        }),
      );
      expect(txAuditCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            actorUserId: 'superadmin-1',
            action: 'ADMIN.USER_PLAN_CHANGE',
            oldState: { planCode: 'FREE' },
            newState: expect.objectContaining({
              planCode: 'PRO_MONTHLY',
              grantPlanCredits: true,
            }),
          }),
        }),
      );
      expect(mockCreditLedgerService.topup).toHaveBeenCalledWith(
        'cand-1',
        30,
        expect.stringContaining('admin-plan-cand-1-'),
        'sub-new-1',
        'Aktivasi Paket Pro Bulanan oleh Admin',
        LedgerEntryType.PLAN_ALLOWANCE,
        'SUBSCRIPTION',
      );
    });
  });
});
