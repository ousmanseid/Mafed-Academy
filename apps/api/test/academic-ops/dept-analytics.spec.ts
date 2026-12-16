import { describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { LeadershipOpsService } from '../../src/academic-ops/leadership-ops.service.js';

/** Department analytics: one batched marks read for the whole department (no per-subject N+1). */
describe('LeadershipOpsService.getDeptAnalytics', () => {
  const appointment: any = {
    id: 'apt-1',
    appointmentType: 'DepartmentHead',
    status: 'Active',
    departmentId: 'dept-sci',
    startDate: new Date('2026-01-01'),
    endDate: new Date('2099-01-01'),
  };

  it('computes per-subject averages and pass rates from a single marks query', async () => {
    const mark = (subjectId: string, raw: number, max: number) => ({
      rawScore: new Prisma.Decimal(raw),
      assessmentComponent: { subjectId, maxScore: new Prisma.Decimal(max) },
    });
    const prisma: any = {
      subject: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'phys', code: 'PHYS', name: 'Physics' },
          { id: 'chem', code: 'CHEM', name: 'Chemistry' },
          { id: 'bio', code: 'BIO', name: 'Biology' },
        ]),
      },
      studentMark: {
        findMany: vi.fn().mockResolvedValue([
          mark('phys', 30, 40), // 75%
          mark('phys', 10, 40), // 25%
          mark('chem', 45, 60), // 75%
          mark('chem', 6, 0), // max 0 -> 0%
        ]),
      },
    };
    const service = new LeadershipOpsService(prisma, {} as any, {} as any, {} as any, {} as any);

    const analytics = await service.getDeptAnalytics({ personId: 'p-1' } as any, appointment);

    expect(prisma.studentMark.findMany).toHaveBeenCalledTimes(1);
    // Only submitted marks count: a teacher's unsaved-to-the-Department drafts never leak into the statistics.
    expect(prisma.studentMark.findMany.mock.calls[0][0].where).toEqual({
      status: 'LockedInSubmission',
      assessmentComponent: { subjectId: { in: ['phys', 'chem', 'bio'] } },
    });
    expect(analytics).toEqual([
      { subjectId: 'phys', subjectCode: 'PHYS', subjectName: 'Physics', assessedCount: 2, averagePercent: 50, passRatePercent: 50 },
      { subjectId: 'chem', subjectCode: 'CHEM', subjectName: 'Chemistry', assessedCount: 2, averagePercent: 37.5, passRatePercent: 50 },
      { subjectId: 'bio', subjectCode: 'BIO', subjectName: 'Biology', assessedCount: 0, averagePercent: 0, passRatePercent: 0 },
    ]);
  });
});
