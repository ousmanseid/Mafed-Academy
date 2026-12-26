import { describe, expect, it, vi } from 'vitest';
import * as argon2 from 'argon2';
import { ActorCode } from '@mafed/shared';
import { EnrollmentWorkflowService } from '../../src/portals/enrollment-workflow.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';

function createRegistrationHarness(options?: {
  emailSent?: boolean;
  claimCount?: number;
  existingAccount?: {
    id: string;
    userRoles: Array<{ id: string; role: { code: string } }>;
  } | null;
  curriculumRows?: Array<{ subjectId: string; semester: string; maxMarks: number }>;
  persistedCourseCount?: number;
  /** Registration-fee (gate 2) invoice of the application: outstanding balance on its single obligation. */
  registrationInvoice?: { outstandingEtb: number; totalEtb: number } | null;
}) {
  const curriculumRows = options?.curriculumRows ?? [
    { subjectId: 'subject-math', semester: 'Both', maxMarks: 100 },
    { subjectId: 'subject-physics', semester: 'Semester 1', maxMarks: 50 },
  ];
  const plannedCourseCount = curriculumRows.reduce(
    (acc, row) => acc + (row.semester === 'Both' ? 2 : 1),
    0,
  );
  const application = {
    id: 'application-id',
    applicationNumber: 'APP-2026-0001',
    status: 'PaymentVerified',
    enrolledStudentId: null,
    applicantPersonId: 'student-person-id',
    applicantUserId: 'separate-applicant-account-id',
    applicantEmail: 'Student@Example.org',
    applicantPhone: '+251900000000',
    studentName: 'Test Student',
    targetGradeId: 'grade-id',
    targetStreamId: null,
    pathway: 'New',
    subjectMarks: [],
    transferRecords: [],
    previousSchool: null,
  };
  const student = { id: 'student-id', studentCode: 'MAFED/2026/0001' };
  const enrollment = { id: 'enrollment-id' };
  const userAccount = { id: 'student-account-id' };
  const registrationAudit = { id: 'registration-audit-id' };

  // Finance gate 2: no tariff (nothing to pay) unless the test gives a registration invoice.
  const reg = options?.registrationInvoice ?? null;
  const regInvoice = reg
    ? { id: 'reg-invoice-id', invoiceNumber: 'INV-2026-000900', totalAmountEtb: reg.totalEtb, status: reg.outstandingEtb > 0 ? 'Issued' : 'Paid' }
    : null;
  const regInvoiceFigures = reg
    ? {
      status: regInvoice!.status,
      totalAmountEtb: reg.totalEtb,
      monthlyObligations: [{ amountDue: reg.totalEtb, amountAllocated: reg.totalEtb - reg.outstandingEtb, status: reg.outstandingEtb > 0 ? 'Unpaid' : 'Paid' }],
      adjustments: [],
      payments: [],
    }
    : null;
  const invoiceModel = {
    findFirst: vi.fn().mockResolvedValue(regInvoice),
    findUnique: vi.fn().mockResolvedValue(regInvoiceFigures),
    findMany: vi.fn().mockResolvedValue([]),
    updateMany: vi.fn().mockResolvedValue({ count: reg ? 1 : 0 }),
  };
  const tx = {
    $executeRaw: vi.fn().mockResolvedValue(0),
    invoice: invoiceModel,
    payment: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
    feeVersion: { findMany: vi.fn().mockResolvedValue([]) },
    admissionCampaign: { findUnique: vi.fn().mockResolvedValue(null) },
    academicYear: { findFirst: vi.fn().mockResolvedValue({ id: 'academic-year-id' }) },
    application: {
      findUnique: vi.fn().mockResolvedValue({ ...application, campaignId: null, submittedAt: null, createdAt: new Date(), paymentInfoJson: {} }),
      updateMany: vi.fn().mockResolvedValue({ count: options?.claimCount ?? 1 }),
      update: vi.fn().mockResolvedValue({ ...application, status: 'Enrolled' }),
    },
    student: { create: vi.fn().mockResolvedValue(student) },
    person: { create: vi.fn().mockResolvedValue({ id: 'isolated-student-person-id' }) },
    studentEnrollment: { create: vi.fn().mockResolvedValue(enrollment) },
    studentCourseRegistration: {
      create: vi.fn(),
      createMany: vi.fn().mockResolvedValue({ count: plannedCourseCount }),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      count: vi.fn().mockResolvedValue(options?.persistedCourseCount ?? plannedCourseCount),
    },
    digitalIdCard: { create: vi.fn() },
    userAccount: {
      findUnique: vi.fn().mockResolvedValue(options?.existingAccount ?? null),
      create: vi.fn().mockResolvedValue(userAccount),
      update: vi.fn().mockResolvedValue(userAccount),
    },
    activationToken: {
      create: vi.fn().mockResolvedValue({ id: 'act-tok-1' }),
    },
    userRole: {
      create: vi.fn(),
      findFirst: vi.fn().mockResolvedValue(null),
      update: vi.fn(),
    },
    outboxEvent: { createMany: vi.fn() },
    registrationAudit: {
      create: vi.fn().mockResolvedValue(registrationAudit),
    },
    applicationStatusHistory: { create: vi.fn() },
  };

  const prisma = {
    invoice: invoiceModel,
    feeVersion: { findMany: vi.fn().mockResolvedValue([]) },
    admissionCampaign: { findFirst: vi.fn().mockResolvedValue({ id: 'campaign-id' }), findUnique: vi.fn().mockResolvedValue(null) },
    application: { findFirst: vi.fn().mockResolvedValue(application) },
    student: {
      findUnique: vi.fn().mockResolvedValue(null),
      count: vi.fn().mockResolvedValue(0),
    },
    person: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'student-person-id',
        firstName: 'Test',
        lastName: 'Student',
        primaryEmail: 'Student@Example.org',
      }),
    },
    academicYear: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'academic-year-id',
        code: '2026-2027',
        name: '2026/2027',
      }),
      findFirst: vi.fn().mockResolvedValue({ id: 'academic-year-id' }),
    },
    grade: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'grade-id',
        gradeNumber: 9,
        name: 'Grade 9',
        requiresStream: false,
      }),
    },
    role: { findUnique: vi.fn().mockResolvedValue({ id: 'student-role-id' }) },
    userAccount: { findUnique: vi.fn().mockResolvedValue(null) },
    curriculum: { findMany: vi.fn().mockResolvedValue(curriculumRows) },
    subject: { findMany: vi.fn().mockResolvedValue([]) },
    section: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'section-id',
        isActive: true,
        academicYearId: 'academic-year-id',
        gradeId: 'grade-id',
        capacity: 30,
        name: '9A',
      }),
    },
    studentEnrollment: { count: vi.fn().mockResolvedValue(0) },
    registrationAudit: { update: vi.fn() },
    $transaction: vi.fn(async (callback: (transaction: typeof tx) => Promise<unknown>) =>
      callback(tx),
    ),
  };
  const mailer = {
    sendStudentActivationEmail: vi.fn().mockResolvedValue({
      sent: options?.emailSent ?? true,
      ...(options?.emailSent === false ? { error: 'SMTP unavailable' } : {}),
    }),
    sendStudentWelcomeCredentialsEmail: vi.fn().mockResolvedValue({
      sent: options?.emailSent ?? true,
      ...(options?.emailSent === false ? { error: 'SMTP unavailable' } : {}),
    }),
  };
  const audit = { log: vi.fn() };
  const service = new EnrollmentWorkflowService(
    prisma as unknown as PrismaService,
    audit as never,
    {} as never,
    mailer as never,
  );

  return { service, prisma, tx, mailer, application, invoiceModel };
}

describe('admission Registrar registration workflow', () => {
  it('creates a Student-linked Student account only after payment verification', async () => {
    const { service, prisma, tx, mailer } = createRegistrationHarness();

    const result = await service.confirmApplicantEnrollment(
      {
        applicationNumber: 'APP-2026-0001',
        academicYearId: 'academic-year-id',
        sectionId: 'section-id',
      },
      { userId: 'registrar-id', actorCode: ActorCode.ACT_04 },
    );

    expect(tx.application.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'application-id',
          status: 'PaymentVerified',
          enrolledStudentId: null,
        },
      }),
    );
    expect(tx.userAccount.findUnique).toHaveBeenCalledWith({
      where: { personId: 'student-person-id' },
      include: {
        userRoles: {
          where: { revokedAt: null },
          include: { role: { select: { code: true } } },
        },
      },
    });
    expect(tx.userAccount.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        personId: 'student-person-id',
        email: 'student@example.org',
        status: 'PendingActivation',
        mustChangePassword: false,
        activatedAt: null,
      }),
    });
    expect(tx.activationToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'student-account-id',
        purpose: 'Activation',
        channel: 'Email',
      }),
    });
    expect(tx.userRole.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'student-account-id',
        roleId: 'student-role-id',
      }),
    });

    // The API emails the family itself: the worker adds only the SMS, after the guardian is linked.
    const [event] = tx.outboxEvent.createMany.mock.calls[0]![0].data;
    expect(event).toMatchObject({ eventType: 'student.news', payload: { news: 'Registered', smsOnly: true, applicationId: expect.any(String) } });
    expect(event.availableAt.getTime()).toBeGreaterThan(Date.now() + 60_000);

    const activationPayload = mailer.sendStudentActivationEmail.mock.calls[0]![0];
    expect(activationPayload.toEmail).toBe('student@example.org');
    expect(activationPayload.activationToken).toEqual(expect.any(String));
    expect(activationPayload).not.toHaveProperty('temporaryPassword');
    expect(mailer.sendStudentWelcomeCredentialsEmail).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      registrationStatus: 'Registration Completed',
      accountProvisioningStatus: 'Student Account Created',
      credentialsDeliveryStatus: 'Credentials Sent',
      studentActivationStatus: 'Awaiting First Login',
      emailSent: true,
    });
    expect(JSON.stringify(result)).not.toContain(activationPayload.activationToken);
    expect(prisma.application.findFirst).toHaveBeenCalled();
    expect(tx.application.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'Enrolled',
          registrarStatus: 'Enrolled',
        }),
      }),
    );
    expect(prisma.registrationAudit.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          detailsJson: expect.objectContaining({
            registrationStatus: 'Registration Completed',
            accountProvisioningStatus: 'Student Account Created',
            credentialsDeliveryStatus: 'Credentials Sent',
          }),
        },
      }),
    );
  });

  it('keeps registration completed and records failed credential delivery for retry', async () => {
    const { service, tx, prisma } = createRegistrationHarness({ emailSent: false });

    const result = await service.confirmApplicantEnrollment(
      {
        applicationNumber: 'APP-2026-0001',
        academicYearId: 'academic-year-id',
        sectionId: 'section-id',
      },
      { userId: 'registrar-id', actorCode: ActorCode.ACT_04 },
    );

    // The registration transaction, then the new student's year invoice in its own transaction.
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(tx.application.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'Enrolled' }),
      }),
    );
    expect(result).toMatchObject({
      success: true,
      registrationStatus: 'Registration Completed',
      credentialsDeliveryStatus: 'Credential Delivery Failed',
      emailSent: false,
      emailError: 'SMTP unavailable',
    });
  });

  it('keeps applicant ACT-13 portal accounts separate and creates an isolated Student ACT-11 account', async () => {
    const applicantAccount = {
      id: 'existing-student-account',
      userRoles: [
        {
          id: 'applicant-role-assignment',
          role: { code: ActorCode.ACT_13 },
        },
      ],
    };
    const { service, tx } = createRegistrationHarness({
      existingAccount: applicantAccount,
    });

    await service.confirmApplicantEnrollment(
      {
        applicationNumber: 'APP-2026-0001',
        academicYearId: 'academic-year-id',
        sectionId: 'section-id',
      },
      { userId: 'registrar-id', actorCode: ActorCode.ACT_04 },
    );

    expect(tx.userAccount.update).not.toHaveBeenCalled();
    expect(tx.userRole.update).not.toHaveBeenCalled();
    expect(tx.person.create).toHaveBeenCalledTimes(1);
    expect(tx.student.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          personId: 'isolated-student-person-id',
        }),
      }),
    );
    expect(tx.userAccount.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        personId: 'isolated-student-person-id',
        status: 'PendingActivation',
        mustChangePassword: false,
        activatedAt: null,
      }),
    });
    expect(tx.userRole.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ roleId: 'student-role-id' }),
      }),
    );
  });

  it('blocks registration while the registration fees (finance gate 2) are unpaid, and allows it once settled', async () => {
    const unpaid = createRegistrationHarness({ registrationInvoice: { totalEtb: 1500, outstandingEtb: 1500 } });
    await expect(
      unpaid.service.confirmApplicantEnrollment(
        { applicationNumber: 'APP-2026-0001', academicYearId: 'academic-year-id', sectionId: 'section-id' },
        { userId: 'registrar-id', actorCode: ActorCode.ACT_04 },
      ),
    ).rejects.toMatchObject({ subCode: 'REGISTRATION_FEES_UNPAID' });
    expect(unpaid.tx.student.create).not.toHaveBeenCalled();
    expect(unpaid.tx.userAccount.create).not.toHaveBeenCalled();

    const paid = createRegistrationHarness({ registrationInvoice: { totalEtb: 1500, outstandingEtb: 0 } });
    await paid.service.confirmApplicantEnrollment(
      { applicationNumber: 'APP-2026-0001', academicYearId: 'academic-year-id', sectionId: 'section-id' },
      { userId: 'registrar-id', actorCode: ActorCode.ACT_04 },
    );
    expect(paid.tx.student.create).toHaveBeenCalledTimes(1);
    // The admission invoices and payments move to the new student's enrollment.
    expect(paid.invoiceModel.updateMany).toHaveBeenCalledWith({
      where: { applicationId: 'application-id', studentEnrollmentId: null },
      data: { studentEnrollmentId: 'enrollment-id' },
    });
  });

  it('does not create records when the application is not payment-verified or registration was claimed', async () => {
    const pending = createRegistrationHarness();
    pending.application.status = 'ApprovedByAdmissions';
    await expect(
      pending.service.confirmApplicantEnrollment(
        { applicationNumber: 'APP-2026-0001' },
        { userId: 'registrar-id', actorCode: ActorCode.ACT_04 },
      ),
    ).rejects.toThrow(/Finance payment verification/);
    expect(pending.prisma.$transaction).not.toHaveBeenCalled();

    const claimed = createRegistrationHarness({ claimCount: 0 });
    await expect(
      claimed.service.confirmApplicantEnrollment(
        {
          applicationNumber: 'APP-2026-0001',
          academicYearId: 'academic-year-id',
          sectionId: 'section-id',
        },
        { userId: 'registrar-id', actorCode: ActorCode.ACT_04 },
      ),
    ).rejects.toThrow(/no longer ready for Registrar registration/);
    expect(claimed.tx.student.create).not.toHaveBeenCalled();
    expect(claimed.tx.userAccount.create).not.toHaveBeenCalled();
  });

  it('enrolls the new student in the grade curriculum courses inside the registration transaction', async () => {
    const { service, tx } = createRegistrationHarness();

    await service.confirmApplicantEnrollment(
      { applicationNumber: 'APP-2026-0001', academicYearId: 'academic-year-id', sectionId: 'section-id' },
      { userId: 'registrar-id', actorCode: ActorCode.ACT_04 },
    );

    expect(tx.studentCourseRegistration.create).not.toHaveBeenCalled();
    expect(tx.studentCourseRegistration.createMany).toHaveBeenCalledTimes(1);
    const payload = tx.studentCourseRegistration.createMany.mock.calls[0]![0];
    expect(payload.skipDuplicates).toBe(true);
    const keys = payload.data.map((row: any) => `${row.subjectId}:${row.semester}`).sort();
    // 'Both' expands to two semesters; a 'Semester 1' curriculum row stays single-semester.
    expect(keys).toEqual(['subject-math:Semester 1', 'subject-math:Semester 2', 'subject-physics:Semester 1']);
    for (const row of payload.data) {
      expect(row).toMatchObject({
        studentId: 'student-id',
        studentEnrollmentId: 'enrollment-id',
        academicYearId: 'academic-year-id',
        gradeId: 'grade-id',
        sectionId: 'section-id',
        status: 'Registered',
      });
    }
    // Course enrollment happens before the application is marked Enrolled (same transaction).
    expect(tx.studentCourseRegistration.createMany.mock.invocationCallOrder[0]!).toBeLessThan(
      tx.application.update.mock.invocationCallOrder[0]!,
    );
  });

  it('refuses to report registration success when no curriculum courses exist for the grade', async () => {
    const { service, prisma, tx } = createRegistrationHarness({ curriculumRows: [] });

    await expect(
      service.confirmApplicantEnrollment(
        { applicationNumber: 'APP-2026-0001', academicYearId: 'academic-year-id', sectionId: 'section-id' },
        { userId: 'registrar-id', actorCode: ActorCode.ACT_04 },
      ),
    ).rejects.toThrow(/No courses are configured in the curriculum/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.student.create).not.toHaveBeenCalled();
  });

  it('fails the registration transaction when course enrollment is not fully persisted', async () => {
    const { service, tx, mailer } = createRegistrationHarness({ persistedCourseCount: 1 });

    await expect(
      service.confirmApplicantEnrollment(
        { applicationNumber: 'APP-2026-0001', academicYearId: 'academic-year-id', sectionId: 'section-id' },
        { userId: 'registrar-id', actorCode: ActorCode.ACT_04 },
      ),
    ).rejects.toThrow(/Course enrollment could not be completed/);
    // The transaction callback aborted before finalising: no Enrolled status, no credentials e-mail.
    expect(tx.application.update).not.toHaveBeenCalled();
    expect(mailer.sendStudentActivationEmail).not.toHaveBeenCalled();
    expect(mailer.sendStudentWelcomeCredentialsEmail).not.toHaveBeenCalled();
  });

  it('rejects explicitly selected courses that are outside the grade curriculum', async () => {
    const { service, prisma } = createRegistrationHarness();

    await expect(
      service.confirmApplicantEnrollment(
        {
          applicationNumber: 'APP-2026-0001',
          academicYearId: 'academic-year-id',
          sectionId: 'section-id',
          subjectIds: ['subject-math', 'subject-not-in-curriculum'],
        },
        { userId: 'registrar-id', actorCode: ActorCode.ACT_04 },
      ),
    ).rejects.toThrow(/not part of the Grade 9 curriculum/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('never turns a Grade 9 applicant\'s subject marks into a Grade 8 report card (Grade 8 is the Ministry result only)', async () => {
    const harness = createRegistrationHarness();
    (harness.application as any).subjectMarks = [
      { subjectName: 'Mathematics', marks: 88, maxMarks: 100, semester: 'Semester 1' },
    ];
    const saveStudentAcademicRecord = vi.fn().mockResolvedValue({});
    (harness.service as any).academicRecords = { saveStudentAcademicRecord };

    await harness.service.confirmApplicantEnrollment(
      { applicationNumber: 'APP-2026-0001', academicYearId: 'academic-year-id', sectionId: 'section-id' },
      { userId: 'registrar-id', actorCode: ActorCode.ACT_04 },
    );

    // Grade 8 history is recorded only as one Ministry score; no per-subject Grade 8 record, and never a MAFED one.
    const grade8Subjects = saveStudentAcademicRecord.mock.calls.filter(
      ([dto]: any[]) => dto.gradeLevel === 'Grade 8' && dto.sourceType !== 'MinistryExam',
    );
    expect(grade8Subjects).toHaveLength(0);
    expect(saveStudentAcademicRecord.mock.calls.every(([dto]: any[]) => dto.sourceType !== 'MAFED')).toBe(true);
  });

  it('requires the Registrar to assign a section before completing registration', async () => {
    const { service, prisma } = createRegistrationHarness();

    await expect(
      service.confirmApplicantEnrollment(
        { applicationNumber: 'APP-2026-0001', academicYearId: 'academic-year-id' },
        { userId: 'registrar-id', actorCode: ActorCode.ACT_04 },
      ),
    ).rejects.toThrow(/A section must be assigned/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each(['PaymentVerified', 'Enrolled'])(
    'prevents Admission decisions from moving an application backward after %s',
    async (status) => {
      const { service, prisma } = createRegistrationHarness();
      prisma.application.findFirst.mockResolvedValue({
        id: 'application-id',
        status,
      });

      await expect(
        service.updateApplicationWorkflow(
          'APP-2026-0001',
          { action: 'REJECT', reason: 'Must not move backward' },
          { userId: 'admissions-id', actorCode: ActorCode.ACT_05 },
        ),
      ).rejects.toThrow(/cannot be changed after Finance payment verification/);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  it('forbids ACT_11 students from querying another student profile via ?studentId=', async () => {
    const { service, prisma } = createRegistrationHarness();
    prisma.student.findUnique.mockResolvedValue({
      id: 'student-1-id',
      studentCode: 'MAFED/2026/0001',
      personId: 'student-1-person',
      person: {
        firstName: 'Abebe',
        lastName: 'Kebede',
        userAccount: { username: 'abebe.kebede', email: 'abebe@example.org', mustChangePassword: false },
      },
      enrollments: [],
      academicRecords: [],
    });

    await expect(
      service.getMyStudentProfile(
        {
          userId: 'user-1',
          personId: 'student-1-person',
          actorCode: ActorCode.ACT_11,
        } as any,
        'student-2-id',
      ),
    ).rejects.toThrow(/Students may only access their own academic profile and records/);
  });
});
