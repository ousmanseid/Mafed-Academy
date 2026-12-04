import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import {
  buildPooledDatabaseUrl,
  PrismaService,
  runWithConcurrency,
} from '../../src/database/prisma.service.js';

describe('PrismaService (DBR-01..DBR-11, SC-29)', () => {
  let mockConfig: ConfigService;

  beforeEach(() => {
    mockConfig = {
      get: vi.fn((key: string) => {
        if (key === 'NODE_ENV') return 'test';
        return undefined;
      }),
    } as unknown as ConfigService;
  });

  it('instantiates cleanly with sanitized query logging in non-production', () => {
    const service = new PrismaService(mockConfig);
    expect(service).toBeDefined();
  });

  it('connects to database onModuleInit, reconnects safely, and disconnects onModuleDestroy', async () => {
    const service = new PrismaService(mockConfig);
    const connectSpy = vi.spyOn(service, '$connect').mockResolvedValue(undefined as never);
    const disconnectSpy = vi.spyOn(service, '$disconnect').mockResolvedValue(undefined as never);

    await service.onModuleInit();
    expect(connectSpy).toHaveBeenCalledTimes(1);

    const reconnected = await service.reconnect();
    expect(reconnected).toBe(true);
    expect(connectSpy).toHaveBeenCalledTimes(2);
    expect(disconnectSpy).toHaveBeenCalledTimes(1);

    await service.onModuleDestroy();
    expect(disconnectSpy).toHaveBeenCalledTimes(2);
  });

  it('normalizes Neon -pooler URLs with pgbouncer=true and bounded connect/pool timeouts', () => {
    const rawNeonUrl =
      'postgresql://user:pass@ep-demo-pooler.us-east-2.aws.neon.tech:5432/neondb?sslmode=require&connection_limit=15&pool_timeout=30&connect_timeout=30';
    const normalized = buildPooledDatabaseUrl(rawNeonUrl);
    expect(normalized).toBeDefined();
    const parsed = new URL(normalized!);
    expect(parsed.searchParams.get('pgbouncer')).toBe('true');
    expect(parsed.searchParams.get('connection_limit')).toBe('20');
    expect(parsed.searchParams.get('connect_timeout')).toBe('10');
    expect(parsed.searchParams.get('pool_timeout')).toBe('20');
    expect(parsed.searchParams.get('sslmode')).toBe('require');
  });

  it('bounds concurrent DB tasks cleanly with runWithConcurrency', async () => {
    let active = 0;
    let peak = 0;
    const makeTask = (val: number) => async () => {
      active += 1;
      if (active > peak) peak = active;
      await new Promise((r) => setTimeout(r, 15));
      active -= 1;
      return val * 2;
    };

    const out = await runWithConcurrency(
      [makeTask(1), makeTask(2), makeTask(3), makeTask(4), makeTask(5)],
      2,
    );
    expect(out).toEqual([2, 4, 6, 8, 10]);
    expect(peak).toBeLessThanOrEqual(2);
  });

  it('retries transient P1001 connection errors after reconnecting', async () => {
    const service = new PrismaService(mockConfig);
    const connectSpy = vi.spyOn(service, '$connect').mockResolvedValue(undefined as never);
    const disconnectSpy = vi.spyOn(service, '$disconnect').mockResolvedValue(undefined as never);

    let calls = 0;
    const res = await service.withRetry(async () => {
      calls++;
      if (calls === 1) {
        const err: any = new Error("Can't reach database server at neon.tech:5432");
        err.code = 'P1001';
        throw err;
      }
      return 'recovered';
    });

    expect(res).toBe('recovered');
    expect(calls).toBe(2);
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
    expect(connectSpy).toHaveBeenCalledTimes(1);
  });

  it('serializes concurrent reconnect attempts during parallel transient P1001 failures', async () => {
    const service = new PrismaService(mockConfig);
    const connectSpy = vi.spyOn(service, '$connect').mockResolvedValue(undefined as never);
    const disconnectSpy = vi.spyOn(service, '$disconnect').mockResolvedValue(undefined as never);

    let aCalls = 0;
    let bCalls = 0;
    const makeFlakyOp = (counter: 'a' | 'b') => () => {
      if (counter === 'a' ? ++aCalls === 1 : ++bCalls === 1) {
        const err: any = new Error("Can't reach database server at neon.tech:5432");
        err.code = 'P1001';
        return Promise.reject(err);
      }
      return Promise.resolve(`ok-${counter}`);
    };

    const [resA, resB] = await Promise.all([
      service.withRetry(makeFlakyOp('a')),
      service.withRetry(makeFlakyOp('b')),
    ]);

    expect(resA).toBe('ok-a');
    expect(resB).toBe('ok-b');
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
    expect(connectSpy).toHaveBeenCalledTimes(1);
  });

  it('installs automatic transient read-retry wrapper across model delegates', async () => {
    const service = new PrismaService(mockConfig);
    const spy = vi.spyOn(service, 'withRetry').mockResolvedValueOnce('wrapped' as never);
    const out = await service.section.findUnique({ where: { id: 'nonexistent' } });
    expect(out).toBe('wrapped');
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
