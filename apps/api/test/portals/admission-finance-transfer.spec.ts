import { describe, expect, it, vi } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { EnrollmentWorkflowService } from '../../src/portals/enrollment-workflow.service.js';

function makeServiceWithApp(overrides: Record<string, any> = {}, txOverrides: Record<string, any> = {}) {
  const baseApp = {
    id: 'app-uuid-1',
    applicationNumber: 'APP-2026-0100',
    campaignId: 'camp-1',
    applicantPersonId: 'person-1',
    submittedByUserId: 'user-app-1',
    pathway: 'New',
    targetGradeId: 'grade-9',
    targetStreamId: null,
    status: 'UnderReview',
    studentName: 'Dawit Tesfaye',
    applicantEmail: 'dawit@example.org',
    applicantPhone: '+251911223344',
    admissionCycle: '2026/2027',
    gradeLevel: 'Grade 9',
    streamName: null,
    personalInfoJson: { fullName: 'Dawit Tesfaye', email: 'dawit@example.org' },
    parentContactJson: { name: 'Tesfaye', phone: '+251911000000' },
    paymentInfoJson: { method: 'online', status: 'Pending', requiredAmountEtb: 500 },
    previousSchool: 'Abebe Primary School',
    previousSchoolReferenceId: null,
    previousSchoolUnlisted: false,
    academicAverage: null,
    admissionNotes: null,
    rejectionReason: null,
    correctionReason: null,
    financeStatus: 'Pending',
    financeVerifiedBy: null,
    financeVerifiedAt: null,
    financeNotes: null,
    applicantUserId: null,
    guardianId: null,
    registrarStatus: 'NotReady',
    enrolledStudentId: null,
    submittedAt: new Date('2026-12-20T10:00:00Z'),
    createdAt: new Date('2026-12-20T09:00:00Z'),
    updatedAt: new Date('2026-12-20T10:00:00Z'),
    campaign: { id: 'camp-1', name: '2026 Intake', academicYearId: 'ay-1', applicationFeeRequired: true },
    subjectMarks: [],
    applicationDocuments: [
      {
        id: 'doc-1',
        applicationId: 'app-uuid-1',
        documentFileId: 'file-1',
        docRequirementCode: 'GRADE_8_MINISTRY_RESULT',
        verificationStatus: 'Verified',
        createdAt: new Date('2026-12-20T09:00:00Z'),
        documentFile: {
          id: 'file-1',
          originalFilename: 'ministry.pdf',
          mimeType: 'application/pdf',
          byteSize: 1024,
        },
      },
    ],
    transferRecords: [],
    admissionDecisions: [],
    statusHistory: [],
    ...overrides,
  };

  let currentApp = { ...baseApp };

  const tx: any = {
    $executeRaw: vi.fn(async () => 0),
    $queryRaw: vi.fn(async () => []),
    application: {
      updateMany: vi.fn(async ({ data }: any) => {
        currentApp = { ...currentApp, ...data };
        return { count: 1 };
      }),
      update: vi.fn(async ({ data }: any) => {
        currentApp = { ...currentApp, ...data };
        return currentApp;
      }),
      findUnique: vi.fn(async () => currentApp),
    },
    applicationDocument: {
      updateMany: vi.fn(async () => {
        currentApp.applicationDocuments = currentApp.applicationDocuments.map((d: any) => ({
          ...d,
          verificationStatus: 'Verified',
        }));
        return { count: currentApp.applicationDocuments.length };
      }),
    },
    documentVerification: {
      createMany: vi.fn(async () => ({ count: 1 })),
    },
    transferRecord: {
      updateMany: vi.fn(async ({ data }: any) => {
        currentApp.transferRecords = currentApp.transferRecords.map((tr: any) => ({
          ...tr,
          ...data,
        }));
        return { count: currentApp.transferRecords.length };
      }),
    },
    admissionDecision: {
      create: vi.fn(async ({ data }: any) => {
        const created = { id: 'dec-1', ...data };
        currentApp.admissionDecisions = [created, ...(currentApp.admissionDecisions || [])];
        return created;
      }),
    },
    applicationStatusHistory: {
      create: vi.fn(async ({ data }: any) => {
        const created = { id: `hist-${(currentApp.statusHistory?.length || 0) + 1}`, ...data };
        currentApp.statusHistory = [...(currentApp.statusHistory || []), created];
        return created;
      }),
      findFirst: vi.fn(async () => null),
    },
    outboxEvent: { create: vi.fn() },
    invoice: {
      findFirst: vi.fn(async () => null),
      create: vi.fn(async () => ({ id: 'inv-reg-1' })),
    },
    admissionCampaign: {
      findUnique: vi.fn(async () => currentApp.campaign),
    },
    feeVersion: {
      findMany: vi.fn(async () => []),
      findFirst: vi.fn(async () => null),
    },
    academicYear: {
      findFirst: vi.fn(async () => null),
    },
    ...txOverrides,
  };

  const prisma: any = {
    application: {
      findFirst: vi.fn(async () => currentApp),
      findMany: vi.fn(async () => [currentApp]),
    },
    payment: {
      findMany: vi.fn(async () => []),
    },
    userAccount: {
      findMany: vi.fn(async () => [
        {
          id: 'officer-1',
          username: 'admission.m',
          person: { firstName: 'Meron', lastName: 'Tadesse' },
        },
      ]),
    },
    auditLog: {
      create: vi.fn(),
    },
    $transaction: vi.fn(async (cb: any) => cb(tx)),
  };

  const audit = { log: vi.fn(async () => undefined) } as any;
  const mailer = {
    sendStatusUpdateEmail: vi.fn(async () => ({ sent: true, status: 'SENT' })),
  } as any;
  const realtime = { publish: vi.fn() } as any;

  const service = new EnrollmentWorkflowService(
    prisma,
    audit,
    {} as any,
    mailer,
    undefined,
    undefined,
    undefined,
    realtime,
  );
  // Skip guardian invitation DB side effects cleanly inside unit tests
  (service as any).notifyApplicationGuardian = vi.fn(async () => undefined);

  return { service, prisma, tx, audit, realtime, mailer };
}

describe('Admission Officer -> Finance Transfer Workflow', () => {
  it('blocks Send to Finance when supporting documents are still Pending (and never auto-approves them)', async () => {
    const { service, prisma, tx } = makeServiceWithApp({
      status: 'Submitted',
      applicationDocuments: [
        {
          id: 'doc-pending',
          applicationId: 'app-uuid-1',
          documentFileId: 'file-1',
          docRequirementCode: 'BIRTH_CERTIFICATE',
          verificationStatus: 'Pending',
          documentFile: { originalFilename: 'birth.pdf', mimeType: 'application/pdf', byteSize: 500 },
        },
      ],
    });

    await expect(
      service.updateApplicationWorkflow(
        'APP-2026-0100',
        { action: 'APPROVE' },
        { userId: 'officer-1', actorCode: ActorCode.ACT_05 },
      ),
    ).rejects.toMatchObject({ subCode: 'DOCUMENTS_NOT_VERIFIED' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.admissionDecision.create).not.toHaveBeenCalled();
  });

  it('blocks Send to Finance when Grade 11/12 stream or applicant email is incomplete', async () => {
    const { service, prisma } = makeServiceWithApp({
      gradeLevel: 'Grade 11',
      targetStreamId: null,
      streamName: null,
    });

    await expect(
      service.updateApplicationWorkflow(
        'APP-2026-0100',
        { action: 'APPROVE' },
        { userId: 'officer-1', actorCode: ActorCode.ACT_05 },
      ),
    ).rejects.toMatchObject({ subCode: 'INCOMPLETE_APPLICATION' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('syncs TransferRecord to Verified when VERIFY_DOCUMENTS verifies transfer docs, enabling Send to Finance with full actor attribution', async () => {
    const { service, tx, realtime } = makeServiceWithApp({
      pathway: 'Transfer',
      gradeLevel: 'Grade 11',
      streamName: 'Natural Science',
      status: 'Submitted',
      applicationDocuments: [
        {
          id: 'doc-t1',
          applicationId: 'app-uuid-1',
          documentFileId: 'file-transcript-1',
          docRequirementCode: 'GRADE_10_TRANSCRIPT',
          verificationStatus: 'Pending',
          documentFile: { originalFilename: 'transcript.pdf', mimeType: 'application/pdf', byteSize: 1024 },
        },
      ],
      transferRecords: [
        {
          id: 'tr-1',
          previousSchoolName: 'Assai School',
          lastGradeCompleted: 10,
          transcriptFileId: 'file-transcript-1',
          verificationStatus: 'Pending',
          verifiedByUserId: null,
        },
      ],
    });

    const verifiedRes = await service.updateApplicationWorkflow(
      'APP-2026-0100',
      { action: 'VERIFY_DOCUMENTS', notes: 'Transfer clearance & transcripts verified.' },
      { userId: 'officer-1', actorCode: ActorCode.ACT_05 },
    );

    expect(tx.transferRecord.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['tr-1'] }, verificationStatus: 'Pending' },
      data: { verificationStatus: 'Verified', verifiedByUserId: 'officer-1' },
    });
    expect(verifiedRes.data.transferRecord?.verificationStatus).toBe('Verified');

    const approvedRes = await service.updateApplicationWorkflow(
      'APP-2026-0100',
      { action: 'APPROVE', notes: 'Ready for Finance' },
      { userId: 'officer-1', actorCode: ActorCode.ACT_05 },
    );

    expect(approvedRes.data.status).toBe('ApprovedByAdmissions');
    expect(approvedRes.data.financeStatus).toBe('Pending');
    expect(approvedRes.data.transferredByUserId).toBe('officer-1');
    expect(approvedRes.data.transferredByName).toBe('Meron Tadesse');
    expect(approvedRes.data.transferredAt).toBeTruthy();
    expect(realtime.publish).toHaveBeenCalledWith(
      expect.objectContaining({ domain: 'finance', action: 'APPLICATION_FORWARDED_TO_FINANCE' }),
    );
  });

  it('allows approving a transfer application whose transcript doc is already Verified while promoting legacy Pending TransferRecord cleanly, and blocks Rejected clearance', async () => {
    const legacyVerified = makeServiceWithApp({
      pathway: 'Transfer',
      gradeLevel: 'Grade 11',
      streamName: 'Natural Science',
      status: 'UnderReview',
      applicationDocuments: [
        {
          id: 'doc-t1',
          applicationId: 'app-uuid-1',
          documentFileId: 'file-transcript-1',
          docRequirementCode: 'GRADE_10_TRANSCRIPT',
          verificationStatus: 'Verified',
          documentFile: { originalFilename: 'transcript.pdf', mimeType: 'application/pdf', byteSize: 1024 },
        },
      ],
      transferRecords: [
        {
          id: 'tr-legacy',
          previousSchoolName: 'Assai School',
          lastGradeCompleted: 10,
          transcriptFileId: 'file-transcript-1',
          verificationStatus: 'Pending',
          verifiedByUserId: null,
        },
      ],
    });

    const ok = await legacyVerified.service.updateApplicationWorkflow(
      'APP-2026-0100',
      { action: 'APPROVE' },
      { userId: 'officer-1', actorCode: ActorCode.ACT_05 },
    );
    expect(ok.data.status).toBe('ApprovedByAdmissions');
    expect(ok.data.transferRecord?.verificationStatus).toBe('Verified');

    const rejected = makeServiceWithApp({
      pathway: 'Transfer',
      gradeLevel: 'Grade 11',
      streamName: 'Natural Science',
      status: 'UnderReview',
      transferRecords: [
        {
          id: 'tr-rej',
          previousSchoolName: 'Assai School',
          lastGradeCompleted: 10,
          transcriptFileId: 'file-1',
          verificationStatus: 'Rejected',
          verifiedByUserId: 'officer-1',
        },
      ],
    });

    await expect(
      rejected.service.updateApplicationWorkflow(
        'APP-2026-0100',
        { action: 'APPROVE' },
        { userId: 'officer-1', actorCode: ActorCode.ACT_05 },
      ),
    ).rejects.toMatchObject({ subCode: 'TRANSFER_CLEARANCE_REQUIRED' });
  });

  it('supports approving Waitlisted applications and rejects duplicate Send to Finance transfers cleanly', async () => {
    const waitlisted = makeServiceWithApp({ status: 'WaitingList' });
    const approved = await waitlisted.service.updateApplicationWorkflow(
      'APP-2026-0100',
      { action: 'APPROVE' },
      { userId: 'officer-1', actorCode: ActorCode.ACT_05 },
    );
    expect(approved.data.status).toBe('ApprovedByAdmissions');

    await expect(
      waitlisted.service.updateApplicationWorkflow(
        'APP-2026-0100',
        { action: 'APPROVE' },
        { userId: 'officer-1', actorCode: ActorCode.ACT_05 },
      ),
    ).rejects.toMatchObject({ subCode: 'ALREADY_TRANSFERRED_TO_FINANCE' });

    // Concurrent transaction race where another request claimed the row first: zero duplicate decisions created.
    const raced = makeServiceWithApp(
      { status: 'UnderReview' },
      {
        application: {
          updateMany: vi.fn(async () => ({ count: 0 })),
          update: vi.fn(),
          findUnique: vi.fn(),
        },
      },
    );
    await expect(
      raced.service.updateApplicationWorkflow(
        'APP-2026-0100',
        { action: 'APPROVE' },
        { userId: 'officer-1', actorCode: ActorCode.ACT_05 },
      ),
    ).rejects.toMatchObject({ subCode: 'ALREADY_TRANSFERRED_TO_FINANCE' });
    expect(raced.tx.admissionDecision.create).not.toHaveBeenCalled();
    expect(raced.tx.invoice.create).not.toHaveBeenCalled();
  });

  it('preserves Chapa paid-before-decision without duplicate fees and exposes transfer attribution in listFinanceApplications', async () => {
    const prePaid = makeServiceWithApp({
      status: 'UnderReview',
      financeStatus: 'Verified',
      paymentInfoJson: { method: 'chapa', status: 'Verified', amountEtb: 500, requiredAmountEtb: 500 },
    });

    const approved = await prePaid.service.updateApplicationWorkflow(
      'APP-2026-0100',
      { action: 'APPROVE' },
      { userId: 'officer-1', actorCode: ActorCode.ACT_05 },
    );
    expect(approved.data.status).toBe('PaymentVerified');
    expect(approved.data.registrarStatus).toBe('ReadyForEnrollment');
    expect(approved.data.transferredByName).toBe('Meron Tadesse');
    expect(approved.data.transferredAt).toBeTruthy();

    const financeList = await prePaid.service.listFinanceApplications();
    expect(financeList.success).toBe(true);
    expect(financeList.data).toHaveLength(1);
    expect(financeList.data[0].transferredByName).toBe('Meron Tadesse');
    expect(financeList.data[0].documents).toHaveLength(1);
  });
});
