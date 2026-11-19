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
        findMany: vi.fn(),
      },
      invoice: {
        findMany: vi.fn(),
      },
      payment: {
        findMany: vi.fn(),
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

    mockPrisma.attendanceRecord.findMany.mockResolvedValue([
      { status: 'Present' },
      { status: 'Present' },
      { status: 'Late' },
      { status: 'Absent' },
    ]);

    mockPrisma.invoice.findMany.mockResolvedValue([
      { totalAmountEtb: new Prisma.Decimal(20000) },
      { totalAmountEtb: new Prisma.Decimal(30000) },
    ]);

    mockPrisma.payment.findMany.mockResolvedValue([
      { amount: new Prisma.Decimal(25000) },
      { amount: new Prisma.Decimal(15000) },
    ]);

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
});
