import { describe, it, expect, beforeEach, vi } from 'vitest';
import { FeeVersionService } from '../../src/finance/fee-version.service.js';
import { FeeItemService } from '../../src/finance/fee-item.service.js';
import { MonthlyObligationService } from '../../src/finance/monthly-obligation.service.js';
import { PaymentInitiationService } from '../../src/finance/payment-initiation.service.js';
import { TelebirrAdapter } from '../../src/finance/telebirr.adapter.js';
import { PaymentAllocationService } from '../../src/finance/payment-allocation.service.js';
import { ReceiptService } from '../../src/finance/receipt.service.js';
import { InstitutionalPolicyService } from '../../src/governance/institutional-policy.service.js';
import { DisciplinaryCaseService } from '../../src/governance/disciplinary-case.service.js';
import { AccountRestrictionService } from '../../src/governance/account-restriction.service.js';
import { InstitutionalMetricsService } from '../../src/reports/institutional-metrics.service.js';
import { SchoolBoardPackService } from '../../src/reports/school-board-pack.service.js';
import { AnnouncementService } from '../../src/communications/announcement.service.js';
import { NotificationDispatcherService } from '../../src/communications/notification-dispatcher.service.js';
import { DigitalStudentCardService } from '../../src/student-services/digital-student-card.service.js';
import { SystemHealthService } from '../../src/health/system-health.service.js';
import { OutboxEventType } from '@mafed/shared';
import { Prisma } from '@prisma/client';
import { executeRawMock } from '../finance/saved-periods.js';

describe('Phase 7 Enterprise Operations & Governance E2E Integration Suite (MOD-10..MOD-14, MOD-16)', () => {
  let feeVersionService: FeeVersionService;
  let feeItemService: FeeItemService;
  let monthlyObligationService: MonthlyObligationService;
  let paymentInitiationService: PaymentInitiationService;
  let telebirrAdapter: TelebirrAdapter;
  let paymentAllocationService: PaymentAllocationService;
  let receiptService: ReceiptService;
  let policyService: InstitutionalPolicyService;
  let disciplinaryService: DisciplinaryCaseService;
  let restrictionService: AccountRestrictionService;
  let metricsService: InstitutionalMetricsService;
  let boardPackService: SchoolBoardPackService;
  let announcementService: AnnouncementService;
  let notificationDispatcher: NotificationDispatcherService;
  let idCardService: DigitalStudentCardService;
  let healthService: SystemHealthService;

  let mockPrisma: any;
  let mockAudit: any;
  let mockOutbox: any;

  beforeEach(() => {
    mockPrisma = {
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
      $queryRaw: vi.fn().mockResolvedValue([{ 1: 1 }]),
      academicYear: {
        findUnique: vi.fn().mockResolvedValue({ id: 'ay-2026', code: '2026/27', name: '2026/27 Academic Year' }),
        findFirst: vi.fn().mockResolvedValue({ id: 'ay-2026', code: '2026/27', name: '2026/27 Academic Year' }),
      },
      feeVersion: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      feeItem: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn(),
      },
      invoice: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        aggregate: vi.fn(),
        create: vi.fn(),
      },
      invoiceItem: {
        create: vi.fn(),
      },
      monthlyObligation: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      payment: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        aggregate: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      paymentEvent: {
        create: vi.fn(),
      },
      paymentAllocation: {
        findMany: vi.fn(),
        create: vi.fn(),
      },
      receipt: {
        findUnique: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
      },
      governanceMeeting: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      governanceDecision: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
      },
      disciplinaryCase: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
      },
      student: {
        findUnique: vi.fn(),
      },
      userAccount: {
        findUnique: vi.fn(),
      },
      accountRestriction: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
      },
      studentEnrollment: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
      },
      employee: {
        count: vi.fn().mockResolvedValue(50),
      },
      employmentContract: {
        count: vi.fn().mockResolvedValue(48),
      },
      userRole: {
        count: vi.fn().mockResolvedValue(30),
      },
      attendanceRecord: {
        findMany: vi.fn().mockResolvedValue([{ status: 'Present' }, { status: 'Present' }]),
        groupBy: vi.fn().mockResolvedValue([{ status: 'Present', _count: { _all: 2 } }]),
      },
      seatCapacity: {
        findMany: vi.fn().mockResolvedValue([{ capacity: 45 }]),
      },
      seatReservation: {
        count: vi.fn().mockResolvedValue(40),
      },
      reportSnapshot: {
        create: vi.fn(),
      },
      announcement: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      guardian: {
        findUnique: vi.fn(),
      },
      parentStudentLink: {
        findUnique: vi.fn(),
      },
      notification: {
        create: vi.fn(),
      },
      notificationDelivery: {
        create: vi.fn(),
        createMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      digitalIdCard: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        count: vi.fn(),
        create: vi.fn(),
      },
      outboxEvent: {
        count: vi.fn().mockResolvedValue(0),
      },
      backupRecord: {
        findFirst: vi.fn(),
      },
    };

    mockAudit = {
      log: vi.fn().mockResolvedValue({ id: 'aud-e2e-1' }),
    };

    mockOutbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    };

    feeVersionService = new FeeVersionService(mockPrisma, mockAudit, mockOutbox);
    feeItemService = new FeeItemService(mockPrisma, mockAudit);
    monthlyObligationService = new MonthlyObligationService(mockPrisma, mockAudit, feeVersionService, feeItemService);
    paymentInitiationService = new PaymentInitiationService(mockPrisma, mockAudit);
    telebirrAdapter = new TelebirrAdapter(mockPrisma, mockAudit);
    paymentAllocationService = new PaymentAllocationService(mockPrisma, mockAudit);
    receiptService = new ReceiptService(mockPrisma, mockAudit, mockOutbox);
    policyService = new InstitutionalPolicyService(mockPrisma, mockAudit);
    disciplinaryService = new DisciplinaryCaseService(mockPrisma, mockAudit);
    restrictionService = new AccountRestrictionService(mockPrisma, mockAudit, mockOutbox);
    metricsService = new InstitutionalMetricsService(mockPrisma);
    boardPackService = new SchoolBoardPackService(mockPrisma, mockAudit, metricsService);
    announcementService = new AnnouncementService(mockPrisma, mockAudit, mockOutbox);
    notificationDispatcher = new NotificationDispatcherService(mockPrisma, mockAudit);
    idCardService = new DigitalStudentCardService(mockPrisma, mockAudit);
    healthService = new SystemHealthService(mockPrisma, mockAudit);
  });

  it('verifies seamless cross-module workflows across all Phase 7 domains', async () => {
    // -------------------------------------------------------------
    // Step 1: Finance — Fee Schedule, Payment & Allocation (MOD-10)
    // -------------------------------------------------------------
    mockPrisma.feeVersion.findFirst.mockResolvedValue(null);
    mockPrisma.feeVersion.create.mockResolvedValue({
      id: 'fv-e2e',
      versionNo: 1,
      status: 'Draft',
    });
    const proposedVersion = await feeVersionService.proposeFeeVersion(
      { academicYearId: 'ay-2026', name: 'Standard 2026/27 Tuition' },
      'accountant-1',
    );
    expect(proposedVersion.status).toBe('Draft');

    // Create item while Draft (a submitted tariff is locked)
    mockPrisma.feeVersion.findUnique.mockResolvedValue({
      id: 'fv-e2e',
      status: 'Draft',
      isScheduleFrozen: false,
    });
    mockPrisma.feeItem.findFirst.mockResolvedValue(null);
    mockPrisma.feeItem.create.mockResolvedValue({
      id: 'fi-1',
      feeVersionId: 'fv-e2e',
      amountEtb: new Prisma.Decimal(2000),
      category: 'Tuition',
    });
    const item = await feeItemService.createFeeItem(
      { feeVersionId: 'fv-e2e', name: 'Grade 10 Tuition', category: 'Tuition', amountEtb: 2000 },
      'accountant-1',
    );
    expect(Number(item.amountEtb)).toBe(2000);

    // Freeze & Approve
    mockPrisma.feeVersion.updateMany = vi.fn().mockResolvedValue({ count: 1 });
    mockPrisma.feeVersion.findMany = vi.fn().mockResolvedValue([]);
    mockPrisma.feeVersion.findUniqueOrThrow = vi.fn().mockResolvedValue({ id: 'fv-e2e', status: 'Active' });
    mockPrisma.feeVersion.findUnique.mockResolvedValue({
      id: 'fv-e2e',
      status: 'Proposed',
      feeItems: [item],
    });
    const approvedVersion = await feeVersionService.approveFeeVersion('fv-e2e', 'director-1', new Date('2026-09-01'));
    expect(approvedVersion.status).toBe('Active');
    expect(mockOutbox.emit).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: OutboxEventType.EV_09_FEE_VERSION_APPROVED }),
      expect.anything(),
    );

    // Prospective Obligations: billed from the approved tariff (2,000 ETB x 10 periods)
    const created: any[] = [];
    mockPrisma.$executeRaw = executeRawMock();
    mockPrisma.$queryRaw = vi.fn().mockResolvedValue([{ n: 0 }]);
    mockPrisma.studentEnrollment.findFirst = vi.fn().mockResolvedValue({ id: 'enr-e2e' });
    mockPrisma.studentEnrollment.findUnique = vi.fn().mockResolvedValueOnce({
      id: 'enr-e2e', studentId: 'student-e2e', academicYearId: 'ay-2026', gradeId: 'grade-10', status: 'Active',
      student: { studentCode: 'MAFED/2026/0100' },
    });
    mockPrisma.feeVersion.findMany = vi.fn().mockResolvedValue([{ id: 'fv-e2e', versionNo: 1, name: 'Standard 2026/27 Tuition', status: 'Active', periodCount: 10, effectiveFrom: new Date('2026-09-01'), effectiveTo: null, feeItems: [item] }]);
    mockPrisma.feeItem.findMany = vi.fn().mockResolvedValue([{ ...item, description: null, gradeId: null, isRecurringPeriodized: true }]);
    mockPrisma.invoiceItem.findMany = vi.fn().mockResolvedValue([]);
    mockPrisma.invoiceItem.createMany = vi.fn().mockResolvedValue({ count: 1 });
    mockPrisma.monthlyObligation.createMany = vi.fn(async ({ data }: any) => {
      data.forEach((d: any) => created.push({ id: `ob-${d.periodNo}`, ...d }));
      return { count: data.length };
    });
    mockPrisma.monthlyObligation.findMany = vi.fn().mockImplementationOnce(async () => created);
    mockPrisma.invoice.create.mockImplementation(async ({ data }: any) => ({ id: 'inv-e2e', ...data }));
    mockPrisma.invoice.findUnique = vi.fn().mockImplementationOnce(async () => ({ id: 'inv-e2e', monthlyObligations: created }));
    const obligations = await monthlyObligationService.generateProspectiveObligations(
      { studentId: 'student-e2e', academicYearId: 'ay-2026', annualTuitionEtb: 1 },
      'accountant-1',
    );
    expect(obligations.monthlyObligations).toHaveLength(10);
    expect(Number(mockPrisma.invoice.create.mock.calls.at(-1)[0].data.totalAmountEtb)).toBe(20000);

    // Payment Initiation (P-6: zero balance impact)
    mockPrisma.payment.create.mockResolvedValue({
      id: 'pay-e2e',
      amount: new Prisma.Decimal(3000),
      currency: 'ETB',
      status: 'Initiated',
    });
    const initiatedPay = await paymentInitiationService.initiatePayment(
      { studentId: 'student-e2e', provider: 'telebirr', amountEtb: 3000 },
      'parent-1',
    );
    expect(initiatedPay.status).toBe('Initiated');

    // Telebirr Verification Callback (SC-14, SC-15, TC-044)
    const timestamp = new Date().toISOString();
    const secret = 'telebirr-enterprise-secret-key-prod-2026';
    const callbackData = {
      outTradeNo: 'pay-e2e',
      totalAmount: '3000',
      tradeDate: timestamp,
      tradeNo: 'TLB-999888',
      tradeStatus: 'Completed',
    };
    const sig = telebirrAdapter.generateSignature(callbackData, secret);
    const cbResult = telebirrAdapter.verifyCallback({ ...callbackData, sign: sig }, secret);
    expect(cbResult.isValid).toBe(true);

    // Payment Allocation (IC-08, IC-09, P-7)
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'pay-e2e',
      status: 'Verified',
      amount: new Prisma.Decimal(3000),
      paymentAllocations: [],
    });
    mockPrisma.monthlyObligation.findUnique
      .mockResolvedValueOnce({
        id: 'ob-1',
        periodNo: 1,
        periodLabel: 'Meskerem',
        amountDue: new Prisma.Decimal(2000),
        amountAllocated: new Prisma.Decimal(0),
      })
      .mockResolvedValueOnce({
        id: 'ob-2',
        periodNo: 2,
        periodLabel: 'Tikimt',
        amountDue: new Prisma.Decimal(2000),
        amountAllocated: new Prisma.Decimal(0),
      });
    mockPrisma.paymentAllocation.createMany = vi.fn().mockResolvedValue({ count: 2 });

    const alloc = await paymentAllocationService.allocatePayment(
      'pay-e2e',
      [
        { obligationId: 'ob-1', amountEtb: 2000 },
        { obligationId: 'ob-2', amountEtb: 1000 },
      ],
      'accountant-1',
    );
    expect(alloc.totalAllocated).toBe(3000);
    expect(alloc.paymentStatus).toBe('Allocated');

    // Receipt Issuance (IC-13, EV-08)
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'pay-e2e',
      studentId: 'student-e2e',
      status: 'Allocated',
      amount: new Prisma.Decimal(3000),
      receipt: null,
      paymentAllocations: [
        { obligationId: 'ob-1', amount: new Prisma.Decimal(2000), obligation: { periodNo: 1, periodLabel: 'Meskerem' } },
        { obligationId: 'ob-2', amount: new Prisma.Decimal(1000), obligation: { periodNo: 2, periodLabel: 'Tikimt' } },
      ],
    });
    mockPrisma.student.findUnique.mockResolvedValue({
      id: 'student-e2e',
      person: { firstName: 'Hana', fatherName: 'Girma' },
    });
    mockPrisma.$queryRaw = vi.fn().mockResolvedValue([{ n: 100 }]); // highest receipt number issued this year
    mockPrisma.receipt.create.mockImplementation(async ({ data }: any) => ({
      id: 'rct-e2e',
      ...data,
    }));
    const rct = await receiptService.issueReceipt({ paymentId: 'pay-e2e' }, 'accountant-1');
    expect(rct.receiptNumber).toMatch(/^RCT-\d{4}-000101$/);
    expect(mockOutbox.emit).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: OutboxEventType.EV_08_PAYMENT_ALLOCATED_AND_RECEIPTED }),
      expect.anything(),
    );

    // -------------------------------------------------------------
    // Step 2: Governance & Account Restriction (MOD-11, TC-058, EV-13)
    // -------------------------------------------------------------
    mockPrisma.governanceMeeting.findUnique.mockResolvedValue(null);
    mockPrisma.governanceMeeting.create.mockImplementation(async ({ data }: any) => ({ id: 'meet-e2e', ...data }));
    const meeting = await policyService.scheduleMeeting(
      { meetingCode: 'BM-E2E-2026', scheduledAt: new Date() },
      'director-1',
    );
    expect(meeting.meetingCode).toBe('BM-E2E-2026');

    // Record decision
    mockPrisma.governanceDecision.findUnique.mockResolvedValue(null);
    mockPrisma.governanceMeeting.findUnique.mockResolvedValue({ id: 'meet-e2e', meetingCode: 'BM-E2E-2026' });
    mockPrisma.governanceDecision.create.mockImplementation(async ({ data }: any) => ({ id: 'dec-e2e', ...data }));
    const dec = await policyService.recordDecision(
      {
        governanceMeetingId: 'meet-e2e',
        decisionNumber: 'DEC-E2E-001',
        decisionType: 'AccountRestriction',
        targetEntityType: 'User',
        targetEntityId: 'user-e2e',
        summary: 'Temporary portal restriction for student user',
      },
      'director-1',
    );
    expect(dec.decisionNumber).toBe('DEC-E2E-001');

    // Apply Account Restriction (TC-058 & EV-13)
    mockPrisma.userAccount.findUnique.mockResolvedValue({ id: 'user-e2e' });
    mockPrisma.governanceDecision.findUnique.mockResolvedValue({ id: 'dec-e2e', decisionNumber: 'DEC-E2E-001' });
    mockPrisma.accountRestriction.findFirst.mockResolvedValue(null);
    mockPrisma.accountRestriction.create.mockImplementation(async ({ data }: any) => ({ id: 'res-e2e', ...data }));
    const restriction = await restrictionService.applyRestriction(
      { userId: 'user-e2e', governanceDecisionId: 'dec-e2e', reason: 'Disciplinary suspension' },
      'director-1',
    );
    expect(restriction.status).toBe('Active');
    expect(mockOutbox.emit).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: OutboxEventType.EV_13_SESSION_REVOCATION_REQUIRED }),
      expect.anything(),
    );

    // -------------------------------------------------------------
    // Step 3: Reporting & Board Pack Snapshot (MOD-12, TC-059, TC-068)
    // -------------------------------------------------------------
    mockPrisma.studentEnrollment.findMany.mockResolvedValue([]);
    // Executive KPIs aggregate in PostgreSQL (groupBy / aggregate) rather than loading rows.
    mockPrisma.attendanceRecord.groupBy.mockResolvedValue([]);
    mockPrisma.invoice.aggregate.mockResolvedValue({ _sum: { totalAmountEtb: new Prisma.Decimal(20000) } });
    mockPrisma.payment.aggregate.mockResolvedValue({ _sum: { amount: new Prisma.Decimal(3000) } });

    const metrics = await metricsService.getExecutiveOverview('ay-2026');
    expect(metrics.finance.totalCollectedEtb).toBe(3000);

    // Board pack
    mockPrisma.governanceDecision.findMany.mockResolvedValue([dec]);
    mockPrisma.disciplinaryCase.findMany.mockResolvedValue([]);
    mockPrisma.reportSnapshot.create.mockImplementation(async ({ data }: any) => ({ id: 'snap-e2e', ...data }));

    const boardPack = await boardPackService.generateBoardPack(
      { quarterLabel: 'Q1 2026/27', governanceMeetingId: 'meet-e2e' },
      'director-1',
    );
    expect(boardPack.reportCode).toBe('REP-GOV-01');
    expect(boardPack.content.institution).toBe('MAFED Academy');

    // -------------------------------------------------------------
    // Step 4: Communications & Parent Isolation (MOD-13, TC-053, EV-11)
    // -------------------------------------------------------------
    mockPrisma.announcement.findUnique.mockResolvedValue({
      id: 'ann-e2e',
      title: 'Term Schedule Announcement',
      status: 'Draft',
      audienceScope: 'Public',
      audienceFilterJson: null,
    });
    mockPrisma.announcement.update.mockImplementation(async ({ data }: any) => ({
      id: 'ann-e2e',
      title: 'Term Schedule Announcement',
      status: 'Published',
      audienceScope: 'Public',
      publishedAt: data.publishedAt,
    }));
    const publishedAnn = await announcementService.publishAnnouncement('ann-e2e', 'director-1');
    expect(publishedAnn.status).toBe('Published');
    expect(mockOutbox.emit).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: OutboxEventType.EV_11_ANNOUNCEMENT_OR_ALERT_PUBLISHED }),
      expect.anything(),
    );

    // Notification with TC-053 isolation
    mockPrisma.userAccount.findUnique.mockResolvedValue({ id: 'parent-u1', personId: 'p-parent' });
    mockPrisma.student.findUnique.mockResolvedValue({ id: 'student-e2e', personId: 'p-student' });
    mockPrisma.guardian.findUnique.mockResolvedValue({ id: 'g-1', personId: 'p-parent' });
    mockPrisma.parentStudentLink.findUnique.mockResolvedValue({
      guardianId: 'g-1',
      studentId: 'student-e2e',
      verificationStatus: 'Verified',
      notificationAccess: true,
    });
    mockPrisma.notification.create.mockImplementation(async ({ data }: any) => ({ id: 'notif-e2e', ...data }));
    mockPrisma.notificationDelivery.create.mockResolvedValue({ id: 'del-1', channel: 'InApp', status: 'Delivered' });

    const notif = await notificationDispatcher.dispatchNotification({
      recipientUserId: 'parent-u1',
      studentContextId: 'student-e2e',
      category: 'Finance',
      title: 'Tuition Payment Confirmed',
      body: 'Official receipt RCT-2026-000101 issued.',
      channels: ['InApp'],
    });
    expect(notif.notificationId).toBe('notif-e2e');

    // -------------------------------------------------------------
    // Step 5: Digital Student ID Card (MOD-14, FR-023, TC-064, TC-065)
    // -------------------------------------------------------------
    mockPrisma.studentEnrollment.findUnique.mockResolvedValue({
      id: 'enr-e2e',
      status: 'Active',
      student: {
        studentIdNumber: 'MAFED-2026-999',
        person: { firstName: 'Hana', fatherName: 'Girma' },
      },
      section: {
        name: 'Section B',
        grade: { name: 'Grade 10' },
        academicYear: { code: '2026/27' },
      },
    });
    mockPrisma.digitalIdCard.findFirst.mockResolvedValue(null);
    mockPrisma.digitalIdCard.findMany.mockResolvedValue([{ cardSerial: `MAFED-ID-${new Date().getFullYear()}-000050` }]);
    mockPrisma.digitalIdCard.count.mockResolvedValue(50);
    mockPrisma.digitalIdCard.create.mockImplementation(async ({ data }: any) => ({ id: 'card-e2e', ...data }));

    const idCard = await idCardService.issueDigitalCard('enr-e2e', 'registrar-1');
    expect(idCard.cardSerial).toMatch(/^MAFED-ID-\d{4}-000051$/);
    expect(idCard.qrTokenHash).toHaveLength(64);

    // Verify card
    mockPrisma.digitalIdCard.findUnique.mockResolvedValue({
      id: 'card-e2e',
      cardSerial: idCard.cardSerial,
      studentEnrollmentId: 'enr-e2e',
      qrTokenHash: idCard.qrTokenHash,
      status: 'Active',
      issuedAt: new Date(),
    });
    const cardVerification = await idCardService.verifyDigitalCard(idCard.cardSerial, idCard.qrTokenHash.slice(0, 16));
    expect(cardVerification.valid).toBe(true);
    expect(cardVerification.studentName).toBe('Hana Girma');

    // -------------------------------------------------------------
    // Step 6: System Health & DR Rehearsal Probes (MOD-16, INT-13, SC-32)
    // -------------------------------------------------------------
    mockPrisma.backupRecord.findFirst.mockResolvedValue({
      id: 'bak-e2e',
      createdAt: new Date(),
      status: 'Verified',
      restoreVerifiedAt: new Date(),
    });
    const readiness = await healthService.getReadiness();
    expect(readiness.status).toBe('UP');
    expect(readiness.checks.database.status).toBe('UP');
    expect(readiness.checks.disasterRecovery.isRehearsalCompliant).toBe(true);
  });
});
