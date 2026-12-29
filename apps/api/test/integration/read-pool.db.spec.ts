import net from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { PrismaClient } from '@prisma/client';
import { createPgAdapter, createReadPool } from '../../src/database/pg-driver.js';
import type { ReadPool } from '../../src/database/read-pool.js';
import { assertSafeLocalTestDatabaseUrl } from '../support/local-test-database.js';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL ? assertSafeLocalTestDatabaseUrl(process.env.MAFED_TEST_DATABASE_URL) : '';

/** A reused answer must never be older than what a read of the database would give. */
describe.skipIf(!TEST_URL)('Reads answered without the database (isolated test DB)', () => {
  let prisma: PrismaClient;
  let pool: ReadPool;
  let outside: pg.Client;
  const KEY = `test.read-pool.${Date.now()}`;
  const setting = async (key = KEY) => (await prisma.systemConfig.findUnique({ where: { key } }))?.valueJson;
  const save = (value: string, db: Pick<PrismaClient, 'systemConfig'> = prisma) =>
    db.systemConfig.upsert({ where: { key: KEY }, create: { key: KEY, valueJson: value, category: 'Test' }, update: { valueJson: value } });
  const check = () => (pool as any).check() as Promise<void>;
  /** How many questions reached the database. */
  const asked = async (work: () => Promise<unknown>) => {
    const before = pool.stats.fetched;
    await work();
    return pool.stats.fetched - before;
  };

  beforeAll(async () => {
    const source = createReadPool(TEST_URL, { reuse: true, repeat: false });
    pool = source.pool;
    prisma = new PrismaClient({ adapter: createPgAdapter(TEST_URL, () => undefined, source) });
    outside = new pg.Client({ connectionString: TEST_URL.split('?')[0] });
    await outside.connect();
    await check();
  });
  afterAll(async () => {
    await prisma.systemConfig.deleteMany({ where: { key: { startsWith: 'test.read-pool.' } } });
    await outside.end();
    await prisma.$disconnect();
  });

  it('asks once while nothing changes, and gives every caller its own rows', async () => {
    await save('a');
    expect(await setting()).toBe('a');
    expect(await asked(setting)).toBe(0);
    const [one, two] = await Promise.all([prisma.grade.findMany(), prisma.grade.findMany()]);
    expect(two).toEqual(one);
    one.length = 0;
    expect((await prisma.grade.findMany()).length).toBe(two.length);
  });

  it('sees every kind of save at once', async () => {
    for (const value of ['b', 'c', 'd']) {
      await save(value);
      expect(await setting()).toBe(value);
    }
    await prisma.$executeRaw`UPDATE system_config SET value_json = '"raw"'::jsonb WHERE key = ${KEY}`;
    expect(await setting()).toBe('raw');
    await prisma.$queryRaw`WITH x AS (UPDATE system_config SET value_json = '"cte"'::jsonb WHERE key = ${KEY} RETURNING key) SELECT key FROM x`;
    expect(await setting()).toBe('cte');
    await prisma.systemConfig.delete({ where: { key: KEY } });
    expect(await setting()).toBeUndefined();
  });

  it('shows a transaction only after its commit, and never one that was undone', async () => {
    await save('old');
    await setting();
    await prisma.$transaction(async (tx) => {
      await save('new', tx as any);
      expect(await setting()).toBe('old'); // another reader, before the commit; this answer must not be kept
    });
    expect(await setting()).toBe('new');
    await prisma.$transaction(async (tx) => { await save('undone', tx as any); throw new Error('stop'); }).catch(() => undefined);
    expect(await setting()).toBe('new');
  });

  it('does not keep an answer that was overtaken by a save', async () => {
    await save('1');
    for (let i = 2; i < 40; i++) {
      const readers = Array.from({ length: 4 }, () => setting());
      await save(String(i));
      const after = await setting();
      await Promise.all(readers);
      expect(after).toBe(String(i));
      expect(await setting()).toBe(String(i));
    }
  });

  it('notices changes made outside this process with the next comparison', async () => {
    await save('mine');
    await setting();
    await outside.query(`UPDATE system_config SET value_json = '"outside"' WHERE key = $1`, [KEY]);
    await check();
    expect(await setting()).toBe('outside');

    const grades = await prisma.grade.findMany({ orderBy: { gradeNumber: 'asc' } });
    const id = grades[0]!.id;
    await outside.query('UPDATE grade SET name = $1 WHERE id = $2', ['Outside', id]);
    await outside.query('SELECT pg_stat_force_next_flush()');
    await outside.query('SELECT 1');
    await check();
    expect((await prisma.grade.findUniqueOrThrow({ where: { id } })).name).toBe('Outside');
    expect((await prisma.grade.findMany()).find((g) => g.id === id)!.name).toBe('Outside');
    await prisma.grade.update({ where: { id }, data: { name: grades[0]!.name } });
  });

  it('asks the database again when the last comparison is too old and cannot be repeated', async () => {
    await setting();
    const compare = (pool as any).compareCounters;
    (pool as any).compareCounters = async () => { throw new Error('unreachable'); };
    (pool as any).checkedAt = Date.now() - 60_000;
    expect(await asked(setting)).toBe(1);
    (pool as any).compareCounters = compare;
    await check();
  });

  it('always reads sessions, codes, worker tables, locks and time-dependent answers live', async () => {
    const reads = [
      () => prisma.session.findMany({ take: 1 }),
      () => prisma.notification.count(),
      () => prisma.activationToken.count(),
      () => prisma.userAccount.findMany({ where: { sessions: { some: { revokedAt: null } } }, take: 1 }),
      () => prisma.$queryRaw`SELECT count(*)::int FROM grade WHERE now() > created_at OR true`.catch(() => null),
      () => prisma.$queryRaw`SELECT id FROM grade LIMIT 1 FOR UPDATE`,
      () => prisma.systemConfig.findUnique({ where: { key: 'email.worker.heartbeat' } }),
      () => prisma.systemConfig.findMany(),
    ];
    const total = async () => { let n = 0; for (const read of reads) { const q = (pg.Pool.prototype as any).query; let seen = 0; (pg.Pool.prototype as any).query = function (...a: unknown[]) { seen += 1; return q.apply(this, a); }; await read(); (pg.Pool.prototype as any).query = q; n += seen > 0 ? 1 : 0; } return n; };
    await total();
    expect(await total()).toBe(reads.length);
  });

  it('a sign-in refreshes what shows sign-ins, not every list with an account in it; an account change refreshes both', async () => {
    const { id, username, failedLoginCount } = await prisma.userAccount.findFirstOrThrow();
    const names = () => prisma.userAccount.findMany({ select: { id: true, username: true, status: true } });
    const signIns = () => prisma.userAccount.findUniqueOrThrow({ where: { id }, select: { failedLoginCount: true, lastLoginAt: true } });
    await names(); await signIns();
    await prisma.userAccount.update({ where: { id }, data: { failedLoginCount: 41, lastLoginAt: new Date() } });
    expect((await signIns()).failedLoginCount).toBe(41);
    await check(); await names();
    await prisma.userAccount.update({ where: { id }, data: { failedLoginCount: 42 } });
    await check();
    expect(await asked(names)).toBe(0);
    await outside.query('UPDATE user_account SET failed_login_count = 43 WHERE id = $1', [id]);
    await check();
    expect((await signIns()).failedLoginCount).toBe(43);
    const whole = () => prisma.$queryRaw<Array<{ failed_login_count: number }>>`SELECT ua.* FROM user_account ua WHERE ua.id = ${id}::uuid`;
    const asJson = () => prisma.$queryRaw<Array<{ j: { failed_login_count: number } }>>`SELECT to_jsonb(ua) AS j FROM user_account ua WHERE ua.id = ${id}::uuid`;
    await whole(); await asJson();
    await prisma.userAccount.update({ where: { id }, data: { failedLoginCount: 44 } });
    expect((await whole())[0]!.failed_login_count).toBe(44);
    expect((await asJson())[0]!.j.failed_login_count).toBe(44);
    await prisma.userAccount.update({ where: { id }, data: { username: `${username}x`, failedLoginCount } });
    expect((await names()).find((u) => u.id === id)!.username).toBe(`${username}x`);
    await outside.query('UPDATE user_account SET username = $2 WHERE id = $1', [id, username]);
    await check();
    expect((await names()).find((u) => u.id === id)!.username).toBe(username);
  });

  it('the worker heartbeat does not make other settings look changed', async () => {
    await save('steady');
    await check(); // a save of our own is counted once more by the first comparison after it
    await setting();
    await prisma.systemConfig.upsert({ where: { key: 'email.worker.heartbeat' }, create: { key: 'email.worker.heartbeat', valueJson: 1, category: 'EmailSync' }, update: { valueJson: Date.now() } });
    await check();
    expect(await asked(setting)).toBe(0);
  });
});

/** A connection that stops answering (lost packets) must not hold a read back. */
describe.skipIf(!TEST_URL)('Reads that get no answer (isolated test DB)', () => {
  it('are asked again on another connection; a refused statement is reported once', async () => {
    const target = new URL(TEST_URL);
    let stall = 0;
    const server = net.createServer((client) => {
      const up = net.connect(Number(target.port || 5432), target.hostname);
      up.on('data', (d) => { if (stall > 0) { stall -= 1; setTimeout(() => client.write(d), 4_000); } else client.write(d); });
      client.on('data', (d) => up.write(d));
      for (const [a, b] of [[client, up], [up, client]] as const) { a.on('close', () => b.destroy()); a.on('error', () => b.destroy()); }
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const url = new URL(TEST_URL);
    url.hostname = '127.0.0.1';
    url.port = String((server.address() as net.AddressInfo).port);
    const source = createReadPool(url.toString(), { reuse: false, repeat: true });
    const prisma = new PrismaClient({ adapter: createPgAdapter(url.toString(), () => undefined, source) });
    try {
      await Promise.all(Array.from({ length: 6 }, () => prisma.$queryRaw`SELECT pg_sleep(0.05)::text`));
      for (let i = 0; i < 5; i++) await prisma.grade.count();
      stall = 1;
      const from = Date.now();
      await prisma.grade.count();
      expect(Date.now() - from).toBeLessThan(1_500);
      expect(source.pool.stats.repeatWon).toBe(1);
      await expect(prisma.$queryRaw`SELECT no_such_column FROM grade`).rejects.toThrow(/no_such_column/);
      // Writes are never sent twice.
      const before = source.pool.stats.repeated;
      stall = 1;
      await prisma.$executeRaw`UPDATE grade SET name = name WHERE false`;
      expect(source.pool.stats.repeated).toBe(before);
    } finally {
      await prisma.$disconnect();
      server.close();
    }
  }, 30_000);

  it('does not wait on connections the network has silently dropped', async () => {
    const target = new URL(TEST_URL);
    let swallow = 0;
    const open: net.Socket[] = [];
    const proxy = net.createServer((c) => {
      c.on('error', () => undefined);
      open.push(c);
      if (swallow > 0) { swallow -= 1; return; } // accepted, never answered
      const up = net.connect(Number(target.port), target.hostname);
      up.on('error', () => undefined);
      c.pipe(up).pipe(c);
      c.on('close', () => up.destroy());
    });
    await new Promise<void>((done) => proxy.listen(0, '127.0.0.1', done));
    const url = new URL(TEST_URL);
    url.port = String((proxy.address() as net.AddressInfo).port);
    url.hostname = '127.0.0.1';
    const { pool: far } = createReadPool(url.toString(), { reuse: false, repeat: true });
    far.on('error', () => undefined);
    try {
      swallow = 1;
      let from = Date.now();
      const client = (await far.connect()) as pg.PoolClient; // also what a save uses
      expect(Date.now() - from).toBeLessThan(4_000);
      client.release();

      await far.replaceDeadConnections(3, 1_000);
      for (const c of open) { c.unpipe(); c.pause(); } // every open connection goes silent
      expect(await far.replaceDeadConnections(3, 500)).toBe(3);
      from = Date.now();
      expect((await far.query('SELECT 1 AS one')).rows).toEqual([{ one: 1 }]);
      expect(Date.now() - from).toBeLessThan(1_000);
    } finally {
      for (const c of open) c.destroy();
      await far.end();
      proxy.close();
    }
  }, 30_000);
});
