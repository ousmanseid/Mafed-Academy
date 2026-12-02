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
  academicYears?: Array<{
    id: string;
    code: string;
    name: string;
    status: string;
    isCurrent: boolean;
    terms: Array<{ id: string; name: string; sequenceNo: number }>;
  }>;
  grades?: Array<{
    id: string;
    gradeNumber: number;
    name: string;
    requiresStream: boolean;
    isActive: boolean;
    enrolledCount: number;
  }>;
  sections?: Array<{
    id: string;
    name: string;
    gradeId: string;
    gradeName: string;
    academicYearId: string;
    streamName?: string | null;
    capacity: number;
    occupied: number;
    isActive: boolean;
  }>;
  subjects?: Array<{
    id: string;
    code: string;
    name: string;
    departmentName: string;
    isActive: boolean;
  }>;
  resultsSummary?: {
    totalEvaluations: number;
    averageNumericalPercentage: number;
    passRatePercent: number;
  };
  sectionDistribution?: Array<{ sectionName: string; gradeName: string; occupied: number; capacity: number }>;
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
      },
    });

    const grades =
      (await this.prisma.grade?.findMany({
        select: { id: true, gradeNumber: true, name: true, requiresStream: true, isActive: true },
        orderBy: { gradeNumber: 'asc' },
      })) ?? [];
    const gradeNameById = new Map(grades.map((grade) => [grade.id, grade.name]));

    let activeStudents = 0;
    let maleCount = 0;
    let femaleCount = 0;
    let unspecifiedGender = 0;
    const gradeMap = new Map<string, number>();
    const activeBySection = new Map<string, number>();

    for (const enr of enrollments) {
      if (enr.status === 'Active') {
        activeStudents++;
        if (enr.sectionId) {
          activeBySection.set(enr.sectionId, (activeBySection.get(enr.sectionId) ?? 0) + 1);
        }
      }

      const gender = enr.student?.person?.gender?.toLowerCase();
      if (gender === 'male' || gender === 'm') {
        maleCount++;
      } else if (gender === 'female' || gender === 'f') {
        femaleCount++;
      } else {
        unspecifiedGender++;
      }

      const legacyEnrollment = enr as unknown as {
        section?: { grade?: { name?: string } | null } | null;
      };
      const gradeName =
        legacyEnrollment.section?.grade?.name ??
        gradeNameById.get(enr.gradeId) ??
        'Unassigned Grade';
      gradeMap.set(gradeName, (gradeMap.get(gradeName) || 0) + 1);
    }

    const gradeDistribution = Array.from(gradeMap.entries()).map(([gradeName, count]) => ({
      gradeName,
      count,
    }));

    // 3. Faculty & Staffing Headcount
    const totalEmployees = await this.prisma.employee.count({
      where: { employmentStatus: 'Active' },
    });

    const activeContracts = await this.prisma.employmentContract.count({
      where: { status: 'Active' },
    });

    const teachersCount = await this.prisma.userRole.count({
      where: {
        role: { code: 'ACT-08' },
        revokedAt: null,
        user: { status: 'Active' },
      },
    });

    // 4. Attendance Rate Aggregation (Last 30 Days)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const attendanceRecords = await this.prisma.attendanceRecord.findMany({
      where: {
        attendanceDate: { gte: thirtyDaysAgo },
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
        : 0;

    // 5. Finance & Revenue Velocity
    const invoices = await this.prisma.invoice.findMany({
      where: yearId ? { feeVersion: { academicYearId: yearId } } : undefined,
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

    const prismaAny = this.prisma as any;
    const allYears: any[] = (await prismaAny.academicYear?.findMany?.({
      include: { terms: { orderBy: { sequenceNo: 'asc' } } },
      orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
    })) ?? [];

    const allSections: any[] = (await prismaAny.section?.findMany?.({
      where: yearId ? { academicYearId: yearId } : undefined,
      include: {
        grade: true,
        stream: true,
      },
      orderBy: [{ grade: { gradeNumber: 'asc' } }, { name: 'asc' }],
    })) ?? [];

    const allSubjects: any[] = (await prismaAny.subject?.findMany?.({
      include: { department: true },
      orderBy: { name: 'asc' },
    })) ?? [];

    const publishedResults: any[] = (await prismaAny.publishedResult?.findMany?.({
      take: 500,
    })) ?? [];
    const historicalRecords: any[] = (await prismaAny.studentAcademicRecord?.findMany?.({
      where: yearId ? { academicYearId: yearId } : undefined,
      take: 500,
    })) ?? [];

    const evalScores: number[] = [];
    let passedCount = 0;
    for (const r of publishedResults) {
      const val = Number(r.finalScore ?? r.totalScore ?? 0);
      if (Number.isFinite(val)) {
        evalScores.push(val);
        if (val >= 50) passedCount++;
      }
    }
    for (const hr of historicalRecords) {
      const avg = Number(hr.average ?? 0);
      if (Number.isFinite(avg) && avg > 0) {
        evalScores.push(avg);
        if (avg >= 50) passedCount++;
      }
    }

    const avgNumericalPct =
      evalScores.length > 0
        ? Math.round((evalScores.reduce((s, n) => s + n, 0) / evalScores.length) * 100) / 100
        : 0;
    const passRatePct =
      evalScores.length > 0 ? Math.round((passedCount / evalScores.length) * 1000) / 10 : 0;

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
      academicYears: allYears.map((ay) => ({
        id: ay.id,
        code: ay.code,
        name: ay.name,
        status: ay.status,
        isCurrent: ay.isCurrent,
        terms: (ay.terms ?? []).map((t: any) => ({
          id: t.id,
          name: t.name,
          sequenceNo: t.sequenceNo,
        })),
      })),
      grades: grades.map((g: any) => ({
        id: g.id,
        gradeNumber: g.gradeNumber,
        name: g.name,
        requiresStream: Boolean(g.requiresStream),
        isActive: g.isActive !== false,
        enrolledCount: enrollments.filter((e) => e.gradeId === g.id).length,
      })),
      sections: allSections.map((s) => ({
        id: s.id,
        name: s.name,
        gradeId: s.gradeId,
        gradeName: s.grade?.name || '',
        academicYearId: s.academicYearId,
        streamName: s.stream?.name || null,
        capacity: s.capacity,
        occupied: activeBySection.get(s.id) ?? 0,
        isActive: s.isActive !== false,
      })),
      subjects: allSubjects.map((sub) => ({
        id: sub.id,
        code: sub.code,
        name: sub.name,
        departmentName: sub.department?.name || 'General',
        isActive: sub.isActive !== false,
      })),
      sectionDistribution: allSections.map((s) => ({
        sectionName: s.name,
        gradeName: s.grade?.name || '',
        occupied: activeBySection.get(s.id) ?? 0,
        capacity: s.capacity,
      })),
      resultsSummary: {
        totalEvaluations: evalScores.length,
        averageNumericalPercentage: avgNumericalPct,
        passRatePercent: passRatePct,
      },
    };
  }

  /**
   * Aggregate public landing page institutional statistics
   * Returns verified student totals, gender distribution, and academic stream metrics
   */
  async getPublicLandingStats() {
    try {
      const activeYear = await this.prisma.academicYear.findFirst({
        where: { status: 'Active' },
        orderBy: { startDate: 'desc' },
      });
      const yearId = activeYear?.id;

      const enrollments = await this.prisma.studentEnrollment.findMany({
        where: yearId ? { academicYearId: yearId, status: 'Active' } : { status: 'Active' },
        include: {
          student: {
            include: { person: true },
          },
        },
      });

      const streams =
        (await this.prisma.stream?.findMany({ select: { id: true, code: true } })) ?? [];
      const streamCodeById = new Map(streams.map((stream) => [stream.id, stream.code]));

      let totalStudents = enrollments.length;
      let maleCount = 0;
      let femaleCount = 0;
      let natTotal = 0, natMale = 0, natFemale = 0;
      let socTotal = 0, socMale = 0, socFemale = 0;

      for (const enr of enrollments) {
        const gender = enr.student?.person?.gender?.toLowerCase();
        const isMale = gender === 'male' || gender === 'm';
        const isFemale = gender === 'female' || gender === 'f';
        if (isMale) maleCount++;
        if (isFemale) femaleCount++;

        const legacyEnrollment = enr as unknown as { stream?: { code?: string } | null };
        const streamCode = (
          legacyEnrollment.stream?.code ??
          (enr.streamId ? streamCodeById.get(enr.streamId) : undefined) ??
          ''
        ).toUpperCase();
        if (streamCode.includes('NATURAL')) {
          natTotal++;
          if (isMale) natMale++;
          if (isFemale) natFemale++;
        } else if (streamCode.includes('SOCIAL')) {
          socTotal++;
          if (isMale) socMale++;
          if (isFemale) socFemale++;
        }
      }

      // ZERO-MOCK: public statistics are derived exclusively from live enrollment
      // records. When the registry is empty we return honest zeroed values, never
      // invented totals presented as "verified school data".
      if (totalStudents === 0) {
        this.logger.warn(
          'Public statistics requested but no active enrollments exist. Returning zeroed live values.',
        );
      }

      return {
        overview: {
          totalStudents,
          totalMaleStudents: maleCount,
          totalFemaleStudents: femaleCount,
          // Campus is not yet modelled as a first-class entity; do not invent one.
          totalCampuses: 0,
          isVerifiedSchoolData: totalStudents > 0,
          dataAvailable: totalStudents > 0,
          source: 'Live Database Registry',
        },
        streams: {
          naturalScience: {
            name: 'Natural Science (STEM)',
            total: natTotal,
            male: natMale,
            female: natFemale,
            keyFocus: [],
          },
          socialScience: {
            name: 'Social Science (Humanities)',
            total: socTotal,
            male: socMale,
            female: socFemale,
            keyFocus: [],
          },
        },
      };
    } catch (err) {
      this.logger.error(
        `Could not query database statistics: ${err}. Returning an unavailable state instead of fabricated data.`,
      );
      return {
        overview: {
          totalStudents: 0,
          totalMaleStudents: 0,
          totalFemaleStudents: 0,
          totalCampuses: 0,
          isVerifiedSchoolData: false,
          dataAvailable: false,
          source: 'Unavailable',
        },
        streams: {
          naturalScience: {
            name: 'Natural Science (STEM)',
            total: 0,
            male: 0,
            female: 0,
            keyFocus: [],
          },
          socialScience: {
            name: 'Social Science (Humanities)',
            total: 0,
            male: 0,
            female: 0,
            keyFocus: [],
          },
        },
      };
    }
  }
}
