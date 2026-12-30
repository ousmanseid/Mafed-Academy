/**
 * TEST COPY of Mafed: a second Mafed on this computer with its own database, files and made-up people.
 * It never opens the real database, and SMS, email and Keleme are off in it. Chapa is off unless started with `chapa`.
 *
 *   node scripts/test-copy.mjs          start it (the first time also builds and fills it)
 *   node scripts/test-copy.mjs chapa    start it with online payment in Chapa's TEST mode (pretend money) and school fees
 *   node scripts/test-copy.mjs reset    throw its data away and begin again with the made-up school
 *   node scripts/test-copy.mjs build    rebuild its programs after the code changed
 *
 * See docs/TEST_COPY.md for the sign-ins and the steps to test.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { assertPortAvailable, killChildTree } from './startup-guard.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const api = join(root, 'apps/api');
const web = join(root, 'apps/web');
const worker = join(root, 'apps/worker');

// Fixed on purpose: no setting can point the test copy at the real database (port 5434).
const CONTAINER = 'mafed-test-copy-db';
const VOLUME = 'mafed_test_copy_data';
const DB = { port: 5436, name: 'mafed_test_copy', user: 'mafed_test', password: 'mafed_test_local' };
const DB_URL = `postgresql://${DB.user}:${DB.password}@127.0.0.1:${DB.port}/${DB.name}`;
const API_PORT = 4100;
const WEB_PORT = 3100;
const API_URL = `http://127.0.0.1:${API_PORT}/api/v1`;
// 127.0.0.1 and not localhost: the real Mafed's sign-ins belong to localhost, so the two never mix.
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;
const FILES = join(api, 'storage/test-copy');
const WEB_DIST = '.next-test-copy';
const only = (name) => `test-copy-only-${name}-0123456789abcdef0123456789`;

const settings = {
  NODE_ENV: 'development', TZ: 'Africa/Addis_Ababa', PORT: String(API_PORT), API_PORT: String(API_PORT), WEB_PORT: String(WEB_PORT),
  API_BASE_URL: API_URL, NEXT_PUBLIC_API_URL: '', WEB_BASE_URL: WEB_URL, PUBLIC_WEB_BASE_URL: WEB_URL, CORS_ALLOWED_ORIGINS: WEB_URL,
  DATABASE_URL: DB_URL, DIRECT_URL: DB_URL, MIGRATION_DATABASE_URL: DB_URL, AI_READONLY_DATABASE_URL: DB_URL,
  BACKUP_RECOVERY_DATABASE_URL: '', BACKUP_RESTORE_TARGET_URL: '',
  REDIS_URL: '', REDIS_HOST: '127.0.0.1', REDIS_PORT: '6399', REDIS_PASSWORD: '', REDIS_DB: '0',
  SESSION_SECRET: only('session'), COOKIE_SIGNING_SECRET: only('cookie'), TOKEN_ENCRYPTION_KEY: only('token'), CSRF_SECRET: only('csrf'),
  ID_CARD_SIGNING_SECRET: only('card'), BACKUP_ENCRYPTION_KEY: only('backup'),
  TELEBIRR_WEBHOOK_SECRET: only('telebirr'), CBE_BIRR_WEBHOOK_SECRET: only('cbe'),
  STORAGE_DRIVER: 'local_disk', LOCAL_STORAGE_ROOT: join(FILES, 'uploads'), BACKUP_STORAGE_PATH: join(FILES, 'backups'),
  CLAMAV_ENABLED: 'false', CLAMAV_HOST: '127.0.0.1',
  SMTP_HOST: '127.0.0.1', SMTP_PORT: '9', SMTP_USER: '', SMTP_PASS: '', SMTP_REPLY_TO: '', IMAP_HOST: '', IMAP_USER: '', IMAP_PASS: '', IMAP_AUTO_SYNC: 'false',
  SMTP_FROM_EMAIL: 'test@mafed.test', HR_RECRUITMENT_EMAIL: 'test@mafed.test', CONTACT_RECEIVER_EMAIL: 'test@mafed.test',
  SUPER_ADMIN_ALERT_EMAIL: 'test@mafed.test', SECURITY_ALERT_EMAIL: '',
  SMS_GATEWAY_URL: '', SMS_API_KEY: '', TELEBIRR_API_KEY: '', CBE_BIRR_SECRET_KEY: '',
  CHAPA_MODE: 'test', CHAPA_API_BASE_URL: 'http://127.0.0.1:9', CHAPA_PUBLIC_KEY: '', CHAPA_SECRET_KEY: '', CHAPA_ENCRYPTION_KEY: '', CHAPA_WEBHOOK_SECRET: '', CHAPA_CALLBACK_URL: '', CHAPA_RETURN_URL: '',
  KELEME_AI_ENABLED: 'false', KELEME_AI_API_KEY: '', KELEME_AI_BASE_URL: '', KELEME_LOCAL_ENDPOINT: 'http://127.0.0.1:9', ALERT_WEBHOOK_URL: '', METRICS_TOKEN: '',
  RATE_LIMIT_GLOBAL_MAX: '1000', RATE_LIMIT_AUTH_MAX: '50',
  BOOTSTRAP_ADMIN_USERNAME: '', BOOTSTRAP_ADMIN_PASSWORD: '', BOOTSTRAP_ADMIN_TOKEN: '',
  NEXT_DIST_DIR: WEB_DIST, NEXT_PUBLIC_MAFED_TEST_COPY: 'true',
};
/**
 * Chapa's test mode: only the two test keys are taken from apps/api/.env. A key that is not a test key is refused here,
 * and again by Mafed itself.
 */
function useChapaTestMode() {
  const text = readFileSync(join(api, '.env'), 'utf8');
  const value = (name) => new RegExp(`^${name}=["']?([^"'\\r\\n]+)`, 'm').exec(text)?.[1]?.trim() ?? '';
  const secret = value('CHAPA_SECRET_KEY');
  if (!secret) throw new Error('CHAPA_SECRET_KEY is missing in apps/api/.env.');
  if (!/^CHAPA_TEST_|_TEST-/i.test(secret)) throw new Error('The Chapa key in apps/api/.env is not a TEST key. Nothing was started.');
  Object.assign(settings, {
    CHAPA_API_BASE_URL: 'https://api.chapa.global', CHAPA_SECRET_KEY: secret, CHAPA_ENCRYPTION_KEY: value('CHAPA_ENCRYPTION_KEY'),
    CHAPA_ENABLED_METHODS: value('CHAPA_ENABLED_METHODS') || 'telebirr,cbebirr,cbe',
  });
}
if (process.argv[2] === 'chapa') useChapaTestMode();
/** Anything secret or outward-looking in the real settings files that is not replaced above is emptied. */
function testEnv() {
  const env = { ...process.env, ...settings };
  for (const file of ['.env', 'apps/api/.env', 'apps/web/.env', 'apps/web/.env.local', 'apps/worker/.env', 'apps/worker/.env.local']) {
    if (!existsSync(join(root, file))) continue;
    for (const [, key] of readFileSync(join(root, file), 'utf8').matchAll(/^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=/gm)) {
      if (!(key in settings) && /KEY|SECRET|PASS|TOKEN|URL|HOST|ENDPOINT|WEBHOOK/.test(key)) env[key] = '';
    }
  }
  return env;
}
const env = testEnv();
/** Next.js chooses its mode itself: with NODE_ENV=development its build fails. */
const webEnv = { ...env, NODE_ENV: 'production' };
const BUILT = join(api, 'build/test-copy-built');

const say = (text) => console.log(`[Test copy] ${text}`);
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const psql = (sql, db = 'postgres') => docker('exec', CONTAINER, 'psql', '-U', DB.user, '-d', db, '-v', 'ON_ERROR_STOP=1', '-Atc', sql);
function node(args, cwd, label) {
  const run = spawnSync(process.execPath, args, { cwd, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(`${label} failed:\n${`${run.stdout}\n${run.stderr}`.slice(-3000)}`);
}
const nodeAsync = (args, cwd, label, useEnv = env) => new Promise((done, fail) => {
  const child = spawn(process.execPath, args, { cwd, env: useEnv, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (text) => (output = (output + text).slice(-3000)));
  child.on('error', fail);
  child.on('exit', (code) => (code === 0 ? done() : fail(new Error(`${label} failed:\n${output}`))));
});
const bin = (from, name) => createRequire(join(from, 'package.json')).resolve(name);

async function database() {
  const found = docker('ps', '-a', '--filter', `name=^${CONTAINER}$`, '--format', '{{.State}}');
  if (!found) {
    docker('run', '-d', '--name', CONTAINER, '--memory', '512m', '-p', `127.0.0.1:${DB.port}:5432`, '-v', `${VOLUME}:/var/lib/postgresql/data`,
      '-e', `POSTGRES_USER=${DB.user}`, '-e', `POSTGRES_PASSWORD=${DB.password}`, '-e', 'POSTGRES_DB=postgres', 'postgres:16-alpine');
  } else if (found !== 'running') docker('start', CONTAINER);
  for (let i = 0; ; i += 1) {
    try {
      // Over TCP: while a new database prepares itself it answers inside the container only.
      docker('exec', CONTAINER, 'pg_isready', '-h', '127.0.0.1', '-U', DB.user);
      return;
    } catch (error) {
      if (i > 60) throw error;
      await sleep(500);
    }
  }
}
const isFilled = () =>
  psql(`SELECT count(*) FROM pg_database WHERE datname='${DB.name}'`) === '1' &&
  psql("SELECT to_regclass('public.system_config') IS NOT NULL", DB.name) === 't' &&
  psql("SELECT count(*) FROM system_config WHERE key='test_copy.ready'", DB.name) === '1';

async function fill() {
  say('Filling it with the made-up school...');
  psql(`DROP DATABASE IF EXISTS ${DB.name} WITH (FORCE)`);
  psql(`CREATE DATABASE ${DB.name}`);
  rmSync(FILES, { recursive: true, force: true });
  node([bin(api, 'prisma/build/index.js'), 'migrate', 'deploy'], api, 'Creating the tables');
  process.chdir(api);
  const { seedYear, seedSchool } = await import('./test-copy/seed.mjs');
  await seedYear(DB_URL);
  node(['build/seed/seed.js'], api, 'Adding grades and subjects');
  const { yearId, gradeId, userId } = await seedSchool(DB_URL);
  // Mafed's own rules decide who passed Grade 10.
  const load = (file) => import(pathToFileURL(join(api, 'build', file)).href);
  const { PrismaService } = await load('database/prisma.service.js');
  const { AuditLogService } = await load('audit/audit-log.service.js');
  const { AcademicProgressionService } = await load('examinations/academic-progression.service.js');
  const prisma = new PrismaService({ get: (key) => (key === 'DATABASE_URL' ? DB_URL : undefined) });
  await prisma.$connect();
  await new AcademicProgressionService(prisma, new AuditLogService(prisma)).evaluateAcademicYearGrade(yearId, gradeId, userId);
  await prisma.$disconnect();
  psql("INSERT INTO system_config (key,value_json,category,updated_at) VALUES ('test_copy.ready','true','General',now())", DB.name);
}

/** The staff roles added later; a test copy that was filled before gets them too. */
async function moreStaff() {
  process.chdir(api);
  const { seedMoreStaff } = await import('./test-copy/seed.mjs');
  const added = await seedMoreStaff(DB_URL);
  if (added) say(`Added ${added} made-up staff sign-ins.`);
}

/** School fees and one bill for every made-up student, made by Mafed's own billing. Done only once. */
async function fees() {
  process.chdir(api);
  const { seedFees } = await import('./test-copy/seed.mjs');
  const { billEnrollmentFeesTx } = await import(pathToFileURL(join(api, 'build/finance/enrollment-billing.js')).href);
  const bills = await seedFees(DB_URL, billEnrollmentFeesTx);
  if (bills) say(`Made school fees and ${bills} bills.`);
}

const isBuilt = () => existsSync(BUILT) && existsSync(join(worker, 'dist/main.js'));
/** Its own output folders: the programs the real Mafed runs are not touched. */
async function build() {
  say('Building its programs (a few minutes)...');
  rmSync(BUILT, { force: true });
  const tsc = join(dirname(bin(root, 'typescript/package.json')), 'bin/tsc');
  // Next.js adds its output folder to these two files; the project's own versions are put back.
  const kept = ['tsconfig.json', 'next-env.d.ts'].map((f) => join(web, f)).filter(existsSync).map((f) => [f, readFileSync(f)]);
  try {
    // The website and the API do not depend on each other. Both finish before the files are put back.
    const results = await Promise.allSettled([
      nodeAsync([bin(web, 'next/dist/bin/next'), 'build'], web, 'Building the website', webEnv),
      nodeAsync([tsc, '-p', 'tsconfig.json', '--outDir', 'build', '--incremental', 'false'], api, 'Building the API'),
      nodeAsync([tsc, 'prisma/seed.ts', '--ignoreConfig', '--outDir', 'build/seed', '--rootDir', 'prisma', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', '--target', 'ES2022', '--skipLibCheck', '--types', 'node'], api, 'Building the reference data'),
    ]);
    const failed = results.find((r) => r.status === 'rejected');
    if (failed) throw failed.reason;
    writeFileSync(BUILT, new Date().toISOString());
  } finally {
    for (const [file, content] of kept) writeFileSync(file, content);
  }
}

async function start() {
  const children = [];
  let stopping = false;
  const stop = (code) => {
    if (stopping) return;
    stopping = true;
    children.forEach(killChildTree);
    process.exit(code);
  };
  process.on('SIGINT', () => stop(0));
  process.on('SIGTERM', () => stop(0));
  const service = (label, args, cwd, useEnv = env) => {
    const child = spawn(process.execPath, args, { cwd, env: useEnv, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (text) => process.stdout.write(String(text).replace(/^(?=.)/gm, `[test ${label}] `)));
    child.on('exit', (code) => {
      if (!stopping) console.error(`[Test copy] "${label}" stopped (${code}).`);
      stop(1);
    });
    children.push(child);
  };
  service('api', ['build/main.js'], api);
  service('worker', ['dist/main.js'], worker);
  service('web', [bin(web, 'next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', String(WEB_PORT)], web, webEnv);
  for (const url of [`${API_URL}/health/ready`, `${WEB_URL}/login`]) {
    for (let i = 0; !(await fetch(url).then((r) => r.ok, () => false)); i += 1) {
      if (i > 180) throw new Error(`${url} does not answer.`);
      await sleep(500);
    }
  }
  say(`Ready: ${WEB_URL}/login  (sign-ins: docs/TEST_COPY.md). Press Ctrl+C to stop.`);
}

const command = process.argv[2] ?? 'start';
try {
  if (!['start', 'chapa', 'reset', 'build'].includes(command)) throw new Error('Use: node scripts/test-copy.mjs [start | chapa | reset | build]');
  await assertPortAvailable(API_PORT, 'Test copy (stop it first)');
  await assertPortAvailable(WEB_PORT, 'Test copy (stop it first)');
  if (command === 'build' || !isBuilt()) await build();
  if (command !== 'build') {
    await database();
    if (command === 'reset' || !isFilled()) await fill();
    await moreStaff();
    if (command === 'chapa') await fees();
    if (command === 'start' || command === 'chapa') await start();
    else say('Reset done. Start it with: node scripts/test-copy.mjs');
  } else say('Build done.');
  if (command === 'reset' || command === 'build') process.exit(0);
} catch (error) {
  console.error(`[Test copy] ${error?.message ?? error}`);
  process.exit(1);
}
