import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { LedgerEntryType, ReservationStatus } from '@prisma/client';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { CreditAccountService } from './services/credit-account.service';
import { CreditLedgerService } from './services/credit-ledger.service';
import { CreditHoldService } from './services/credit-hold.service';
import { CreditCleanerCronService } from './services/credit-cleaner-cron.service';

describe('Credits Services Unit Tests', () => {
  let accountService: CreditAccountService;
  let ledgerService: CreditLedgerService;
  let holdService: CreditHoldService;
  let cronService: CreditCleanerCronService;

  const mockAccount = {
    id: 'account-123',
    userId: 'user-abc',
    balance: 100,
    reservedBalance: 20,
    version: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockPrisma: Record<string, any> = {
    creditAccount: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    creditLedgerEntry: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
    },
    creditReservationHold: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    auditLog: {
      create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    },
    $queryRaw: jest.fn(),
    $transaction: jest.fn((callback: (tx: any) => any) => callback(mockPrisma)),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CreditAccountService,
        CreditLedgerService,
        CreditHoldService,
        CreditCleanerCronService,
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
      ],
    }).compile();

    accountService = module.get<CreditAccountService>(CreditAccountService);
    ledgerService = module.get<CreditLedgerService>(CreditLedgerService);
    holdService = module.get<CreditHoldService>(CreditHoldService);
    cronService = module.get<CreditCleanerCronService>(CreditCleanerCronService);
  });

  describe('CreditAccountService', () => {
    it('should return existing account if present', async () => {
      mockPrisma.creditAccount.findUnique.mockResolvedValueOnce(mockAccount);

      const result = await accountService.ensureAccount('user-abc');
      expect(result).toEqual(mockAccount);
      expect(mockPrisma.creditAccount.findUnique).toHaveBeenCalledWith({
        where: { userId: 'user-abc' },
      });
      expect(mockPrisma.creditAccount.create).not.toHaveBeenCalled();
    });

    it('should create new account if none exists', async () => {
      mockPrisma.creditAccount.findUnique.mockResolvedValueOnce(null);
      mockPrisma.creditAccount.create.mockResolvedValueOnce({
        ...mockAccount,
        balance: 0,
        reservedBalance: 0,
      });

      const result = await accountService.ensureAccount('new-user');
      expect(result.balance).toBe(0);
      expect(mockPrisma.creditAccount.create).toHaveBeenCalled();
    });

    it('should return accurate tri-metric balance summary', async () => {
      mockPrisma.creditAccount.findUnique.mockResolvedValueOnce(mockAccount);

      const summary = await accountService.getAccountSummary('user-abc');
      expect(summary.totalBalance).toBe(100);
      expect(summary.heldBalance).toBe(20);
      expect(summary.availableBalance).toBe(80); // 100 - 20
      expect(summary.currency).toBe('CREDIT');
    });
  });

  describe('CreditLedgerService', () => {
    it('should topup balance and record append-only ledger entry', async () => {
      mockPrisma.creditAccount.findUnique.mockResolvedValueOnce(mockAccount);
      mockPrisma.creditLedgerEntry.findFirst.mockResolvedValueOnce(null);
      mockPrisma.creditAccount.update.mockResolvedValueOnce({
        ...mockAccount,
        balance: 150,
      });
      mockPrisma.creditLedgerEntry.create.mockResolvedValueOnce({
        id: 'ledger-entry-1',
        accountId: mockAccount.id,
        amount: 50,
        balanceAfter: 150,
        entryType: LedgerEntryType.TOPUP,
        idempotencyKey: 'idemp-topup-1',
      });

      const entry = await ledgerService.topup(
        'user-abc',
        50,
        'idemp-topup-1',
        'ref-payment-1',
        'Top up test',
      );

      expect(entry.amount).toBe(50);
      expect(mockPrisma.creditAccount.update).toHaveBeenCalledWith({
        where: { id: mockAccount.id },
        data: {
          balance: 150,
          version: 2,
        },
      });
    });

    it('should handle idempotent replay for topup without duplicating balance', async () => {
      const existingEntry = {
        id: 'existing-ledger-entry',
        accountId: mockAccount.id,
        amount: 50,
        balanceAfter: 150,
        idempotencyKey: 'idemp-topup-duplicate',
      };
      mockPrisma.creditAccount.findUnique.mockResolvedValueOnce(mockAccount);
      mockPrisma.creditLedgerEntry.findFirst.mockResolvedValueOnce(existingEntry);

      const entry = await ledgerService.topup('user-abc', 50, 'idemp-topup-duplicate');

      expect(entry).toEqual(existingEntry);
      expect(mockPrisma.creditAccount.update).not.toHaveBeenCalled();
    });

    it('should reject admin adjustment that causes negative balance', async () => {
      mockPrisma.creditAccount.findUnique.mockResolvedValueOnce(mockAccount); // balance: 100, reserved: 20
      mockPrisma.creditLedgerEntry.findFirst.mockResolvedValueOnce(null);

      await expect(
        ledgerService.adjust('user-abc', -120, 'idemp-adj-1', 'admin-1', 'penalty'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should record PLAN_ALLOWANCE entryType and SUBSCRIPTION referenceType when provided', async () => {
      mockPrisma.creditAccount.findUnique.mockResolvedValueOnce(mockAccount);
      mockPrisma.creditLedgerEntry.findFirst.mockResolvedValueOnce(null);
      mockPrisma.creditAccount.update.mockResolvedValueOnce({
        ...mockAccount,
        balance: 130,
      });
      mockPrisma.creditLedgerEntry.create.mockImplementationOnce(({ data }: any) =>
        Promise.resolve({ id: 'ledger-plan-1', ...data }),
      );

      const entry = await ledgerService.topup(
        'user-abc',
        30,
        'invoice:INV-FC-1:allowance',
        'inv-1',
        'Kuota Paket Pro Bulanan',
        LedgerEntryType.PLAN_ALLOWANCE,
        'SUBSCRIPTION',
      );

      expect(entry.entryType).toBe(LedgerEntryType.PLAN_ALLOWANCE);
      expect(entry.referenceType).toBe('SUBSCRIPTION');
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'CREDIT_TOPUP',
            newState: expect.objectContaining({
              entryType: LedgerEntryType.PLAN_ALLOWANCE,
            }),
          }),
        }),
      );
    });
  });

  describe('CreditHoldService', () => {
    it('should create 2-phase hold if sufficient available credits exist', async () => {
      mockPrisma.creditAccount.findUnique.mockResolvedValueOnce(mockAccount); // balance: 100, reserved: 20 -> available: 80
      mockPrisma.creditReservationHold.findUnique.mockResolvedValueOnce(null);
      mockPrisma.creditAccount.update.mockResolvedValueOnce({
        ...mockAccount,
        reservedBalance: 50,
      });
      mockPrisma.creditReservationHold.create.mockResolvedValueOnce({
        id: 'hold-123',
        accountId: mockAccount.id,
        amount: 30,
        idempotencyKey: 'idemp-hold-1',
        status: ReservationStatus.ACTIVE,
      });

      const hold = await holdService.createHold('user-abc', 30, 'idemp-hold-1', 'CV_ANALYSIS');

      expect(hold.amount).toBe(30);
      expect(mockPrisma.creditAccount.update).toHaveBeenCalledWith({
        where: { id: mockAccount.id },
        data: {
          reservedBalance: 50, // 20 + 30
          version: 2,
        },
      });
    });

    it('should reject hold creation when available credits are insufficient', async () => {
      mockPrisma.creditAccount.findUnique.mockResolvedValueOnce(mockAccount); // balance: 100, reserved: 20 -> available: 80
      mockPrisma.creditReservationHold.findUnique.mockResolvedValueOnce(null);

      await expect(
        holdService.createHold('user-abc', 90, 'idemp-hold-overflow', 'CV_ANALYSIS'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should commit hold, deduct real balance, release hold reservation, and create consume ledger entry', async () => {
      const activeHold = {
        id: 'hold-123',
        accountId: mockAccount.id,
        amount: 30,
        status: ReservationStatus.ACTIVE,
        taskType: 'CV_ANALYSIS',
        referenceId: 'ref-cv-1',
      };

      mockPrisma.creditReservationHold.findUnique.mockResolvedValueOnce(activeHold);
      mockPrisma.creditAccount.findUnique.mockResolvedValueOnce({
        ...mockAccount,
        balance: 100,
        reservedBalance: 30,
      });
      mockPrisma.creditLedgerEntry.findFirst.mockResolvedValueOnce(null);
      mockPrisma.creditAccount.update.mockResolvedValueOnce({});
      mockPrisma.creditLedgerEntry.create.mockResolvedValueOnce({
        id: 'ledger-consume-1',
        amount: -30,
        balanceAfter: 70,
        entryType: LedgerEntryType.CONSUME,
      });
      mockPrisma.creditReservationHold.update.mockResolvedValueOnce({
        ...activeHold,
        status: ReservationStatus.COMMITTED,
      });

      const result = await holdService.commitHold('hold-123', 'idemp-commit-1', 30);

      expect(result.hold.status).toBe(ReservationStatus.COMMITTED);
      expect(result.ledgerEntry.amount).toBe(-30);
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            actorUserId: mockAccount.userId,
            action: 'CREDIT_HOLD_COMMITTED',
          }),
        }),
      );
      expect(mockPrisma.creditAccount.update).toHaveBeenCalledWith({
        where: { id: mockAccount.id },
        data: {
          balance: 70, // 100 - 30
          reservedBalance: 0, // 30 - 30
          version: 2,
        },
      });
    });

    it('should release hold and restore heldBalance without ledger consumption', async () => {
      const activeHold = {
        id: 'hold-456',
        accountId: mockAccount.id,
        amount: 20,
        status: ReservationStatus.ACTIVE,
      };

      mockPrisma.creditReservationHold.findUnique.mockResolvedValueOnce(activeHold);
      mockPrisma.creditAccount.findUnique.mockResolvedValueOnce({
        ...mockAccount,
        balance: 100,
        reservedBalance: 20,
      });
      mockPrisma.creditAccount.update.mockResolvedValueOnce({});
      mockPrisma.creditReservationHold.update.mockResolvedValueOnce({
        ...activeHold,
        status: ReservationStatus.RELEASED,
      });

      const released = await holdService.releaseHold('hold-456', 'Task cancelled');

      expect(released.status).toBe(ReservationStatus.RELEASED);
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            actorUserId: mockAccount.userId,
            action: 'CREDIT_HOLD_RELEASED',
          }),
        }),
      );
      expect(mockPrisma.creditAccount.update).toHaveBeenCalledWith({
        where: { id: mockAccount.id },
        data: {
          reservedBalance: 0, // 20 - 20
          version: 2,
        },
      });
      expect(mockPrisma.creditLedgerEntry.create).not.toHaveBeenCalled();
    });
  });

  describe('CreditCleanerCronService', () => {
    it('should release all expired active holds automatically', async () => {
      const expiredHold = {
        id: 'hold-expired-1',
        accountId: mockAccount.id,
        amount: 15,
        status: ReservationStatus.ACTIVE,
        expiresAt: new Date(Date.now() - 10000), // expired 10s ago
      };

      mockPrisma.creditReservationHold.findMany.mockResolvedValueOnce([expiredHold]);
      // Mock releaseHold internal calls
      mockPrisma.creditReservationHold.findUnique.mockResolvedValueOnce(expiredHold);
      mockPrisma.creditAccount.findUnique.mockResolvedValueOnce({
        ...mockAccount,
        reservedBalance: 15,
      });
      mockPrisma.creditAccount.update.mockResolvedValueOnce({});
      mockPrisma.creditReservationHold.update.mockResolvedValueOnce({
        ...expiredHold,
        status: ReservationStatus.RELEASED,
      });

      const count = await cronService.handleExpiredHolds();
      expect(count).toBe(1);
    });
  });
});
