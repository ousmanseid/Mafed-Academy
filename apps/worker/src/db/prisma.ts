import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const dynRequire: NodeRequire =
  typeof require === 'function' ? require : createRequire(resolve(process.cwd(), 'package.json'));

export interface WorkerDbClient {
  outboxEvent: {
    findMany(args: any): Promise<any[]>;
    findUnique(args: any): Promise<any | null>;
    update(args: any): Promise<any>;
    create(args: any): Promise<any>;
  };
  notification: {
    create(args: any): Promise<any>;
  };
  notificationDelivery: {
    create(args: any): Promise<any>;
  };
  appointment: {
    findMany(args: any): Promise<any[]>;
    update(args: any): Promise<any>;
  };
  offer: {
    findMany(args: any): Promise<any[]>;
    update(args: any): Promise<any>;
  };
  seatReservation: {
    update(args: any): Promise<any>;
  };
  seatCapacity: {
    updateMany(args: any): Promise<any>;
  };
  userAccount: {
    findMany(args: any): Promise<any[]>;
  };
  auditLog: {
    create(args: any): Promise<any>;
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

export async function createWorkerPrisma(): Promise<WorkerDbClient | null> {
  if (!process.env.DATABASE_URL) {
    return null;
  }

  const mod =
    tryRequire('@prisma/client') ||
    tryRequire('../../../api/node_modules/@prisma/client') ||
    tryRequire('../../../../apps/api/node_modules/@prisma/client');

  if (!mod?.PrismaClient) {
    console.warn('[MAFED Worker] @prisma/client module not resolvable; running in queue-only mode.');
    return null;
  }

  const client: WorkerDbClient = new mod.PrismaClient();
  if (typeof client.$connect === 'function') {
    await client.$connect();
  }
  return client;
}

export function loadNodemailer(): { createTransport: (opts: any) => any } | null {
  const mod =
    tryRequire('nodemailer') ||
    tryRequire('../../../api/node_modules/nodemailer') ||
    tryRequire('../../../../apps/api/node_modules/nodemailer');
  return mod?.createTransport ? mod : null;
}
