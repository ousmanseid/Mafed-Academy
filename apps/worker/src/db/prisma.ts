import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const dynRequire: NodeRequire =
  typeof require === 'function' ? require : createRequire(resolve(process.cwd(), 'package.json'));

export interface WorkerDbClient {
  outboxEvent: {
    findMany(args: any): Promise<any[]>;
    findUnique(args: any): Promise<any | null>;
    update(args: any): Promise<any>;
    updateMany?(args: any): Promise<{ count: number }>;
    create(args: any): Promise<any>;
    createMany?(args: any): Promise<{ count: number }>;
  };
  systemConfig?: {
    upsert(args: any): Promise<any>;
    findUnique?(args: any): Promise<any | null>;
  };
  smsMessage?: {
    createMany(args: any): Promise<{ count: number }>;
    findMany(args: any): Promise<any[]>;
    updateMany(args: any): Promise<{ count: number }>;
  };
  notification: {
    create(args: any): Promise<any>;
  };
  notificationDelivery: {
    create(args: any): Promise<any>;
  };
  appointment: {
    findMany(args: any): Promise<any[]>;
    updateMany(args: any): Promise<{ count: number }>;
  };
  offer: {
    findMany(args: any): Promise<any[]>;
    updateMany(args: any): Promise<{ count: number }>;
  };
  seatReservation: {
    update(args: any): Promise<any>;
  };
  seatCapacity: {
    updateMany(args: any): Promise<any>;
  };
  activationToken?: { findUnique(args: any): Promise<any | null> };
  userAccount: {
    findMany(args: any): Promise<any[]>;
    findUnique?(args: any): Promise<any | null>;
  };
  userRole?: {
    findMany(args: any): Promise<any[]>;
  };
  student?: {
    findUnique(args: any): Promise<any | null>;
  };
  supplementaryExamRecord?: {
    findUnique(args: any): Promise<any | null>;
  };
  monthlyObligation?: {
    findMany(args: any): Promise<any[]>;
  };
  studentEnrollment?: {
    findMany(args: any): Promise<any[]>;
  };
  parentStudentLink?: {
    findUnique(args: any): Promise<any | null>;
    findMany?(args: any): Promise<any[]>;
  };
  employee?: {
    findUnique(args: any): Promise<any | null>;
  };
  feeVersion?: {
    findUnique(args: any): Promise<any | null>;
  };
  meetingRequest?: {
    findUnique(args: any): Promise<any | null>;
  };
  studentStatusCase?: { findUnique(args: any): Promise<any | null> };
  officialDocument?: { findUnique(args: any): Promise<any | null> };
  studentTransferRequest?: { findUnique(args: any): Promise<any | null> };
  announcement?: {
    findUnique(args: any): Promise<any | null>;
  };
  payment?: {
    findUnique(args: any): Promise<any | null>;
  };
  markSubmission?: {
    findUnique(args: any): Promise<any | null>;
  };
  subject?: {
    findUnique(args: any): Promise<any | null>;
  };
  application?: {
    findUnique(args: any): Promise<any | null>;
    updateMany?(args: any): Promise<{ count: number }>;
  };
  notificationPreference?: {
    findMany(args: any): Promise<Array<{ userId: string; sms?: boolean | null; inApp?: boolean; email?: boolean }>>;
  };
  auditLog: {
    create(args: any): Promise<any>;
    findFirst?(args: any): Promise<any | null>;
  };
  $transaction<T>(fn: (tx: WorkerDbClient) => Promise<T>): Promise<T>;
  $connect?(): Promise<void>;
  $disconnect?(): Promise<void>;
}

function tryRequire(id: string): any {
  try {
    return dynRequire(id);
  } catch {
    return null;
  }
}

function resolveApiPackage(pkg: string): any {
  const anchor = typeof __dirname === 'string' ? __dirname : process.cwd();
  return (
    tryRequire(pkg) ||
    tryRequire(resolve(anchor, '../../../api/node_modules', pkg)) ||
    tryRequire(resolve(process.cwd(), 'node_modules', pkg)) ||
    tryRequire(resolve(process.cwd(), '../api/node_modules', pkg)) ||
    tryRequire(resolve(process.cwd(), 'apps/api/node_modules', pkg))
  );
}

/** Connection settings only Prisma's own engine understands. */
const ENGINE_ONLY = ['pgbouncer', 'connection_limit', 'pool_timeout', 'connect_timeout', 'max_idle_connection_lifetime', 'max_connection_lifetime', 'socket_timeout', 'statement_cache_size', 'single_use_connections', 'schema'];

/**
 * The same driver as the API: Prisma's own engine makes two round trips for a statement (prepare, then run), this one
 * makes one. On a distant database that halves every step of the background work.
 * DATABASE_DRIVER=engine goes back to Prisma's own engine.
 */
export function createWorkerAdapter(databaseUrl: string): unknown {
  if (process.env.DATABASE_DRIVER === 'engine') return null;
  const PrismaPg = resolveApiPackage('@prisma/adapter-pg')?.PrismaPg;
  const pg = resolveApiPackage('pg');
  if (!PrismaPg || !pg?.Client) return null;

  const url = new URL(databaseUrl);
  const schema = url.searchParams.get('schema') ?? undefined;
  const limit = Number(url.searchParams.get('connection_limit'));
  for (const name of ENGINE_ONLY) url.searchParams.delete(name);
  if (['require', 'verify-ca'].includes(url.searchParams.get('sslmode') ?? '')) url.searchParams.set('sslmode', 'verify-full');

  // Dates are sent and read without an offset, so every session must be in UTC whatever the server's own setting is.
  class UtcClient extends pg.Client {
    getStartupConf(): Record<string, string> {
      return { ...super.getStartupConf(), TimeZone: 'UTC' };
    }
  }
  const onLost = (err: Error) => console.warn(`[MAFED Worker] Database connection closed: ${err.message}`);
  return new PrismaPg(
    {
      connectionString: url.toString(),
      max: Math.min(Math.max(limit || 5, 2), 5),
      connectionTimeoutMillis: 30_000,
      idleTimeoutMillis: 10 * 60_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 30_000,
      Client: UtcClient,
    },
    { schema, onPoolError: onLost, onConnectionError: onLost },
  );
}

export async function createWorkerPrisma(): Promise<WorkerDbClient | null> {
  if (!process.env.DATABASE_URL) {
    return null;
  }

  const mod = resolveApiPackage('@prisma/client');

  if (!mod?.PrismaClient) {
    throw new Error(
      '[MAFED Worker] DATABASE_URL is configured, but @prisma/client could not be resolved from worker or apps/api.',
    );
  }

  const adapter = createWorkerAdapter(process.env.DATABASE_URL);
  const client: WorkerDbClient = new mod.PrismaClient(adapter ? { adapter } : undefined);
  if (typeof client.$connect === 'function') {
    await client.$connect();
  }
  return client;
}

export function loadNodemailer(): { createTransport: (opts: any) => any } | null {
  const mod = resolveApiPackage('nodemailer');
  return mod?.createTransport ? mod : null;
}
