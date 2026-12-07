import { describe, expect, it } from 'vitest';
import {
  assertSafeLocalTestDatabaseUrl,
  requireLocalTestDatabase,
  UnsafeTestDatabaseError,
} from './local-test-database.js';

/**
 * The real-database suites must refuse every database that is not explicitly a local test database.
 * These checks only parse URLs: nothing here opens a connection.
 */
describe('local test database guard', () => {
  const rejected: Array<[string, string | undefined]> = [
    ['unset', undefined],
    ['empty', '   '],
    ['not a URL', 'mafed_test'],
    ['wrong protocol', 'mysql://u:p@localhost:3306/mafed_test'],
    ['Neon-style host (simulated)', 'postgresql://u:p@ep-simulated-000000.us-east-2.aws.neon.tech/mafed_test?sslmode=require'],
    ['Neon pooler host (simulated)', 'postgresql://u:p@ep-simulated-000000-pooler.us-east-2.aws.neon.tech/mafed_test'],
    ['AWS RDS host (simulated)', 'postgresql://u:p@db.simulated.us-east-1.rds.amazonaws.com:5432/mafed_test'],
    ['public IP', 'postgresql://u:p@203.0.113.10:5432/mafed_test'],
    ['private LAN IP', 'postgresql://u:p@10.0.0.5:5432/mafed_test'],
    ['unrecognised host name', 'postgresql://u:p@db.internal:5432/mafed_test'],
    ['docker service name', 'postgresql://u:p@postgres:5432/mafed_test'],
    ['look-alike host', 'postgresql://u:p@localhost.attacker.invalid:5432/mafed_test'],
    ['multi-host list', 'postgresql://u:p@localhost,remote.invalid:5432/mafed_test'],
    ['host query override', 'postgresql://u:p@localhost:5432/mafed_test?host=remote.invalid'],
    ['hostaddr query override', 'postgresql://u:p@localhost:5432/mafed_test?hostaddr=203.0.113.10'],
    ['no database name', 'postgresql://u:p@localhost:5432/'],
    ['application database name', 'postgresql://u:p@localhost:5432/mafed_smis'],
    ['default database name', 'postgresql://u:p@localhost:5432/postgres'],
    ['production-looking name', 'postgresql://u:p@localhost:5432/neondb'],
    ['name merely containing "test"', 'postgresql://u:p@localhost:5432/latest_backup'],
  ];

  it.each(rejected)('rejects %s', (_label, url) => {
    expect(() => assertSafeLocalTestDatabaseUrl(url)).toThrow(UnsafeTestDatabaseError);
  });

  it.each([
    'postgresql://mafed:pw@localhost:55432/mafed_test',
    'postgres://mafed:pw@127.0.0.1:5432/mafed_it?schema=public',
    'postgresql://mafed:pw@[::1]:5432/mafed_e2e',
    'postgresql://mafed:pw@LOCALHOST/test_mafed',
  ])('accepts local test database %s', (url) => {
    expect(assertSafeLocalTestDatabaseUrl(url)).toBe(url);
  });

  it('pins DATABASE_URL and DIRECT_URL to the validated test database', () => {
    const env: NodeJS.ProcessEnv = {
      MAFED_TEST_DATABASE_URL: 'postgresql://mafed:pw@localhost:55432/mafed_test',
      DATABASE_URL: 'postgresql://u:p@ep-simulated-000000.us-east-2.aws.neon.tech/neondb',
    };
    expect(requireLocalTestDatabase(env)).toBe(env.MAFED_TEST_DATABASE_URL);
    expect(env.DATABASE_URL).toBe(env.MAFED_TEST_DATABASE_URL);
    expect(env.DIRECT_URL).toBe(env.MAFED_TEST_DATABASE_URL);
  });

  it('ignores DATABASE_URL entirely: a local DATABASE_URL does not make the suite runnable', () => {
    const env: NodeJS.ProcessEnv = { DATABASE_URL: 'postgresql://mafed:pw@localhost:55432/mafed_test' };
    expect(() => requireLocalTestDatabase(env)).toThrow(/MAFED_TEST_DATABASE_URL is not set/);
  });

  it('leaves the environment untouched when it refuses', () => {
    const env: NodeJS.ProcessEnv = {
      MAFED_TEST_DATABASE_URL: 'postgresql://u:p@203.0.113.10:5432/mafed_test',
      DATABASE_URL: 'unchanged',
    };
    expect(() => requireLocalTestDatabase(env)).toThrow(UnsafeTestDatabaseError);
    expect(env.DATABASE_URL).toBe('unchanged');
    expect(env.DIRECT_URL).toBeUndefined();
  });

  it('does not echo credentials in its error message', () => {
    try {
      assertSafeLocalTestDatabaseUrl('postgresql://someone:SuperSecret123@203.0.113.10:5432/mafed_test');
      expect.unreachable();
    } catch (error) {
      expect(String((error as Error).message)).not.toContain('SuperSecret123');
    }
  });
});
