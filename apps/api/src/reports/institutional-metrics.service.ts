import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';

export interface ExecutiveOverviewMetrics {
  students: {
    totalEnrolled: number;
    activeCount: number;
    genderDistribution: { male: number; female: number; unspecified: number };
    gradeDistribution: Array<{ gradeName: string; count: number }>;
  };
  staffing: {
    totalEmployees: number;
    activeContractsCount: number;
    teachersCount: number;
  };
  attendance: {
    averageAttendanceRatePercent: number;
    totalRecordsEvaluated: number;
  };
  finance: {
    totalInvoicedEtb: number;
    totalCollectedEtb: number;
    totalOutstandingEtb: number;
    collectionRatePercent: number;
  };
  academicYear: {
    id?: string;
    code?: string;
    name?: string;
  };
}

/**
 * Enterprise Institutional Metrics & KPI Aggregation Service (MOD-12, TC-068)
 * Source Authority: ARCHITECTURE.md, TC-068, Table 4.1
 *
 * Provides real-time cross-domain operational intelligence for school executive leadership:
 * - Demographics and grade-level enrollments
 * - Faculty headcount & teacher allocations
 * - Attendance rates across sections
 * - ETB revenue generation, collections & arrears
 */
@Injectable()
export class InstitutionalMetricsService {
  private readonly logger = new Logger(InstitutionalMetricsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Aggregate executive-level institutional KPIs (TC-068)
   */
  async getExecutiveOverview(academicYearId?: string): Promise<ExecutiveOverviewMetrics> {
    // 1. Resolve Academic Year
    let targetYear: any = null;
    if (academicYearId) {
      targetYear = await this.prisma.academicYear.findUnique({
        where: { id: academicYearId },
      });
    } else {
      targetYear = await this.prisma.academicYear.findFirst({
        where: { status: 'Active' },
        orderBy: { startDate: 'desc' },
      });
    }

    const yearId = targetYear?.id;

    // 2. Student Enrollments & Demographics
    const enrollments = await this.prisma.studentEnrollment.findMany({
      where: yearId ? { academicYearId: yearId } : undefined,
      include: {
        student: {
          include: { person: true },
        },
        section: {
          include: { grade: true },
        },
      },
    });

    let activeStudents = 0;
    let maleCount = 0;
    let femaleCount = 0;
    let unspecifiedGender = 0;
    const gradeMap = new Map<string, number>();

    for (const enr of enrollments) {
      if (enr.status === 'Active') {
        activeStudents++;
      }

      const gender = enr.student?.person?.gender?.toLowerCase();
      if (gender === 'male' || gender === 'm') {
        maleCount++;
      } else if (gender === 'female' || gender === 'f') {
        femaleCount++;
      } else {
        unspecifiedGender++;
      }

      const gradeName = enr.section?.grade?.name || 'Unassigned Grade';
      gradeMap.set(gradeName, (gradeMap.get(gradeName) || 0) + 1);
    }

    const gradeDistribution = Array.from(gradeMap.entries()).map(([gradeName, count]) => ({
      gradeName,
      count,
    }));

    // 3. Faculty & Staffing Headcount
    const totalEmployees = await this.prisma.employee.count({
      where: { status: 'Active' },
    });

    const activeContracts = await this.prisma.employmentContract.count({
      where: { status: 'Active' },
    });

    const teachersCount = await this.prisma.userRole.count({
      where: {
        role: { code: 'ACT-08' },
        userAccount: { status: 'Active' },
      },
    });

    // 4. Attendance Rate Aggregation (Last 30 Days)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const attendanceRecords = await this.prisma.attendanceRecord.findMany({
      where: {
        date: { gte: thirtyDaysAgo },
      },
      select: { status: true },
    });

    const totalAttendanceCount = attendanceRecords.length;
    const presentCount = attendanceRecords.filter(
      (r) => r.status === 'Present' || r.status === 'Late',
    ).length;

    const averageAttendanceRate =
      totalAttendanceCount > 0
        ? Math.round((presentCount / totalAttendanceCount) * 1000) / 10
        : 100.0;

    // 5. Finance & Revenue Velocity
    const invoices = await this.prisma.invoice.findMany({
      where: yearId ? { academicYearId: yearId } : undefined,
      select: { totalAmountEtb: true },
    });

    const totalInvoicedEtb = invoices.reduce(
      (sum, inv) => sum + Number(inv.totalAmountEtb),
      0,
    );

    const verifiedPayments = await this.prisma.payment.findMany({
      where: {
        status: { in: ['Verified', 'Allocated', 'Receipted'] },
      },
      select: { amount: true },
    });

    const totalCollectedEtb = verifiedPayments.reduce(
      (sum, p) => sum + Number(p.amount),
      0,
    );

    const totalOutstandingEtb = Math.max(0, totalInvoicedEtb - totalCollectedEtb);
    const collectionRatePercent =
      totalInvoicedEtb > 0
        ? Math.round((totalCollectedEtb / totalInvoicedEtb) * 1000) / 10
        : 0;

    return {
      students: {
        totalEnrolled: enrollments.length,
        activeCount: activeStudents,
        genderDistribution: {
          male: maleCount,
          female: femaleCount,
          unspecified: unspecifiedGender,
        },
        gradeDistribution,
      },
      staffing: {
        totalEmployees,
        activeContractsCount: activeContracts,
        teachersCount,
      },
      attendance: {
        averageAttendanceRatePercent: averageAttendanceRate,
        totalRecordsEvaluated: totalAttendanceCount,
      },
      finance: {
        totalInvoicedEtb: Math.round(totalInvoicedEtb * 100) / 100,
        totalCollectedEtb: Math.round(totalCollectedEtb * 100) / 100,
        totalOutstandingEtb: Math.round(totalOutstandingEtb * 100) / 100,
        collectionRatePercent,
      },
      academicYear: {
        id: targetYear?.id,
        code: targetYear?.code,
        name: targetYear?.name,
      },
    };
  }
}
