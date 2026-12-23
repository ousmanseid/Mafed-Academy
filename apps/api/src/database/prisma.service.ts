import { Injectable, type OnModuleDestroy, type OnModuleInit, Logger } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';

/**
 * Genuine connectivity loss: the database could not be reached or a socket was dropped. Retrying is
 * worthwhile because Prisma's pool discards broken connections and opens fresh ones on demand.
 *
 * P2024 (timed out waiting for a free pool connection) is deliberately NOT here. It means the pool is
 * saturated, not that the connection is broken: retrying only adds load at the worst moment, and tearing
 * the client down (as this service once did) aborted every in-flight query for every user and could
 * leave the engine permanently disconnected. Pool timeouts fail fast and SmisExceptionFilter maps them
 * to 503 so the client can retry.
 */
const CONNECTION_LOSS_CODES = new Set(['P1001', 'P1002', 'P1017']);

/** Backoff before retry attempt N (1-based): 250 ms, 500 ms, ... */
const RETRY_BACKOFF_MS = 250;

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

const MAX_IDLE_CONNECTION_LIFETIME_SECONDS = '3600';

/**
 * Normalizes PostgreSQL connection URLs for Neon / PgBouncer resilience:
 * - Adds `pgbouncer=true` automatically on `-pooler.` hosts so Prisma disables
 *   stateful prepared statements across transaction-pooled sockets.
 * - Caps `connect_timeout` so unreachable sockets fail quickly without stalling
 *   the entire pool, and guarantees a healthy minimum `connection_limit`.
 * - Keeps idle connections for an hour instead of Prisma's 5 minutes: opening one costs about 8 network round
 *   trips, so the first request after a quiet spell was several times slower. Prisma health-checks a connection
 *   on checkout, so one the server dropped meanwhile is replaced. A value stated in the URL is kept.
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

    if (!parsed.searchParams.has('max_idle_connection_lifetime')) {
      parsed.searchParams.set('max_idle_connection_lifetime', MAX_IDLE_CONNECTION_LIFETIME_SECONDS);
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
  /** Single in-flight engine (re)connect shared by every caller; never overlaps with another. */
  private connectPromise: Promise<void> | null = null;
  /** Prevents nested withRetry(prisma.delegate.findMany) from multiplying retry loops. */
  private readonly retryScope = new AsyncLocalStorage<boolean>();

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
      if (key.startsWith('_') || key.startsWith('$') || key === 'logger' || key === 'connectPromise') {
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

  /** True when the pool could not hand out a connection in time (saturation, not breakage). */
  public isPoolTimeoutError(err: unknown): boolean {
    return !!err && typeof err === 'object' && (err as { code?: unknown }).code === 'P2024';
  }

  /** True when the query engine itself is not running, so no query can succeed until it is (re)started. */
  public isEngineDisconnectedError(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    return /Engine is not yet connected/i.test(String((err as { message?: unknown }).message || ''));
  }

  /**
   * Errors worth retrying: genuine connection loss, or a stopped engine. Pool timeouts (P2024) are
   * excluded on purpose (see CONNECTION_LOSS_CODES).
   */
  public isTransientConnectionError(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    if (this.isPoolTimeoutError(err)) return false;
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string' && CONNECTION_LOSS_CODES.has(code)) {
      return true;
    }
    if (this.isEngineDisconnectedError(err)) return true;
    const msg = String((err as { message?: unknown }).message || '');
    return (
      msg.includes("Can't reach database server") ||
      msg.includes('Server has closed the connection') ||
      msg.includes('ECONNRESET') ||
      msg.includes('ETIMEDOUT')
    );
  }

  /**
   * Makes sure the query engine is running WITHOUT tearing down the shared client: `$connect()` is
   * idempotent on a connected engine and restarts a stopped one; queries already in flight are untouched.
   * Concurrent callers share one attempt, so reconnects never overlap or compete. A failure is logged
   * and rethrown to the caller, never swallowed.
   */
  ensureConnected(): Promise<void> {
    if (!this.connectPromise) {
      const attempt = this.$connect().then(
        () => undefined,
        (error: unknown) => {
          this.logger.error(`Prisma engine connect failed: ${(error as Error)?.message ?? String(error)}`);
          throw error;
        },
      );
      this.connectPromise = attempt;
      const clear = () => {
        if (this.connectPromise === attempt) this.connectPromise = null;
      };
      attempt.then(clear, clear);
    }
    return this.connectPromise;
  }

  async withRetry<T>(operation: () => Promise<T>, maxRetries = 2): Promise<T> {
    if (this.retryScope.getStore()) {
      return await operation();
    }
    return await this.retryScope.run(true, async () => {
      let attempt = 0;
      while (true) {
        try {
          return await operation();
        } catch (err) {
          if (attempt >= maxRetries || !this.isTransientConnectionError(err)) {
            throw err;
          }
          attempt++;
          const engineDown = this.isEngineDisconnectedError(err);
          this.logger.warn(
            `Transient PostgreSQL error (${(err as Error).message}); ${engineDown ? 'restarting query engine and ' : ''
            }retrying (attempt ${attempt}/${maxRetries})...`,
          );
          if (engineDown) {
            // A failed connect is already logged by ensureConnected(); the retry below then fails with the
            // real error, which is what the caller receives once attempts are exhausted.
            await this.ensureConnected().catch(() => undefined);
          }
          await new Promise((r) => setTimeout(r, RETRY_BACKOFF_MS * attempt));
        }
      }
    });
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

  /**
   * Ensures the engine is connected. Never disconnects first: a disconnect would abort every in-flight
   * query on the shared client. Returns false (failure already logged) when the database is unreachable.
   */
  async reconnect(): Promise<boolean> {
    try {
      await this.ensureConnected();
      return true;
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Prisma disconnected gracefully.');
  }
}
