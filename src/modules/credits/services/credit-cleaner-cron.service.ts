import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ReservationStatus } from '@prisma/client';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { CreditHoldService } from './credit-hold.service';

@Injectable()
export class CreditCleanerCronService {
  private readonly logger = new Logger(CreditCleanerCronService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly holdService: CreditHoldService,
  ) {}

  /**
   * Cronjob yang berjalan setiap menit untuk membersihkan reservasi yang kedaluwarsa.
   * Mencegah saldo pengguna tersandera jika worker crash/dead-letter.
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async handleExpiredHolds(): Promise<number> {
    const now = new Date();

    const expiredHolds = await this.prisma.creditReservationHold.findMany({
      where: {
        status: ReservationStatus.ACTIVE,
        expiresAt: {
          lt: now,
        },
      },
      take: 100, // Batch limit untuk mencegah memory spikes
    });

    if (expiredHolds.length === 0) {
      return 0;
    }

    this.logger.warn(
      `Found ${expiredHolds.length} expired credit reservation holds. Initiating automated release...`,
    );

    let releasedCount = 0;

    for (const hold of expiredHolds) {
      try {
        await this.holdService.releaseHold(
          hold.id,
          `Automated cleanup: Reservation hold expired at ${hold.expiresAt.toISOString()}`,
        );
        releasedCount++;
      } catch (error) {
        this.logger.error(
          `Failed to automatically release expired hold [${hold.id}]: ${(error as Error).message}`,
          (error as Error).stack,
        );
      }
    }

    this.logger.log(
      `Automated credit cleaner finished: Successfully released ${releasedCount}/${expiredHolds.length} expired holds.`,
    );

    return releasedCount;
  }
}
