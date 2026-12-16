import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { CreditLedgerEntry, LedgerEntryType, UserRole } from '@prisma/client';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { CreditAccountService } from './credit-account.service';
import { LedgerQueryDto } from '../dto/ledger-query.dto';

@Injectable()
export class CreditLedgerService {
  private readonly logger = new Logger(CreditLedgerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accountService: CreditAccountService,
  ) {}

  /**
   * Menambah saldo kredit akun pengguna secara idempoten dan append-only.
   */
  async topup(
    userId: string,
    amount: number,
    idempotencyKey: string,
    referenceId?: string,
    description?: string,
    entryType: LedgerEntryType = LedgerEntryType.TOPUP,
    referenceType = 'TOPUP',
  ): Promise<CreditLedgerEntry> {
    if (amount <= 0) {
      throw new BadRequestException('Topup amount must be greater than zero');
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Kunci baris akun pengguna secara eksklusif (Pessimistic Row Lock)
      const account = await this.accountService.lockAccountByUserId(tx, userId);

      // 2. Proteksi Anti Double-Spending: Cek apakah idempotency_key sudah tercatat
      const existingEntry = await tx.creditLedgerEntry.findFirst({
        where: {
          accountId: account.id,
          idempotencyKey,
        },
      });

      if (existingEntry) {
        this.logger.warn(
          `[Idempotent Replay] Topup with key [${idempotencyKey}] for Account [${account.id}] already processed. Returning existing record.`,
        );
        return existingEntry;
      }

      // 3. Kalkulasi saldo baru
      const newBalance = account.balance + amount;

      // 4. Update saldo rekening (Optimistic lock version increment)
      await tx.creditAccount.update({
        where: { id: account.id },
        data: {
          balance: newBalance,
          version: account.version + 1,
        },
      });

      // 5. Catat mutasi secara append-only ke ledger
      const entry = await tx.creditLedgerEntry.create({
        data: {
          accountId: account.id,
          amount,
          balanceAfter: newBalance,
          entryType,
          idempotencyKey,
          referenceType,
          referenceId: referenceId || null,
          description: description || 'Credit balance top-up',
        },
      });

      // 6. Audit trail SOC2
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          action: 'CREDIT_TOPUP',
          targetEntity: 'CreditAccount',
          targetId: account.id,
          oldState: { balance: account.balance },
          newState: { balance: newBalance, amount, idempotencyKey, entryType },
        },
      });

      return entry;
    });
  }

  /**
   * Penyesuaian saldo oleh admin dengan audit trail ketat.
   */
  async adjust(
    userId: string,
    amount: number,
    idempotencyKey: string,
    adminUserId: string,
    reason: string,
    auditContext?: {
      actorRole?: UserRole;
      ipAddress?: string | null;
      userAgent?: string | null;
      actionName?: string;
    },
  ): Promise<CreditLedgerEntry> {
    if (amount === 0) {
      throw new BadRequestException('Adjustment amount cannot be zero');
    }

    return this.prisma.$transaction(async (tx) => {
      const account = await this.accountService.lockAccountByUserId(tx, userId);

      // Idempotency check
      const existingEntry = await tx.creditLedgerEntry.findFirst({
        where: {
          accountId: account.id,
          idempotencyKey,
        },
      });

      if (existingEntry) {
        return existingEntry;
      }

      const newBalance = account.balance + amount;

      // Invariant Check: Saldo tidak boleh negatif dan tidak boleh kurang dari saldo yang sedang ditahan
      if (newBalance < 0) {
        throw new BadRequestException(
          `Adjustment failed: Resulting balance (${newBalance}) cannot be negative`,
        );
      }
      if (newBalance < account.reservedBalance) {
        throw new BadRequestException(
          `Adjustment failed: Resulting balance (${newBalance}) cannot be less than held balance (${account.reservedBalance})`,
        );
      }

      await tx.creditAccount.update({
        where: { id: account.id },
        data: {
          balance: newBalance,
          version: account.version + 1,
        },
      });

      const entry = await tx.creditLedgerEntry.create({
        data: {
          accountId: account.id,
          amount,
          balanceAfter: newBalance,
          entryType: LedgerEntryType.ADJUSTMENT,
          idempotencyKey,
          referenceType: 'ADMIN_ADJUSTMENT',
          referenceId: adminUserId,
          description: reason,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          actorRole: auditContext?.actorRole,
          action: auditContext?.actionName || 'CREDIT_ADMIN_ADJUSTMENT',
          targetEntity: 'CreditAccount',
          targetId: account.id,
          ipAddress: auditContext?.ipAddress ?? null,
          userAgent: auditContext?.userAgent ?? null,
          oldState: { balance: account.balance },
          newState: { balance: newBalance, amount, reason },
        },
      });

      return entry;
    });
  }

  /**
   * Mengambil riwayat mutasi kredit (Layar W08: Billing / Mutasi Kredit).
   */
  async getLedgerHistory(
    userId: string,
    query: LedgerQueryDto,
  ): Promise<{
    items: CreditLedgerEntry[];
    pagination: {
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    };
  }> {
    const account = await this.accountService.ensureAccount(userId);
    const { page = 1, limit = 20, entryType } = query;
    const skip = (page - 1) * limit;

    const whereClause = {
      accountId: account.id,
      ...(entryType ? { entryType } : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.creditLedgerEntry.count({ where: whereClause }),
      this.prisma.creditLedgerEntry.findMany({
        where: whereClause,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      items,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }
}
