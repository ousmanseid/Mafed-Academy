import { z } from 'zod';
import { isProductionSafeHttpsUrl } from '../common/public-web-url.js';

/**
 * MAFED Academy SMIS — Validated Environment Configuration
 * Source Authority: ARCHITECTURE.md Section 4, SC-30, CON-D
 */

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  TZ: z.string().default('Africa/Addis_Ababa'),
  PORT: z.coerce.number().int().positive().default(4000),
  API_BASE_URL: z.string().url().default('http://localhost:4000/api/v1'),
  WEB_BASE_URL: z.string().url().default('http://localhost:3000'),
  // Base for links in outgoing emails (contract, tracking, account setup); falls back to WEB_BASE_URL.
  PUBLIC_WEB_BASE_URL: z.string().url().optional(),

  // PostgreSQL 16 Isolated Roles (Table 5.21, SC-29)
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required for smis_app connection'),
  MIGRATION_DATABASE_URL: z.string().optional(),
  AI_READONLY_DATABASE_URL: z.string().optional(),

  // Redis (D-41)
  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.coerce.number().int().positive().default(6379),
  REDIS_PASSWORD: z.string().optional().default(''),
  REDIS_DB: z.coerce.number().int().min(0).default(0),

  // Session & Authentication (SC-11, SC-12)
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters for 256-bit entropy'),
  COOKIE_SIGNING_SECRET: z.string().min(16).default('cookie_signing_secret_dev_32_characters_min'),
  TOKEN_ENCRYPTION_KEY: z.string().min(32).default('aes256_encryption_key_dev_32_chars_min!'),

  // CORS & CSRF (SC-10)
  CORS_ALLOWED_ORIGINS: z.string().default('http://localhost:3000,http://127.0.0.1:3000'),
  CSRF_SECRET: z.string().min(16).default('csrf_secret_dev_32_chars_min_protection'),

  // Storage (SC-22..SC-24, D-40)
  STORAGE_DRIVER: z.enum(['local_disk', 's3_compatible']).default('local_disk'),
  LOCAL_STORAGE_ROOT: z.string().default('./storage/private_uploads'),
  MAX_UPLOAD_SIZE_BYTES: z.coerce.number().int().positive().default(10485760), // 10MB
  ALLOWED_UPLOAD_MIME_TYPES: z.string().default('application/pdf,image/jpeg,image/png'),

  // ClamAV Scanner (INT-09, SC-23)
  CLAMAV_HOST: z.string().default('localhost'),
  CLAMAV_PORT: z.coerce.number().int().positive().default(3310),
  CLAMAV_ENABLED: z.preprocess((val) => val === 'true' || val === true, z.boolean()).default(false),

  // Notifications (INT-01..INT-03)
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z
    .preprocess(
      (val) => (val === undefined || val === '' ? undefined : val === 'true' || val === '1' || val === true),
      z.boolean().optional(),
    ),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM_EMAIL: z.string().email().default('mafedacademyteam@gmail.com'),
  SMTP_FROM_NAME: z.string().default('Mafed Academy'),
  HR_RECRUITMENT_EMAIL: z.string().email().default('mafedacademyteam@gmail.com'),
  CONTACT_RECEIVER_EMAIL: z.string().email().default('mafedacademyteam@gmail.com'),
  // Where recipients' replies go; empty = the official school address (SMTP_FROM_EMAIL).
  SMTP_REPLY_TO: z.union([z.literal(''), z.string().email()]).optional().default(''),
  // Optional read-only IMAP settings for verifying incoming email and replies (falls back to SMTP_* on Gmail).
  IMAP_HOST: z.string().optional().default(''),
  IMAP_PORT: z.coerce.number().int().positive().optional().default(993),
  IMAP_SECURE: z
    .preprocess(
      (val) => (val === undefined || val === '' ? undefined : val === 'true' || val === '1' || val === true),
      z.boolean().optional(),
    ),
  IMAP_USER: z.string().optional().default(''),
  IMAP_PASS: z.string().optional().default(''),
  IMAP_AUTO_SYNC: z.enum(['true', 'false']).optional().default('true'),
  IMAP_SYNC_INTERVAL_MS: z.coerce.number().int().min(30000).optional().default(60000),
  IMAP_ALLOW_INSECURE_PLAINTEXT: z.enum(['true', 'false']).optional().default('false'),
  // Background retry of emails that failed temporarily (server busy or unreachable).
  EMAIL_AUTO_RETRY: z.enum(['true', 'false']).optional().default('true'),
  EMAIL_RETRY_INTERVAL_MS: z.coerce.number().int().min(30000).optional().default(120000),
  // ZERO-MOCK: simulated providers are not an accepted configuration value.
  SMS_PROVIDER: z.enum(['ethiotelecom', 'smsethiopia', 'twilio']).default('ethiotelecom'),
  // Used by the worker, which sends the SMS. All three are needed (see docs/INTEGRATIONS.md, INT-02).
  SMS_GATEWAY_URL: z.string().optional().default(''),
  SMS_API_KEY: z.string().optional().default(''),
  SMS_SENDER_ID: z.string().default('MAFED'),

  // Payment Gateways (INT-04..INT-06, SC-14..SC-18)
  TELEBIRR_API_KEY: z.string().optional().default(''),
  TELEBIRR_WEBHOOK_SECRET: z.string().default('dev_telebirr_secret_at_least_32_chars_len'),
  CBE_BIRR_SECRET_KEY: z.string().optional().default(''),
  CBE_BIRR_WEBHOOK_SECRET: z.string().default('dev_cbe_secret_at_least_32_chars_len'),
  // Chapa hosted checkout: TEST MODE ONLY. Live mode is not supported by this deployment; any other
  // value (or any LIVE credential, see chapaTestOnlyProblems) stops the API at startup.
  CHAPA_MODE: z.preprocess(
    (v) => (v === '' || v === undefined ? 'test' : String(v).trim().toLowerCase()),
    z.literal('test', { message: 'Only CHAPA_MODE=test is permitted; Chapa live mode is disabled.' }),
  ),
  CHAPA_PUBLIC_KEY: z.string().optional().default(''),
  CHAPA_SECRET_KEY: z.string().optional().default(''),
  CHAPA_ENCRYPTION_KEY: z.string().optional().default(''),
  CHAPA_WEBHOOK_SECRET: z.string().optional().default(''),
  CHAPA_API_BASE_URL: z.preprocess((v) => (v === '' ? undefined : v), z.string().url().default('https://api.chapa.global')),
  CHAPA_CALLBACK_URL: z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional()),
  CHAPA_RETURN_URL: z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional()),

  // Keleme AI (MOD-14, INT-11)
  KELEME_AI_ENABLED: z.preprocess((val) => val === 'true' || val === true, z.boolean()).default(true),
  // Short names are accepted (gemini, openai, ollama); the adapter reads the canonical value.
  KELEME_AI_PROVIDER: z.preprocess(
    (v) => {
      const clean = typeof v === 'string' ? v.trim().toLowerCase() : v;
      if (clean === '' || clean === undefined) return undefined;
      return clean === 'gemini' ? 'google_gemini' : clean === 'openai' ? 'openai_compatible' : clean === 'ollama' ? 'local_ollama' : clean;
    },
    z.enum(['local_ollama', 'google_gemini', 'openai_compatible']).default('local_ollama'),
  ),
  KELEME_AI_MODEL: z.string().default('gemini-1.5-flash'),
  KELEME_AI_API_KEY: z.string().optional().default(''),
  // Only used when KELEME_AI_PROVIDER=local_ollama; empty or absent is fine for Gemini / OpenAI-compatible.
  KELEME_LOCAL_ENDPOINT: z.preprocess((v) => (v === '' ? undefined : v), z.string().url().default('http://localhost:11434')),
  KELEME_AI_BASE_URL: z.string().optional().default(''),

  // Rate Limiting (SC-02, SC-33)
  RATE_LIMIT_GLOBAL_MAX: z.coerce.number().int().positive().default(100),
  RATE_LIMIT_AUTH_MAX: z.coerce.number().int().positive().default(5),
  RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
  // Per-client-IP cap on auth endpoints (a whole school can share one NAT address). The per
  // account+IP limit above (RATE_LIMIT_AUTH_MAX) and the per-account lockout still apply.
  RATE_LIMIT_AUTH_IP_MAX: z.coerce.number().int().positive().default(100),
  // Express "trust proxy": which proxy hops may set X-Forwarded-For (e.g. the Next.js server and
  // Nginx/Caddy on loopback or a private network). Anything else is treated as the client.
  TRUST_PROXY: z.string().default('loopback, linklocal, uniquelocal'),

  // Performance monitoring (see docs/PERFORMANCE_TARGETS_AND_MONITORING.md)
  PERF_MONITORING_ENABLED: z.enum(['true', 'false']).default('true'),
  SERVER_TIMING_ENABLED: z.enum(['true', 'false']).default('true'),
  SLOW_REQUEST_MS: z.coerce.number().int().positive().default(1000),
  SLOW_QUERY_MS: z.coerce.number().int().positive().default(500),
  // Bearer token for the Prometheus scrape endpoint GET /api/v1/metrics (disabled when empty)
  METRICS_TOKEN: z.string().optional().default(''),
  // Optional JSON webhook for PERF_ALERT notifications (Slack/Teams/incoming-webhook compatible relay)
  ALERT_WEBHOOK_URL: z.string().optional().default(''),
  ALERT_API_P95_MS: z.coerce.number().positive().default(1500),
  ALERT_API_ERROR_RATE: z.coerce.number().positive().default(0.02),
  ALERT_DB_P95_MS: z.coerce.number().positive().default(300),
  ALERT_POOL_SATURATION: z.coerce.number().positive().default(0.9),
  ALERT_EVENT_LOOP_P99_MS: z.coerce.number().positive().default(200),
  ALERT_HEAP_USED_RATIO: z.coerce.number().positive().default(0.85),
  ALERT_LCP_P95_MS: z.coerce.number().positive().default(4000),
  ALERT_SUSTAIN_EVALUATIONS: z.coerce.number().int().positive().default(10),
  SUPER_ADMIN_ALERT_EMAIL: z.string().email().default('mafedacademyteam@gmail.com'),

  // Backup (SC-32)
  BACKUP_ENCRYPTION_KEY: z.string().optional().default(''),
  // Keys of earlier snapshots, comma-separated: they can open old snapshots but never make new ones.
  BACKUP_ENCRYPTION_PREVIOUS_KEYS: z.string().optional().default(''),
  BACKUP_STORAGE_PATH: z.string().default('./storage/backups'),
  // A separate, empty database for restore tests. Never the live one.
  BACKUP_RECOVERY_DATABASE_URL: z.string().optional().default(''),

  // Switches read straight from the environment. A setting that is not listed here is dropped, so writing one of these
  // in the .env file had no effect.
  DATABASE_DRIVER: z.string().optional(),
  DATABASE_READ_CACHE: z.string().optional(),
  DATABASE_READ_REPEAT: z.string().optional(),
  DATABASE_READ_TRACE: z.string().optional(),
  PRISMA_LOG_QUERIES: z.string().optional(),
  SKIP_SCHEMA_DRIFT_CHECK: z.string().optional(),
  FEE_REMINDER_SWEEP: z.string().optional(),
  FEE_DISTRIBUTION_SWEEP: z.string().optional(),
  FEE_DISTRIBUTION_SWEEP_MS: z.string().optional(),
  CHAPA_RECONCILE_SWEEP: z.string().optional(),

  // Signs the code in the QR of student ID cards.
  ID_CARD_SIGNING_SECRET: z.string().optional().default(''),
}).superRefine((env, ctx) => {
  // Chapa TEST-MODE-ONLY guard: applies in every environment (development, test and production).
  // Messages name the setting only; credential values are never echoed.
  for (const issue of chapaTestOnlyProblems(env)) {
    ctx.addIssue({ code: 'custom', path: [issue.key], message: issue.message });
  }
}).superRefine((env, ctx) => {
  if (env.NODE_ENV !== 'production') return;

  const fail = (path: string, message: string) =>
    ctx.addIssue({ code: 'custom', path: [path], message });

  // SC-30 / ZERO-MOCK: simulated providers are rejected by the schema itself,
  // so no simulated mode can be selected in any environment.
  if (!env.TELEBIRR_API_KEY || env.TELEBIRR_API_KEY.length < 16) {
    fail('TELEBIRR_API_KEY', 'A real TELEBIRR_API_KEY is required in production.');
  }
  if (!env.CBE_BIRR_SECRET_KEY || env.CBE_BIRR_SECRET_KEY.length < 16) {
    fail('CBE_BIRR_SECRET_KEY', 'A real CBE_BIRR_SECRET_KEY is required in production.');
  }

  const developmentSecretPattern = /dev_|_dev_|development|mock|placeholder|replace_in_production|change_me/i;
  const productionSecrets: [keyof typeof env, string][] = [
    ['SESSION_SECRET', env.SESSION_SECRET],
    ['COOKIE_SIGNING_SECRET', env.COOKIE_SIGNING_SECRET],
    ['TOKEN_ENCRYPTION_KEY', env.TOKEN_ENCRYPTION_KEY],
    ['CSRF_SECRET', env.CSRF_SECRET],
    ['BACKUP_ENCRYPTION_KEY', env.BACKUP_ENCRYPTION_KEY],
    ['ID_CARD_SIGNING_SECRET', env.ID_CARD_SIGNING_SECRET],
    ['TELEBIRR_WEBHOOK_SECRET', env.TELEBIRR_WEBHOOK_SECRET],
    ['CBE_BIRR_WEBHOOK_SECRET', env.CBE_BIRR_WEBHOOK_SECRET],
  ];
  for (const [key, value] of productionSecrets) {
    if (!value || developmentSecretPattern.test(value)) {
      fail(String(key), 'Development, mock, or placeholder secrets are prohibited in production.');
    }
  }

  if (env.BACKUP_ENCRYPTION_KEY.trim().length < 32) {
    fail('BACKUP_ENCRYPTION_KEY', 'BACKUP_ENCRYPTION_KEY must be at least 32 characters.');
  }

  if (env.CORS_ALLOWED_ORIGINS.split(',').some((origin) => /localhost|127\.0\.0\.1/i.test(origin))) {
    fail('CORS_ALLOWED_ORIGINS', ' localhost/127.0.0.1 origins are prohibited in production.');
  }
  if (/mailtrap/i.test(env.SMTP_HOST)) {
    fail('SMTP_HOST', 'A live SMTP provider is required in production.');
  }
  if (!env.CLAMAV_ENABLED) {
    fail('CLAMAV_ENABLED', 'Malware scanning must be enabled in production.');
  }
  if (!isProductionSafeHttpsUrl(env.API_BASE_URL)) {
    fail('API_BASE_URL', 'A public HTTPS URL (non-localhost) is required for API_BASE_URL in production.');
  }
  if (!isProductionSafeHttpsUrl(env.WEB_BASE_URL)) {
    fail('WEB_BASE_URL', 'A public HTTPS URL (non-localhost) is required for WEB_BASE_URL in production.');
  }
  if (env.PUBLIC_WEB_BASE_URL && !isProductionSafeHttpsUrl(env.PUBLIC_WEB_BASE_URL)) {
    fail('PUBLIC_WEB_BASE_URL', 'A public HTTPS URL (non-localhost) is required for PUBLIC_WEB_BASE_URL in production.');
  }
});

/**
 * Chapa must stay in TEST mode: only TEST credentials, only Chapa's official API host (or a local
 * test double outside production). Shared by startup validation and the runtime client.
 */
export function chapaTestOnlyProblems(env: Record<string, unknown>): Array<{ key: string; message: string }> {
  const get = (k: string) => String(env[k] ?? '').trim();
  const problems: Array<{ key: string; message: string }> = [];
  const mode = get('CHAPA_MODE').toLowerCase();
  if (mode && mode !== 'test') {
    problems.push({ key: 'CHAPA_MODE', message: 'Only CHAPA_MODE=test is permitted; Chapa live mode is disabled.' });
  }
  const looksLive = (v: string) => /live/i.test(v);
  const isTest = (v: string) => /^CHAPA_TEST_/i.test(v) || /_TEST-/i.test(v);
  for (const key of ['CHAPA_SECRET_KEY', 'CHAPA_PUBLIC_KEY']) {
    const v = get(key);
    if (v && (looksLive(v) || !isTest(v))) {
      problems.push({ key, message: `${key} must be a Chapa TEST key (CHAPA_TEST_...); live keys are refused.` });
    }
  }
  const enc = get('CHAPA_ENCRYPTION_KEY');
  if (enc && (looksLive(enc) || (/^CHAPA_/i.test(enc) && !/^CHAPA_TEST_/i.test(enc)))) {
    problems.push({ key: 'CHAPA_ENCRYPTION_KEY', message: 'CHAPA_ENCRYPTION_KEY must be a Chapa TEST key; live keys are refused.' });
  }
  const base = get('CHAPA_API_BASE_URL');
  if (base) {
    let host = '';
    let protocol = '';
    try {
      const u = new URL(base);
      host = u.hostname.toLowerCase();
      protocol = u.protocol;
    } catch {
      host = '';
    }
    const official = protocol === 'https:' && (host === 'api.chapa.global' || host === 'api.chapa.co');
    const localDouble = get('NODE_ENV') !== 'production' && (host === '127.0.0.1' || host === 'localhost');
    if (!official && !localDouble) {
      problems.push({ key: 'CHAPA_API_BASE_URL', message: "CHAPA_API_BASE_URL must be Chapa's official API (https://api.chapa.global)." });
    }
  }
  return problems;
}

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv(rawEnv: Record<string, unknown> = process.env): EnvConfig {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Environment validation failed (SC-30, CON-D):\n${issues}`);
  }
  return result.data;
}
