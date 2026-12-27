import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { envSchema, validateEnv } from '../../src/config/env.config';
import { PasswordService } from '../../src/auth/password.service';

const apiRoot = path.resolve(import.meta.dirname, '../..');

function readSource(relativePath: string): string {
  return readFileSync(path.join(apiRoot, relativePath), 'utf8');
}

/** Remove comments so integrity scans inspect executable code, not prohibitions. */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

/** Remove string literals so integrity scans inspect structure, not messages. */
function stripStrings(source: string): string {
  return source
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, '``');
}

describe('Zero-Mock Integrity: Password Service', () => {
  const service = new PasswordService();

  it('never accepts a universal or master password', async () => {
    const hash = await service.hash('Valid!Password2026');

    expect(await service.verify('Valid!Password2026', hash)).toBe(true);
    expect(await service.verify('Mafed2026!Pass', hash)).toBe(false);
    expect(await service.verify('Mafed@Admin2026!', hash)).toBe(false);
    expect(await service.verify('admin', hash)).toBe(false);
    expect(await service.verify('', hash)).toBe(false);
  });

  it('contains no universal-password fallback in executable code', () => {
    const source = stripComments(readSource('src/auth/password.service.ts'));
    expect(source).not.toMatch(/universal|master.?password|backdoor/i);
    expect(source).toContain('argon2.verify(hash, password)');
  });
});

describe('Zero-Mock Integrity: Production Environment Guards', () => {
  const validProductionEnv = {
    NODE_ENV: 'production',
    ID_CARD_SIGNING_SECRET: 'k'.repeat(40),
    DATABASE_URL: 'postgresql://smis_app:real-password@db.internal:5432/smis',
    SESSION_SECRET: 'a-very-strong-production-session-secret-2026',
    COOKIE_SIGNING_SECRET: 'production-cookie-signing-secret-2026',
    TOKEN_ENCRYPTION_KEY: 'production-aes256-encryption-key-2026-secure',
    CSRF_SECRET: 'production-csrf-secret-2026-secure-value',
    BACKUP_ENCRYPTION_KEY: 'production-backup-key-2026-secure',
    TELEBIRR_WEBHOOK_SECRET: 'production-telebirr-webhook-secret-2026',
    CBE_BIRR_WEBHOOK_SECRET: 'production-cbe-webhook-secret-2026',
    CORS_ALLOWED_ORIGINS: 'https://mafed.edu.et',
    API_BASE_URL: 'https://api.mafed.edu.et/api/v1',
    WEB_BASE_URL: 'https://mafed.edu.et',
    CLAMAV_ENABLED: true,
    SMTP_HOST: 'smtp.real-provider.com',
    SMS_PROVIDER: 'ethiotelecom',
    KELEME_AI_PROVIDER: 'google_gemini',
    TELEBIRR_API_KEY: 'real-telebirr-api-key-2026',
    CBE_BIRR_SECRET_KEY: 'real-cbe-secret-key-2026',
  };

  it('accepts a fully configured production environment', () => {
    expect(() => validateEnv(validProductionEnv)).not.toThrow();
  });

  it.each([
    ['SMS_PROVIDER', { SMS_PROVIDER: 'mock' }],
    ['KELEME_AI_PROVIDER', { KELEME_AI_PROVIDER: 'mock' }],
    ['TELEBIRR_API_KEY', { TELEBIRR_API_KEY: '' }],
    ['CBE_BIRR_SECRET_KEY', { CBE_BIRR_SECRET_KEY: '' }],
    ['SESSION_SECRET', { SESSION_SECRET: 'dev_secret_please_change' }],
    ['CORS_ALLOWED_ORIGINS', { CORS_ALLOWED_ORIGINS: 'http://localhost:3000' }],
    ['SMTP_HOST', { SMTP_HOST: 'smtp.mailtrap.io' }],
    ['CLAMAV_ENABLED', { CLAMAV_ENABLED: false }],
    ['API_BASE_URL', { API_BASE_URL: 'http://localhost:4000/api/v1' }],
  ])('fails closed when %s is insecure', (field, override) => {
    const result = envSchema.safeParse({ ...validProductionEnv, ...override });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path[0] === field)).toBe(true);
    }
  });

  it('does not fail closed for development defaults', () => {
    const result = envSchema.safeParse({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://localhost:5432/smis',
      SESSION_SECRET: 'development-session-secret-at-least-32-chars',
    });
    expect(result.success).toBe(true);
  });
});

describe('Zero-Mock Integrity: Prisma Seed', () => {
  it('contains only reference data plus an env-driven bootstrap administrator', () => {
    const source = readSource('prisma/seed.ts');
    const structure = stripStrings(stripComments(source));
    expect(source).toContain('BOOTSTRAP_ADMIN_EMAIL');
    expect(source).toContain('BOOTSTRAP_ADMIN_PASSWORD');
    expect(structure).not.toMatch(/demo|sample|persona|fake/i);
  });

  it('confirms the legacy in-memory workflow engine and JSON store are permanently removed', () => {
    const legacyEnginePath = path.resolve(apiRoot, '../web/src/lib/server/workflow-engine.ts');
    const legacyJsonPath = path.resolve(apiRoot, '../web/storage/integrated_workflow_db.json');
    expect(existsSync(legacyEnginePath)).toBe(false);
    expect(existsSync(legacyJsonPath)).toBe(false);
  });
});
