import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const run = promisify(execFile);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const DEFAULT_CONTAINER = 'mafed-academy-db';

// These cannot be cured by waiting: wrong user or password, missing database, no permission.
const PERMANENT_CODES = new Set(['28P01', '28000', '3D000', '42501']);

/** Same order as the API: the environment, then apps/api/.env, then the root .env. */
export function readDatabaseUrl(env = process.env) {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  for (const file of ['apps/api/.env', '.env']) {
    const path = resolve(rootDir, file);
    if (!existsSync(path)) continue;
    const value = /^\s*DATABASE_URL\s*=\s*["']?([^"'\r\n]+)/m.exec(readFileSync(path, 'utf8'))?.[1]?.trim();
    if (value) return value;
  }
  return null;
}

/** Runs a real query, because Docker accepts connections on the port before PostgreSQL is ready. */
async function queryDatabase(databaseUrl) {
  const { Client } = createRequire(resolve(rootDir, 'apps/api/package.json'))('pg');
  const client = new Client({ connectionString: databaseUrl, connectionTimeoutMillis: 5000, query_timeout: 5000 });
  client.on('error', () => {});
  try {
    await client.connect();
    await client.query('SELECT 1');
    return null;
  } catch (err) {
    return err;
  } finally {
    client.end().catch(() => {});
  }
}

async function dockerCli(args, timeout = 30000) {
  const { stdout } = await run('docker', args, { timeout, windowsHide: true });
  return stdout.trim();
}

const reasonOf = (err) => String(err?.stderr || err?.message || err?.code || err).trim();

async function startDocker(docker, log) {
  try {
    await docker(['info', '--format', '{{.ServerVersion}}']);
    return;
  } catch (err) {
    if (err?.code === 'ENOENT') {
      throw new Error('[MAFED Start] The database is not running and the "docker" command was not found. Install or repair Docker Desktop.');
    }
  }
  log('[MAFED Start] Docker is not running. Starting Docker Desktop (this can take a few minutes)...');
  try {
    await docker(['desktop', 'start', '--timeout', '240'], 250000);
  } catch (err) {
    throw new Error(`[MAFED Start] Docker Desktop could not be started: ${reasonOf(err)}\nOpen Docker Desktop yourself, wait until it is running, then run "pnpm start" again.`);
  }
}

async function startContainer(docker, container, port, log) {
  let info;
  try {
    info = JSON.parse(await docker(['inspect', '--type', 'container', container]))[0];
  } catch (err) {
    throw new Error(`[MAFED Start] The database container "${container}" could not be read: ${reasonOf(err)}\nNothing was created or changed.`);
  }
  const ports = Object.values(info.HostConfig?.PortBindings ?? {}).flatMap((b) => (b ?? []).map((x) => x.HostPort));
  if (!ports.includes(port)) {
    throw new Error(`[MAFED Start] DATABASE_URL uses port ${port}, but container "${container}" uses port ${ports.join(', ') || 'none'}. Check DATABASE_URL.`);
  }
  if (info.State?.Running) return;
  log(`[MAFED Start] Starting the database container "${container}"...`);
  try {
    await docker(['start', container], 60000);
  } catch (err) {
    throw new Error(`[MAFED Start] The database container "${container}" could not be started: ${reasonOf(err)}`);
  }
}

/**
 * Makes sure the database answers before any service starts. A local database is brought up through Docker; a
 * database on another computer is only checked. Only existing containers are started, never created or replaced.
 */
export async function ensureDatabase({
  databaseUrl = readDatabaseUrl(),
  container = process.env.MAFED_DB_CONTAINER || DEFAULT_CONTAINER,
  waitMs = 60000,
  docker = dockerCli,
  log = console.log,
} = {}) {
  if (!databaseUrl) {
    throw new Error('[MAFED Start] DATABASE_URL is not set. Add it to apps/api/.env.');
  }
  let url;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error('[MAFED Start] DATABASE_URL is not a valid address. Check apps/api/.env.');
  }
  const port = url.port || '5432';
  const address = `${url.hostname}:${port}`;

  const throwIfPermanent = (err) => {
    if (PERMANENT_CODES.has(err?.code)) {
      throw new Error(`[MAFED Start] The database at ${address} refused the connection: ${err.message}. Check DATABASE_URL.`);
    }
  };

  let failure = await queryDatabase(databaseUrl);
  throwIfPermanent(failure);

  if (failure) {
    if (LOCAL_HOSTS.has(url.hostname)) {
      await startDocker(docker, log);
      await startContainer(docker, container, port, log);
    }
    log(`[MAFED Start] Waiting for the database at ${address}...`);
    const deadline = Date.now() + waitMs;
    while ((failure = await queryDatabase(databaseUrl))) {
      throwIfPermanent(failure);
      if (Date.now() >= deadline) {
        throw new Error(`[MAFED Start] The database at ${address} did not answer within ${Math.round(waitMs / 1000)} seconds (${failure.code || failure.message}). Mafed was not started.`);
      }
      await sleep(500);
    }
  }
  log(`[MAFED Start] Database is ready at ${address}.`);
}
