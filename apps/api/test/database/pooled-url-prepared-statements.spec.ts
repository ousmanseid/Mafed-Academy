import { describe, expect, it } from 'vitest';
import { buildPooledDatabaseUrl } from '../../src/database/prisma.service.js';

// Stage 2 / A: running Prisma with prepared statements through a transaction-mode pooler that supports
// them (PgBouncer >= 1.21, Neon's pooler) is opted into with an explicit `pgbouncer=false`. The URL
// builder must keep that explicit choice, must keep its existing default for pooler URLs that do not
// state one, and must never add a `schema=` parameter: with pgbouncer=false Prisma would send it as a
// `search_path` startup parameter, which PgBouncer rejects ("unsupported startup parameter").
const POOLER = 'postgresql://user:pass@ep-demo-pooler.us-east-2.aws.neon.tech:5432/neondb';

describe('buildPooledDatabaseUrl: prepared-statement mode through the pooler (Stage 2 / A)', () => {
  it('keeps an explicit pgbouncer=false on a pooler host', () => {
    const url = new URL(buildPooledDatabaseUrl(`${POOLER}?sslmode=require&pgbouncer=false&connection_limit=20`)!);
    expect(url.searchParams.get('pgbouncer')).toBe('false');
    expect(url.searchParams.getAll('pgbouncer')).toHaveLength(1);
    expect(url.searchParams.get('connection_limit')).toBe('20');
    expect(url.searchParams.get('sslmode')).toBe('require');
  });

  it('still defaults a pooler URL without the parameter to pgbouncer=true (unchanged behaviour)', () => {
    const url = new URL(buildPooledDatabaseUrl(`${POOLER}?sslmode=require`)!);
    expect(url.searchParams.get('pgbouncer')).toBe('true');
  });

  it('never adds a schema parameter', () => {
    for (const raw of [`${POOLER}?pgbouncer=false`, `${POOLER}?sslmode=require`, 'postgresql://u:p@127.0.0.1:5432/db']) {
      expect(new URL(buildPooledDatabaseUrl(raw)!).searchParams.has('schema')).toBe(false);
    }
  });

  it('keeps the bounded pool and connect timeouts in prepared-statement mode', () => {
    const url = new URL(buildPooledDatabaseUrl(`${POOLER}?pgbouncer=false&pool_timeout=60&connect_timeout=30`)!);
    expect(url.searchParams.get('pool_timeout')).toBe('20');
    expect(url.searchParams.get('connect_timeout')).toBe('10');
    expect(url.searchParams.get('connection_limit')).toBe('20');
  });

  it('keeps idle connections for an hour unless the URL says otherwise', () => {
    const url = new URL(buildPooledDatabaseUrl(`${POOLER}?pgbouncer=false`)!);
    expect(url.searchParams.get('max_idle_connection_lifetime')).toBe('3600');
    const explicit = new URL(buildPooledDatabaseUrl(`${POOLER}?pgbouncer=false&max_idle_connection_lifetime=60`)!);
    expect(explicit.searchParams.get('max_idle_connection_lifetime')).toBe('60');
  });
});
