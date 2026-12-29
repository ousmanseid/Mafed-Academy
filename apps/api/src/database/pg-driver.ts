import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { DEFERRED_MARK } from './deferred-write.js';
import { ReadPool, TableVersions } from './read-pool.js';

/**
 * Prisma's own engine prepares a statement with one round trip and runs it with a second one, until the same statement
 * has already run on the same connection. In a school most saves are the first of their kind on their connection, so
 * nearly every step of a save cost two round trips to a hosted database. The PostgreSQL driver sends both together.
 */

/** Settings only Prisma's engine understands; the driver gets the pool settings below instead. */
const ENGINE_ONLY = [
  'pgbouncer', 'connection_limit', 'pool_timeout', 'connect_timeout', 'statement_cache_size',
  'max_idle_connection_lifetime', 'max_connection_lifetime', 'socket_timeout', 'schema',
];

const NOTHING = { command: '', rowCount: 0, oid: 0, rows: [], fields: [] };
/** Steps of a transaction that return nothing to wait for. Everything after a lock still runs only once it is held. */
const WAITS_FOR_NOTHING = /^\s*(BEGIN\s*$|SET TRANSACTION ISOLATION LEVEL |SELECT pg_advisory_xact_lock\()/i;
const ENDS_TRANSACTION = /^\s*(COMMIT|ROLLBACK)\s*$/i;

/**
 * Sends the steps of a transaction that return nothing together with the step after them, so each no longer costs a
 * round trip. The server still runs them one by one and in order. A failure is never lost: the next statement, at the
 * latest the COMMIT, is refused with the error of the step that failed, and PostgreSQL itself then rolls back.
 *
 * Every write is reported to `tableVersions` twice: when it is sent and when it is committed (see read-pool.ts).
 *
 * Dates are sent and read without an offset, so every session is in UTC whatever the server's own setting is.
 */
export class UtcPipelineClient extends pg.Client {
  private inTransaction = false;
  private unanswered: Array<Promise<unknown>> = [];
  private readonly tableVersions?: TableVersions;
  private writtenInTransaction: Array<string[] | 'all'> = [];

  constructor(config?: string | (pg.ClientConfig & { tableVersions?: TableVersions })) {
    super({ ...(typeof config === 'string' ? { connectionString: config } : config), pipeline: true } as pg.ClientConfig);
    if (typeof config === 'object') this.tableVersions = config.tableVersions;
  }

  // pg.Client.query has a dozen overloads; Prisma's adapter uses the promise form and the pool the callback form.
  override query(...args: any[]): any {
    const send = () => (pg.Client.prototype.query as (...a: unknown[]) => any).apply(this, args);
    const text: unknown = typeof args[0] === 'string' ? args[0] : args[0]?.text;
    if (typeof text !== 'string') return send();
    const written = this.tableVersions?.writtenBy(text, args[1] ?? args[0]?.values) ?? null;
    if (written) this.tableVersions!.noteWrite(written);
    const callbackAt = args.findIndex((a) => typeof a === 'function');
    if (callbackAt >= 0) {
      if (written) {
        const callback = args[callbackAt];
        args[callbackAt] = (...answer: unknown[]) => {
          this.tableVersions!.noteWrite(written);
          callback(...answer);
        };
      }
      return send();
    }

    if (/^\s*BEGIN\s*$/i.test(text)) {
      this.inTransaction = true;
      this.unanswered = [];
      this.writtenInTransaction = [];
    }
    if (!this.inTransaction) {
      return written ? send().finally(() => this.tableVersions!.noteWrite(written)) : send();
    }
    if (written) this.writtenInTransaction.push(written);

    let answer: Promise<unknown> = send();
    if (ENDS_TRANSACTION.test(text) && this.writtenInTransaction.length > 0) {
      const all = this.writtenInTransaction;
      this.writtenInTransaction = [];
      // Also when the answer to COMMIT is lost: the changes may be there.
      answer = answer.finally(() => all.forEach((w) => this.tableVersions!.noteWrite(w)));
    }
    if (WAITS_FOR_NOTHING.test(text) || text.startsWith(DEFERRED_MARK)) {
      answer.catch(() => undefined); // reported by the statement that follows
      this.unanswered.push(answer);
      return Promise.resolve(NOTHING);
    }

    const before = this.unanswered;
    this.unanswered = [];
    if (ENDS_TRANSACTION.test(text)) this.inTransaction = false;
    if (before.length === 0) return answer;
    answer.catch(() => undefined);
    if (/^\s*ROLLBACK\s*$/i.test(text)) return Promise.allSettled(before).then(() => answer);
    return Promise.all(before).then(() => answer);
  }

  getStartupConf(): Record<string, string> {
    const base = (pg.Client.prototype as unknown as { getStartupConf(): Record<string, string> }).getStartupConf.call(this);
    return { ...base, TimeZone: 'UTC' };
  }
}

export function pgPoolConfig(databaseUrl: string): pg.PoolConfig & { schema?: string } {
  const url = new URL(databaseUrl);
  const read = (name: string, fallback: number) => {
    const raw = url.searchParams.get(name);
    const n = Number(raw);
    return raw !== null && Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  const max = Math.max(read('connection_limit', 15), 1);
  const poolTimeout = read('pool_timeout', 20);
  const idleSeconds = read('max_idle_connection_lifetime', 3600);
  const schema = url.searchParams.get('schema') ?? undefined;
  for (const name of ENGINE_ONLY) url.searchParams.delete(name);
  // The driver already checks the server's certificate for these; naming it keeps that when its defaults change.
  if (['require', 'verify-ca'].includes(url.searchParams.get('sslmode') ?? '')) url.searchParams.set('sslmode', 'verify-full');
  return {
    connectionString: url.toString(),
    max,
    connectionTimeoutMillis: poolTimeout * 1000,
    idleTimeoutMillis: idleSeconds * 1000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 30_000,
    Client: UtcPipelineClient as unknown as typeof pg.Client,
    schema,
  } as pg.PoolConfig & { schema?: string };
}

export interface ReadOptions {
  /** Answer a read again without the database while its tables are unchanged. */
  reuse: boolean;
  /** Ask a second time on another connection when an answer is overdue. */
  repeat: boolean;
  /** The database runs on this computer: never wait or ask twice (see read-pool.ts). */
  local?: boolean;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
export function isLocalDatabase(databaseUrl: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(databaseUrl).hostname);
  } catch {
    return false;
  }
}

export function createReadPool(databaseUrl: string, options: ReadOptions): { pool: ReadPool; schema?: string } {
  const { schema, ...config } = pgPoolConfig(databaseUrl);
  const tableVersions = new TableVersions();
  return { pool: new ReadPool({ ...config, tableVersions } as pg.PoolConfig, tableVersions, options), schema };
}

export function createPgAdapter(
  databaseUrl: string,
  onConnectionError: (err: Error) => void,
  source = createReadPool(databaseUrl, { reuse: false, repeat: false }),
): PrismaPg {
  // The pool is ours, so the adapter must close it with the client.
  return new PrismaPg(source.pool as unknown as pg.Pool, {
    schema: source.schema,
    onPoolError: onConnectionError,
    onConnectionError,
    disposeExternalPool: true,
  });
}

/** The driver's own words when no pooled connection became free in time. */
export const isDriverPoolTimeout = (err: unknown) =>
  /timeout exceeded when trying to connect/i.test(String((err as { message?: unknown } | null)?.message ?? ''));

/** The driver's own words for a connection that was dropped or could not be opened. */
export const isDriverConnectionLoss = (err: unknown) =>
  /Connection terminated|Client has encountered a connection error|ECONNREFUSED|ENOTFOUND|ECONNRESET|ETIMEDOUT/i.test(
    String((err as { message?: unknown } | null)?.message ?? ''),
  );
