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

  it('includes Review, Accept Contract, and Decline Contract action links in employment offer email', async () => {
    const sendMailSpy = vi
      .spyOn((createHarness().service as any), 'sendMail')
      .mockResolvedValue({ sent: true, status: 'SENT', messageId: 'msg-offer-1' });
    const { service } = createHarness();
    const spy = vi.spyOn(service as any, 'sendMail').mockResolvedValue({
      sent: true,
      status: 'SENT',
      messageId: 'msg-offer-1',
    });
    sendMailSpy.mockRestore();

    const contractUrl = 'https://portal.mafed.test/vacancies/contract?token=abc123token';
    await service.sendEmploymentOfferEmail({
      toEmail: 'candidate@example.org',
      applicantName: 'Hanna Bekele',
      applicationCode: 'REC-2026-0101',
      vacancyTitle: 'Mathematics Teacher',
      departmentName: 'Mathematics',
      salaryEtb: 28000,
      contractType: 'Permanent',
      startDate: '2026-12-15',
      expiresAt: new Date('2026-12-22T12:00:00Z'),
      contractUrl,
      versionNo: 1,
    });

    expect(spy).toHaveBeenCalledTimes(1);
    const payload = spy.mock.calls[0][0] as any;
    expect(payload.sensitiveCredential).toBe(true);
    expect(payload.html).toContain('Mafed Academy');
    expect(payload.html).toContain('Hanna Bekele');
    expect(payload.html).toContain('Mathematics Teacher');
    expect(payload.html).toContain(contractUrl);
    expect(payload.html).toContain('action=accept');
    expect(payload.html).toContain('action=decline');
    expect(payload.html).toContain('Accept Contract');
    expect(payload.html).toContain('Decline Contract');
    expect(payload.text).toContain('Accept Contract:');
    expect(payload.text).toContain('Decline Contract:');
  });

  it('includes username, password setup link, login page link, and first-login instructions in activation invite', async () => {
    const { service } = createHarness({ WEB_BASE_URL: 'https://portal.mafed.test' });
    const spy = vi.spyOn(service as any, 'sendMail').mockResolvedValue({
      sent: true,
      status: 'SENT',
      messageId: 'msg-act-1',
    });

    await service.sendActivationInvite({
      toEmail: 'teacher@example.org',
      fullName: 'Dawit Mekonnen',
      username: 'dawit.mekonnen',
      roleTitle: 'Teacher',
      activationToken: 'raw_setup_token_xyz',
      temporaryPassword: 'Temp#Mafed2026!Qx',
      expiresAt: new Date('2026-12-20T12:00:00Z'),
      purpose: 'Activation',
    });

    expect(spy).toHaveBeenCalledTimes(1);
    const payload = spy.mock.calls[0][0] as any;
    expect(payload.sensitiveCredential).toBe(true);
    expect(payload.replyTo).toBe('mafedacademyteam@gmail.com');
    expect(payload.html).toContain('Dawit Mekonnen');
    expect(payload.html).toContain('dawit.mekonnen');
    expect(payload.html).toContain('Temp#Mafed2026!Qx');
    expect(payload.html).toContain('https://portal.mafed.test/activate?token=raw_setup_token_xyz');
    expect(payload.html).toContain('https://portal.mafed.test/login');
    expect(payload.html).toContain('First-login instructions');
    expect(payload.text).toContain('One-Time Temporary Password: Temp#Mafed2026!Qx');
    expect(payload.text).toContain('First-login instructions');
    expect(payload.text).toContain('https://portal.mafed.test/login');
  });

  it('honors SMTP_REPLY_TO in getReplyToEmail and sendActivationInvite, and sanitizes fromName', async () => {
    const { service } = createHarness({
      SMTP_REPLY_TO: 'admissions.desk@example.org',
      SMTP_FROM_NAME: 'Mafed "Academy"\r\nInjected',
    });
    expect(service.getReplyToEmail()).toBe('admissions.desk@example.org');
    expect(service.getFromName()).toBe('Mafed Academy Injected');

    const spy = vi.spyOn(service as any, 'sendMail').mockResolvedValue({ sent: true, status: 'SENT' });
    await service.sendActivationInvite({
      toEmail: 'teacher@example.org',
      fullName: 'Dawit Mekonnen',
      username: 'dawit.mekonnen',
      roleTitle: 'Teacher',
      activationToken: 'raw_setup_token_xyz',
      expiresAt: new Date('2026-12-20T12:00:00Z'),
      purpose: 'Activation',
    });
    expect((spy.mock.calls[0][0] as any).replyTo).toBe('admissions.desk@example.org');
  });

  it('redacts raw recruitment tracking tokens from AuditLog bodyPreview and retryPayload', async () => {
    const { service, audit } = createHarness();
    const rawTrackingToken = 'trk_secret_9876543210abcdef';
    const res = await service.sendRecruitmentApplicationConfirmation({
      toEmail: 'candidate@example.org',
      applicantName: 'Sara Alemu',
      applicationCode: 'REC-2026-0999',
      vacancyTitle: 'Physics Teacher',
      trackingUrl: `https://portal.mafed.test/vacancies/track?token=${rawTrackingToken}`,
    });
    expect(res.bodyPreview).toContain('[REDACTED');
    expect(res.bodyPreview).not.toContain(rawTrackingToken);
    const logged = JSON.stringify(audit.log.mock.calls[0][0]);
    expect(logged).not.toContain(rawTrackingToken);
    expect(audit.log.mock.calls[0][0].afterState.sensitiveCredential).toBe(true);
    expect(audit.log.mock.calls[0][0].afterState.retryPayload).toBeNull();
  });

  it('refuses to replay an email whose targetId already succeeded later and handles unconfigured verify()', async () => {
    const { service, prisma } = createHarness();
    const verify = await service.verifySmtpConnection();
    expect(verify.ok).toBe(false);

    prisma.auditLog.findUnique = vi.fn().mockResolvedValue({
      id: 'aud-fail-1',
      targetEntity: 'EmailDelivery',
      targetId: 'notice:1',
      createdAt: new Date('2026-12-20T08:00:00Z'),
      afterRedacted: {
        sensitiveCredential: false,
        retryPayload: { to: 'x@example.org', subject: 'Hi', text: 'Body', html: '<p>Body</p>' },
      },
    });
    prisma.auditLog.findFirst = vi.fn().mockResolvedValue({ id: 'aud-sent-2' });

    const replay = await service.retryEmailByAuditId('aud-fail-1', 'admin-1');
    expect(replay.duplicatePrevented).toBe(true);
    expect(replay.sent).toBe(true);
  });

  it('formats branded notification emails with notification dedupeKey', async () => {
    const { service } = createHarness();
    const spy = vi.spyOn(service as any, 'sendMail').mockResolvedValue({ sent: true, status: 'SENT' });
    await service.sendNotificationEmail({
      toEmail: 'parent@example.org',
      fullName: 'Almaz Tesfaye',
      category: 'Finance',
      title: 'Payment Confirmed',
      body: 'Receipt issued.',
      notificationId: 'notif-42',
    });
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        templateType: 'NOTIFICATION_FINANCE',
        dedupeKey: 'notification:notif-42',
        to: 'parent@example.org',
      }),
    );
  });

  it('sends contact inquiry replies directly to the original visitor with Reply-To and threading headers', async () => {
    const { service } = createHarness();
    const spy = vi.spyOn(service as any, 'sendMail').mockResolvedValue({
      sent: true,
      status: 'SENT',
      messageId: '<reply-1@mafed.test>',
    });

    await service.sendContactInquiryReply({
      toEmail: 'visitor@example.org',
      recipientName: 'Abebe Girma',
      referenceId: 'INQ-2026-AB12CD',
      originalSubject: 'Grade 9 Registration',
      originalMessage: 'When do admissions open?',
      originalSubmittedAt: '2026-12-20T12:00:00.000Z',
      originalMessageId: '<orig-1@gmail.com>',
      replyMessage: 'Registration is open now. Please visit the Admissions portal.',
      repliedByName: 'Mafed Admissions Officer',
      triggeredByUserId: 'user-adm-1',
    });

    expect(spy).toHaveBeenCalledTimes(1);
    const payload = spy.mock.calls[0][0] as any;
    expect(payload.to).toBe('visitor@example.org');
    expect(payload.replyTo).toBe('mafedacademyteam@gmail.com');
    expect(payload.subject).toBe('Re: Grade 9 Registration [INQ-2026-AB12CD]');
    expect(payload.inReplyTo).toBe('<orig-1@gmail.com>');
    expect(payload.references).toBe('<orig-1@gmail.com>');
    expect(payload.text).toContain('When do admissions open?');
    expect(payload.html).toContain('INQ-2026-AB12CD');
    expect(payload.templateType).toBe('CONTACT_INQUIRY_REPLY');
  });

  it('treats SMTP rejected recipients or empty accepted list as SEND_FAILED and records providerResponse on success', async () => {
    const { service, audit } = createHarness({
      SMTP_HOST: 'smtp.gmail.com',
      SMTP_USER: 'mafedacademyteam@gmail.com',
      SMTP_PASS: 'abcdefghijklmnop',
    });
    const sendMailMock = vi.fn().mockResolvedValueOnce({
      messageId: '<rej-1@gmail.com>',
      accepted: [],
      rejected: ['bad@example.org'],
      response: '550 5.1.1 User unknown',
    });
    vi.spyOn(service as any, 'transporterFor').mockReturnValue({ sendMail: sendMailMock, close: vi.fn() });

    const failRes = await service.sendMail({
      to: 'bad@example.org',
      subject: 'Hello',
      text: 'Test message body',
      html: '<p>Test message body</p>',
      templateType: 'GENERAL',
    });
    expect(failRes.sent).toBe(false);
    expect(failRes.status).toBe('SEND_FAILED');
    expect(failRes.error).toContain('rejected recipient');
    expect(audit.log.mock.calls[0][0].action).toBe('EMAIL_FAILED');

    sendMailMock.mockResolvedValueOnce({
      messageId: '<ok-1@gmail.com>',
      accepted: ['good@example.org'],
      rejected: [],
      response: '250 2.0.0 OK 12345',
    });
    const okRes = await service.sendMail({
      to: 'good@example.org',
      subject: 'Hello',
      text: 'Test message body',
      html: '<p>Test message body</p>',
      templateType: 'GENERAL',
    });
    expect(okRes.sent).toBe(true);
    expect(okRes.status).toBe('SENT');
    expect(audit.log.mock.calls[1][0].afterState.providerResponse).toBe('250 2.0.0 OK 12345');
  });
});
