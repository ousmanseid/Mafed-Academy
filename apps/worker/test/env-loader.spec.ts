import { describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadWorkerEnv, parseDotEnvContent } from '../src/config/env.js';

describe('@mafed/worker env loader', () => {
  it('parses quoted and unquoted dotenv lines while ignoring comments', () => {
    const parsed = parseDotEnvContent(`
# comment
DATABASE_URL="postgresql://user:pass@localhost:5432/db?sslmode=require"
SINGLE='value'
PLAIN=hello
INVALID LINE
`);

    expect(parsed).toEqual({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db?sslmode=require',
      SINGLE: 'value',
      PLAIN: 'hello',
    });
  });

  it('loads DATABASE_URL from fallback env files without overriding existing process.env', () => {
    const root = mkdtempSync(join(tmpdir(), 'mafed-worker-env-'));
    const anchor = join(root, 'apps', 'worker', 'dist', 'config');
    mkdirSync(anchor, { recursive: true });
    writeFileSync(join(root, '.env'), 'DATABASE_URL="postgresql://from-root/db"\nWORKER_ONLY=yes\n');

    const prevDb = process.env.DATABASE_URL;
    const prevWorkerOnly = process.env.WORKER_ONLY;
    try {
      delete process.env.DATABASE_URL;
      process.env.WORKER_ONLY = 'already-set';

      const loaded = loadWorkerEnv(anchor);
      expect(loaded.length).toBeGreaterThan(0);
      expect(process.env.DATABASE_URL).toBe('postgresql://from-root/db');
      expect(process.env.WORKER_ONLY).toBe('already-set');
    } finally {
      if (prevDb === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = prevDb;

      if (prevWorkerOnly === undefined) delete process.env.WORKER_ONLY;
      else process.env.WORKER_ONLY = prevWorkerOnly;

      rmSync(root, { recursive: true, force: true });
    }
  });
});
