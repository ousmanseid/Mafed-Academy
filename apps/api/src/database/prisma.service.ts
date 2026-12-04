import { Injectable, type OnModuleDestroy, type OnModuleInit, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';

const TRANSIENT_PRISMA_CODES = new Set(['P1001', 'P1002', 'P1017', 'P2024']);

/**
 * Executes async query thunks with a bounded worker pool so high-fanout
 * read endpoints never exhaust PostgreSQL / PgBouncer connection limits.
 */
export async function runWithConcurrency<
  const T extends readonly (() => Promise<unknown>)[]
>(
  tasks: T,
  concurrency = 3,
): Promise<{ [K in keyof T]: Awaited<ReturnType<T[K]>> }> {
  const results = new Array<unknown>(tasks.length);
  const workerCount = Math.max(1, Math.min(concurrency, tasks.length));
  let nextIndex = 0;

  const workers = Array.from({ length: workerCount }, async () => {
    while (nextIndex < tasks.length) {
      const idx = nextIndex++;
      const task = tasks[idx];
      if (task) {
        results[idx] = await task();
      }
    }
  });

  await Promise.all(workers);
  return results as { [K in keyof T]: Awaited<ReturnType<T[K]>> };
}

/**
 * Normalizes PostgreSQL connection URLs for Neon / PgBouncer resilience:
 * - Adds `pgbouncer=true` automatically on `-pooler.` hosts so Prisma disables
 *   stateful prepared statements across transaction-pooled sockets.
 * - Caps `connect_timeout` so unreachable sockets fail quickly without stalling
 *   the entire pool, and guarantees a healthy minimum `connection_limit`.
 */
export function buildPooledDatabaseUrl(rawUrl?: string): string | undefined {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return undefined;

  try {
    const parsed = new URL(trimmed);
    const isPoolerHost = parsed.hostname.includes('-pooler.');
    if (isPoolerHost && !parsed.searchParams.has('pgbouncer')) {
      parsed.searchParams.set('pgbouncer', 'true');
    }

    const currentLimit = Number(parsed.searchParams.get('connection_limit'));
    if (!Number.isFinite(currentLimit) || (isPoolerHost && currentLimit < 20)) {
      parsed.searchParams.set('connection_limit', isPoolerHost ? '20' : String(currentLimit || 15));
    }

    const currentConnectTimeout = Number(parsed.searchParams.get('connect_timeout'));
    if (!Number.isFinite(currentConnectTimeout) || currentConnectTimeout > 12) {
      parsed.searchParams.set('connect_timeout', '10');
    }

    const currentPoolTimeout = Number(parsed.searchParams.get('pool_timeout'));
    if (!Number.isFinite(currentPoolTimeout) || currentPoolTimeout > 25) {
      parsed.searchParams.set('pool_timeout', '20');
    }

    return parsed.toString();
  } catch {
    return trimmed;
  }
}

/**
 * Enterprise Prisma Service
 * Manages connection pooling, Neon cold-wake recovery, lifecycle hooks, and sanitized logging.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private reconnectPromise: Promise<void> | null = null;

  constructor(config: ConfigService) {
    const isProduction = config.get<string>('NODE_ENV') === 'production';
    const rawUrl = config.get<string>('DATABASE_URL');
    const resolvedUrl = buildPooledDatabaseUrl(rawUrl);
    const logQueries = config.get<string>('PRISMA_LOG_QUERIES') === 'true';

    super({
      ...(resolvedUrl ? { datasources: { db: { url: resolvedUrl } } } : {}),
      transactionOptions: {
        maxWait: 15000,
        timeout: 30000,
      },
      log:
        !isProduction && logQueries
          ? [{ emit: 'event', level: 'query' }, { emit: 'event', level: 'error' }, { emit: 'event', level: 'warn' }]
          : [{ emit: 'event', level: 'error' }, { emit: 'event', level: 'warn' }],
    });

    this.installReadRetryWrappers();
  }

  private installReadRetryWrappers(): void {
    const readMethods = [
      'findUnique',
      'findUniqueOrThrow',
      'findFirst',
      'findFirstOrThrow',
      'findMany',
      'count',
      'aggregate',
      'groupBy',
    ] as const;

    for (const key of Object.keys(this)) {
      if (key.startsWith('_') || key.startsWith('$') || key === 'logger' || key === 'reconnectPromise') {
        continue;
      }
      const delegate = (this as unknown as Record<string, any>)[key];
      if (!delegate || typeof delegate !== 'object' || !delegate.$name) {
        continue;
      }
      for (const method of readMethods) {
        const original = delegate[method];
        if (typeof original === 'function') {
          const bound = original.bind(delegate);
          delegate[method] = (...args: unknown[]) => this.withRetry(() => bound(...args), 2);
        }
      }
    }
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

  private async serializedReconnect(delayMs: number): Promise<void> {
    if (!this.reconnectPromise) {
      this.reconnectPromise = (async () => {
        try {
          await this.$disconnect().catch(() => {});
          await new Promise((r) => setTimeout(r, delayMs));
          await this.$connect().catch(() => {});
        } finally {
          this.reconnectPromise = null;
        }
      })();
    }
    await this.reconnectPromise;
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
        await this.serializedReconnect(750 * attempt);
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

  async reconnect(): Promise<boolean> {
    try {
      await this.$disconnect().catch(() => {});
      await this.$connect();
      return true;
    } catch (error) {
      this.logger.warn(`Prisma reconnect attempt failed: ${(error as Error).message}`);
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Prisma disconnected gracefully.');
  }
}
