import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  CreditLedgerEntry,
  CreditReservationHold,
  LedgerEntryType,
  ReservationStatus,
} from '@prisma/client';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { CreditAccountService } from './credit-account.service';

export interface CommitHoldResult {
  readonly hold: CreditReservationHold;
  readonly ledgerEntry: CreditLedgerEntry;
}

@Injectable()
export class CreditHoldService {
  private readonly logger = new Logger(CreditHoldService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accountService: CreditAccountService,
  ) {}

  /**
   * Fase 1: Membuat reservasi kredit sementara (2-Phase Commit Hold).
   * Menjamin isolasi konkurensi melalui Pessimistic Row Locking (FOR UPDATE).
   */
  async createHold(
    userId: string,
    amount: number,
    idempotencyKey: string,
    taskType: string,
    referenceId?: string,
    ttlSeconds = 300,
  ): Promise<CreditReservationHold> {
    if (amount <= 0) {
      throw new BadRequestException('Hold amount must be greater than zero');
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Kunci baris akun pengguna secara eksklusif (Pessimistic Row Lock)
      const account = await this.accountService.lockAccountByUserId(tx, userId);

      // 2. Proteksi Anti Double-Spending: Cek keunikan idempotency_key
      const existingHold = await tx.creditReservationHold.findUnique({
        where: { idempotencyKey },
      });

      if (existingHold) {
        this.logger.warn(
          `[Idempotent Replay] Hold with key [${idempotencyKey}] already exists with status [${existingHold.status}]. Returning existing hold.`,
        );
        return existingHold;
      }

      // 3. Verifikasi ketersediaan saldo efektif (availableBalance = total - reserved)
      const availableBalance = account.balance - account.reservedBalance;
      if (availableBalance < amount) {
        throw new BadRequestException(
          `Insufficient available credits: requested ${amount}, available ${availableBalance} (total ${account.balance}, held ${account.reservedBalance})`,
        );
      }

      // 4. Tingkatkan reservedBalance secara atomik
      const newReservedBalance = account.reservedBalance + amount;
      await tx.creditAccount.update({
        where: { id: account.id },
        data: {
          reservedBalance: newReservedBalance,
          version: account.version + 1,
        },
      });

      // 5. Catat entitas reservasi hold
      const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
      const hold = await tx.creditReservationHold.create({
        data: {
          accountId: account.id,
          amount,
          idempotencyKey,
          status: ReservationStatus.ACTIVE,
          taskType,
          referenceId: referenceId || null,
          expiresAt,
        },
      });

      // 6. Audit log
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          action: 'CREDIT_HOLD_CREATED',
          targetEntity: 'CreditReservationHold',
          targetId: hold.id,
          oldState: { reservedBalance: account.reservedBalance },
          newState: { reservedBalance: newReservedBalance, amount, expiresAt },
        },
      });

      return hold;
    });
  }

  /**
   * Fase 2 Sukses: Mengonfirmasi pemotongan kredit riil ke ledger.
   * Melepaskan saldo tahanan dan mengurangi total saldo akun.
   */
  async commitHold(
    holdId: string,
    idempotencyKey: string,
    actualCost?: number,
    referenceId?: string,
    description?: string,
  ): Promise<CommitHoldResult> {
    return this.prisma.$transaction(async (tx) => {
      // 1. Ambil data hold
      const hold = await tx.creditReservationHold.findUnique({
        where: { id: holdId },
      });

      if (!hold) {
        throw new NotFoundException(`Credit reservation hold not found: ${holdId}`);
      }

      // 2. Idempotent commit check
      if (
        hold.status === ReservationStatus.COMMITTED ||
        hold.status === ReservationStatus.CONSUMED
      ) {
        const existingLedger = await tx.creditLedgerEntry.findFirst({
          where: {
            accountId: hold.accountId,
            idempotencyKey,
          },
        });
        if (existingLedger) {
          return { hold, ledgerEntry: existingLedger };
        }
        throw new BadRequestException('Hold has already been committed');
      }

      if (hold.status !== ReservationStatus.ACTIVE) {
        throw new BadRequestException(
          `Cannot commit hold with status [${hold.status}]. Only ACTIVE holds can be committed.`,
        );
      }

      // 3. Kunci akun pengguna
      const account = await this.accountService.lockAccountById(tx, hold.accountId);

      // 4. Cek idempotency ledger
      const existingEntry = await tx.creditLedgerEntry.findFirst({
        where: {
          accountId: account.id,
          idempotencyKey,
        },
      });

      if (existingEntry) {
        return { hold, ledgerEntry: existingEntry };
      }

      // 5. Tentukan biaya riil
      const costToConsume =
        actualCost !== undefined && actualCost !== null ? actualCost : hold.amount;

      if (account.balance < costToConsume) {
        throw new BadRequestException(
          `Insufficient balance to commit actual cost: required ${costToConsume}, balance ${account.balance}`,
        );
      }

      // 6. Mutasi saldo riil dan lepas reservasi
      const newBalance = account.balance - costToConsume;
      const newReservedBalance = Math.max(0, account.reservedBalance - hold.amount);

      await tx.creditAccount.update({
        where: { id: account.id },
        data: {
          balance: newBalance,
          reservedBalance: newReservedBalance,
          version: account.version + 1,
        },
      });

      // 7. Catat mutasi pemotongan ke ledger (append-only)
      const ledgerEntry = await tx.creditLedgerEntry.create({
        data: {
          accountId: account.id,
          amount: -costToConsume,
          balanceAfter: newBalance,
          entryType: LedgerEntryType.CONSUME,
          idempotencyKey,
          referenceType: hold.taskType || 'AI_USAGE_CONSUME',
          referenceId: referenceId || hold.referenceId || hold.id,
          description:
            description ||
            `Credit consumption committed for hold [${hold.id}] (${hold.taskType || 'AI Task'})`,
        },
      });

      // 8. Perbarui status hold
      const updatedHold = await tx.creditReservationHold.update({
        where: { id: hold.id },
        data: {
          status: ReservationStatus.COMMITTED,
        },
      });

      // 9. Audit log SOC2
      await tx.auditLog.create({
        data: {
          actorUserId: account.userId,
          action: 'CREDIT_HOLD_COMMITTED',
          targetEntity: 'CreditReservationHold',
          targetId: hold.id,
          oldState: {
            balance: account.balance,
            reservedBalance: account.reservedBalance,
            holdStatus: hold.status,
          },
          newState: {
            balance: newBalance,
            reservedBalance: newReservedBalance,
            costToConsume,
            holdStatus: updatedHold.status,
          },
        },
      });

      return { hold: updatedHold, ledgerEntry };
    });
  }

  /**
   * Fase 2 Batal/Gagal: Mengembalikan kuota yang ditahan tanpa pemotongan saldo riil.
   */
  async releaseHold(holdId: string, reason?: string): Promise<CreditReservationHold> {
    return this.prisma.$transaction(async (tx) => {
      const hold = await tx.creditReservationHold.findUnique({
        where: { id: holdId },
      });

      if (!hold) {
        throw new NotFoundException(`Credit reservation hold not found: ${holdId}`);
      }

      if (hold.status === ReservationStatus.RELEASED) {
        return hold;
      }

      if (hold.status !== ReservationStatus.ACTIVE) {
        throw new BadRequestException(
          `Cannot release hold with status [${hold.status}]. Only ACTIVE holds can be released.`,
        );
      }

      // Kunci akun dan kembalikan kuota yang tertahan
      const account = await this.accountService.lockAccountById(tx, hold.accountId);
      const newReservedBalance = Math.max(0, account.reservedBalance - hold.amount);

      await tx.creditAccount.update({
        where: { id: account.id },
        data: {
          reservedBalance: newReservedBalance,
          version: account.version + 1,
        },
      });

      const updatedHold = await tx.creditReservationHold.update({
        where: { id: hold.id },
        data: {
          status: ReservationStatus.RELEASED,
          reason: reason || 'Hold released by request or timeout',
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: account.userId,
          action: 'CREDIT_HOLD_RELEASED',
          targetEntity: 'CreditReservationHold',
          targetId: hold.id,
          oldState: {
            reservedBalance: account.reservedBalance,
            status: hold.status,
          },
          newState: {
            reservedBalance: newReservedBalance,
            status: updatedHold.status,
            reason,
          },
        },
      });

      return updatedHold;
    });
  }

  /**
   * Mengambil daftar hold aktif milik user.
   */
  async getActiveHolds(userId: string): Promise<CreditReservationHold[]> {
    const account = await this.accountService.ensureAccount(userId);

    return this.prisma.creditReservationHold.findMany({
      where: {
        accountId: account.id,
        status: ReservationStatus.ACTIVE,
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}
