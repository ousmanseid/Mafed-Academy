import type { Logger } from '@nestjs/common';
import { type PerformanceMetrics, requestPerfContext } from './performance-metrics.service.js';

export const INSTRUMENTED_MODEL_OPERATIONS = [
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'upsert',
  'delete',
  'deleteMany',
] as const;

const CLIENT_OPERATIONS = ['$transaction', '$queryRaw', '$queryRawUnsafe', '$executeRaw', '$executeRawUnsafe'] as const;

const INSTRUMENTED = Symbol.for('smis.prisma.instrumented');

export interface PrismaInstrumentationOptions {
  slowQueryMs: number;
  logger?: Pick<Logger, 'warn'>;
}

/** Reads the effective connection_limit from a (normalised) database URL; 0 when absent or unparsable. */
export function connectionLimitOf(url: string | undefined): number {
  if (!url) return 0;
  try {
    const n = Number(new URL(url).searchParams.get('connection_limit'));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

/**
 * Times a thenable. Prisma model calls return lazy PrismaPromises that must stay PrismaPromises
 * (batch `$transaction([...])` rejects anything else), so for those we intercept `then`, which is
 * where execution actually starts (`await` on a non-native thenable always calls `then`).
 */
function timeThenable<T extends object>(
  result: T,
  onStart: () => void,
  onSettle: (ms: number, err?: unknown) => void,
): T {
  const target = result as unknown as { then?: (...a: unknown[]) => unknown };
  if (!target || typeof target.then !== 'function') return result;

  // Native promises (already running: async wrappers such as the read-retry layer, $transaction) are
  // timed with an ordinary chain. `await` on a native promise never reads an own `then` property, so
  // intercepting `then` would silently miss every awaited call.
  if (result instanceof Promise && Object.getPrototypeOf(result) === Promise.prototype) {
    onStart();
    const t0 = process.hrtime.bigint();
    const ms = () => Number(process.hrtime.bigint() - t0) / 1e6;
    return (result as unknown as Promise<unknown>).then(
      (value) => {
        onSettle(ms());
        return value;
      },
      (err: unknown) => {
        onSettle(ms(), err);
        throw err;
      },
    ) as unknown as T;
  }

  const originalThen = target.then.bind(result);
  let started = false;
  target.then = (onFulfilled?: unknown, onRejected?: unknown) => {
    if (started) return originalThen(onFulfilled, onRejected);
    started = true;
    onStart();
    const t0 = process.hrtime.bigint();
    const ms = () => Number(process.hrtime.bigint() - t0) / 1e6;
    return originalThen(
      (value: unknown) => {
        onSettle(ms());
        return typeof onFulfilled === 'function' ? (onFulfilled as (v: unknown) => unknown)(value) : value;
      },
      (err: unknown) => {
        onSettle(ms(), err);
        if (typeof onRejected === 'function') return (onRejected as (e: unknown) => unknown)(err);
        throw err;
      },
    );
  };
  return result;
}

/**
 * Wraps every model delegate operation and the raw/transaction client methods of a Prisma client
 * instance so each database operation records: latency by model+operation, errors by code, pool
 * timeouts (P2024), live in-flight count (pool pressure) and per-request query count/time.
 * Arguments are never inspected or logged. Idempotent.
 */
export function instrumentPrismaClient(
  client: object,
  metrics: PerformanceMetrics,
  options: PrismaInstrumentationOptions,
): number {
  const host = client as Record<string | symbol, unknown>;
  if (host[INSTRUMENTED]) return 0;
  host[INSTRUMENTED] = true;
  let wrapped = 0;

  const wrap = (owner: Record<string, unknown>, method: string, model: string) => {
    const original = owner[method];
    if (typeof original !== 'function') return;
    // A regular function so the original runs with the real receiver: an interactive transaction client
    // (`tx`) is a proxy over this same client, so `tx.$executeRaw` finds this wrapper. Applying it to
    // `owner` instead would run the statement outside the transaction (advisory locks, raw writes).
    owner[method] = function instrumented(this: unknown, ...args: unknown[]) {
      const ctx = requestPerfContext.getStore();
      const receiver = this && typeof this === 'object' ? this : owner;
      const result = (original as (...a: unknown[]) => unknown).apply(receiver, args);
      if (!result || typeof result !== 'object') return result;
      return timeThenable(
        result as object,
        () => {
          metrics.dbInFlight += 1;
          if (metrics.dbInFlight > metrics.dbInFlightMaxSinceSample) {
            metrics.dbInFlightMaxSinceSample = metrics.dbInFlight;
          }
        },
        (ms, err) => {
          metrics.dbInFlight = Math.max(0, metrics.dbInFlight - 1);
          metrics.dbDuration.observe(ms, { model, operation: method });
          if (ctx) {
            ctx.dbQueries += 1;
            ctx.dbMs += ms;
          }
          if (err) {
            const code = String((err as { code?: unknown })?.code ?? 'unknown');
            metrics.dbErrors.inc({ code });
            if (code === 'P2024') metrics.dbPoolTimeouts.inc();
          }
          if (ms >= options.slowQueryMs) {
            options.logger?.warn(
              JSON.stringify({ event: 'slow_db_operation', model, operation: method, ms: Math.round(ms) }),
            );
          }
        },
      );
    };
    wrapped += 1;
  };

  for (const key of Object.keys(host)) {
    if (key.startsWith('_') || key.startsWith('$')) continue;
    const delegate = host[key] as Record<string, unknown> | undefined;
    if (!delegate || typeof delegate !== 'object' || !('$name' in delegate)) continue;
    for (const op of INSTRUMENTED_MODEL_OPERATIONS) wrap(delegate, op, key);
  }
  for (const op of CLIENT_OPERATIONS) wrap(host as Record<string, unknown>, op, 'client');
  return wrapped;
}
