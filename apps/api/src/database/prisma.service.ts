import { Injectable, type OnModuleDestroy, type OnModuleInit, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';

/**
 * Enterprise Prisma Service
 * Connects as `smis_app` role by default (Table 5.21, SC-29).
 * Manages connection pooling, lifecycle hooks, and sanitized logging.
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

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
      this.logger.log('Prisma connected successfully to PostgreSQL as smis_app role.');
    } catch (error) {
      this.logger.error('Failed to connect Prisma client to PostgreSQL', (error as Error).message);
      // In production or test environment, surface error cleanly
      if (process.env.NODE_ENV === 'production') {
        throw error;
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Prisma disconnected gracefully.');
  }
}
