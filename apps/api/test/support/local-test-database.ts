/**
 * Safety guard for test suites that write to a real PostgreSQL database.
 *
 * Such suites must never fall back to the application's DATABASE_URL: when it is unset, Prisma
 * loads apps/api/.env, which points at the production database. A suite is allowed to run only
 * against a database that is explicitly opted in AND recognised as a local, throwaway test database:
 *
 *   MAFED_TEST_DATABASE_URL=postgresql://user:pw@localhost:55432/mafed_test npx vitest run -c vitest-e2e.config.ts
 *
 * Accepted:  postgres:// or postgresql:// URL, host localhost / 127.0.0.1 / ::1, database name that
 *            names itself a test database (mafed_test, mafed_it, mafed_e2e, test_mafed, ...).
 * Rejected:  anything else, including remote or cloud hosts, unrecognised hosts and IP addresses,
 *            multi-host lists, libpq-style `host` / `hostaddr` query overrides, unparsable URLs and
 *            non-test database names.
 *
 * Call requireLocalTestDatabase() at module scope, before describe(), so a rejected database fails
 * the file before any setup, cleanup, migration, seed, insert, update or delete runs. On success it
 * pins DATABASE_URL and DIRECT_URL to the validated URL, so nothing in the process (including
 * Prisma's own .env loading) can resolve to a different database; pass the returned URL to
 * PrismaService explicitly as well.
 */
export const LOCAL_TEST_DATABASE_ENV = 'MAFED_TEST_DATABASE_URL';

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const TEST_DATABASE_NAME = /(^|[_-])(test|tests|it|e2e)([_-]|$)/i;
const HOST_OVERRIDE_PARAMS = ['host', 'hostaddr'];

export class UnsafeTestDatabaseError extends Error {
  constructor(reason: string) {
    super(
      `Refusing to run a real-database test suite: ${reason}. ` +
        `Set ${LOCAL_TEST_DATABASE_ENV} to a local, throwaway PostgreSQL test database ` +
        `(e.g. postgresql://user:pw@localhost:55432/mafed_test). DATABASE_URL and .env are never used.`,
    );
    this.name = 'UnsafeTestDatabaseError';
  }
}

/** Validates a candidate test database URL without connecting to it. Returns the trimmed URL. */
export function assertSafeLocalTestDatabaseUrl(candidate: string | undefined): string {
  const raw = candidate?.trim();
  if (!raw) throw new UnsafeTestDatabaseError(`${LOCAL_TEST_DATABASE_ENV} is not set`);

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeTestDatabaseError(`${LOCAL_TEST_DATABASE_ENV} is not a valid URL`);
  }

  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new UnsafeTestDatabaseError(`unsupported protocol "${url.protocol}"`);
  }
  const host = url.hostname.toLowerCase();
  if (!LOCAL_HOSTNAMES.has(host)) {
    throw new UnsafeTestDatabaseError(`host "${host || '(empty)'}" is not a recognised local host`);
  }
  for (const param of HOST_OVERRIDE_PARAMS) {
    if (url.searchParams.has(param)) {
      throw new UnsafeTestDatabaseError(`the "${param}" query parameter could redirect the connection`);
    }
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!database || !TEST_DATABASE_NAME.test(database)) {
    throw new UnsafeTestDatabaseError(
      `database "${database || '(none)'}" is not named as a test database (e.g. mafed_test, mafed_it, mafed_e2e)`,
    );
  }
  return raw;
}

/**
 * Reads MAFED_TEST_DATABASE_URL, rejects anything that is not a safe local test database, and pins
 * DATABASE_URL / DIRECT_URL to it. Throws UnsafeTestDatabaseError otherwise.
 */
export function requireLocalTestDatabase(env: NodeJS.ProcessEnv = process.env): string {
  const url = assertSafeLocalTestDatabaseUrl(env[LOCAL_TEST_DATABASE_ENV]);
  env.DATABASE_URL = url;
  env.DIRECT_URL = url;
  return url;
}
