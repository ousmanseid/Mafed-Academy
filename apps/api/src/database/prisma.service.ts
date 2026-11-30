import { Injectable, type OnModuleDestroy, type OnModuleInit, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';

const TRANSIENT_PRISMA_CODES = new Set(['P1001', 'P1002', 'P1017', 'P2024']);

/**
 * Enterprise Prisma Service
 * Manages connection pooling, Neon cold-wake recovery, lifecycle hooks, and sanitized logging.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor(config: ConfigService) {
    const isProduction = config.get<string>('NODE_ENV') === 'production';

    super({
      transactionOptions: {
        maxWait: 15000,
        timeout: 30000,
      },
      log: isProduction
        ? [{ emit: 'event', level: 'error' }, { emit: 'event', level: 'warn' }]
        : [{ emit: 'event', level: 'query' }, { emit: 'event', level: 'error' }, { emit: 'event', level: 'warn' }],
    });
  }

  public isTransientConnectionError(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string' && TRANSIENT_PRISMA_CODES.has(code)) {
      return true;
    }
    const msg = String((err as { message?: unknown }).message || '');
    return (
      msg.includes("Can't reach database server") ||
      msg.includes('Server has closed the connection') ||
      msg.includes('Connection pool timeout') ||
      msg.includes('ECONNRESET') ||
      msg.includes('ETIMEDOUT')
    );
  }

  async withRetry<T>(operation: () => Promise<T>, maxRetries = 2): Promise<T> {
    let attempt = 0;
    while (true) {
      try {
        return await operation();
      } catch (err) {
        if (attempt >= maxRetries || !this.isTransientConnectionError(err)) {
          throw err;
        }
        attempt++;
        this.logger.warn(
          `Transient PostgreSQL error (${(err as Error).message}); reconnecting (attempt ${attempt}/${maxRetries})...`,
        );
        await this.$disconnect().catch(() => {});
        await new Promise((r) => setTimeout(r, 750 * attempt));
        await this.$connect().catch(() => {});
      }
    }
  }

  async onModuleInit(): Promise<void> {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await this.$connect();
        this.logger.log('Prisma connected successfully to PostgreSQL.');
        return;
      } catch (error) {
        this.logger.error(
          `Failed to connect Prisma client to PostgreSQL (attempt ${attempt}/${maxAttempts})`,
          (error as Error).message,
        );
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 1500));
        } else if (process.env.NODE_ENV === 'production') {
          throw error;
        }
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Prisma disconnected gracefully.');
  }
}
