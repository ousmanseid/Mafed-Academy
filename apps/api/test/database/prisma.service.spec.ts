import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../src/database/prisma.service.js';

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

  it('connects to database onModuleInit and disconnects onModuleDestroy', async () => {
    const service = new PrismaService(mockConfig);
    const connectSpy = vi.spyOn(service, '$connect').mockResolvedValue(undefined as never);
    const disconnectSpy = vi.spyOn(service, '$disconnect').mockResolvedValue(undefined as never);

    await service.onModuleInit();
    expect(connectSpy).toHaveBeenCalledTimes(1);

    await service.onModuleDestroy();
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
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
});
