import { describe, it, expect, beforeEach, vi } from 'vitest';
import { InstitutionalPolicyService } from '../../src/governance/institutional-policy.service.js';
import { DisciplinaryCaseService } from '../../src/governance/disciplinary-case.service.js';
import { AccountRestrictionService } from '../../src/governance/account-restriction.service.js';
import { InstitutionalMetricsService } from '../../src/reports/institutional-metrics.service.js';
import { SchoolBoardPackService } from '../../src/reports/school-board-pack.service.js';
import { OutboxEventType } from '@mafed/shared';
import { Prisma } from '@prisma/client';

describe('MOD-11 & MOD-12 Governance & Reports Integration Suite (TC-058, TC-059, TC-068)', () => {
  let policyService: InstitutionalPolicyService;
  let disciplinaryService: DisciplinaryCaseService;
  let restrictionService: AccountRestrictionService;
  let metricsService: InstitutionalMetricsService;
  let boardPackService: SchoolBoardPackService;

  let mockPrisma: any;
  let mockAudit: any;
  let mockOutbox: any;

  beforeEach(() => {
    mockPrisma = {
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
      governanceMeeting: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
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
        update: vi.fn(),
      },
      student: {
        findUnique: vi.fn(),
      },
      academicYear: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
      },
      userAccount: {
        findUnique: vi.fn(),
      },
      accountRestriction: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      restrictionReview: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      studentEnrollment: {
        findMany: vi.fn(),
      },
      employee: {
        count: vi.fn(),
      },
      employmentContract: {
        count: vi.fn(),
      },
      userRole: {
        count: vi.fn(),
      },
      attendanceRecord: {
        groupBy: vi.fn(),
      },
      invoice: {
        aggregate: vi.fn(),
      },
      payment: {
        aggregate: vi.fn(),
      },
      seatCapacity: {
        findMany: vi.fn(),
      },
      seatReservation: {
        count: vi.fn(),
      },
      reportSnapshot: {
        create: vi.fn(),
        findUnique: vi.fn(),
        findMany: vi.fn(),
      },
    };

    mockAudit = {
      log: vi.fn().mockResolvedValue({ id: 'aud-1' }),
    };

    mockOutbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    };

    policyService = new InstitutionalPolicyService(mockPrisma, mockAudit);
    disciplinaryService = new DisciplinaryCaseService(mockPrisma, mockAudit);
    restrictionService = new AccountRestrictionService(mockPrisma, mockAudit, mockOutbox);
    metricsService = new InstitutionalMetricsService(mockPrisma);
    boardPackService = new SchoolBoardPackService(mockPrisma, mockAudit, metricsService);
  });

  it('executes full governance lifecycle and generates scoped Board Review Pack (TC-058, TC-059, TC-068)', async () => {
    // -------------------------------------------------------------
    // Step 1: Schedule School Board Governance Meeting (ACT-15)
    // -------------------------------------------------------------
    mockPrisma.governanceMeeting.findUnique.mockResolvedValue(null);
    mockPrisma.governanceMeeting.create.mockImplementation(async ({ data }: any) => ({
      id: 'gov-meet-100',
      ...data,
    }));

    const meeting = await policyService.scheduleMeeting(
      {
        meetingCode: 'BM-2026-Q1',
        scheduledAt: new Date('2026-10-20T09:00:00Z'),
        quorumNote: 'Executive Board Quorum: 7/7 members confirmed',
      },
      'director-1',
    );

    expect(meeting.meetingCode).toBe('BM-2026-Q1');
    expect(meeting.status).toBe('Scheduled');

    // -------------------------------------------------------------
    // Step 2: Record Disciplinary Incident (WF-17)
    // -------------------------------------------------------------
    mockPrisma.student.findUnique.mockResolvedValue({
      id: 'stud-50',
      person: { firstName: 'Kirubel', fatherName: 'Alemu' },
    });
    mockPrisma.academicYear.findUnique.mockResolvedValue({ id: 'ay-2026' });

    mockPrisma.disciplinaryCase.create.mockImplementation(async ({ data }: any) => ({
      id: 'case-500',
      ...data,
      createdAt: new Date(),
    }));

    const discCase = await disciplinaryService.recordCase(
      {
        studentId: 'stud-50',
        academicYearId: 'ay-2026',
        summary: 'Breach of institutional examination security rules during mock exam',
        severity: 'Severe',
      },
      'head-of-grade-1',
    );

    expect(discCase.severity).toBe('Severe');
    expect(discCase.status).toBe('Open');

    // -------------------------------------------------------------
    // Step 3: Record Formal Governance Decision (TC-058)
    // -------------------------------------------------------------
    mockPrisma.governanceDecision.findUnique.mockResolvedValue(null);
    mockPrisma.governanceMeeting.findUnique.mockResolvedValue({ id: 'gov-meet-100' });

    mockPrisma.governanceDecision.create.mockImplementation(async ({ data }: any) => ({
      id: 'dec-888',
      ...data,
      decidedAt: new Date(),
    }));

    const decision = await policyService.recordDecision(
      {
        governanceMeetingId: 'gov-meet-100',
        decisionNumber: 'DEC-2026-088',
        decisionType: 'AccountRestriction',
        targetEntityType: 'User',
        targetEntityId: 'user-stud-50',
        summary: 'Board approved 14-day disciplinary suspension and portal restriction',
      },
      'director-1',
    );

    expect(decision.decisionNumber).toBe('DEC-2026-088');

    // -------------------------------------------------------------
    // Step 4: Apply Account Restriction with TC-058 Governance Gate & EV-13
    // -------------------------------------------------------------
    mockPrisma.userAccount.findUnique.mockResolvedValue({ id: 'user-stud-50' });
    mockPrisma.governanceDecision.findUnique.mockResolvedValue({
      id: 'dec-888',
      decisionNumber: 'DEC-2026-088',
    });
    mockPrisma.accountRestriction.findFirst.mockResolvedValue(null);

    mockPrisma.accountRestriction.create.mockImplementation(async ({ data }: any) => ({
      id: 'res-500',
      ...data,
    }));

    const restriction = await restrictionService.applyRestriction(
      {
        userId: 'user-stud-50',
        governanceDecisionId: 'dec-888',
        reason: 'Temporary disciplinary suspension per board decision DEC-2026-088',
      },
      'director-1',
    );

    expect(restriction.status).toBe('Active');
    expect(mockOutbox.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: OutboxEventType.EV_13_SESSION_REVOCATION_REQUIRED,
        aggregateId: 'user-stud-50',
      }),
      expect.anything(),
    );

    // -------------------------------------------------------------
    // Step 5: Appeal & Review with SC-06 Separation of Duties
    // -------------------------------------------------------------
    mockPrisma.accountRestriction.findUnique.mockResolvedValue({
      id: 'res-500',
      status: 'Active',
      userId: 'user-stud-50',
    });

    mockPrisma.restrictionReview.create.mockImplementation(async ({ data }: any) => ({
      id: 'rev-500',
      ...data,
    }));

    const appeal = await restrictionService.submitAppeal(
      {
        accountRestrictionId: 'res-500',
        appealText: 'Apology submitted along with signed academic conduct undertaking',
      },
      'user-stud-50',
    );

    expect(appeal.outcome).toBe('Pending');

    // SC-06 Check: Officer who applied cannot review
    mockPrisma.restrictionReview.findUnique.mockResolvedValue({
      id: 'rev-500',
      accountRestrictionId: 'res-500',
      outcome: 'Pending',
      accountRestriction: {
        id: 'res-500',
        appliedByUserId: 'director-1',
      },
    });

    await expect(
      restrictionService.reviewAppeal(
        { reviewId: 'rev-500', outcome: 'Restored' },
        'director-1', // Attempted self-review
      ),
    ).rejects.toThrow(/Separation of Duties Violation/);

    // Lawfully approved by Committee Chair
    mockPrisma.restrictionReview.update.mockResolvedValue({
      id: 'rev-500',
      outcome: 'Restored',
    });

    const reviewed = await restrictionService.reviewAppeal(
      { reviewId: 'rev-500', outcome: 'Restored', decisionNotes: 'Signed conduct agreement accepted' },
      'board-chair-2',
    );
    expect(reviewed.outcome).toBe('Restored');

    // -------------------------------------------------------------
    // Step 6: Institutional Metrics Aggregation (TC-068)
    // -------------------------------------------------------------
    mockPrisma.academicYear.findUnique.mockResolvedValue({
      id: 'ay-2026',
      code: '2026/27',
      name: '2026/27 Academic Year',
    });

    mockPrisma.studentEnrollment.findMany.mockResolvedValue([
      {
        id: 'enr-1',
        status: 'Active',
        student: { person: { gender: 'Male' } },
        section: { grade: { name: 'Grade 11' } },
      },
    ]);

    mockPrisma.employee.count.mockResolvedValue(55);
    mockPrisma.employmentContract.count.mockResolvedValue(50);
    mockPrisma.userRole.count.mockResolvedValue(32);
    mockPrisma.attendanceRecord.groupBy.mockResolvedValue([{ status: 'Present', _count: { _all: 1 } }]);
    mockPrisma.invoice.aggregate.mockResolvedValue({
      _sum: { totalAmountEtb: new Prisma.Decimal(100000) },
    });
    mockPrisma.payment.aggregate.mockResolvedValue({
      _sum: { amount: new Prisma.Decimal(92000) },
    });

    const metrics = await metricsService.getExecutiveOverview('ay-2026');
    expect(metrics.students.totalEnrolled).toBe(1);
    expect(metrics.finance.collectionRatePercent).toBe(92.0);

    // -------------------------------------------------------------
    // Step 7: School Board Review Pack Assembly & Snapshot (TC-059, SC-07)
    // -------------------------------------------------------------
    mockPrisma.governanceMeeting.findUnique.mockResolvedValue({
      id: 'gov-meet-100',
      meetingCode: 'BM-2026-Q1',
    });

    mockPrisma.governanceDecision.findMany.mockResolvedValue([
      {
        decisionNumber: 'DEC-2026-088',
        decisionType: 'AccountRestriction',
        summary: 'Board approved 14-day disciplinary suspension',
      },
    ]);

    mockPrisma.disciplinaryCase.findMany.mockResolvedValue([{ severity: 'Severe' }]);
    mockPrisma.seatCapacity.findMany.mockResolvedValue([{ capacity: 40 }]);
    mockPrisma.seatReservation.count.mockResolvedValue(38);

    mockPrisma.reportSnapshot.create.mockImplementation(async ({ data }: any) => ({
      id: 'snap-rep-gov-01',
      ...data,
    }));

    const pack = await boardPackService.generateBoardPack(
      {
        quarterLabel: 'Q1 2026/27',
        governanceMeetingId: 'gov-meet-100',
        academicYearId: 'ay-2026',
      },
      'director-1',
    );

    expect(pack.snapshotId).toBe('snap-rep-gov-01');
    expect(pack.reportCode).toBe('REP-GOV-01');
    expect(pack.content.institution).toBe('MAFED Academy');
    expect(pack.content.meetingCode).toBe('BM-2026-Q1');
    expect(pack.content.disciplinarySummary.severeCount).toBe(1);
    expect(pack.content.capacitySummary.totalReservedSeats).toBe(38);
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'BOARD_PACK_GENERATED',
        entityId: 'snap-rep-gov-01',
      }),
      expect.anything(),
    );
  });
});
