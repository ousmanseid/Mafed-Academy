import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ReportsController } from '../../src/reports/reports.controller.js';
import type { SmisSession } from '../../src/auth/session.service.js';

describe('ReportsController (MOD-12, UC-44, UC-45)', () => {
  let controller: ReportsController;
  let mockMetricsService: any;
  let mockBoardPackService: any;

  const mockSession: SmisSession = {
    sessionId: 'sess-rep-1',
    userId: '00000000-0000-0000-0000-000000000001',
    primaryActor: 'ACT-03',
    activeActors: ['ACT-03', 'ACT-15'],
    roles: ['SchoolDirector', 'SchoolBoard'],
    permissions: ['reports:view', 'governance:manage'],
    impersonatorUserId: null,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 3600000),
  };

  beforeEach(() => {
    mockMetricsService = {
      getExecutiveOverview: vi.fn().mockResolvedValue({
        students: { totalEnrolled: 620 },
        finance: { totalInvoicedEtb: 2000000 },
      }),
    };

    mockBoardPackService = {
      generateBoardPack: vi.fn().mockResolvedValue({
        snapshotId: 'snap-1',
        reportCode: 'REP-GOV-01',
      }),
      getBoardPackBySnapshotId: vi.fn().mockResolvedValue({
        snapshotId: 'snap-1',
        reportCode: 'REP-GOV-01',
      }),
      listBoardPackSnapshots: vi.fn().mockResolvedValue([{ snapshotId: 'snap-1' }]),
    };

    controller = new ReportsController(mockMetricsService, mockBoardPackService);
  });

  it('delegates executive overview retrieval (UC-44, TC-068)', async () => {
    const res = await controller.getExecutiveOverview('ay-2026');
    expect(res.students.totalEnrolled).toBe(620);
    expect(mockMetricsService.getExecutiveOverview).toHaveBeenCalledWith('ay-2026');
  });

  it('delegates board pack generation and retrieval (UC-45, TC-059)', async () => {
    const pack = await controller.generateBoardPack(
      { quarterLabel: 'Q1 2026/27' },
      mockSession,
    );
    expect(pack.snapshotId).toBe('snap-1');
    expect(mockBoardPackService.generateBoardPack).toHaveBeenCalled();

    const retrieved = await controller.getBoardPackBySnapshotId(
      '00000000-0000-0000-0000-000000000001',
    );
    expect(retrieved.snapshotId).toBe('snap-1');

    const list = await controller.listBoardPackSnapshots();
    expect(list).toHaveLength(1);
  });
});
