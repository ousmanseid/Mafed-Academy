import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { YearResultsService, type YearStudentRow } from './year-results.service.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RegisterQuery {
  academicYearId?: string;
  gradeId?: string;
  sectionId?: string;
  subjectId?: string;
  semester?: string; // '1' | '2'
  outcome?: string; // Pass | Fail | Pending
  publication?: string; // Published | NotPublished
  q?: string;
  sort?: string; // name | average
  page?: string;
  pageSize?: string;
}

/** What the reader may see: the whole school (no limits) or the grade and section of a Head of Grade. */
export interface RegisterScope {
  gradeIds?: string[] | null;
  sectionId?: string | null;
}

/**
 * The academic result register: one per grade and academic year (academic_result_register), with Semester 1,
 * Semester 2 and the annual result of every student side by side, the pass/fail decision, promotion and publication
 * status, and marks brought from a previous school marked as such. The numbers come from YearResultsService, the
 * calculation every other results screen uses.
 */
@Injectable()
export class ResultRegisterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly yearResults: YearResultsService,
  ) {}

  /** Every register the reader may open: newest academic year first, then the register opened last. */
  async list(scope: RegisterScope = {}) {
    const only = scope.gradeIds ? Prisma.sql`WHERE r.grade_id = ANY(${scope.gradeIds}::uuid[])` : Prisma.empty;
    const rows = await this.prisma.$queryRaw<
      Array<{
        id: string; academic_year_id: string; year_name: string; is_current: boolean; grade_id: string; grade_name: string;
        students: number; passed: number; failed: number; promoted: number; published: number; created_at: Date;
      }>
    >`
      SELECT r.id::text, r.academic_year_id::text, COALESCE(y.name, y.code) AS year_name, y.is_current,
             r.grade_id::text, g.name AS grade_name, r.created_at,
             COALESCE(e.students, 0)::int AS students, COALESCE(e.passed, 0)::int AS passed, COALESCE(e.failed, 0)::int AS failed,
             COALESCE(e.promoted, 0)::int AS promoted, COALESCE(p.published, 0)::int AS published
      FROM academic_result_register r
      JOIN academic_year y ON y.id = r.academic_year_id
      JOIN grade g ON g.id = r.grade_id
      LEFT JOIN (
        SELECT se.academic_year_id, se.grade_id, COUNT(*) AS students,
               COUNT(*) FILTER (WHERE d.decision_outcome = 'Pass') AS passed,
               COUNT(*) FILTER (WHERE d.decision_outcome = 'Fail') AS failed,
               COUNT(*) FILTER (WHERE d.progression_status IN ('Promoted', 'Graduated')) AS promoted
        FROM student_enrollment se
        LEFT JOIN annual_academic_decision d ON d.student_enrollment_id = se.id
        WHERE se.status IN ('Active', 'Repeating', 'Completed')
          ${scope.gradeIds ? Prisma.sql`AND se.grade_id = ANY(${scope.gradeIds}::uuid[])` : Prisma.empty}
          ${scope.sectionId ? Prisma.sql`AND se.section_id = ${scope.sectionId}::uuid` : Prisma.empty}
        GROUP BY se.academic_year_id, se.grade_id
      ) e ON e.academic_year_id = r.academic_year_id AND e.grade_id = r.grade_id
      LEFT JOIN (
        SELECT x.academic_year_id, x.grade_id, COUNT(*) AS published
        FROM result_publication rp JOIN examination x ON x.id = rp.examination_id
        WHERE rp.is_current
        GROUP BY x.academic_year_id, x.grade_id
      ) p ON p.academic_year_id = r.academic_year_id AND p.grade_id = r.grade_id
      ${only}
      ORDER BY y.start_date DESC, r.created_at DESC, g.grade_number ASC`;
    return rows.map((r) => ({
      id: r.id,
      academicYearId: r.academic_year_id,
      academicYearName: r.year_name,
      isCurrentYear: r.is_current,
      gradeId: r.grade_id,
      gradeName: r.grade_name,
      students: r.students,
      passed: r.passed,
      failed: r.failed,
      pending: r.students - r.passed - r.failed,
      promoted: r.promoted,
      hasPublishedResults: r.published > 0,
      openedAt: r.created_at.toISOString(),
    }));
  }

  async read(query: RegisterQuery, scope: RegisterScope = {}) {
    for (const k of ['academicYearId', 'gradeId', 'sectionId', 'subjectId'] as const) {
      if (query[k] && !UUID_RE.test(query[k]!)) throw Errors.validation(`${k} must be a UUID.`);
    }
    if (query.semester && !['1', '2'].includes(query.semester)) throw Errors.validation('semester must be 1 or 2.');
    if (query.outcome && !['Pass', 'Fail', 'Pending'].includes(query.outcome)) throw Errors.validation('outcome must be Pass, Fail or Pending.');
    if (query.publication && !['Published', 'NotPublished'].includes(query.publication)) {
      throw Errors.validation('publication must be Published or NotPublished.');
    }
    if (scope.gradeIds && query.gradeId && !scope.gradeIds.includes(query.gradeId)) {
      throw Errors.forbidden('This grade is not assigned to you.', 'GRADE_SCOPE_MISMATCH');
    }
    if (scope.sectionId && query.sectionId && query.sectionId !== scope.sectionId) {
      throw Errors.forbidden('This section is not assigned to you.', 'GRADE_SCOPE_MISMATCH');
    }

    // A register asked for by year and grade is calculated while the list is read; an unknown one is refused below.
    if (query.academicYearId && query.gradeId) this.yearResults.build(query.academicYearId, query.gradeId, true).catch(() => undefined);
    const registers = await this.list(scope);
    const chosen =
      query.academicYearId || query.gradeId
        ? registers.find((r) => (!query.academicYearId || r.academicYearId === query.academicYearId) && (!query.gradeId || r.gradeId === query.gradeId))
        : registers.find((r) => r.students > 0) ?? registers[0];
    if (!chosen) return { registers, register: null, subjects: [], sections: [], rows: [], total: 0, page: 1, pageSize: 0, summary: null };

    const sectionId = scope.sectionId || query.sectionId || null;
    const [table, decisions] = await Promise.all([
      this.yearResults.build(chosen.academicYearId, chosen.gradeId, true),
      this.prisma.annualAcademicDecision.findMany({
        where: { academicYearId: chosen.academicYearId, gradeId: chosen.gradeId },
        select: {
          studentEnrollmentId: true, decisionOutcome: true, status: true, progressionStatus: true, mathAnnualAverage: true,
          englishAnnualAverage: true, overallAnnualAverage: true, passingThresholdUsed: true, blockingReasonsJson: true, failedSubjectIdsJson: true,
        },
      }),
    ]);
    const sliced = this.yearResults.slice(table, { sectionId });
    const sections = scope.sectionId ? sliced.sections.filter((s) => s.id === scope.sectionId) : sliced.sections;
    const decisionOf = new Map(decisions.map((d) => [d.studentEnrollmentId, d]));

    const semesters = (r: YearStudentRow) => (query.semester === '1' ? [r.semester1] : query.semester === '2' ? [r.semester2] : [r.semester1, r.semester2]);
    const isPublished = (r: YearStudentRow) => semesters(r).every((s) => s.publicationStatus === 'Published' || s.publicationStatus === 'PreviousSchool');
    const outcomeOf = (r: YearStudentRow) => (decisionOf.get(r.enrollmentId)?.decisionOutcome ?? 'Pending') as 'Pass' | 'Fail' | 'Pending';
    const term = String(query.q ?? '').trim().toLowerCase();

    // Everything but the pass/fail choice, so the pass/fail counts stay useful while that filter is on.
    const inScope = sliced.students.filter(
      (r) =>
        (!term || r.studentName.toLowerCase().includes(term) || r.studentCode.toLowerCase().includes(term)) &&
        (!query.publication || isPublished(r) === (query.publication === 'Published')) &&
        (!query.subjectId || r.subjects.some((s) => s.subjectId === query.subjectId)),
    );
    const matching = inScope.filter((r) => !query.outcome || outcomeOf(r) === query.outcome);
    const averageOf = (r: YearStudentRow) => (query.semester === '1' ? r.semester1.average : query.semester === '2' ? r.semester2.average : r.yearly.average);
    matching.sort((a, b) =>
      query.sort === 'average'
        ? (averageOf(b) ?? -1) - (averageOf(a) ?? -1) || a.studentName.localeCompare(b.studentName)
        : a.studentName.localeCompare(b.studentName),
    );

    const pageSize = Math.min(Math.max(Number.parseInt(query.pageSize ?? '', 10) || 25, 5), 200);
    const pages = Math.max(1, Math.ceil(matching.length / pageSize));
    const page = Math.min(Math.max(Number.parseInt(query.page ?? '', 10) || 1, 1), pages);
    const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
    const rows = matching.slice((page - 1) * pageSize, page * pageSize).map((r) => {
      const d = decisionOf.get(r.enrollmentId);
      const previousSchools = new Set(r.subjects.flatMap((s) => [s.s1.source?.schoolName, s.s2.source?.schoolName]).filter((x): x is string => Boolean(x)));
      return {
        ...r,
        subjects: query.subjectId ? r.subjects.filter((s) => s.subjectId === query.subjectId) : r.subjects,
        previousSchool: r.semester1.includesPreviousSchool || r.semester2.includesPreviousSchool ? { names: [...previousSchools] } : null,
        outcome: outcomeOf(r),
        promotionStatus: d?.progressionStatus ?? 'None',
        englishAverage: num(d?.englishAnnualAverage),
        mathematicsAverage: num(d?.mathAnnualAverage),
        passMark: num(d?.passingThresholdUsed) ?? 50,
        waitingFor: Array.isArray(d?.blockingReasonsJson) ? d.blockingReasonsJson : [],
      };
    });

    const count = (o: string) => inScope.filter((r) => outcomeOf(r) === o).length;
    return {
      registers,
      register: chosen,
      subjects: query.subjectId ? table.subjects.filter((s) => s.subjectId === query.subjectId) : table.subjects,
      allSubjects: table.subjects,
      sections,
      rows,
      total: matching.length,
      page,
      pageSize,
      summary: { students: inScope.length, passed: count('Pass'), failed: count('Fail'), pending: count('Pending'), published: inScope.filter(isPublished).length },
      generatedAt: table.generatedAt,
    };
  }
}
