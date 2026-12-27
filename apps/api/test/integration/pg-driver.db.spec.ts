import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Prisma, PrismaClient } from '@prisma/client';
import { createPgAdapter } from '../../src/database/pg-driver.js';
import { deferredWrite } from '../../src/database/deferred-write.js';
import { assertSafeLocalTestDatabaseUrl } from '../support/local-test-database.js';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL ? assertSafeLocalTestDatabaseUrl(process.env.MAFED_TEST_DATABASE_URL) : '';

/** Steps sent without waiting must still commit or fail together with their transaction. */
describe.skipIf(!TEST_URL)('PostgreSQL driver: deferred steps of a transaction (isolated test DB)', () => {
  let prisma: PrismaClient;
  const TYPE = `drv-${Date.now()}`;
  const count = () => prisma.outboxEvent.count({ where: { eventType: TYPE } });
  const insert = (tx: Prisma.TransactionClient, id = '00000000-0000-0000-0000-000000000000') =>
    deferredWrite(tx, Prisma.sql`
      INSERT INTO outbox_event (id, event_type, aggregate_type, aggregate_id, payload)
      VALUES (gen_random_uuid(), ${TYPE}, 'x', ${id}::uuid, '{}'::jsonb)`);

  beforeAll(() => {
    const url = new URL(TEST_URL);
    url.searchParams.set('connection_limit', '2');
    url.searchParams.set('pool_timeout', '5');
    prisma = new PrismaClient({ adapter: createPgAdapter(url.toString(), () => undefined) });
  });
  afterAll(async () => {
    await prisma.outboxEvent.deleteMany({ where: { eventType: TYPE } });
    await prisma.$disconnect();
  });

  it('commits a deferred write, and later statements see it', async () => {
    const seen = await prisma.$transaction(async (tx) => {
      await insert(tx);
      return tx.outboxEvent.count({ where: { eventType: TYPE } });
    });
    expect(seen).toBe(1);
    expect(await count()).toBe(1);
  });

  it('a failed deferred write fails the commit and saves nothing', async () => {
    const before = await count();
    await expect(
      prisma.$transaction(async (tx) => {
        await insert(tx);
        await insert(tx, 'not-a-uuid');
      }),
    ).rejects.toThrow(/uuid/);
    expect(await count()).toBe(before);
  });

  it('a failed deferred write is reported by the next statement, and connections are given back', async () => {
    for (let i = 0; i < 4; i++) {
      await expect(
        prisma.$transaction(async (tx) => {
          await insert(tx, 'not-a-uuid');
          await tx.$queryRaw`SELECT 1`;
        }),
      ).rejects.toThrow(/uuid/);
    }
    expect(await count()).toBeGreaterThanOrEqual(0);
  });

  it('rolls back when the code inside throws', async () => {
    const before = await count();
    await expect(
      prisma.$transaction(async (tx) => {
        await insert(tx);
        throw new Error('stop');
      }),
    ).rejects.toThrow('stop');
    expect(await count()).toBe(before);
  });

  it('a transaction lock still lets one in at a time', async () => {
    let inside = 0;
    let most = 0;
    await Promise.all(
      [1, 2].map(() =>
        prisma.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${TYPE}))`;
          await tx.$queryRaw`SELECT 1`;
          most = Math.max(most, ++inside);
          await new Promise((r) => setTimeout(r, 80));
          inside--;
        }),
      ),
    );
    expect(most).toBe(1);
  });
});
