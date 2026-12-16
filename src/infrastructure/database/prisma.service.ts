import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient<Prisma.PrismaClientOptions, 'query' | 'info' | 'warn' | 'error'>
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);
  private readonly slowQueryThresholdMs = 200;

  constructor() {
    const isDev = process.env.NODE_ENV === 'development';

    super({
      log: isDev
        ? [
            { emit: 'event', level: 'query' },
            { emit: 'stdout', level: 'info' },
            { emit: 'stdout', level: 'warn' },
            { emit: 'stdout', level: 'error' },
          ]
        : [
            { emit: 'stdout', level: 'warn' },
            { emit: 'stdout', level: 'error' },
          ],
    });

    if (isDev) {
      this.setupSlowQueryLogging();
    }
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
      this.logger.log('Connected to PostgreSQL database via Prisma ORM');
    } catch (error) {
      this.logger.error(
        'Failed to connect to PostgreSQL database on module init',
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Disconnected from PostgreSQL database cleanly');
  }

  private setupSlowQueryLogging(): void {
    // Listen for query events and alert on slow queries exceeding threshold
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (this as any).$on('query', (e: Prisma.QueryEvent) => {
      if (e.duration >= this.slowQueryThresholdMs) {
        this.logger.warn(
          `[SLOW QUERY DETECTED] Duration: ${e.duration}ms | Target: ${e.query} | Params: ${e.params}`,
        );
      }
    });
  }
}
