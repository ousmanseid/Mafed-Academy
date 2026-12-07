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

  it('connects onModuleInit, reconnects WITHOUT disconnecting, and disconnects only onModuleDestroy', async () => {
    const service = new PrismaService(mockConfig);
    const connectSpy = vi.spyOn(service, '$connect').mockResolvedValue(undefined as never);
    const disconnectSpy = vi.spyOn(service, '$disconnect').mockResolvedValue(undefined as never);

    await service.onModuleInit();
    expect(connectSpy).toHaveBeenCalledTimes(1);

    const reconnected = await service.reconnect();
    expect(reconnected).toBe(true);
    expect(connectSpy).toHaveBeenCalledTimes(2);
    // A reconnect must never tear down the shared client (that aborts every in-flight query).
    expect(disconnectSpy).not.toHaveBeenCalled();

    await service.onModuleDestroy();
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
  });

  it('reports reconnect failure as false and logs it instead of swallowing silently', async () => {
    const service = new PrismaService(mockConfig);
    vi.spyOn(service, '$connect').mockRejectedValue(new Error("Can't reach database server") as never);
    const errorLog = vi.spyOn((service as any).logger, 'error').mockImplementation(() => undefined);
    expect(await service.reconnect()).toBe(false);
    expect(errorLog).toHaveBeenCalledWith(expect.stringContaining('Prisma engine connect failed'));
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

  const prismaError = (code: string | undefined, message: string) => Object.assign(new Error(message), code ? { code } : {});
  const POOL_TIMEOUT_MESSAGE =
    'Timed out fetching a new connection from the connection pool. (Current connection pool timeout: 20, connection limit: 15)';

  it('retries genuine connection loss (P1001) with backoff and never disconnects the shared client', async () => {
    const service = new PrismaService(mockConfig);
    const connectSpy = vi.spyOn(service, '$connect').mockResolvedValue(undefined as never);
    const disconnectSpy = vi.spyOn(service, '$disconnect').mockResolvedValue(undefined as never);

    let calls = 0;
    const res = await service.withRetry(async () => {
      calls++;
      if (calls === 1) throw prismaError('P1001', "Can't reach database server at neon.tech:5432");
      return 'recovered';
    });

    expect(res).toBe('recovered');
    expect(calls).toBe(2);
    expect(disconnectSpy).not.toHaveBeenCalled();
    // The pool replaces broken sockets on its own; a running engine needs no reconnect.
    expect(connectSpy).not.toHaveBeenCalled();
  });

  it('does NOT retry or disconnect on a pool timeout (P2024): it fails fast with the original error', async () => {
    const service = new PrismaService(mockConfig);
    const connectSpy = vi.spyOn(service, '$connect').mockResolvedValue(undefined as never);
    const disconnectSpy = vi.spyOn(service, '$disconnect').mockResolvedValue(undefined as never);

    let calls = 0;
    const poolTimeout = prismaError('P2024', POOL_TIMEOUT_MESSAGE);
    await expect(
      service.withRetry(async () => {
        calls++;
        throw poolTimeout;
      }),
    ).rejects.toBe(poolTimeout);

    expect(calls).toBe(1);
    expect(disconnectSpy).not.toHaveBeenCalled();
    expect(connectSpy).not.toHaveBeenCalled();
    expect(service.isTransientConnectionError(poolTimeout)).toBe(false);
    // Even without the code, the pool-timeout message alone must not be treated as connection loss.
    expect(service.isTransientConnectionError(prismaError(undefined, POOL_TIMEOUT_MESSAGE))).toBe(false);
  });

  it('restarts a stopped engine ("Engine is not yet connected") with $connect only, then succeeds', async () => {
    const service = new PrismaService(mockConfig);
    const connectSpy = vi.spyOn(service, '$connect').mockResolvedValue(undefined as never);
    const disconnectSpy = vi.spyOn(service, '$disconnect').mockResolvedValue(undefined as never);

    let calls = 0;
    const res = await service.withRetry(async () => {
      calls++;
      if (calls === 1) throw prismaError(undefined, 'Invalid `prisma.userRole.findMany()` invocation:\n\nEngine is not yet connected.');
      return 'served';
    });

    expect(res).toBe('served');
    expect(connectSpy).toHaveBeenCalledTimes(1);
    expect(disconnectSpy).not.toHaveBeenCalled();
  });

  it('shares ONE engine connect across many concurrent failing requests (no overlapping reconnects)', async () => {
    const service = new PrismaService(mockConfig);
    let release!: () => void;
    const connectSpy = vi
      .spyOn(service, '$connect')
      .mockImplementation(() => new Promise<void>((r) => (release = r)) as never);
    const disconnectSpy = vi.spyOn(service, '$disconnect').mockResolvedValue(undefined as never);

    const seen = new Map<number, number>();
    const makeOp = (id: number) => () => {
      const n = (seen.get(id) ?? 0) + 1;
      seen.set(id, n);
      return n === 1 ? Promise.reject(prismaError(undefined, 'Engine is not yet connected.')) : Promise.resolve(`ok-${id}`);
    };

    const pending = Promise.all(Array.from({ length: 8 }, (_, i) => service.withRetry(makeOp(i))));
    await new Promise((r) => setTimeout(r, 10));
    expect(connectSpy).toHaveBeenCalledTimes(1);
    release();

    expect(await pending).toEqual(Array.from({ length: 8 }, (_, i) => `ok-${i}`));
    expect(connectSpy).toHaveBeenCalledTimes(1);
    expect(disconnectSpy).not.toHaveBeenCalled();
  });

  it('propagates the real error after retries are exhausted and logs a failed engine connect', async () => {
    const service = new PrismaService(mockConfig);
    vi.spyOn(service, '$connect').mockRejectedValue(new Error("Can't reach database server") as never);
    const disconnectSpy = vi.spyOn(service, '$disconnect').mockResolvedValue(undefined as never);
    const errorLog = vi.spyOn((service as any).logger, 'error').mockImplementation(() => undefined);
    vi.spyOn((service as any).logger, 'warn').mockImplementation(() => undefined);

    const engineDown = prismaError(undefined, 'Engine is not yet connected.');
    let calls = 0;
    await expect(
      service.withRetry(async () => {
        calls++;
        throw engineDown;
      }, 2),
    ).rejects.toBe(engineDown);

    expect(calls).toBe(3);
    expect(errorLog).toHaveBeenCalledWith(expect.stringContaining('Prisma engine connect failed'));
    expect(disconnectSpy).not.toHaveBeenCalled();
  });

  it('a later request succeeds after an earlier engine connect failed (no permanent failure state)', async () => {
    const service = new PrismaService(mockConfig);
    vi.spyOn((service as any).logger, 'error').mockImplementation(() => undefined);
    vi.spyOn((service as any).logger, 'warn').mockImplementation(() => undefined);
    const connectSpy = vi
      .spyOn(service, '$connect')
      .mockRejectedValueOnce(new Error("Can't reach database server") as never)
      .mockResolvedValue(undefined as never);

    let engineUp = false;
    const op = async () => {
      if (!engineUp) throw prismaError(undefined, 'Engine is not yet connected.');
      return 'ok';
    };
    // First request: its engine connect fails (database down), so it fails with the real error.
    await expect(service.withRetry(op, 1)).rejects.toThrow('Engine is not yet connected');
    expect(connectSpy).toHaveBeenCalledTimes(1);
    // Database comes back: the next caller's connect attempt is fresh, not the cached failure.
    connectSpy.mockImplementation(async () => {
      engineUp = true;
    });
    expect(await service.withRetry(op, 1)).toBe('ok');
  });

  it('does not retry non-connectivity errors (e.g. unique constraint P2002)', async () => {
    const service = new PrismaService(mockConfig);
    let calls = 0;
    const unique = prismaError('P2002', 'Unique constraint failed');
    await expect(
      service.withRetry(async () => {
        calls++;
        throw unique;
      }),
    ).rejects.toBe(unique);
    expect(calls).toBe(1);
  });

  it('installs automatic transient read-retry wrapper across model delegates', async () => {
    const service = new PrismaService(mockConfig);
    const spy = vi.spyOn(service, 'withRetry').mockResolvedValueOnce('wrapped' as never);
    const out = await service.section.findUnique({ where: { id: 'nonexistent' } });
    expect(out).toBe('wrapped');
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
