import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HrWorkflowService } from '../../src/staff/hr-workflow.service.js';
import { ActorCode, SmisDomainError } from '@mafed/shared';

describe('HrWorkflowService (MOD-07, MOD-11, WF-05, WF-07, BR-021)', () => {
  let service: HrWorkflowService;
  let mockPrisma: any;
  let mockAudit: any;
  let mockOutbox: any;
  let mockFileValidation: any;
  let mockClamav: any;
  let mockStorage: any;
  let mockFileDownload: any;

  beforeEach(() => {
    mockPrisma = {
      employee: { count: vi.fn(), findUnique: vi.fn() },
      employmentContract: { findMany: vi.fn() },
      vacancy: { count: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
      leaveRequest: { count: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
      recruitmentApplication: { count: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
      department: { findFirst: vi.fn(), findMany: vi.fn() },
      interview: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
      evaluation: { upsert: vi.fn() },
      hiringDecision: { create: vi.fn() },
      employeeCredential: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
      userRole: { findMany: vi.fn().mockResolvedValue([]) },
      notification: { create: vi.fn(), createMany: vi.fn() },
      documentFile: { create: vi.fn() },
      $transaction: vi.fn(async (cb: any) => await cb(mockPrisma)),
    };

    mockAudit = { log: vi.fn().mockResolvedValue(undefined) };
    mockOutbox = { emit: vi.fn().mockResolvedValue(undefined) };
    mockFileValidation = {
      validate: vi.fn((buf: Buffer, mime: string, name: string) => ({
        buffer: buf,
        mimeType: mime,
        sizeBytes: buf.length,
        originalName: name,
      })),
    };
    mockClamav = { scan: vi.fn().mockResolvedValue({ isInfected: false }) };
    mockStorage = {
      save: vi.fn().mockResolvedValue({
        storageKey: 'file_123.pdf',
        sha256Checksum: 'a'.repeat(64),
        sizeBytes: 12,
      }),
    };
    mockFileDownload = {
      generateSignedToken: vi.fn().mockReturnValue({ token: 'sig', expiresAt: 99999999 }),
    };

    service = new HrWorkflowService(
      mockPrisma,
      mockAudit,
      mockOutbox,
      mockFileValidation,
      mockClamav,
      mockStorage,
      mockFileDownload,
    );
  });

  it('computes overview KPIs strictly from PostgreSQL aggregates', async () => {
    mockPrisma.employee.count.mockResolvedValueOnce(12).mockResolvedValueOnce(3);
    mockPrisma.employmentContract.findMany.mockResolvedValue([
      { contractType: 'Permanent', salaryEtb: 24000 },
      { contractType: 'FixedTerm', salaryEtb: 18000 },
    ]);
    mockPrisma.vacancy.count.mockResolvedValue(2);
    mockPrisma.leaveRequest.count.mockResolvedValue(4);
    mockPrisma.recruitmentApplication.count.mockResolvedValue(1);

    const overview = await service.getOverview();
    expect(overview).toMatchObject({
      totalStaffCount: 12,
      fullTimeCount: 1,
      contractCount: 1,
      activeVacanciesCount: 2,
      pendingLeavesCount: 4,
      pendingDirectorHiringCount: 1,
      facultyRetentionPct: 80,
      monthlyPayrollEtb: 42000,
    });
  });

  it('blocks HR Officer (ACT-06) from approving final hiring decisions under BR-021', async () => {
    await expect(
      service.recordDirectorHiringDecision(
        'app-1',
        { decision: 'Approved' },
        'hr-user-1',
        ActorCode.ACT_06,
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('allows School Director (ACT-03) to approve AwaitingDirectorApproval application (transitioning to Approved) and notifies HR', async () => {
    mockPrisma.recruitmentApplication.findUnique.mockResolvedValue({
      id: 'app-1',
      status: 'AwaitingDirectorApproval',
      candidate: { person: { firstName: 'Dawit', lastName: 'Bekele', primaryEmail: 'dawit@example.com' } },
      vacancy: { title: 'Physics Lecturer' },
    });
    mockPrisma.userRole.findMany.mockResolvedValue([{ userId: 'hr-user-1' }]);
    mockPrisma.hiringDecision.create.mockResolvedValue({ id: 'hd-1', decision: 'Approved' });
    mockPrisma.recruitmentApplication.update.mockResolvedValue({ id: 'app-1', status: 'Approved' });

    const res = await service.recordDirectorHiringDecision(
      'app-1',
      { decision: 'Approved' },
      'dir-user-1',
      ActorCode.ACT_03,
    );

    expect(res.application.status).toBe('Approved');
    expect(mockPrisma.notification.createMany).toHaveBeenCalledTimes(1);
    expect(mockPrisma.notification.createMany.mock.calls[0][0].data.map((n: any) => n.recipientUserId)).toEqual(['hr-user-1']);
    expect(mockAudit.log).toHaveBeenCalled();
  });

  it('blocks self-substitution and duplicate decisions on leave requests', async () => {
    mockPrisma.leaveRequest.findUnique.mockResolvedValueOnce({
      id: 'lv-1',
      employeeId: 'emp-1',
      status: 'Submitted',
      startDate: new Date('2026-12-01'),
      endDate: new Date('2026-12-03'),
      leaveType: 'Annual',
      employee: { person: { userAccount: { id: 'u-emp-1' } } },
    });

    await expect(
      service.decideLeave(
        'lv-1',
        { decision: 'Approved', substituteEmployeeId: 'emp-1' },
        'hr-1',
        ActorCode.ACT_06,
      ),
    ).rejects.toThrow('Substitute teacher cannot be the employee requesting leave.');

    mockPrisma.leaveRequest.findUnique.mockResolvedValueOnce({
      id: 'lv-2',
      employeeId: 'emp-1',
      status: 'Approved',
      employee: { person: { userAccount: null } },
    });

    await expect(
      service.decideLeave('lv-2', { decision: 'Rejected', reason: 'Late conflict check' }, 'hr-1', ActorCode.ACT_06),
    ).rejects.toThrow('already finalized');
  });

  it('verifies credential and records MoE certification + verifier attribution', async () => {
    mockPrisma.employeeCredential.findUnique.mockResolvedValue({
      id: 'cred-1',
      status: 'PendingVerification',
    });
    mockPrisma.employeeCredential.update.mockResolvedValue({
      id: 'cred-1',
      status: 'Verified',
      moeEquivalenceCertified: true,
    });

    const updated = await service.verifyCredential(
      'cred-1',
      { status: 'Verified', moeEquivalenceCertified: true },
      'hr-1',
      ActorCode.ACT_06,
    );

    expect(updated.status).toBe('Verified');
    expect(updated.moeEquivalenceCertified).toBe(true);
    expect(mockAudit.log).toHaveBeenCalled();
  });

  it('validates and stores uploaded HR documents cleanly through FileValidationService + ClamAV + Storage', async () => {
    mockPrisma.documentFile.create.mockResolvedValue({
      id: 'doc-99',
      originalFilename: 'cv.pdf',
      mimeType: 'application/pdf',
    });

    const res = await service.uploadHrDocument(
      {
        originalFilename: 'cv.pdf',
        mimeType: 'application/pdf',
        contentBase64: Buffer.from('%PDF-1.4\nhello').toString('base64'),
      },
      'hr-1',
      ActorCode.ACT_06,
    );

    expect(res.documentFileId).toBe('doc-99');
    expect(res.downloadUrl).toContain('/api/v1/files/doc-99/download');
    expect(mockFileValidation.validate).toHaveBeenCalled();
    expect(mockClamav.scan).toHaveBeenCalled();
    expect(mockStorage.save).toHaveBeenCalled();
  });

  it('requires Director Approved before issuing offer and onboards OfferAccepted with activation invite', async () => {
    mockPrisma.recruitmentApplication.findUnique.mockResolvedValueOnce({
      id: 'app-2',
      status: 'UnderReview',
      vacancy: { title: 'Chemistry Teacher' },
      candidate: { person: { firstName: 'Saron', lastName: 'Tadesse', primaryEmail: 'saron@example.com' } },
    });

    await expect(
      service.issueEmploymentOffer(
        'app-2',
        { salaryEtb: 25000, contractType: 'Permanent', startDate: '2026-12-10' },
        'hr-1',
        ActorCode.ACT_06,
      ),
    ).rejects.toThrow('Approved');

    const mockMailer = {
      isConfigured: vi.fn().mockReturnValue(false),
      sendActivationInvite: vi.fn().mockResolvedValue({
        sent: false,
        status: 'SMTP_NOT_CONFIGURED',
        error: 'SMTP credentials missing',
      }),
    };
    const mockAccountSvc = {
      generateSecureToken: vi.fn().mockReturnValue({
        rawToken: 'tok-raw-123',
        tokenHash: 'tok-hash-123',
        expiresAt: new Date(Date.now() + 72 * 3600000),
      }),
      hashToken: vi.fn().mockReturnValue('tok-hash-123'),
    };
    const onboardingPrisma: any = {
      ...mockPrisma,
      recruitmentApplication: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'app-ok',
          vacancyId: 'vac-1',
          status: 'OfferAccepted',
          teachingMajor: 'Mathematics',
          experienceYears: 5,
          qualificationsVerified: true,
          offerSalaryEtb: 28000,
          offerContractType: 'Permanent',
          offerStartDate: new Date('2026-12-15'),
          vacancy: {
            id: 'vac-1',
            title: 'Senior Mathematics Teacher',
            departmentId: 'dept-math',
            subjectId: 'subj-math',
            requiredMajor: 'Mathematics',
            openingsCount: 1,
            publishedAnnouncementId: 'ann-1',
          },
          candidate: {
            id: 'cand-1',
            cvFileId: 'file-1',
            qualificationSummary: 'M.Sc. Mathematics',
            person: {
              id: 'person-1',
              firstName: 'Abebe',
              lastName: 'Kebede',
              primaryEmail: 'abebe.math@example.com',
              primaryPhone: '+251911223344',
              employee: null,
              userAccount: null,
            },
          },
        }),
        update: vi.fn().mockResolvedValue({ id: 'app-ok', status: 'Hired' }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        count: vi.fn().mockResolvedValue(1),
      },
      role: { findUnique: vi.fn().mockResolvedValue({ id: 'role-t', code: ActorCode.ACT_08 }) },
      department: { findUnique: vi.fn().mockResolvedValue({ id: 'dept-math', name: 'Mathematics' }) },
      employee: {
        count: vi.fn().mockResolvedValue(5),
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockResolvedValue({ id: 'emp-new', employeeCode: 'EMP-2026-0006', person: { firstName: 'Abebe', lastName: 'Kebede' } }),
      },
      userAccount: {
        findFirst: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockResolvedValue({
          id: 'user-new',
          username: 'abebe.kebede',
          status: 'PendingActivation',
          mustChangePassword: false,
        }),
      },
      employmentContract: { create: vi.fn() },
      userRole: { create: vi.fn() },
      activationToken: { create: vi.fn() },
      recruitmentStatusHistory: { create: vi.fn() },
      announcement: { update: vi.fn() },
      notification: { create: vi.fn().mockResolvedValue({ id: 'notif-1' }) },
      notificationDelivery: { create: vi.fn() },
      vacancy: { update: vi.fn() },
      $transaction: vi.fn(async (cb: any) => await cb(onboardingPrisma)),
    };

    const fullService = new HrWorkflowService(
      onboardingPrisma,
      mockAudit,
      mockOutbox,
      mockFileValidation,
      mockClamav,
      mockStorage,
      mockFileDownload,
      mockMailer as any,
      mockAccountSvc as any,
    );

    const onboarded = await fullService.onboardHiredCandidate('app-ok', {}, 'hr-1', ActorCode.ACT_06);
    expect(onboarded.employee.employeeCode).toBe('EMP-2026-0006');
    expect(onboarded.accountStatus).toBe('PendingActivation');
    expect(onboarded.mustChangePassword).toBe(false);
    expect(onboarded.emailDelivery.status).toBe('SMTP_NOT_CONFIGURED');
    expect(onboarded.emailDelivery.sent).toBe(false);
    expect(mockMailer.sendActivationInvite).toHaveBeenCalledWith(
      expect.objectContaining({
        toEmail: 'abebe.math@example.com',
        activationToken: 'tok-raw-123',
        purpose: 'Activation',
      }),
    );
    expect(mockMailer.sendActivationInvite.mock.calls[0]![0]).not.toHaveProperty('temporaryPassword');
    expect(onboardingPrisma.vacancy.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'Closed' } }),
    );
    expect(onboardingPrisma.announcement.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'Withdrawn' } }),
    );
    expect(onboardingPrisma.employee.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ jobTitle: 'Senior Mathematics Teacher' }) }),
    );

    // Regression (production REC-2026-0011): a vacancy title longer than employee.job_title (100) and a
    // qualification summary longer than employee_credential.qualification_name (180) must be fitted,
    // not inserted raw (PostgreSQL rejected the insert and rolled back the whole registration).
    const base = await onboardingPrisma.recruitmentApplication.findUnique();
    const longTitle =
      'Vacancy Announcement: Senior Physics Teacher  Position: Senior Physics Teacher Employment Type: Full-Time';
    onboardingPrisma.recruitmentApplication.findUnique.mockResolvedValueOnce({
      ...base,
      vacancy: { ...base.vacancy, title: longTitle },
      candidate: { ...base.candidate, qualificationSummary: 'M.Sc. '.repeat(60) },
    });
    onboardingPrisma.employee.create.mockClear();
    onboardingPrisma.employeeCredential = { create: vi.fn() };
    await fullService.onboardHiredCandidate('app-ok', {}, 'hr-1', ActorCode.ACT_06);
    const jobTitle = onboardingPrisma.employee.create.mock.calls[0][0].data.jobTitle as string;
    expect(jobTitle).toBe('Senior Physics Teacher');
    const qual = onboardingPrisma.employeeCredential.create.mock.calls[0][0].data.qualificationName as string;
    expect(qual.length).toBeLessThanOrEqual(180);

    // An explicit HR job title that cannot fit is a validation error, not a database failure.
    await expect(
      fullService.onboardHiredCandidate('app-ok', { jobTitle: 'x'.repeat(101) }, 'hr-1', ActorCode.ACT_06),
    ).rejects.toMatchObject({ httpStatus: 400 });
  });

  it('supports OnHold & Selected status updates, direct HR-to-applicant emails, resend, and logs to recruitmentEmailLog', async () => {
    const emailLogCreate = vi.fn().mockResolvedValue({ id: 'log-1' });
    const mockMailer = {
      isConfigured: vi.fn().mockReturnValue(true),
      getHrRecruitmentEmail: vi.fn().mockReturnValue('mafedacademyteam@gmail.com'),
      sendRecruitmentStageUpdate: vi.fn().mockResolvedValue({
        sent: true,
        status: 'SENT',
        messageId: 'msg-stage-1',
        senderEmail: 'mafedacademyteam@gmail.com',
        replyToEmail: 'mafedacademyteam@gmail.com',
        subject: 'Mafed Academy — Application REC-2026-0099 Update: OnHold',
        bodyPreview: 'Application placed on hold',
      }),
      sendHrDirectApplicantEmail: vi.fn().mockResolvedValue({
        sent: true,
        status: 'SENT',
        messageId: 'msg-direct-1',
        senderEmail: 'mafedacademyteam@gmail.com',
        replyToEmail: 'mafedacademyteam@gmail.com',
        subject: 'Mafed Academy HR (REC-2026-0099) — Document Clarification',
        bodyPreview: 'Please bring your original degree transcript.',
      }),
    };

    const statusPrisma: any = {
      ...mockPrisma,
      recruitmentApplication: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'app-99',
          applicationCode: 'REC-2026-0099',
          status: 'UnderReview',
          internalNotes: 'Pending transcript',
          vacancy: { title: 'Physics Teacher' },
          candidate: {
            person: {
              firstName: 'Hanna',
              lastName: 'Tesfaye',
              primaryEmail: 'hanna@example.com',
            },
          },
          interviews: [],
        }),
        update: vi.fn().mockImplementation(async ({ data }: any) => ({
          id: 'app-99',
          status: data.status,
        })),
      },
      recruitmentStatusHistory: { create: vi.fn() },
      recruitmentEmailLog: { create: emailLogCreate },
      userAccount: {
        findUnique: vi.fn().mockResolvedValue({
          email: 'hr@mafed.edu.et',
          username: 'hr_admin',
          person: { firstName: 'Helen', lastName: 'HR' },
        }),
      },
      $transaction: vi.fn(async (cb: any) => await cb(statusPrisma)),
    };

    const statusService = new HrWorkflowService(
      statusPrisma,
      mockAudit,
      mockOutbox,
      mockFileValidation,
      mockClamav,
      mockStorage,
      mockFileDownload,
      mockMailer as any,
    );

    const holdRes = await statusService.updateApplicationStatus(
      'app-99',
      { status: 'OnHold', comment: 'Awaiting semester schedule finalization.' },
      'hr-1',
      ActorCode.ACT_06,
    );
    expect(holdRes.application.status).toBe('OnHold');
    expect(holdRes.emailDelivery?.sent).toBe(true);
    expect(emailLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          recipientEmail: 'hanna@example.com',
          replyToEmail: 'mafedacademyteam@gmail.com',
          stageAtDispatch: 'OnHold',
          deliveryStatus: 'SENT',
        }),
      }),
    );

    await expect(
      statusService.updateApplicationStatus('app-99', { status: 'Approved' }, 'hr-1', ActorCode.ACT_06),
    ).rejects.toThrow(SmisDomainError);

    const directRes = await statusService.communicateWithApplicant(
      'app-99',
      { subject: 'Document Clarification', message: 'Please bring your original degree transcript.' },
      'hr-1',
      ActorCode.ACT_06,
    );
    expect(directRes.emailDelivery.sent).toBe(true);
    expect(mockMailer.sendHrDirectApplicantEmail).toHaveBeenCalledWith(
      expect.objectContaining({ toEmail: 'hanna@example.com', senderName: 'Helen HR' }),
    );

    const resendRes = await statusService.resendApplicantNotification(
      'app-99',
      {},
      'hr-1',
      ActorCode.ACT_06,
    );
    expect(resendRes.emailDelivery.sent).toBe(true);
    expect(emailLogCreate).toHaveBeenCalledTimes(3);
  });
});
