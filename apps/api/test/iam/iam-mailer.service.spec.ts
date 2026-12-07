import { describe, expect, it, vi, afterEach } from 'vitest';
import { IamMailerService, OFFICIAL_SCHOOL_EMAIL, OFFICIAL_SCHOOL_NAME } from '../../src/iam/iam-mailer.service.js';

describe('IamMailerService Security & Configuration', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const createHarness = (overrides?: Record<string, string>) => {
    vi.stubEnv('SMTP_HOST', '');
    vi.stubEnv('SMTP_USER', '');
    vi.stubEnv('SMTP_PASS', '');
    // Keep the suite hermetic: a developer's local .env must not leak into the defaults under test.
    vi.stubEnv('SMTP_FROM_EMAIL', '');
    vi.stubEnv('HR_RECRUITMENT_EMAIL', '');
    vi.stubEnv('CONTACT_RECEIVER_EMAIL', '');
    vi.stubEnv('SUPER_ADMIN_ALERT_EMAIL', '');
    const env: Record<string, string> = {
      SMTP_HOST: '',
      SMTP_PORT: '465',
      SMTP_SECURE: 'true',
      SMTP_USER: '',
      SMTP_PASS: '',
      SMTP_FROM_EMAIL: OFFICIAL_SCHOOL_EMAIL,
      SMTP_FROM_NAME: OFFICIAL_SCHOOL_NAME,
      ...overrides,
    };
    const config = {
      get: vi.fn((k: string) => env[k]),
    } as any;
    const prisma = {
      auditLog: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    } as any;
    const audit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as any;

    const service = new IamMailerService(config, prisma, audit);
    return { service, audit, prisma };
  };

  it('defaults official school identity to mafedacademyteam@gmail.com', () => {
    const { service } = createHarness();
    expect(service.getOfficialEmail()).toBe('mafedacademyteam@gmail.com');
    expect(service.getContactReceiverEmail()).toBe('mafedacademyteam@gmail.com');
    expect(service.getHrRecruitmentEmail()).toBe('mafedacademyteam@gmail.com');
    expect(service.getSuperAdminAlertEmail()).toBe('mafedacademyteam@gmail.com');
    expect(service.getFromName()).toBe('Mafed Academy');
  });

  it('never persists temporary passwords or activation tokens into AuditLog EmailDelivery entries', async () => {
    const { service, audit } = createHarness();
    const secretTempPw = 'Temp#Secret9876!';
    const secretToken = 'raw_activation_token_abc123';

    const res = await service.sendStudentWelcomeCredentialsEmail({
      toEmail: 'student@example.org',
      studentName: 'Abebe Kebede',
      studentCode: 'MAFED/2026/0099',
      username: 'abebe.kebede',
      temporaryPassword: secretTempPw,
      gradeName: 'Grade 10',
      sectionName: '10-A',
      academicYearName: '2026/2027',
      activationToken: secretToken,
      credentialsExpiresAt: new Date(Date.now() + 72 * 3600_000),
    });

    expect(res.sent).toBe(false);
    expect(res.bodyPreview).toContain('[REDACTED');
    expect(res.bodyPreview).not.toContain(secretTempPw);
    expect(res.bodyPreview).not.toContain(secretToken);

    expect(audit.log).toHaveBeenCalledTimes(1);
    const logged = audit.log.mock.calls[0][0];
    const serialized = JSON.stringify(logged);
    expect(serialized).not.toContain(secretTempPw);
    expect(serialized).not.toContain(secretToken);
    expect(logged.afterState.sensitiveCredential).toBe(true);
    expect(logged.afterState.retryable).toBe(false);
    expect(logged.afterState.retryPayload).toBeNull();
  });
});
