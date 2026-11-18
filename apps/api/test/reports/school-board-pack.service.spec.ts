import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SchoolBoardPackService } from '../../src/reports/school-board-pack.service.js';

describe('SchoolBoardPackService (MOD-12, ACT-15, TC-059, SC-07)', () => {
  let service: SchoolBoardPackService;
  let mockPrisma: any;
  let mockAudit: any;
  let mockMetricsService: any;

  beforeEach(() => {
    mockPrisma = {
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
      governanceMeeting: {
        findUnique: vi.fn(),
      },
      governanceDecision: {
        findMany: vi.fn(),
      },
      disciplinaryCase: {
        findMany: vi.fn(),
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

    mockMetricsService = {
      getExecutiveOverview: vi.fn().mockResolvedValue({
        students: { totalEnrolled: 500, activeCount: 490 },
        staffing: { totalEmployees: 60, teachersCount: 38 },
        attendance: { averageAttendanceRatePercent: 96.2 },
        finance: { totalInvoicedEtb: 1500000, totalCollectedEtb: 1420000 },
        academicYear: { id: 'ay-2026', code: '2026/27' },
      }),
    };

    service = new SchoolBoardPackService(mockPrisma, mockAudit, mockMetricsService);
  });

  it('assembles and persists official board pack snapshot with REP-GOV-01 code (TC-059, SC-07)', async () => {
    mockPrisma.governanceMeeting.findUnique.mockResolvedValue({
      id: 'gov-meet-1',
      meetingCode: 'BM-2026-Q1',
    });

    mockPrisma.governanceDecision.findMany.mockResolvedValue([
      {
        decisionNumber: 'DEC-2026-001',
        decisionType: 'PolicyApproval',
        summary: 'Approved revised fee version',
      },
    ]);

    mockPrisma.disciplinaryCase.findMany.mockResolvedValue([
      { severity: 'Severe' },
      { severity: 'Major' },
      { severity: 'Minor' },
    ]);

    mockPrisma.seatCapacity.findMany.mockResolvedValue([{ capacity: 50 }, { capacity: 50 }]);
    mockPrisma.seatReservation.count.mockResolvedValue(95);

    mockPrisma.reportSnapshot.create.mockImplementation(async ({ data }: any) => ({
      id: 'snap-1',
      ...data,
    }));

    const result = await service.generateBoardPack(
      {
        quarterLabel: 'Q1 2026/27',
        governanceMeetingId: 'gov-meet-1',
        academicYearId: 'ay-2026',
      },
      'director-1',
    );

    expect(result.snapshotId).toBe('snap-1');
    expect(result.reportCode).toBe('REP-GOV-01');
    expect(result.content.institution).toBe('MAFED Academy');
    expect(result.content.meetingCode).toBe('BM-2026-Q1');
    expect(result.content.governanceDecisionsCount).toBe(1);
    expect(result.content.disciplinarySummary.severeCount).toBe(1);
    expect(result.content.disciplinarySummary.majorCount).toBe(1);
    expect(result.content.capacitySummary.totalReservedSeats).toBe(95);

    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'BOARD_PACK_GENERATED',
        entityId: 'snap-1',
      }),
      expect.anything(),
    );
  });

  it('retrieves past board pack snapshot and parses stored JSON content', async () => {
    const mockContent = {
      institution: 'MAFED Academy',
      quarterLabel: 'Q1 2026/27',
      governanceDecisionsCount: 3,
    };

    mockPrisma.reportSnapshot.findUnique.mockResolvedValue({
      id: 'snap-1',
      reportCode: 'REP-GOV-01',
      generatedByUserId: 'director-1',
      generatedAt: new Date('2026-10-15T12:00:00Z'),
      fileStorageKey: JSON.stringify(mockContent),
    });

    const pack = await service.getBoardPackBySnapshotId('snap-1');
    expect(pack.snapshotId).toBe('snap-1');
    expect(pack.content?.institution).toBe('MAFED Academy');
    expect(pack.content?.governanceDecisionsCount).toBe(3);
  });
});
