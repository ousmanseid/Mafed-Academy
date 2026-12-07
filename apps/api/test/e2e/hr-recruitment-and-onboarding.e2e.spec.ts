import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import * as fs from 'node:fs/promises';
import { ActorCode, SmisDomainError } from '@mafed/shared';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { FileValidationService } from '../../src/storage/file-validation.service.js';
import { ClamavScannerService } from '../../src/storage/clamav-scanner.service.js';
import { PrivateStorageAdapter } from '../../src/storage/private-storage.adapter.js';
import { FileDownloadService } from '../../src/storage/file-download.service.js';
import { AccountService } from '../../src/auth/account.service.js';
import { PasswordService } from '../../src/auth/password.service.js';
import { SessionService } from '../../src/auth/session.service.js';
import { AuthController } from '../../src/auth/auth.controller.js';
import { MfaService } from '../../src/auth/mfa.service.js';
import { RateLimiterService } from '../../src/common/guards/rate-limiter.service.js';
import { AccountController } from '../../src/auth/account.controller.js';
import { IamMailerService } from '../../src/iam/iam-mailer.service.js';
import { AnnouncementService } from '../../src/communications/announcement.service.js';
import { HrWorkflowService } from '../../src/staff/hr-workflow.service.js';
import { PublicRecruitmentService } from '../../src/staff/public-recruitment.service.js';
import { StaffProfileService } from '../../src/staff/staff-profile.service.js';
import { TeacherSubjectAssignmentService } from '../../src/staff/teacher-subject-assignment.service.js';
import { TeacherOpsService } from '../../src/academic-ops/teacher-ops.service.js';
import { LeadershipOpsService } from '../../src/academic-ops/leadership-ops.service.js';
import { requireLocalTestDatabase } from '../support/local-test-database.js';

// Writes to a real database: refuse anything but an explicitly configured local test database,
// before any setup or cleanup runs (never DATABASE_URL / .env, which point at production).
const TEST_DATABASE_URL = requireLocalTestDatabase();

describe('Real PostgreSQL HR Recruitment, Existing Teacher & Assignment E2E Suite', () => {
  let prisma: PrismaService;
  let hrService: HrWorkflowService;
  let publicService: PublicRecruitmentService;
  let staffProfileService: StaffProfileService;
  let assignmentService: TeacherSubjectAssignmentService;
  let teacherOps: TeacherOpsService;
  let leadershipOps: LeadershipOpsService;
  let announcementService: AnnouncementService;
  let accountController: AccountController;
  let authController: AuthController;
  let sessionService: SessionService;

  let testDepartmentId: string;
  let mathSubjectId: string;
  let bioSubjectId: string;
  let sectionId: string;
  let academicYearId: string;
  let hrUserId: string;
  let directorUserId: string;
  let directorPersonId: string;

  const createdVacancyIds: string[] = [];
  const createdAnnouncementIds: string[] = [];
  const createdSubjectIds: string[] = [];
  const createdPersonIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdEmployeeIds: string[] = [];
  const createdStudentIds: string[] = [];
  const createdDocFileIds: string[] = [];
  const createdSectionIds: string[] = [];
  const createdGradeIds: string[] = [];
  const createdAcademicYearIds: string[] = [];

  const capturedInvites: Array<{
    toEmail: string;
    activationToken: string;
    username: string;
    temporaryPassword?: string;
  }> = [];

  const capturedContracts: Array<{ toEmail: string; token: string; versionNo?: number }> = [];
  const capturedEmails: Array<{ to: string; subject: string; html: string; text: string; templateType?: string }> = [];
  let spyMailer: IamMailerService;
  const originalSmtpPass = process.env.SMTP_PASS;
  const originalHrEmail = process.env.HR_RECRUITMENT_EMAIL;
  const originalSmtpFrom = process.env.SMTP_FROM_EMAIL;

  beforeAll(async () => {
    const mockConfig = {
      get: (key: string, defaultVal?: any) => {
        if (key === 'NODE_ENV') return 'test';
        if (key === 'DATABASE_URL') return TEST_DATABASE_URL;
        if (key === 'CLAMAV_ENABLED') return false;
        if (key === 'LOCAL_STORAGE_ROOT') return './storage/private_uploads_test';
        if (key === 'SMTP_PASS') return '';
        return defaultVal;
      },
    } as any;

    prisma = new PrismaService(mockConfig);
    await prisma.withRetry(() => prisma.$connect(), 3);
    // Clear SMTP_PASS and env email overrides after Prisma loads .env so E2E is hermetic and never dispatches real Gmail traffic
    delete process.env.SMTP_PASS;
    delete process.env.HR_RECRUITMENT_EMAIL;
    delete process.env.SMTP_FROM_EMAIL;

    const audit = new AuditLogService(prisma);
    const outbox = new OutboxService(prisma);
    const fileValidation = new FileValidationService(mockConfig);
    const clamav = new ClamavScannerService(mockConfig);
    const storage = new PrivateStorageAdapter(mockConfig);
    const fileDownload = new FileDownloadService(mockConfig);
    const accountService = new AccountService();
    const passwordService = new PasswordService();
    sessionService = new SessionService({ get: () => undefined } as any, prisma);

    // Real IamMailerService wrapped only to capture issued activation tokens & exercise honest unconfigured SMTP behavior
    spyMailer = new IamMailerService(mockConfig);
    const origSendMail = (spyMailer as any).sendMail.bind(spyMailer);
    vi.spyOn(spyMailer as any, 'sendMail').mockImplementation(async (opts: any) => {
      capturedEmails.push({
        to: opts.to,
        subject: opts.subject,
        html: opts.html,
        text: opts.text,
        templateType: opts.templateType,
      });
      return await origSendMail(opts);
    });
    const origActivation = spyMailer.sendActivationInvite.bind(spyMailer);
    vi.spyOn(spyMailer, 'sendActivationInvite').mockImplementation(async (params) => {
      capturedInvites.push({
        toEmail: params.toEmail,
        activationToken: params.activationToken,
        username: params.username,
        temporaryPassword: params.temporaryPassword,
      });
      return await origActivation(params);
    });
    // Capture the secure contract link the candidate receives (token travels only in this email).
    const origOffer = spyMailer.sendEmploymentOfferEmail.bind(spyMailer);
    vi.spyOn(spyMailer, 'sendEmploymentOfferEmail').mockImplementation(async (params: any) => {
      const token = new URL(params.contractUrl).searchParams.get('token') || '';
      capturedContracts.push({ toEmail: params.toEmail, token, versionNo: params.versionNo });
      return await origOffer(params);
    });

    hrService = new HrWorkflowService(
      prisma,
      audit,
      outbox,
      fileValidation,
      clamav,
      storage,
      fileDownload,
      spyMailer,
      accountService,
      passwordService,
    );
    publicService = new PublicRecruitmentService(
      prisma,
      audit,
      fileValidation,
      clamav,
      storage,
      spyMailer,
    );
    staffProfileService = new StaffProfileService(
      prisma,
      audit,
      spyMailer,
      accountService,
      sessionService,
      passwordService,
    );
    assignmentService = new TeacherSubjectAssignmentService(prisma, audit);
    teacherOps = new TeacherOpsService(prisma, audit, {} as any);
    leadershipOps = new LeadershipOpsService(prisma, audit, {} as any, {} as any, {} as any, assignmentService);
    announcementService = new AnnouncementService(prisma, audit, outbox);
    accountController = new AccountController(
      accountService,
      passwordService,
      sessionService,
      prisma,
      audit,
    );
    authController = new AuthController(
      passwordService,
      sessionService,
      new MfaService(),
      new RateLimiterService(mockConfig),
      prisma,
      audit,
    );

    const tag = `hr_e2e_${Date.now().toString(36)}`;
    const dept = await prisma.department.findFirst({ orderBy: { name: 'asc' } });
    expect(dept).toBeTruthy();
    testDepartmentId = dept!.id;

    // Ensure two subjects in same department exist for qualification enforcement testing
    const mathSubj = await prisma.subject.create({
      data: {
        departmentId: testDepartmentId,
        code: `MATH_${tag.slice(-6).toUpperCase()}`,
        name: `Applied Mathematics ${tag}`,
        isActive: true,
      },
    });
    const bioSubj = await prisma.subject.create({
      data: {
        departmentId: testDepartmentId,
        code: `BIO_${tag.slice(-6).toUpperCase()}`,
        name: `Cellular Biology ${tag}`,
        isActive: true,
      },
    });
    mathSubjectId = mathSubj.id;
    bioSubjectId = bioSubj.id;
    createdSubjectIds.push(mathSubjectId, bioSubjectId);

    let yearRow =
      (await prisma.academicYear.findFirst({ where: { isCurrent: true } })) ||
      (await prisma.academicYear.findFirst());
    if (!yearRow) {
      yearRow = await prisma.academicYear.create({
        data: {
          code: `E2E-${tag.slice(-6)}`,
          name: `E2E Academic Year ${tag.slice(-6)}`,
          startDate: new Date('2026-09-01'),
          endDate: new Date('2027-06-30'),
          isCurrent: true,
        },
      });
      createdAcademicYearIds.push(yearRow.id);
    }
    expect(yearRow).toBeTruthy();
    academicYearId = yearRow!.id;

    let secRow = await prisma.section.findFirst();
    if (!secRow) {
      let grade =
        (await prisma.grade.findFirst({ where: { gradeNumber: 10 } })) ||
        (await prisma.grade.findFirst());
      if (!grade) {
        grade = await prisma.grade.create({
          data: { gradeNumber: 10, name: 'Grade 10', requiresStream: false },
        });
        createdGradeIds.push(grade.id);
      }
      secRow = await prisma.section.create({
        data: {
          academicYearId,
          gradeId: grade.id,
          name: `E2E-${tag.slice(-4)}`,
          capacity: 40,
        },
      });
      createdSectionIds.push(secRow.id);
    }
    sectionId = secRow.id;

    const hrRole = await prisma.role.findUnique({ where: { code: ActorCode.ACT_06 } });
    const dirRole = await prisma.role.findUnique({ where: { code: ActorCode.ACT_03 } });
    expect(hrRole).toBeTruthy();
    expect(dirRole).toBeTruthy();

    const hrPerson = await prisma.person.create({
      data: {
        firstName: 'E2E',
        middleName: '',
        lastName: 'HrActor',
        gender: 'FEMALE',
        primaryPhone: '+251900001101',
        primaryEmail: `${tag}_hr@mafed.edu.et`,
      },
    });
    const dirPerson = await prisma.person.create({
      data: {
        firstName: 'E2E',
        middleName: '',
        lastName: 'DirectorActor',
        gender: 'MALE',
        primaryPhone: '+251900001102',
        primaryEmail: `${tag}_dir@mafed.edu.et`,
      },
    });
    createdPersonIds.push(hrPerson.id, dirPerson.id);
    directorPersonId = dirPerson.id;

    const hrAcct = await prisma.userAccount.create({
      data: {
        personId: hrPerson.id,
        username: `${tag}_hr`,
        email: `${tag}_hr@mafed.edu.et`,
        passwordHash: 'placeholder',
        status: 'Active',
      },
    });
    const dirAcct = await prisma.userAccount.create({
      data: {
        personId: dirPerson.id,
        username: `${tag}_dir`,
        email: `${tag}_dir@mafed.edu.et`,
        passwordHash: 'placeholder',
        status: 'Active',
      },
    });
    createdUserIds.push(hrAcct.id, dirAcct.id);
    hrUserId = hrAcct.id;
    directorUserId = dirAcct.id;

    await prisma.userRole.createMany({
      data: [
        { userId: hrAcct.id, roleId: hrRole!.id },
        { userId: dirAcct.id, roleId: dirRole!.id },
      ],
    });
  }, 60000);

  afterAll(async () => {
    for (const sid of createdStudentIds) {
      await prisma.studentEnrollment.deleteMany({ where: { studentId: sid } }).catch(() => {});
      await prisma.student.delete({ where: { id: sid } }).catch(() => {});
    }
    for (const empId of createdEmployeeIds) {
      await prisma.teacherAssignment.deleteMany({ where: { employeeId: empId } }).catch(() => {});
      await prisma.appointment.deleteMany({ where: { employeeId: empId } }).catch(() => {});
      await prisma.employeeCredential.deleteMany({ where: { employeeId: empId } }).catch(() => {});
      await prisma.employmentContract.deleteMany({ where: { employeeId: empId } }).catch(() => {});
      await prisma.employee.delete({ where: { id: empId } }).catch(() => {});
    }
    for (const vacId of createdVacancyIds) {
      await prisma.vacancy.delete({ where: { id: vacId } }).catch(() => {});
    }
    for (const annId of createdAnnouncementIds) {
      await prisma.announcement.delete({ where: { id: annId } }).catch(() => {});
    }
    for (const uid of createdUserIds) {
      await prisma.loginHistory.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.session.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.auditLog.deleteMany({ where: { targetId: uid } }).catch(() => {});
      await prisma.hiringDecision.deleteMany({ where: { directorUserId: uid } }).catch(() => {});
      await prisma.activationToken.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.notification.deleteMany({ where: { recipientUserId: uid } }).catch(() => {});
      await prisma.userRole.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.userAccount.delete({ where: { id: uid } }).catch(() => {});
    }
    for (const pid of createdPersonIds) {
      await prisma.candidate.deleteMany({ where: { personId: pid } }).catch(() => {});
      await prisma.person.delete({ where: { id: pid } }).catch(() => {});
    }
    for (const docId of createdDocFileIds) {
      await prisma.documentFile.delete({ where: { id: docId } }).catch(() => {});
    }
    for (const secId of createdSectionIds) {
      await prisma.section.delete({ where: { id: secId } }).catch(() => {});
    }
    for (const gId of createdGradeIds) {
      await prisma.grade.delete({ where: { id: gId } }).catch(() => {});
    }
    for (const ayId of createdAcademicYearIds) {
      await prisma.academicYear.delete({ where: { id: ayId } }).catch(() => {});
    }
    for (const subId of createdSubjectIds) {
      await prisma.subject.delete({ where: { id: subId } }).catch(() => {});
    }
    await fs.rm('./storage/private_uploads_test', { recursive: true, force: true }).catch(() => {});
    if (originalSmtpPass !== undefined) {
      process.env.SMTP_PASS = originalSmtpPass;
    }
    if (originalHrEmail !== undefined) {
      process.env.HR_RECRUITMENT_EMAIL = originalHrEmail;
    }
    if (originalSmtpFrom !== undefined) {
      process.env.SMTP_FROM_EMAIL = originalSmtpFrom;
    }
    await prisma.$disconnect();
  });

  it('completes full recruitment -> public announcement -> Director sign-off -> offer -> activation -> qualified DeptHead assignment AND existing teacher onboarding', async () => {
    const tag = Date.now().toString(36);
    const pdfBase64 = Buffer.from('%PDF-1.4\n%MAFED E2E Test Document\n%%EOF').toString('base64');

    // 1. HR creates Draft vacancy, updates it, then publishes to existing Public Announcements
    const draftVac = await hrService.createVacancy(
      {
        title: `Mathematics Lecturer ${tag}`,
        departmentId: testDepartmentId,
        subjectId: mathSubjectId,
        requiredMajor: 'Mathematics',
        openPositions: 1,
        qualificationRequired: 'B.Sc. or M.Sc. in Mathematics',
        experienceRequired: '2+ years secondary teaching',
        requiredDocuments: ['CV / Resume', 'Degree Certificate'],
        eligibilityRequirements: 'Valid teaching credential',
        deadlineDate: '2026-12-31',
        status: 'Draft',
      },
      hrUserId,
      ActorCode.ACT_06,
    );
    createdVacancyIds.push(draftVac.id);
    expect(draftVac.status).toBe('Draft');

    const { announcementId } = await hrService.publishVacancy(
      draftVac.id,
      hrUserId,
      ActorCode.ACT_06,
    );
    expect(announcementId).toBeTruthy();
    if (announcementId) createdAnnouncementIds.push(announcementId);

    const publicFeed = await announcementService.getAnnouncementsForFeed({ isPublicOnly: true });
    expect(publicFeed.some((a: any) => a.vacancyId === draftVac.id && a.applyPath === `/vacancies/${draftVac.id}`)).toBe(true);

    // 2. Public applicants submit applications (Applicant A succeeds through full lifecycle, Applicant B rejected)
    const appAReceipt = await publicService.submitPublicApplication(draftVac.id, {
      firstName: 'Dawit',
      lastName: `Mekonnen_${tag}`,
      email: `dawit.${tag}@example.com`,
      phone: '+251911770011',
      qualificationSummary: 'M.Sc. Mathematics',
      teachingMajor: 'Mathematics',
      experienceYears: 4,
      personalSummary: 'Experienced secondary algebra and calculus educator.',
      documents: [
        {
          documentLabel: 'CV / Resume',
          originalFilename: 'dawit_cv.pdf',
          mimeType: 'application/pdf',
          contentBase64: pdfBase64,
        },
      ],
    });
    expect(appAReceipt.applicationCode).toMatch(/^REC-/);
    expect(appAReceipt.status).toBe('Submitted');

    const appBReceipt = await publicService.submitPublicApplication(draftVac.id, {
      firstName: 'Abel',
      lastName: `Girma_${tag}`,
      email: `abel.${tag}@example.com`,
      phone: '+251911770022',
      qualificationSummary: 'Diploma in General Studies',
      teachingMajor: 'History',
      experienceYears: 1,
      documents: [
        {
          documentLabel: 'CV / Resume',
          originalFilename: 'abel_cv.pdf',
          mimeType: 'application/pdf',
          contentBase64: pdfBase64,
        },
      ],
    });

    // Collect person/doc IDs for cleanup
    const savedApps = await prisma.recruitmentApplication.findMany({
      where: { vacancyId: draftVac.id },
      include: { candidate: true },
    });
    for (const sa of savedApps) {
      createdPersonIds.push(sa.candidate.personId);
      if (sa.candidate.cvFileId) createdDocFileIds.push(sa.candidate.cvFileId);
    }

    // Tracker isolates single applicant ONLY (by token AND by email + reference code)
    const trackedA = await publicService.trackPublicApplication(appAReceipt.trackingToken);
    expect(trackedA.applicationCode).toBe(appAReceipt.applicationCode);
    expect(trackedA.applicantName).toContain('Dawit');
    expect(trackedA.lastUpdatedAt).toBeTruthy();
    expect(trackedA.hrContactEmail).toBe('mafedacademyteam@gmail.com');
    expect((trackedA as any).internalNotes).toBeUndefined();

    const lookupA = await publicService.lookupPublicApplication({
      email: `dawit.${tag}@example.com`,
      applicationCode: appAReceipt.applicationCode,
    });
    expect(lookupA.applicationId).toBe(appAReceipt.applicationId);
    expect(lookupA.applicationCode).toBe(appAReceipt.applicationCode);

    await expect(
      publicService.lookupPublicApplication({
        email: `abel.${tag}@example.com`,
        applicationCode: appAReceipt.applicationCode,
      }),
    ).rejects.toThrow(SmisDomainError);

    // 3. HR reviews and rejects Applicant B with documented reason
    await hrService.reviewApplication(
      appBReceipt.applicationId,
      { internalNotes: 'Does not meet Mathematics major prerequisite.', qualificationsVerified: false },
      hrUserId,
      ActorCode.ACT_06,
    );
    const rejectedB = await hrService.rejectApplication(
      appBReceipt.applicationId,
      { reason: 'Major does not match Mathematics requirement.' },
      hrUserId,
      ActorCode.ACT_06,
    );
    expect(rejectedB.application.status).toBe('Rejected');

    // 4. Applicant A progresses cleanly: UnderReview -> OnHold -> Shortlisted -> InterviewScheduled -> InterviewCompleted -> Selected -> RecommendedForHiring -> AwaitingDirectorApproval
    await hrService.reviewApplication(
      appAReceipt.applicationId,
      { internalNotes: 'Strong M.Sc. Math transcript.', qualificationsVerified: true },
      hrUserId,
      ActorCode.ACT_06,
    );
    const onHoldA = await hrService.updateApplicationStatus(
      appAReceipt.applicationId,
      { status: 'OnHold', comment: 'Pending department timetable slot confirmation.' },
      hrUserId,
      ActorCode.ACT_06,
    );
    expect(onHoldA.application.status).toBe('OnHold');
    await hrService.shortlistApplication(appAReceipt.applicationId, hrUserId, ActorCode.ACT_06);
    const sched = await hrService.scheduleInterview(
      appAReceipt.applicationId,
      {
        scheduledAt: new Date(Date.now() + 86400000).toISOString(),
        locationOrLink: 'Room 204',
        notes: 'Prepare sample calculus lesson.',
      },
      hrUserId,
      ActorCode.ACT_06,
    );
    await hrService.rescheduleInterview(
      sched.interview.id,
      { scheduledAt: new Date(Date.now() + 172800000).toISOString(), locationOrLink: 'Room 205' },
      hrUserId,
      ActorCode.ACT_06,
    );
    await hrService.recordEvaluation(
      sched.interview.id,
      { score: 92, recommendation: 'StrongHire', notes: 'Outstanding pedagogy' },
      hrUserId,
      ActorCode.ACT_06,
    );
    const selectedA = await hrService.updateApplicationStatus(
      appAReceipt.applicationId,
      { status: 'Selected', comment: 'Selected as top Mathematics finalist.' },
      hrUserId,
      ActorCode.ACT_06,
    );
    expect(selectedA.application.status).toBe('Selected');

    await hrService.communicateWithApplicant(
      appAReceipt.applicationId,
      {
        subject: 'Transcript Check',
        message: 'Please bring your original degree transcript to Human Resources.',
      },
      hrUserId,
      ActorCode.ACT_06,
    );
    await hrService.resendApplicantNotification(appAReceipt.applicationId, {}, hrUserId, ActorCode.ACT_06);

    const todayStr = new Date().toISOString().split('T')[0]!;
    const filteredApps = await hrService.listApplications({
      vacancyId: draftVac.id,
      submittedFrom: todayStr,
      submittedTo: todayStr,
    });
    const appADetail = filteredApps.find((a) => a.id === appAReceipt.applicationId);
    expect(appADetail).toBeTruthy();
    expect(appADetail!.statusHistory.some((h: any) => h.changedByName === 'E2E HrActor')).toBe(true);
    expect(appADetail!.emailLogs.some((l: any) => l.recipientEmail === 'mafedacademyteam@gmail.com')).toBe(true);
    expect(appADetail!.emailLogs.some((l: any) => l.templateType === 'HrDirectCommunication')).toBe(true);

    await hrService.recommendForHiring(
      appAReceipt.applicationId,
      { comment: 'Recommended as Primary Grade 10 Math teacher.' },
      hrUserId,
      ActorCode.ACT_06,
    );
    await hrService.submitToDirector(appAReceipt.applicationId, hrUserId, ActorCode.ACT_06);

    // 5. Director Exclusive Gate (BR-021): HR blocked -> Director approves -> HR issues offer -> Applicant accepts -> HR onboards
    await expect(
      hrService.recordDirectorHiringDecision(
        appAReceipt.applicationId,
        { decision: 'Approved' },
        hrUserId,
        ActorCode.ACT_06,
      ),
    ).rejects.toThrow(SmisDomainError);

    const dirDecision = await hrService.recordDirectorHiringDecision(
      appAReceipt.applicationId,
      { decision: 'Approved', reason: 'Meets institutional Mathematics standards.' },
      directorUserId,
      ActorCode.ACT_03,
    );
    expect(dirDecision.application.status).toBe('Approved');

    const offered = await hrService.issueEmploymentOffer(
      appAReceipt.applicationId,
      {
        salaryEtb: 28500,
        contractType: 'Permanent',
        startDate: '2026-12-20',
        benefits: 'Health cover',
      },
      hrUserId,
      ActorCode.ACT_06,
    );
    expect(offered.application.status).toBe('OfferIssued');
    expect(offered.contract.versionNo).toBe(1);
    expect((offered.application as any).offerTokenHash).toBeUndefined();

    const contractMail = capturedContracts.find((c) => c.toEmail === `dawit.${tag}@example.com`);
    expect(contractMail?.token).toMatch(/^[0-9a-f]{64}$/);

    // The public tracking token is NOT a contract key: only the secret contract link can accept.
    await expect(
      publicService.respondToPublicOffer({
        token: appAReceipt.trackingToken,
        decision: 'Accept',
      }),
    ).rejects.toThrow(SmisDomainError);

    const contractView = await publicService.getContractByToken(contractMail!.token);
    expect(contractView.canRespond).toBe(true);
    expect(contractView.contract.salaryEtb).toBe(28500);

    const accepted = await publicService.respondToContract({
      token: contractMail!.token,
      decision: 'Accept',
      note: 'Happy to join MAFED Academy.',
    });
    expect(accepted.status).toBe('OfferAccepted');
    expect(accepted.acceptedVersion).toBe(1);

    // Single-use: replaying the same link is refused and does not change state.
    await expect(
      publicService.respondToContract({ token: contractMail!.token, decision: 'Decline' }),
    ).rejects.toThrow(SmisDomainError);

    // No second Director approval: acceptance goes straight to HR onboarding.
    const afterAccept = await prisma.recruitmentApplication.findUnique({
      where: { id: appAReceipt.applicationId },
    });
    expect(afterAccept?.status).toBe('OfferAccepted');

    const onboarded = await hrService.onboardHiredCandidate(
      appAReceipt.applicationId,
      { qualifiedSubjectIds: [mathSubjectId] },
      hrUserId,
      ActorCode.ACT_06,
    );
    createdEmployeeIds.push(onboarded.employee.id);
    createdUserIds.push(onboarded.userAccountId);

    expect(onboarded.employee.employeeCode).toMatch(/^EMP-/);
    expect(onboarded.accountStatus).toBe('Active');
    expect(onboarded.mustChangePassword).toBe(true);

    // Linked vacancy auto-closed & public announcement withdrawn
    const closedVac = await prisma.vacancy.findUnique({ where: { id: draftVac.id } });
    expect(closedVac?.status).toBe('Closed');
    const withdrawnAnn = await prisma.announcement.findUnique({ where: { id: announcementId! } });
    expect(withdrawnAnn?.status).toBe('Withdrawn');

    // 6. Newly hired teacher activates their own account via real AccountController without plaintext passwords
    const invite = capturedInvites.find((i) => i.toEmail === `dawit.${tag}@example.com`);
    expect(invite).toBeTruthy();
    const inspected = await accountController.inspectToken(invite!.activationToken);
    expect(inspected.valid).toBe(true);

    const activated = await accountController.activate({
      token: invite!.activationToken,
      password: 'StrongMafed@2026!',
      confirmPassword: 'StrongMafed@2026!',
    });
    expect(activated.success).toBe(true);

    const activatedUser = await prisma.userAccount.findUnique({
      where: { id: onboarded.userAccountId },
    });
    expect(activatedUser?.status).toBe('Active');

    // 7. Dept Head assignment qualification enforcement: Math teacher can teach Math, NOT Biology
    await expect(
      assignmentService.assignTeacher(
        {
          academicYearId,
          sectionId,
          subjectId: bioSubjectId,
          employeeId: onboarded.employee.id,
        },
        directorUserId,
        { departmentId: testDepartmentId },
      ),
    ).rejects.toThrow('not qualified');

    const validAssignment = await assignmentService.assignTeacher(
      {
        academicYearId,
        sectionId,
        subjectId: mathSubjectId,
        employeeId: onboarded.employee.id,
      },
      directorUserId,
      { departmentId: testDepartmentId },
    );
    expect(validAssignment.isActive).toBe(true);

    // 8. Existing Teacher Registration with ACT-09 request creates 1 Employee + Draft appointment + policy conflict flag
    const existingRes = await staffProfileService.registerExistingTeacher(
      {
        firstName: 'Selamawit',
        lastName: `Bekele_${tag}`,
        email: `selam.${tag}@mafed.edu.et`,
        phone: '+251911770099',
        departmentId: testDepartmentId,
        hireDate: '2021-09-01',
        salaryEtb: 31000,
        qualificationName: 'M.Sc. Applied Mathematics',
        institutionName: 'Addis Ababa University',
        graduationYear: 2018,
        moeEquivalenceCertified: true,
        teachingMajor: 'Mathematics',
        qualifiedSubjectIds: [mathSubjectId],
        requestedResponsibilities: ['ACT-08', 'ACT-09'],
      },
      hrUserId,
      ActorCode.ACT_06,
    );
    createdEmployeeIds.push(existingRes.employee.id);
    createdUserIds.push(existingRes.userAccountId);
    createdPersonIds.push(existingRes.employee.personId);

    expect(existingRes.accountStatus).toBe('Active');
    expect(existingRes.mustChangePassword).toBe(true);
    expect(existingRes.policyConflictFlags.length).toBeGreaterThan(0);
    expect(existingRes.draftAppointments[0]?.status).toBe('Draft');

    const existingUserRoles = await prisma.userRole.findMany({
      where: { userId: existingRes.userAccountId, revokedAt: null },
      include: { role: true },
    });
    expect(existingUserRoles.map((ur) => ur.role.code)).toEqual([ActorCode.ACT_08]);
    expect(existingRes.emailDelivery.sent).toBe(false);
    expect(existingRes.emailDelivery.status).toBe('SMTP_NOT_CONFIGURED');

    const overview = await hrService.getOverview();
    expect(overview.totalStaffCount).toBeGreaterThanOrEqual(2);
    expect(overview.existingTeachersRegisteredCount).toBeGreaterThanOrEqual(1);
    expect(overview.hiredTeachersCount).toBeGreaterThanOrEqual(1);
  }, 240000);

  it('enforces contract decline, token/duplicate security, SMTP failure recovery, Teacher Login, waiting dashboard, and scoped DeptHead assignment', async () => {
    const tag = `e2e2_${Date.now().toString(36)}`;
    const pdfBase64 = Buffer.from('%PDF-1.4\n%MAFED E2E Contract Suite\n%%EOF').toString('base64');

    // Create two distinct grades & sections for cascading grade/section validation and student scope tests
    const gradeA = await prisma.grade.create({
      data: { gradeNumber: 901 + (Date.now() % 90), name: `Grade E2E-A ${tag}`, requiresStream: false },
    });
    const gradeB = await prisma.grade.create({
      data: { gradeNumber: 991 + (Date.now() % 8), name: `Grade E2E-B ${tag}`, requiresStream: false },
    });
    createdGradeIds.push(gradeA.id, gradeB.id);

    const sectionA = await prisma.section.create({
      data: { academicYearId, gradeId: gradeA.id, name: `A-${tag.slice(-4)}`, capacity: 40 },
    });
    const sectionB = await prisma.section.create({
      data: { academicYearId, gradeId: gradeB.id, name: `B-${tag.slice(-4)}`, capacity: 40 },
    });
    createdSectionIds.push(sectionA.id, sectionB.id);

    // Provision two enrolled students in different sections
    const stuPersonA = await prisma.person.create({
      data: { firstName: 'Hana', middleName: '', lastName: `InSec_${tag}`, gender: 'FEMALE', primaryPhone: '+251911009901' },
    });
    const stuPersonB = await prisma.person.create({
      data: { firstName: 'Yonas', middleName: '', lastName: `OutSec_${tag}`, gender: 'MALE', primaryPhone: '+251911009902' },
    });
    createdPersonIds.push(stuPersonA.id, stuPersonB.id);

    const stuA = await prisma.student.create({
      data: { personId: stuPersonA.id, studentCode: `STU-A-${tag.slice(-6)}`, enrolledByUserId: hrUserId },
    });
    const stuB = await prisma.student.create({
      data: { personId: stuPersonB.id, studentCode: `STU-B-${tag.slice(-6)}`, enrolledByUserId: hrUserId },
    });
    createdStudentIds.push(stuA.id, stuB.id);

    await prisma.studentEnrollment.createMany({
      data: [
        { studentId: stuA.id, academicYearId, gradeId: gradeA.id, sectionId: sectionA.id, status: 'Active' },
        { studentId: stuB.id, academicYearId, gradeId: gradeB.id, sectionId: sectionB.id, status: 'Active' },
      ],
    });

    // Give Director Person an Employee + active DepartmentHead appointment for DeptHead operations
    const deptHeadEmp = await prisma.employee.create({
      data: {
        personId: directorPersonId,
        employeeCode: `EMP-DH-${tag.slice(-6)}`,
        departmentId: testDepartmentId,
        jobTitle: 'Department Head',
        employmentStatus: 'Active',
        hireDate: new Date('2024-01-01'),
      },
    });
    createdEmployeeIds.push(deptHeadEmp.id);
    const deptHeadAppointment = await prisma.appointment.create({
      data: {
        employeeId: deptHeadEmp.id,
        appointmentType: 'DepartmentHead',
        departmentId: testDepartmentId,
        startDate: new Date(Date.now() - 86400000),
        endDate: new Date(Date.now() + 90 * 86400000),
        status: 'Active',
      },
    });

    // Publish vacancy with 2 openings for Decline + Accept scenarios
    const vac = await hrService.createVacancy(
      {
        title: `Senior Math Educator ${tag}`,
        departmentId: testDepartmentId,
        subjectId: mathSubjectId,
        requiredMajor: 'Mathematics',
        openPositions: 2,
        qualificationRequired: 'B.Sc./M.Sc. Mathematics',
        experienceRequired: '3 years',
        requiredDocuments: ['CV'],
        deadlineDate: '2026-12-31',
        status: 'Draft',
      },
      hrUserId,
      ActorCode.ACT_06,
    );
    createdVacancyIds.push(vac.id);
    const pub = await hrService.publishVacancy(vac.id, hrUserId, ActorCode.ACT_06);
    if (pub.announcementId) createdAnnouncementIds.push(pub.announcementId);

    // Helper to progress candidate to Director Approved
    const advanceToApproved = async (email: string, first: string, last: string) => {
      const receipt = await publicService.submitPublicApplication(vac.id, {
        firstName: first,
        lastName: last,
        email,
        phone: '+251911889900',
        qualificationSummary: 'M.Sc. Mathematics',
        teachingMajor: 'Mathematics',
        experienceYears: 4,
        documents: [{ documentLabel: 'CV', originalFilename: `${first}.pdf`, mimeType: 'application/pdf', contentBase64: pdfBase64 }],
      });
      const row = await prisma.recruitmentApplication.findUnique({ where: { id: receipt.applicationId }, include: { candidate: true } });
      if (row) {
        createdPersonIds.push(row.candidate.personId);
        if (row.candidate.cvFileId) createdDocFileIds.push(row.candidate.cvFileId);
      }
      await hrService.reviewApplication(receipt.applicationId, { qualificationsVerified: true }, hrUserId, ActorCode.ACT_06);
      await hrService.shortlistApplication(receipt.applicationId, hrUserId, ActorCode.ACT_06);
      const iv = await hrService.scheduleInterview(
        receipt.applicationId,
        { scheduledAt: new Date(Date.now() + 86400000).toISOString(), locationOrLink: 'Room 101' },
        hrUserId,
        ActorCode.ACT_06,
      );
      await hrService.recordEvaluation(iv.interview.id, { score: 90, recommendation: 'Hire' }, hrUserId, ActorCode.ACT_06);
      await hrService.recommendForHiring(receipt.applicationId, {}, hrUserId, ActorCode.ACT_06);
      await hrService.submitToDirector(receipt.applicationId, hrUserId, ActorCode.ACT_06);
      await hrService.recordDirectorHiringDecision(
        receipt.applicationId,
        { decision: 'Approved', reason: 'Strong subject fit.' },
        directorUserId,
        ActorCode.ACT_03,
      );
      return receipt;
    };

    const declineEmail = `decline.${tag}@example.com`;
    const acceptEmail = `accept.${tag}@example.com`;
    const declineApp = await advanceToApproved(declineEmail, 'Kebede', `Decliner_${tag}`);
    const acceptApp = await advanceToApproved(acceptEmail, 'Tigist', `Accepter_${tag}`);

    // Invalid contract token & premature onboarding blocked
    await expect(publicService.getContractByToken('f'.repeat(64))).rejects.toThrow(SmisDomainError);
    await expect(
      hrService.onboardHiredCandidate(declineApp.applicationId, {}, hrUserId, ActorCode.ACT_06),
    ).rejects.toThrow(SmisDomainError);

    // Issue contract v1 -> inspect contract email links -> force expiry -> resend v2 -> decline
    await hrService.issueEmploymentOffer(
      declineApp.applicationId,
      { salaryEtb: 27000, contractType: 'Permanent', startDate: '2026-12-25' },
      hrUserId,
      ActorCode.ACT_06,
    );
    const sentOfferEmail = [...capturedEmails].reverse().find((e) => e.to === declineEmail && e.templateType === 'EMPLOYMENT_OFFER');
    expect(sentOfferEmail).toBeTruthy();
    expect(sentOfferEmail!.html).toContain('Mafed Academy');
    expect(sentOfferEmail!.html).toContain('Kebede');
    expect(sentOfferEmail!.html).toContain('action=accept');
    expect(sentOfferEmail!.html).toContain('action=decline');

    const v1Token = capturedContracts.find((c) => c.toEmail === declineEmail)!.token;
    await prisma.recruitmentApplication.update({
      where: { id: declineApp.applicationId },
      data: { offerExpiresAt: new Date(Date.now() - 60_000) },
    });
    const expiredView = await publicService.getContractByToken(v1Token);
    expect(expiredView.expired).toBe(true);
    expect(expiredView.canRespond).toBe(false);
    await expect(publicService.respondToContract({ token: v1Token, decision: 'Accept' })).rejects.toThrow(SmisDomainError);

    // Resend contract invalidates v1 and issues v2
    await hrService.resendContractOffer(declineApp.applicationId, hrUserId, ActorCode.ACT_06);
    const v2Token = [...capturedContracts].reverse().find((c) => c.toEmail === declineEmail)!.token;
    expect(v2Token).not.toBe(v1Token);
    await expect(publicService.respondToContract({ token: v1Token, decision: 'Decline' })).rejects.toThrow(SmisDomainError);

    const declined = await publicService.respondToContract({
      token: v2Token,
      decision: 'Decline',
      note: 'Accepted another post.',
    });
    expect(declined.status).toBe('OfferDeclined');
    await expect(publicService.respondToContract({ token: v2Token, decision: 'Accept' })).rejects.toThrow(SmisDomainError);
    await expect(hrService.onboardHiredCandidate(declineApp.applicationId, {}, hrUserId, ActorCode.ACT_06)).rejects.toThrow(SmisDomainError);

    const docketAfterDecline = await hrService.listHiringDocket();
    const declinedDocketRow = docketAfterDecline.find((d) => d.id === declineApp.applicationId);
    expect(declinedDocketRow?.email).toBe(declineEmail);
    expect(declinedDocketRow?.contractStatus).toBe('DECLINED');
    expect(declinedDocketRow?.offer?.respondedAt).toBeTruthy();

    // Candidate Accept path: Issue offer -> block premature onboarding -> accept -> inspect docket -> simulate SMTP fail on onboard -> retry cleanly
    await hrService.issueEmploymentOffer(
      acceptApp.applicationId,
      { salaryEtb: 29500, contractType: 'FixedTerm', startDate: '2027-01-05', endDate: '2027-12-31' },
      hrUserId,
      ActorCode.ACT_06,
    );
    await expect(hrService.onboardHiredCandidate(acceptApp.applicationId, {}, hrUserId, ActorCode.ACT_06)).rejects.toThrow(SmisDomainError);

    const acceptToken = [...capturedContracts].reverse().find((c) => c.toEmail === acceptEmail)!.token;
    const acceptedResp = await publicService.respondToContract({ token: acceptToken, decision: 'Accept' });
    expect(acceptedResp.status).toBe('OfferAccepted');

    const docketAccepted = (await hrService.listHiringDocket()).find((d) => d.id === acceptApp.applicationId);
    expect(docketAccepted?.email).toBe(acceptEmail);
    expect(docketAccepted?.contractStatus).toBe('ACCEPTED');
    expect(docketAccepted?.workflowStage).toBe('HR_ONBOARDING');
    expect(docketAccepted?.offer?.respondedAt).toBeTruthy();
    expect(docketAccepted?.hiredEmployeeId).toBeNull();
    expect(docketAccepted?.hiredAccountStatus).toBeNull();

    // Simulate transient SMTP failure during account creation: DB commit must succeed and return non-sent delivery!
    vi.spyOn(spyMailer, 'sendActivationInvite').mockResolvedValueOnce({
      sent: false,
      status: 'SEND_FAILED',
      error: 'Simulated SMTP failure',
    });
    const onboarded = await hrService.onboardHiredCandidate(
      acceptApp.applicationId,
      { qualifiedSubjectIds: [mathSubjectId] },
      hrUserId,
      ActorCode.ACT_06,
    );
    createdEmployeeIds.push(onboarded.employee.id);
    createdUserIds.push(onboarded.userAccountId);

    expect(onboarded.accountStatus).toBe('Active');
    expect(onboarded.mustChangePassword).toBe(true);
    expect(onboarded.emailDelivery.sent).toBe(false);
    expect(onboarded.emailDelivery.status).toBe('SEND_FAILED');

    // Duplicate click / double onboarding is blocked with zero duplicate employees or user accounts
    await expect(
      hrService.onboardHiredCandidate(acceptApp.applicationId, { qualifiedSubjectIds: [mathSubjectId] }, hrUserId, ActorCode.ACT_06),
    ).rejects.toThrow(SmisDomainError);

    // Retry email safely through StaffProfileService without duplicating Employee or UserAccount
    const retried = await staffProfileService.resendActivationInvite(onboarded.employee.id, hrUserId, ActorCode.ACT_06);
    expect(retried.employeeId).toBe(onboarded.employee.id);
    expect(retried.userAccountId).toBe(onboarded.userAccountId);

    const latestInvite = [...capturedInvites].reverse().find((i) => i.toEmail === acceptEmail)!;
    expect(latestInvite.temporaryPassword).toBeTruthy();
    expect(latestInvite.temporaryPassword!.length).toBeGreaterThanOrEqual(12);
    const latestActivationMail = [...capturedEmails].reverse().find((e) => e.to === acceptEmail && e.templateType === 'ACCOUNT_ACTIVATION');
    expect(latestActivationMail?.html).toContain(latestInvite.username);
    expect(latestActivationMail?.html).toContain(latestInvite.temporaryPassword!);
    expect(latestActivationMail?.html).toContain('mafedacademyteam@gmail.com');
    expect(latestActivationMail?.html).toContain('First-login instructions');
    expect(latestActivationMail?.html).toContain('/login');

    // Teacher appears in HR Employee/Teacher List BEFORE password change showing Active + mustChangePassword
    const hrEmployeesBeforeChange = await staffProfileService.listEmployees({});
    const hrEmpBefore = hrEmployeesBeforeChange.find((e: any) => e.id === onboarded.employee.id);
    expect(hrEmpBefore).toBeTruthy();
    expect(hrEmpBefore.accountMustChangePassword).toBe(true);
    expect(hrEmpBefore.accountStatusLabel).toBe('Temporary Password Issued');

    // Expired temporary password MUST be rejected; valid temporary password succeeds & forces password change
    const mockRes: any = { cookie: vi.fn(), clearCookie: vi.fn() };
    const mockReq: any = { ip: '127.0.0.1', headers: { 'user-agent': 'vitest-e2e' } };
    await prisma.activationToken.updateMany({
      where: { userId: onboarded.userAccountId, consumedAt: null },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    await expect(
      authController.login({ identifier: onboarded.username, password: latestInvite.temporaryPassword! }, mockReq, mockRes),
    ).rejects.toThrow(SmisDomainError);
    await prisma.activationToken.updateMany({
      where: { userId: onboarded.userAccountId, consumedAt: null },
      data: { expiresAt: new Date(Date.now() + 3600_000) },
    });

    await expect(
      authController.login({ identifier: onboarded.username, password: 'WrongPassword!123' }, mockReq, mockRes),
    ).rejects.toThrow(SmisDomainError);

    const tempLoginResp = await authController.login(
      { identifier: onboarded.username, password: latestInvite.temporaryPassword! },
      mockReq,
      mockRes,
    );
    expect(tempLoginResp.user?.actorCode).toBe(ActorCode.ACT_08);
    expect(tempLoginResp.user?.mustChangePassword).toBe(true);
    expect(mockRes.cookie).toHaveBeenCalled();

    const tempCookieCall = (mockRes.cookie as any).mock.calls[0];
    const activeSessionToken = tempCookieCall[1] as string;
    const tempSession = await sessionService.getSession(activeSessionToken);
    expect(tempSession.mustChangePassword).toBe(true);

    // Teacher completes mandatory password rotation on /change-password -> current session stays valid
    // with mustChangePassword=false, and both temporary password + one-time token are invalidated.
    const teacherPassword = 'StrongTeacher#2026!';
    const changeRes = await authController.changePassword(
      tempSession,
      {
        currentPassword: latestInvite.temporaryPassword!,
        newPassword: teacherPassword,
        confirmPassword: teacherPassword,
      },
      mockReq,
    );
    expect(changeRes.success).toBe(true);

    const sessionAfterChange = await sessionService.getSession(activeSessionToken);
    expect(sessionAfterChange.mustChangePassword).toBe(false);

    // Temporary password is permanently invalidated after first login password change
    await expect(
      authController.login({ identifier: onboarded.username, password: latestInvite.temporaryPassword! }, mockReq, mockRes),
    ).rejects.toThrow(SmisDomainError);
    await expect(accountController.inspectToken(latestInvite.activationToken)).resolves.toMatchObject({ valid: false });
    await expect(
      accountController.activate({
        token: latestInvite.activationToken,
        password: teacherPassword,
        confirmPassword: teacherPassword,
      }),
    ).rejects.toThrow(SmisDomainError);

    // Teacher appears in HR Employee/Teacher List (now permanently Active) AND DeptHead Faculty list with AWAITING_ASSIGNMENT
    const hrEmployees = await staffProfileService.listEmployees({});
    const hrEmpAfter = hrEmployees.find((e: any) => e.id === onboarded.employee.id);
    expect(hrEmpAfter).toBeTruthy();
    expect(hrEmpAfter.accountMustChangePassword).toBe(false);
    expect(hrEmpAfter.accountStatusLabel).toBe('Account Active');

    const deptSession = {
      userId: directorUserId,
      personId: directorPersonId,
      actorCode: ActorCode.ACT_09,
      roles: [ActorCode.ACT_03, ActorCode.ACT_09],
      permissions: [],
      mfaVerified: true,
      mustChangePassword: false,
      username: 'e2e_dir',
      name: 'E2E DeptHead',
      email: 'dir@mafed.test',
    } as any;
    const facultyBefore = await leadershipOps.listDeptFaculty(deptSession, deptHeadAppointment as any);
    const facultyRowBefore = facultyBefore.find((f) => f.employeeId === onboarded.employee.id);
    expect(facultyRowBefore?.assignmentStatus).toBe('AWAITING_ASSIGNMENT');
    expect(facultyRowBefore?.accountStatus).toBe('Active');

    // Login with permanent password works cleanly
    const mockResPerm: any = { cookie: vi.fn(), clearCookie: vi.fn() };
    const loginResp = await authController.login({ identifier: onboarded.username, password: teacherPassword }, mockReq, mockResPerm);
    expect(loginResp.user?.actorCode).toBe(ActorCode.ACT_08);
    expect(loginResp.user?.dashboardUrl).toBe('/teacher');
    expect(loginResp.user?.mustChangePassword).toBe(false);
    expect(mockRes.cookie).toHaveBeenCalled();

    const teacherSession = {
      userId: loginResp.user!.id,
      personId: loginResp.user!.personId!,
      actorCode: ActorCode.ACT_08,
      roles: loginResp.user!.roles,
      permissions: loginResp.user!.permissions,
      mfaVerified: true,
      mustChangePassword: false,
      username: loginResp.user!.username,
      name: loginResp.user!.name,
      email: loginResp.user!.email,
    } as any;

    // Waiting dashboard before assignment: zero assignments, zero exposed students
    const overviewBefore = await teacherOps.getOverview(teacherSession);
    expect(overviewBefore.assignmentStatus).toBe('AWAITING_ASSIGNMENT');
    expect(overviewBefore.assignments).toHaveLength(0);
    const studentsBefore = await teacherOps.listStudentsWithPastoral(teacherSession);
    expect(studentsBefore.students).toHaveLength(0);
    expect(studentsBefore.assignments).toHaveLength(0);

    // Dept Head mismatched Grade vs Section rejected cleanly
    await expect(
      leadershipOps.assignDeptTeacher(
        {
          academicYearId,
          gradeId: gradeB.id,
          sectionId: sectionA.id,
          subjectId: mathSubjectId,
          employeeId: onboarded.employee.id,
        },
        deptSession,
        deptHeadAppointment as any,
      ),
    ).rejects.toThrow(SmisDomainError);

    // Valid Grade + Section + Academic Year assignment unlocks dashboard & scoped students immediately without re-login
    await leadershipOps.assignDeptTeacher(
      {
        academicYearId,
        gradeId: gradeA.id,
        sectionId: sectionA.id,
        subjectId: mathSubjectId,
        employeeId: onboarded.employee.id,
        assignmentRole: 'Primary',
      },
      deptSession,
      deptHeadAppointment as any,
    );

    const facultyAfter = await leadershipOps.listDeptFaculty(deptSession, deptHeadAppointment as any);
    const facultyRowAfter = facultyAfter.find((f) => f.employeeId === onboarded.employee.id);
    expect(facultyRowAfter?.assignmentStatus).toBe('ASSIGNED');

    const overviewAfter = await teacherOps.getOverview(teacherSession);
    expect(overviewAfter.assignmentStatus).toBe('ASSIGNED');
    expect(overviewAfter.assignments.some((a) => a.sectionId === sectionA.id && a.subjectId === mathSubjectId)).toBe(true);

    const studentsAfter = await teacherOps.listStudentsWithPastoral(teacherSession);
    expect(studentsAfter.students.some((s) => s.studentId === stuA.id)).toBe(true);
    expect(studentsAfter.students.some((s) => s.studentId === stuB.id)).toBe(false);
  }, 240000);
});
