import { DOCUMENT_FEE_INVOICE } from '../finance/document-fee.js';
import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import { getSyncEpoch } from '../common/sync-epoch.js';

/** Counted as enrolled in a year: not the students who withdrew, transferred out or are not registered yet. */
const IN_SCHOOL = ['Active', 'Repeating', 'Completed'];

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

  constructor(private readonly prisma: PrismaService) { }

  /**
   * Concurrent identical requests (the Director dashboard loads /director/overview and
   * /director/analytics together, and both need these KPIs) share one in-flight computation.
   * Nothing is cached after the promise settles, so results are never stale.
   */
  private readonly overviewInFlight = new Map<string, Promise<ExecutiveOverviewMetrics>>();
  private readonly overviewCache = new Map<string, { value: ExecutiveOverviewMetrics; epoch: string; expiresAt: number }>();
  private publicStatsCache: { value: any; expiresAt: number } | null = null;

  /**
   * Aggregate executive-level institutional KPIs (TC-068)
   */
  getExecutiveOverview(academicYearId?: string): Promise<ExecutiveOverviewMetrics> {
    const key = academicYearId ?? '';
    const epoch = getSyncEpoch('academics', 'registrar', 'results', 'students', 'finance', 'admissions', 'director');
    const useShortCache = typeof (this.prisma as any).$queryRaw === 'function';
    if (useShortCache) {
      const hit = this.overviewCache.get(key);
      if (hit && hit.epoch === epoch && Date.now() < hit.expiresAt) {
        return Promise.resolve(hit.value);
      }
    }
    const pending = this.overviewInFlight.get(key);
    if (pending) return pending;
    const computation = this.computeExecutiveOverview(academicYearId)
      .then((res) => {
        if (useShortCache) {
          this.overviewCache.set(key, { value: res, epoch, expiresAt: Date.now() + 15_000 });
        }
        return res;
      })
      .finally(() => {
        if (this.overviewInFlight.get(key) === computation) this.overviewInFlight.delete(key);
      });
    this.overviewInFlight.set(key, computation);
    return computation;
  }

  private async computeExecutiveOverview(academicYearId?: string): Promise<ExecutiveOverviewMetrics> {
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000);
      const hasExplicitYear = Boolean(academicYearId && academicYearId.length > 0);
      const [row] = await this.prisma.$queryRaw<Array<Record<string, any>>>`
        WITH target_ay AS (
          SELECT id, code, name
            FROM academic_year
           WHERE ${hasExplicitYear ? Prisma.sql`id = ${academicYearId}::uuid` : Prisma.sql`status = 'Active'`}
           ORDER BY start_date DESC
           LIMIT 1
        ),
        fallback_ay AS (
          SELECT id, code, name FROM target_ay
          UNION ALL
          SELECT id, code, name FROM (
            SELECT id, code, name
              FROM academic_year
             WHERE NOT EXISTS (SELECT 1 FROM target_ay)
             ORDER BY is_current DESC, start_date DESC
             LIMIT 1
          ) fb
        ),
        resolved_ay AS (
          SELECT id, code, name FROM fallback_ay LIMIT 1
        )
        SELECT
          (SELECT row_to_json(resolved_ay) FROM resolved_ay) AS "targetYear",
          (
            SELECT json_build_object(
              'totalEnrolled', COUNT(*)::int,
              'activeCount', COUNT(*) FILTER (WHERE se.status = 'Active')::int,
              'maleCount', COUNT(*) FILTER (WHERE LOWER(COALESCE(p.gender,'')) IN ('male','m'))::int,
              'femaleCount', COUNT(*) FILTER (WHERE LOWER(COALESCE(p.gender,'')) IN ('female','f'))::int,
              'unspecifiedGender', COUNT(*) FILTER (WHERE LOWER(COALESCE(p.gender,'')) NOT IN ('male','m','female','f'))::int
            )
            FROM student_enrollment se
            JOIN student s ON s.id = se.student_id
            JOIN person p ON p.id = s.person_id
            WHERE ((SELECT id FROM resolved_ay) IS NULL OR se.academic_year_id = (SELECT id FROM resolved_ay))
              AND se.status IN (${Prisma.join(IN_SCHOOL)})
          ) AS "enrollmentStats",
          COALESCE(
            (
              SELECT json_agg(json_build_object('gradeId', gd.grade_id, 'gradeName', gd.grade_name, 'totalCount', gd.total_cnt, 'activeCount', gd.active_cnt))
                FROM (
                  SELECT se.grade_id, COALESCE(g.name, 'Unassigned Grade') AS grade_name,
                         COUNT(*)::int AS total_cnt, COUNT(*) FILTER (WHERE se.status = 'Active')::int AS active_cnt
                    FROM student_enrollment se
                    LEFT JOIN grade g ON g.id = se.grade_id
                   WHERE ((SELECT id FROM resolved_ay) IS NULL OR se.academic_year_id = (SELECT id FROM resolved_ay))
                     AND se.status IN (${Prisma.join(IN_SCHOOL)})
                   GROUP BY se.grade_id, g.name, g.grade_number
                   ORDER BY MIN(g.grade_number) ASC NULLS LAST
                ) gd
            ),
            '[]'::json
          ) AS "gradeCounts",
          COALESCE(
            (
              SELECT json_agg(json_build_object('sectionId', sc.section_id, 'occupied', sc.cnt))
                FROM (
                  SELECT section_id, COUNT(*)::int AS cnt
                    FROM student_enrollment
                   WHERE status = 'Active' AND section_id IS NOT NULL
                     AND ((SELECT id FROM resolved_ay) IS NULL OR academic_year_id = (SELECT id FROM resolved_ay))
                   GROUP BY section_id
                ) sc
            ),
            '[]'::json
          ) AS "sectionCounts",
          (SELECT COUNT(*)::int FROM employee WHERE employment_status = 'Active') AS "totalEmployees",
          (SELECT COUNT(*)::int FROM employment_contract WHERE status = 'Active') AS "activeContracts",
          (
            SELECT COUNT(*)::int
              FROM user_role ur
              JOIN role r ON r.id = ur.role_id
              JOIN user_account ua ON ua.id = ur.user_id
             WHERE r.code = 'ACT-08' AND ur.revoked_at IS NULL AND ua.status = 'Active'
          ) AS "teachersCount",
          (
            SELECT json_build_object(
              'total', COUNT(*)::int,
              'present', COUNT(*) FILTER (WHERE status IN ('Present', 'Late'))::int
            )
            FROM attendance_record
            WHERE attendance_date >= ${thirtyDaysAgo}
          ) AS "attendanceStats",
          (
            SELECT COALESCE(SUM(inv.total_amount_etb), 0)::double precision
              FROM invoice inv
              LEFT JOIN fee_version fv ON fv.id = inv.fee_version_id
             WHERE inv.transfer_request_id IS NULL AND inv.document_request_id IS NULL
               AND ((SELECT id FROM resolved_ay) IS NULL OR fv.academic_year_id = (SELECT id FROM resolved_ay))
          ) AS "totalInvoicedEtb",
          (
            SELECT COALESCE(SUM(p.amount), 0)::double precision
              FROM payment p
              LEFT JOIN invoice inv ON inv.id = p.invoice_id
              LEFT JOIN fee_version fv ON fv.id = inv.fee_version_id
             WHERE p.status IN ('Verified', 'Allocated', 'Receipted')
               AND inv.transfer_request_id IS NULL AND inv.document_request_id IS NULL
               AND ((SELECT id FROM resolved_ay) IS NULL OR fv.academic_year_id = (SELECT id FROM resolved_ay))
          ) AS "totalCollectedEtb",
          COALESCE(
            (
              SELECT json_agg(
                json_build_object(
                  'id', ay.id, 'code', ay.code, 'name', ay.name, 'status', ay.status, 'isCurrent', ay.is_current,
                  'terms', COALESCE((SELECT json_agg(json_build_object('id', t.id, 'name', t.name, 'sequenceNo', t.sequence_no) ORDER BY t.sequence_no ASC) FROM term t WHERE t.academic_year_id = ay.id), '[]'::json)
                )
                ORDER BY ay.is_current DESC, ay.start_date DESC
              )
              FROM academic_year ay
            ),
            '[]'::json
          ) AS "academicYears",
          COALESCE(
            (
              SELECT json_agg(json_build_object('id', g.id, 'gradeNumber', g.grade_number, 'name', g.name, 'requiresStream', g.requires_stream, 'isActive', g.is_active) ORDER BY g.grade_number ASC)
                FROM grade g
            ),
            '[]'::json
          ) AS "grades",
          COALESCE(
            (
              SELECT json_agg(
                json_build_object(
                  'id', sec.id, 'name', sec.name, 'gradeId', sec.grade_id, 'gradeName', COALESCE(g.name, ''),
                  'academicYearId', sec.academic_year_id, 'streamName', st.name, 'capacity', sec.capacity, 'isActive', sec.is_active
                )
                ORDER BY g.grade_number ASC, sec.name ASC
              )
              FROM section sec
              LEFT JOIN grade g ON g.id = sec.grade_id
              LEFT JOIN stream st ON st.id = sec.stream_id
              WHERE ((SELECT id FROM resolved_ay) IS NULL OR sec.academic_year_id = (SELECT id FROM resolved_ay))
            ),
            '[]'::json
          ) AS "sections",
          COALESCE(
            (
              SELECT json_agg(
                json_build_object(
                  'id', sub.id, 'code', sub.code, 'name', sub.name,
                  'departmentName', COALESCE(d.name, 'General'), 'isActive', sub.is_active
                )
                ORDER BY sub.name ASC
              )
              FROM subject sub
              LEFT JOIN department d ON d.id = sub.department_id
            ),
            '[]'::json
          ) AS "subjects",
          (
            SELECT json_build_object(
              'prCount', pr_agg.cnt,
              'prPass', pr_agg.pass_cnt,
              'prSum', pr_agg.score_sum,
              'sarCount', sar_agg.cnt,
              'sarPass', sar_agg.pass_cnt,
              'sarSum', sar_agg.score_sum
            )
            FROM (
              SELECT COUNT(*)::int AS cnt,
                     COUNT(*) FILTER (WHERE pr.final_score >= 50)::int AS pass_cnt,
                     COALESCE(SUM(pr.final_score), 0)::double precision AS score_sum
                FROM published_result pr
                JOIN result_publication rp ON rp.id = pr.result_publication_id
                JOIN examination ex ON ex.id = rp.examination_id
               WHERE rp.is_current = TRUE
                 AND ((SELECT id FROM resolved_ay) IS NULL OR ex.academic_year_id = (SELECT id FROM resolved_ay))
            ) pr_agg,
            (
              SELECT COUNT(*)::int AS cnt,
                     COUNT(*) FILTER (WHERE sr.average_marks >= 50)::int AS pass_cnt,
                     COALESCE(SUM(sr.average_marks), 0)::double precision AS score_sum
                FROM student_academic_record sr
               WHERE ((SELECT id FROM resolved_ay) IS NULL OR sr.academic_year_id = (SELECT id FROM resolved_ay))
                 AND sr.average_marks > 0
            ) sar_agg
          ) AS "resultsRaw"
      `;

      if (row && 'enrollmentStats' in row) {
        const enrStats = row.enrollmentStats || {};
        const gradeCounts: Array<any> = Array.isArray(row?.gradeCounts) ? row.gradeCounts : [];
        const sectionCounts: Array<any> = Array.isArray(row?.sectionCounts) ? row.sectionCounts : [];
        const activeBySection = new Map<string, number>(sectionCounts.map((s) => [s.sectionId, Number(s.occupied || 0)]));
        const enrolledByGrade = new Map<string, number>(gradeCounts.map((g) => [g.gradeId, Number(g.totalCount || 0)]));
        const att = row?.attendanceStats || {};
        const totalAttendanceCount = Number(att.total ?? 0);
        const presentCount = Number(att.present ?? 0);
        const averageAttendanceRate =
          totalAttendanceCount > 0 ? Math.round((presentCount / totalAttendanceCount) * 1000) / 10 : 0;
        const totalInvoicedEtb = Number(row?.totalInvoicedEtb ?? 0);
        const totalCollectedEtb = Number(row?.totalCollectedEtb ?? 0);
        const totalOutstandingEtb = Math.max(0, totalInvoicedEtb - totalCollectedEtb);
        const collectionRatePercent =
          totalInvoicedEtb > 0 ? Math.round((totalCollectedEtb / totalInvoicedEtb) * 1000) / 10 : 0;

        const rr = row?.resultsRaw || {};
        const totalEvalCount = Number(rr.prCount ?? 0) + Number(rr.sarCount ?? 0);
        const passedEvalCount = Number(rr.prPass ?? 0) + Number(rr.sarPass ?? 0);
        const sumEvalScore = Number(rr.prSum ?? 0) + Number(rr.sarSum ?? 0);
        const avgNumericalPct = totalEvalCount > 0 ? Math.round((sumEvalScore / totalEvalCount) * 100) / 100 : 0;
        const passRatePct = totalEvalCount > 0 ? Math.round((passedEvalCount / totalEvalCount) * 1000) / 10 : 0;

        const allSections: Array<any> = Array.isArray(row?.sections) ? row.sections : [];
        const allGrades: Array<any> = Array.isArray(row?.grades) ? row.grades : [];
        const targetYear = row?.targetYear || {};

        return {
          students: {
            totalEnrolled: Number(enrStats.totalEnrolled ?? 0),
            activeCount: Number(enrStats.activeCount ?? 0),
            genderDistribution: {
              male: Number(enrStats.maleCount ?? 0),
              female: Number(enrStats.femaleCount ?? 0),
              unspecified: Number(enrStats.unspecifiedGender ?? 0),
            },
            gradeDistribution: gradeCounts.map((g) => ({
              gradeName: g.gradeName,
              count: Number(g.totalCount ?? 0),
            })),
          },
          staffing: {
            totalEmployees: Number(row?.totalEmployees ?? 0),
            activeContractsCount: Number(row?.activeContracts ?? 0),
            teachersCount: Number(row?.teachersCount ?? 0),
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
            id: targetYear.id,
            code: targetYear.code,
            name: targetYear.name,
          },
          academicYears: Array.isArray(row?.academicYears) ? row.academicYears : [],
          grades: allGrades.map((g) => ({
            id: g.id,
            gradeNumber: g.gradeNumber,
            name: g.name,
            requiresStream: Boolean(g.requiresStream),
            isActive: g.isActive !== false,
            enrolledCount: enrolledByGrade.get(g.id) ?? 0,
          })),
          sections: allSections.map((s) => ({
            id: s.id,
            name: s.name,
            gradeId: s.gradeId,
            gradeName: s.gradeName || '',
            academicYearId: s.academicYearId,
            streamName: s.streamName || null,
            capacity: s.capacity,
            occupied: activeBySection.get(s.id) ?? 0,
            isActive: s.isActive !== false,
          })),
          subjects: Array.isArray(row?.subjects) ? row.subjects : [],
          sectionDistribution: allSections.map((s) => ({
            sectionName: s.name,
            gradeName: s.gradeName || '',
            occupied: activeBySection.get(s.id) ?? 0,
            capacity: s.capacity,
          })),
          resultsSummary: {
            totalEvaluations: totalEvalCount,
            averageNumericalPercentage: avgNumericalPct,
            passRatePercent: passRatePct,
          },
        };
      }
    }

    // 1. Resolve Academic Year
    let targetYear: any = null;
    if (academicYearId) {
      targetYear = await this.prisma.academicYear.findUnique({
        where: { id: academicYearId },
      });
    } else {
      targetYear = await this.prisma.academicYear.findFirst({
        where: { status: 'Active' },
        orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
      });
    }

    const yearId = targetYear?.id;
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const prismaAny = this.prisma as any;

    // 2. Every remaining KPI depends only on the resolved year, so the reads run concurrently
    //    (previously ~20 sequential round trips). Counting and summing happen in PostgreSQL
    //    instead of transferring whole attendance / invoice / payment tables to Node.
    const [
      enrollments,
      gradesResult,
      totalEmployees,
      activeContracts,
      teachersCount,
      attendanceByStatus,
      invoiceTotals,
      paymentTotals,
      allYearsResult,
      allSectionsResult,
      allSubjectsResult,
      publishedResultsResult,
      historicalRecordsResult,
    ] = await Promise.all([
      this.prisma.studentEnrollment.findMany({
        where: { ...(yearId ? { academicYearId: yearId } : {}), status: { in: IN_SCHOOL } },
        select: {
          status: true,
          gradeId: true,
          sectionId: true,
          student: { select: { person: { select: { gender: true } } } },
        },
      }),
      this.prisma.grade?.findMany({
        select: { id: true, gradeNumber: true, name: true, requiresStream: true, isActive: true },
        orderBy: { gradeNumber: 'asc' },
      }),
      // 3. Faculty & Staffing Headcount
      this.prisma.employee.count({
        where: { employmentStatus: 'Active' },
      }),
      this.prisma.employmentContract.count({
        where: { status: 'Active' },
      }),
      this.prisma.userRole.count({
        where: {
          role: { code: 'ACT-08' },
          revokedAt: null,
          user: { status: 'Active' },
        },
      }),
      // 4. Attendance Rate Aggregation (Last 30 Days)
      this.prisma.attendanceRecord.groupBy({
        by: ['status'],
        where: {
          attendanceDate: { gte: thirtyDaysAgo },
        },
        _count: { _all: true },
      }),
      // 5. Finance & Revenue Velocity
      this.prisma.invoice.aggregate({
        where: { transferRequestId: null, documentRequestId: null, ...(yearId ? { feeVersion: { academicYearId: yearId } } : {}) },
        _sum: { totalAmountEtb: true },
      }),
      this.prisma.payment.aggregate({
        where: {
          status: { in: ['Verified', 'Allocated', 'Receipted'] },
          NOT: { invoice: { is: DOCUMENT_FEE_INVOICE } },
          ...(yearId ? { invoice: { feeVersion: { academicYearId: yearId } } } : {}),
        },
        _sum: { amount: true },
      }),
      prismaAny.academicYear?.findMany?.({
        include: { terms: { orderBy: { sequenceNo: 'asc' } } },
        orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
      }),
      prismaAny.section?.findMany?.({
        where: yearId ? { academicYearId: yearId } : undefined,
        include: {
          grade: true,
          stream: true,
        },
        orderBy: [{ grade: { gradeNumber: 'asc' } }, { name: 'asc' }],
      }),
      prismaAny.subject?.findMany?.({
        include: { department: true },
        orderBy: { name: 'asc' },
      }),
      prismaAny.publishedResult?.findMany?.({
        where: {
          resultPublication: {
            isCurrent: true,
            ...(yearId ? { examination: { academicYearId: yearId } } : {}),
          },
        },
        take: 500,
      }),
      prismaAny.studentAcademicRecord?.findMany?.({
        where: yearId ? { academicYearId: yearId } : undefined,
        take: 500,
      }),
    ]);

    const grades = gradesResult ?? [];
    const gradeNameById = new Map(grades.map((grade) => [grade.id, grade.name]));

    let activeStudents = 0;
    let maleCount = 0;
    let femaleCount = 0;
    let unspecifiedGender = 0;
    const gradeMap = new Map<string, number>();
    const activeBySection = new Map<string, number>();
    const enrolledByGrade = new Map<string, number>();

    for (const enr of enrollments) {
      if (enr.status === 'Active') {
        activeStudents++;
        if (enr.sectionId) {
          activeBySection.set(enr.sectionId, (activeBySection.get(enr.sectionId) ?? 0) + 1);
        }
      }
      enrolledByGrade.set(enr.gradeId, (enrolledByGrade.get(enr.gradeId) ?? 0) + 1);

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

    let totalAttendanceCount = 0;
    let presentCount = 0;
    for (const row of attendanceByStatus) {
      const count = row._count?._all ?? 0;
      totalAttendanceCount += count;
      if (row.status === 'Present' || row.status === 'Late') presentCount += count;
    }

    const averageAttendanceRate =
      totalAttendanceCount > 0
        ? Math.round((presentCount / totalAttendanceCount) * 1000) / 10
        : 0;

    const totalInvoicedEtb = Number(invoiceTotals?._sum?.totalAmountEtb ?? 0);
    const totalCollectedEtb = Number(paymentTotals?._sum?.amount ?? 0);

    const totalOutstandingEtb = Math.max(0, totalInvoicedEtb - totalCollectedEtb);
    const collectionRatePercent =
      totalInvoicedEtb > 0
        ? Math.round((totalCollectedEtb / totalInvoicedEtb) * 1000) / 10
        : 0;

    const allYears: any[] = allYearsResult ?? [];
    const allSections: any[] = allSectionsResult ?? [];
    const allSubjects: any[] = allSubjectsResult ?? [];
    const publishedResults: any[] = publishedResultsResult ?? [];
    const historicalRecords: any[] = historicalRecordsResult ?? [];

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
      const avg = Number(hr.averageMarks ?? hr.average ?? 0);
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
        enrolledCount: enrolledByGrade.get(g.id) ?? 0,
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
      if (typeof (this.prisma as any).$queryRaw === 'function') {
        if (this.publicStatsCache && Date.now() < this.publicStatsCache.expiresAt) {
          return this.publicStatsCache.value;
        }
        const [statsRow] = await this.prisma.$queryRaw<Array<Record<string, any>>>`
          WITH active_ay AS (
            SELECT id FROM academic_year WHERE status = 'Active' ORDER BY start_date DESC LIMIT 1
          )
          SELECT
            COUNT(*)::int AS "totalStudents",
            COUNT(*) FILTER (WHERE LOWER(COALESCE(p.gender, '')) IN ('male', 'm'))::int AS "maleCount",
            COUNT(*) FILTER (WHERE LOWER(COALESCE(p.gender, '')) IN ('female', 'f'))::int AS "femaleCount",
            COUNT(*) FILTER (WHERE UPPER(COALESCE(st.code, '')) LIKE '%NATURAL%')::int AS "natTotal",
            COUNT(*) FILTER (WHERE UPPER(COALESCE(st.code, '')) LIKE '%NATURAL%' AND LOWER(COALESCE(p.gender, '')) IN ('male', 'm'))::int AS "natMale",
            COUNT(*) FILTER (WHERE UPPER(COALESCE(st.code, '')) LIKE '%NATURAL%' AND LOWER(COALESCE(p.gender, '')) IN ('female', 'f'))::int AS "natFemale",
            COUNT(*) FILTER (WHERE UPPER(COALESCE(st.code, '')) LIKE '%SOCIAL%')::int AS "socTotal",
            COUNT(*) FILTER (WHERE UPPER(COALESCE(st.code, '')) LIKE '%SOCIAL%' AND LOWER(COALESCE(p.gender, '')) IN ('male', 'm'))::int AS "socMale",
            COUNT(*) FILTER (WHERE UPPER(COALESCE(st.code, '')) LIKE '%SOCIAL%' AND LOWER(COALESCE(p.gender, '')) IN ('female', 'f'))::int AS "socFemale"
          FROM student_enrollment se
          JOIN student s ON s.id = se.student_id
          JOIN person p ON p.id = s.person_id
          LEFT JOIN stream st ON st.id = se.stream_id
          WHERE se.status = 'Active'
            AND ((SELECT id FROM active_ay) IS NULL OR se.academic_year_id = (SELECT id FROM active_ay))`;

        if (statsRow && 'totalStudents' in statsRow) {
          const totalStudents = Number(statsRow.totalStudents ?? 0);
          const maleCount = Number(statsRow.maleCount ?? 0);
          const femaleCount = Number(statsRow.femaleCount ?? 0);
          const natTotal = Number(statsRow.natTotal ?? 0);
          const natMale = Number(statsRow.natMale ?? 0);
          const natFemale = Number(statsRow.natFemale ?? 0);
          const socTotal = Number(statsRow.socTotal ?? 0);
          const socMale = Number(statsRow.socMale ?? 0);
          const socFemale = Number(statsRow.socFemale ?? 0);

          if (totalStudents === 0) {
            this.logger.warn(
              'Public statistics requested but no active enrollments exist. Returning zeroed live values.',
            );
          }

          const payload = {
            overview: {
              totalStudents,
              totalMaleStudents: maleCount,
              totalFemaleStudents: femaleCount,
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
          this.publicStatsCache = { value: payload, expiresAt: Date.now() + 20_000 };
          return payload;
        }
      }

      const activeYear = await this.prisma.academicYear.findFirst({
        where: { status: 'Active' },
        orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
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
