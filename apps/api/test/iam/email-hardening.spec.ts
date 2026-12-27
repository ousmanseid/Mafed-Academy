import { describe, expect, it, vi } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { validateEnv } from '../../src/config/env.config.js';
import { IamMailerService } from '../../src/iam/iam-mailer.service.js';
import { GuardianManagementService } from '../../src/parents/guardian-management.service.js';
import { MonthlyObligationService } from '../../src/finance/monthly-obligation.service.js';

describe('Email System Hardening & Security Regressions', () => {
  it('strips CRLF from SMTP subject header and never redirects invalid recipients to school inbox', async () => {
    const sentPayloads: any[] = [];
    const mailer = new IamMailerService({
      get: (k: string) =>
        ({
          SMTP_HOST: 'smtp.example.org',
          SMTP_PORT: '587',
          SMTP_SECURE: 'false',
          SMTP_USER: 'sender@example.org',
          SMTP_PASS: 'app-secret-value',
          SMTP_FROM_EMAIL: 'mafedacademyteam@gmail.com',
        })[k] ?? '',
    } as any);
    (mailer as any).pooled = {
      key: 'mock',
      transporter: {
        sendMail: vi.fn(async (opts: any) => {
          sentPayloads.push(opts);
          return { messageId: '<m-1@example.org>', accepted: [opts.to], rejected: [], response: '250 OK' };
        }),
        close: vi.fn(),
      },
    };
    vi.spyOn(mailer as any, 'transporterFor').mockReturnValue((mailer as any).pooled.transporter);

    const bad = await mailer.sendMail({
      to: 'not-an-email',
      subject: 'Should fail',
      text: 'No redirect',
      html: '<p>No redirect</p>',
    });
    expect(bad.sent).toBe(false);
    expect(sentPayloads).toHaveLength(0);

    const ok = await mailer.sendMail({
      to: 'user@example.org',
      subject: 'Hello\r\nBcc: attacker@evil.test\nWorld',
      text: 'Safe body',
      html: '<p>Safe body</p>',
    });
    expect(ok.sent).toBe(true);
    expect(sentPayloads[0].subject).not.toMatch(/[\r\n]/);
    expect(sentPayloads[0].to).toBe('user@example.org');
  });

  it('redacts temporary passwords in bodyPreview and detects sensitive emails automatically', () => {
    const mailer = new IamMailerService({ get: () => '' } as any);
    expect((mailer as any).hasEmbeddedToken('One-Time Temporary Password: Abc123!@#XYZ')).toBe(true);
    expect((mailer as any).redactSensitiveUrls('Temporary Password: MySecretPass123!')).toBe(
      'Temporary Password: [REDACTED]',
    );
  });

  it('GuardianManagementService refuses phone-only merge onto an existing person with a different email', async () => {
    const existingStaffGuardian = {
      id: 'grd-hayat',
      personId: 'person-hayat',
      person: {
        firstName: 'Hayat',
        lastName: 'Staff',
        primaryEmail: 'mameali2040@gmail.com',
        primaryPhone: '0944478087',
        userAccount: null,
      },
    };
    const tx = {
      person: { create: vi.fn().mockResolvedValue({ id: 'person-new' }) },
      guardian: { create: vi.fn().mockResolvedValue({ id: 'grd-new' }) },
      userAccount: {
        create: vi.fn().mockResolvedValue({
          id: 'acct-new',
          username: 'seid.aragaw',
          email: 'birukyonas147@gmail.com',
          status: 'PendingActivation',
        }),
      },
      userRole: { create: vi.fn() },
      parentStudentLink: { updateMany: vi.fn(), create: vi.fn().mockResolvedValue({ id: 'link-1' }) },
      student: { update: vi.fn() },
    };
    const prisma = {
      role: { findUnique: vi.fn().mockResolvedValue({ id: 'role-grd' }) },
      guardian: {
        findFirst: vi.fn().mockResolvedValue(existingStaffGuardian),
        findUnique: vi.fn().mockResolvedValue({
          id: 'grd-new',
          personId: 'person-new',
          person: {
            firstName: 'Seid',
            lastName: 'Aragaw',
            primaryEmail: 'birukyonas147@gmail.com',
            primaryPhone: '+251944478087',
            userAccount: null,
          },
        }),
        update: vi.fn(),
      },
      person: { findFirst: vi.fn().mockResolvedValue(null) },
      userAccount: { findUnique: vi.fn().mockResolvedValue(null) },
      userRole: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn() },
      activationToken: { updateMany: vi.fn().mockResolvedValue({ count: 0 }), create: vi.fn(), findFirst: vi.fn().mockResolvedValue(null) },
      parentStudentLink: { findUnique: vi.fn().mockResolvedValue(null) },
      student: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'stu-1',
          studentCode: 'MAFED/2026/0099',
          person: { primaryEmail: 'student@example.org' },
        }),
      },
      $transaction: vi.fn(async (cb: any) => cb(tx)),
    } as any;
    const mailer = {
      sendActivationInvite: vi.fn().mockResolvedValue({ sent: true, status: 'SENT' }),
      sendGuardianNotice: vi.fn().mockResolvedValue({ sent: true, status: 'SENT' }),
    } as any;
    const svc = new GuardianManagementService(
      prisma,
      { log: vi.fn() } as any,
      { generateSecureToken: () => ({ rawToken: 'tok', tokenHash: 'h', expiresAt: new Date(Date.now() + 3600_000) }) } as any,
      mailer,
      { emit: vi.fn() } as any,
    );

    const res = await svc.provisionOrLinkGuardianForStudent(
      {
        studentId: 'stu-1',
        fullName: 'Seid Aragaw',
        email: 'birukyonas147@gmail.com',
        phone: '+251944478087',
        relationshipType: 'FATHER',
        isPrimary: true,
      },
      { userId: 'reg-1', actorCode: ActorCode.ACT_04 },
    );

    expect(res.reusedExistingGuardian).toBe(false);
    expect(tx.person.create).toHaveBeenCalledTimes(1);
    expect(tx.guardian.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ personId: 'person-new' }) }),
    );
  });

  it('env validation rejects localhost, IPv6 loopback, 0.0.0.0, and plain HTTP PUBLIC_WEB_BASE_URL in production', () => {
    const baseProd = {
      NODE_ENV: 'production',
      ID_CARD_SIGNING_SECRET: 'k'.repeat(40),
      DATABASE_URL: 'postgres://u:p@db.internal/app',
      API_BASE_URL: 'https://api.mafedacademy.edu.et/api/v1',
      WEB_BASE_URL: 'https://portal.mafedacademy.edu.et',
      SESSION_SECRET: 'a'.repeat(40),
      COOKIE_SIGNING_SECRET: 'b'.repeat(40),
      TOKEN_ENCRYPTION_KEY: 'c'.repeat(40),
      CSRF_SECRET: 'd'.repeat(40),
      BACKUP_ENCRYPTION_KEY: 'e'.repeat(40),
      TELEBIRR_API_KEY: 't'.repeat(24),
      TELEBIRR_WEBHOOK_SECRET: 'w'.repeat(32),
      CBE_BIRR_SECRET_KEY: 'k'.repeat(24),
      CBE_BIRR_WEBHOOK_SECRET: 'z'.repeat(32),
      CORS_ALLOWED_ORIGINS: 'https://portal.mafedacademy.edu.et',
      SMTP_HOST: 'smtp.gmail.com',
      CLAMAV_ENABLED: 'true',
    };
    for (const badUrl of [
      'http://localhost:3000',
      'https://127.0.0.1:3000',
      'https://[::1]:3000',
      'https://0.0.0.0:3000',
      'http://portal.mafedacademy.edu.et',
    ]) {
      expect(() => validateEnv({ ...baseProd, PUBLIC_WEB_BASE_URL: badUrl })).toThrow(/PUBLIC_WEB_BASE_URL/);
    }
    expect(() => validateEnv({ ...baseProd, PUBLIC_WEB_BASE_URL: 'https://portal.mafedacademy.edu.et' })).not.toThrow();
  });

  it('MonthlyObligationService.billEnrollment does not trigger notifyInvoice when notify=false', async () => {
    const svc = Object.create(MonthlyObligationService.prototype) as any;
    svc.logger = { log: vi.fn(), warn: vi.fn() };
    svc.notifyInvoice = vi.fn().mockResolvedValue(undefined);
    svc.feeVersionService = { getActiveFeeVersion: vi.fn().mockResolvedValue({ id: 'fv-1' }) };
    svc.feeItemService = {
      getFeeItemsByVersion: vi.fn().mockResolvedValue([
        { id: 'fi-1', category: 'Tuition', description: 'Tuition', amountEtb: 1000, gradeId: null, isRecurringMonthly: false },
      ]),
    };
    svc.prisma = {
      studentEnrollment: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'enr-1',
          studentId: 'stu-1',
          academicYearId: 'ay-1',
          gradeId: 'g-1',
          status: 'Active',
          student: { studentCode: 'MAFED/2026/0001' },
        }),
      },
      $transaction: vi.fn(async () => ({
        created: true,
        invoice: { id: 'inv-1', invoiceNumber: 'INV-1', totalAmountEtb: 1000, monthlyObligations: [] },
        billed: ['fi-1'],
        skipped: [],
      })),
    };
    const out = await svc.billEnrollment({ studentEnrollmentId: 'enr-1' }, 'u-1', { notify: false });
    expect(out.created).toBe(true);
    expect(svc.notifyInvoice).not.toHaveBeenCalled();
  });
});
