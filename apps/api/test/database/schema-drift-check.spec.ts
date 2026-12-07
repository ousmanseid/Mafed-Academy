import { describe, expect, it, vi } from 'vitest';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SchemaDriftCheckService,
  computePendingMigrations,
  findMigrationsDir,
} from '../../src/database/schema-drift-check.service.js';

describe('SchemaDriftCheckService', () => {
  it('lists shipped migrations the database has not finished', () => {
    expect(computePendingMigrations(['001_a', '002_b', '003_c'], ['001_a', '003_c'])).toEqual(['002_b']);
    expect(computePendingMigrations(['001_a'], ['001_a', 'old_removed'])).toEqual([]);
  });

  it('finds apps/api/prisma/migrations from the test directory', () => {
    const dir = findMigrationsDir(dirname(fileURLToPath(import.meta.url)));
    expect(dir?.split('\\').join('/')).toMatch(/prisma\/migrations$/);
  });

  it('records pending migrations from _prisma_migrations and never throws on DB errors', async () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    try {
      const svc = new SchemaDriftCheckService({ $queryRaw: vi.fn().mockResolvedValue([]) } as any);
      await svc.onApplicationBootstrap();
      expect(svc.pendingMigrations).toContain('20261207000027_recruitment_contract_offer_tokens');

      const failing = new SchemaDriftCheckService({ $queryRaw: vi.fn().mockRejectedValue(new Error('down')) } as any);
      await expect(failing.onApplicationBootstrap()).resolves.toBeUndefined();
    } finally {
      process.env.NODE_ENV = prev;
    }
  });
});
