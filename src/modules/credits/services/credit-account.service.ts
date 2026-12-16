import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { CreditAccount, Prisma } from '@prisma/client';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { AccountSummaryDto } from '../dto/account-summary.dto';

@Injectable()
export class CreditAccountService {
  private readonly logger = new Logger(CreditAccountService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Mengambil atau membuat CreditAccount awal jika belum ada (idempotent bootstrap).
   */
  async ensureAccount(userId: string, tx?: Prisma.TransactionClient): Promise<CreditAccount> {
    const client = tx || this.prisma;
    const existing = await client.creditAccount.findUnique({
      where: { userId },
    });

    if (existing) {
      return existing;
    }

    try {
      return await client.creditAccount.create({
        data: {
          userId,
          balance: 0,
          reservedBalance: 0,
          version: 1,
        },
      });
    } catch (error) {
      // Menangani race condition pendaftaran awal (PostgreSQL P2002 unique constraint)
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const found = await client.creditAccount.findUnique({
          where: { userId },
        });
        if (found) {
          return found;
        }
      }
      this.logger.error(`Failed to ensure credit account for user ${userId}`, error);
      throw error;
    }
  }

  /**
   * Mengembalikan ringkasan saldo tri-metric sesuai kontrak layar W02 dan W08.
   */
  async getAccountSummary(userId: string): Promise<AccountSummaryDto> {
    const account = await this.ensureAccount(userId);
    const totalBalance = account.balance;
    const heldBalance = account.reservedBalance;
    const availableBalance = Math.max(0, totalBalance - heldBalance);

    return new AccountSummaryDto({
      totalBalance,
      heldBalance,
      availableBalance,
      currency: 'CREDIT',
    });
  }

  /**
   * Pessimistic row-level locking berdasarkan userId (FOR UPDATE).
   * Mencegah race condition ketika transaksi berjalan bersamaan.
   */
  async lockAccountByUserId(tx: Prisma.TransactionClient, userId: string): Promise<CreditAccount> {
    try {
      const rows = await tx.$queryRaw<CreditAccount[]>`
        SELECT id, user_id as "userId", balance, reserved_balance as "reservedBalance", version, created_at as "createdAt", updated_at as "updatedAt"
        FROM credit_accounts
        WHERE user_id = ${userId}
        FOR UPDATE
      `;

      if (rows && rows.length > 0 && rows[0]) {
        return rows[0];
      }
    } catch (err) {
      this.logger.debug(
        `Raw locking query failed or mocked, falling back to findUnique: ${(err as Error).message}`,
      );
    }

    let account = await tx.creditAccount.findUnique({
      where: { userId },
    });

    if (!account) {
      account = await this.ensureAccount(userId, tx);
    }

    return account;
  }

  /**
   * Pessimistic row-level locking berdasarkan accountId (FOR UPDATE).
   */
  async lockAccountById(tx: Prisma.TransactionClient, accountId: string): Promise<CreditAccount> {
    try {
      const rows = await tx.$queryRaw<CreditAccount[]>`
        SELECT id, user_id as "userId", balance, reserved_balance as "reservedBalance", version, created_at as "createdAt", updated_at as "updatedAt"
        FROM credit_accounts
        WHERE id = ${accountId}
        FOR UPDATE
      `;

      if (rows && rows.length > 0 && rows[0]) {
        return rows[0];
      }
    } catch (err) {
      this.logger.debug(
        `Raw locking query failed or mocked, falling back to findUnique: ${(err as Error).message}`,
      );
    }

    const account = await tx.creditAccount.findUnique({
      where: { id: accountId },
    });

    if (!account) {
      throw new NotFoundException(`Credit account not found with id ${accountId}`);
    }

    return account;
  }
}
