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
}) {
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

  const tx = {
    application: {
      updateMany: vi.fn().mockResolvedValue({ count: options?.claimCount ?? 1 }),
      update: vi.fn().mockResolvedValue({ ...application, status: 'Enrolled' }),
    },
    student: { create: vi.fn().mockResolvedValue(student) },
    person: { create: vi.fn().mockResolvedValue({ id: 'isolated-student-person-id' }) },
    studentEnrollment: { create: vi.fn().mockResolvedValue(enrollment) },
    studentCourseRegistration: { create: vi.fn() },
    digitalIdCard: { create: vi.fn() },
    userAccount: {
      findUnique: vi.fn().mockResolvedValue(options?.existingAccount ?? null),
      create: vi.fn().mockResolvedValue(userAccount),
      update: vi.fn().mockResolvedValue(userAccount),
    },
    userRole: {
      create: vi.fn(),
      findFirst: vi.fn().mockResolvedValue(null),
      update: vi.fn(),
    },
    registrationAudit: {
      create: vi.fn().mockResolvedValue(registrationAudit),
    },
    applicationStatusHistory: { create: vi.fn() },
  };

  const prisma = {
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
    },
    admissionCampaign: { findFirst: vi.fn().mockResolvedValue({ id: 'campaign-id' }) },
    grade: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'grade-id',
        name: 'Grade 9',
        requiresStream: false,
      }),
    },
    role: { findUnique: vi.fn().mockResolvedValue({ id: 'student-role-id' }) },
    userAccount: { findUnique: vi.fn().mockResolvedValue(null) },
    curriculum: { findMany: vi.fn().mockResolvedValue([]) },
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

  return { service, prisma, tx, mailer, application };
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
        status: 'Active',
        mustChangePassword: true,
        activatedAt: null,
      }),
    });
    expect(tx.userRole.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'student-account-id',
        roleId: 'student-role-id',
      }),
    });

    const emailCredentials = mailer.sendStudentWelcomeCredentialsEmail.mock.calls[0]![0];
    const createdAccount = tx.userAccount.create.mock.calls[0]![0].data;
    expect(await argon2.verify(createdAccount.passwordHash, emailCredentials.temporaryPassword)).toBe(true);
    expect(result).toMatchObject({
      registrationStatus: 'Registration Completed',
      accountProvisioningStatus: 'Student Account Created',
      credentialsDeliveryStatus: 'Credentials Sent',
      studentActivationStatus: 'Awaiting First Login',
      emailSent: true,
    });
    expect(JSON.stringify(result)).not.toContain(emailCredentials.temporaryPassword);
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

    expect(prisma.$transaction).toHaveBeenCalledOnce();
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
        status: 'Active',
        mustChangePassword: true,
        activatedAt: null,
      }),
    });
    expect(tx.userRole.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ roleId: 'student-role-id' }),
      }),
    );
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
