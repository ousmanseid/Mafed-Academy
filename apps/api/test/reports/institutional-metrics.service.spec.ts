import { describe, it, expect, beforeEach, vi } from 'vitest';
import { InstitutionalMetricsService } from '../../src/reports/institutional-metrics.service.js';
import { Prisma } from '@prisma/client';

describe('InstitutionalMetricsService (MOD-12, TC-068)', () => {
  let service: InstitutionalMetricsService;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      academicYear: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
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
    };

    service = new InstitutionalMetricsService(mockPrisma);
  });

  it('aggregates executive cross-domain metrics accurately (TC-068)', async () => {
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
        section: { grade: { name: 'Grade 9' } },
      },
      {
        id: 'enr-2',
        status: 'Active',
        student: { person: { gender: 'Female' } },
        section: { grade: { name: 'Grade 9' } },
      },
      {
        id: 'enr-3',
        status: 'Withdrawn',
        student: { person: { gender: 'Female' } },
        section: { grade: { name: 'Grade 10' } },
      },
    ]);

    mockPrisma.employee.count.mockResolvedValue(45);
    mockPrisma.employmentContract.count.mockResolvedValue(42);
    mockPrisma.userRole.count.mockResolvedValue(28);

    // Counting and summing now happen in PostgreSQL (groupBy / aggregate) instead of in Node.
    mockPrisma.attendanceRecord.groupBy.mockResolvedValue([
      { status: 'Present', _count: { _all: 2 } },
      { status: 'Late', _count: { _all: 1 } },
      { status: 'Absent', _count: { _all: 1 } },
    ]);

    mockPrisma.invoice.aggregate.mockResolvedValue({
      _sum: { totalAmountEtb: new Prisma.Decimal(50000) },
    });

    mockPrisma.payment.aggregate.mockResolvedValue({
      _sum: { amount: new Prisma.Decimal(40000) },
    });

    const metrics = await service.getExecutiveOverview('ay-2026');

    // Students
    expect(metrics.students.totalEnrolled).toBe(3);
    expect(metrics.students.activeCount).toBe(2);
    expect(metrics.students.genderDistribution.male).toBe(1);
    expect(metrics.students.genderDistribution.female).toBe(2);
    expect(metrics.students.gradeDistribution).toHaveLength(2);

    // Staffing
    expect(metrics.staffing.totalEmployees).toBe(45);
    expect(metrics.staffing.activeContractsCount).toBe(42);
    expect(metrics.staffing.teachersCount).toBe(28);

    // Attendance: 3 present/late out of 4 = 75%
    expect(metrics.attendance.averageAttendanceRatePercent).toBe(75.0);
    expect(metrics.attendance.totalRecordsEvaluated).toBe(4);

    // Finance: 50,000 invoiced, 40,000 collected (80% collection rate)
    expect(metrics.finance.totalInvoicedEtb).toBe(50000);
    expect(metrics.finance.totalCollectedEtb).toBe(40000);
    expect(metrics.finance.totalOutstandingEtb).toBe(10000);
    expect(metrics.finance.collectionRatePercent).toBe(80.0);
  });

  it('reads the KPIs concurrently once the academic year is resolved', async () => {
    mockPrisma.academicYear.findUnique.mockResolvedValue({ id: 'ay-2026', code: '2026/27', name: 'AY' });
    const pending: Array<() => void> = [];
    const deferred = <T,>(value: T) => vi.fn(() => new Promise<T>((resolve) => pending.push(() => resolve(value))));
    mockPrisma.studentEnrollment.findMany = deferred([]);
    mockPrisma.employee.count = deferred(0);
    mockPrisma.employmentContract.count = deferred(0);
    mockPrisma.userRole.count = deferred(0);
    mockPrisma.attendanceRecord.groupBy = deferred([]);
    mockPrisma.invoice.aggregate = deferred({ _sum: { totalAmountEtb: null } });
    mockPrisma.payment.aggregate = deferred({ _sum: { amount: null } });

    const result = service.getExecutiveOverview('ay-2026');
    await new Promise((r) => setTimeout(r, 0));
    // All seven reads were issued before any of them completed.
    expect(pending).toHaveLength(7);
    pending.forEach((resolve) => resolve());
    const metrics = await result;
    expect(metrics.finance.totalInvoicedEtb).toBe(0);
    expect(metrics.attendance.totalRecordsEvaluated).toBe(0);
  });

  it('shares one computation between concurrent identical requests', async () => {
    mockPrisma.academicYear.findUnique.mockResolvedValue({ id: 'ay-2026', code: '2026/27', name: 'AY' });
    mockPrisma.studentEnrollment.findMany.mockResolvedValue([]);
    mockPrisma.employee.count.mockResolvedValue(1);
    mockPrisma.employmentContract.count.mockResolvedValue(1);
    mockPrisma.userRole.count.mockResolvedValue(1);
    mockPrisma.attendanceRecord.groupBy.mockResolvedValue([]);
    mockPrisma.invoice.aggregate.mockResolvedValue({ _sum: { totalAmountEtb: null } });
    mockPrisma.payment.aggregate.mockResolvedValue({ _sum: { amount: null } });

    const [a, b] = await Promise.all([
      service.getExecutiveOverview('ay-2026'),
      service.getExecutiveOverview('ay-2026'),
    ]);
    expect(a).toBe(b);
    expect(mockPrisma.employee.count).toHaveBeenCalledTimes(1);

    // Nothing is retained once the computation settles: a later request reads fresh data.
    await service.getExecutiveOverview('ay-2026');
    expect(mockPrisma.employee.count).toHaveBeenCalledTimes(2);
  });
});
