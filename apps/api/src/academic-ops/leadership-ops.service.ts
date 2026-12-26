import { emitStudentNewsTx } from '../events/student-news-event.js';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { Prisma, type Appointment } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import { liveTimetableIdsForCurrentYears } from '../academics/grade-timetable.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import type { SmisSession } from '../auth/session.service.js';
import { MarkVerificationService } from '../examinations/mark-verification.service.js';
import { DisciplinaryCaseService, type DisciplinarySeverity, type DisciplinaryStatus } from '../governance/disciplinary-case.service.js';
import { AttendanceAbsenceThresholdService } from '../attendance/attendance-absence-threshold.service.js';
import { TeacherSubjectAssignmentService } from '../staff/teacher-subject-assignment.service.js';
import { parseStringList } from '../staff/recruitment-helpers.js';
import { semesterForTerm, syncCourseRegistrationsForScope } from '../academics/course-enrollment.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { normalizeCurriculumSemester } from '../academics/curriculum.service.js';
import { competitionRanks, round2 } from '../examinations/academic-calculation.js';
import { StudentAcademicResultsService } from '../portals/student-academic-results.service.js';

import { ConsolidatedResultsService } from '../examinations/consolidated-results.service.js';
import { YearResultsService } from '../examinations/year-results.service.js';
import { ResultRegisterService, type RegisterQuery } from '../examinations/result-register.service.js';
import { eager } from './eager.js';

/** Mark sheets of one section approved at the same time; small so one request never fills the connection pool. */
const FORWARD_CONCURRENCY = 4;

@Injectable()
export class LeadershipOpsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly markVerification: MarkVerificationService,
    private readonly disciplinary: DisciplinaryCaseService,
    private readonly absenceThreshold: AttendanceAbsenceThresholdService,
    @Optional() private readonly teacherAssignment?: TeacherSubjectAssignmentService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly consolidated?: ConsolidatedResultsService,
    @Optional() private readonly academicResults?: StudentAcademicResultsService,
    @Optional() private readonly yearResults?: YearResultsService,
    @Optional() private readonly registers?: ResultRegisterService,
  ) {}

  /**
   * The student's latest calculated semester average in the enrollment's year (Semester 2, else Semester 1),
   * from the central results calculation. Null while no semester is complete and published.
   */
  private async calculatedSemesterAverage(studentId: string, academicYearId: string): Promise<number | null> {
    if (!this.academicResults) return null;
    const views = await Promise.all(
      ['2', '1'].map((semester) =>
        this.academicResults!.getSemesterResults(studentId, { academicYearId, semester }).catch(() => null),
      ),
    );
    for (const view of views) {
      const avg = view?.summary?.semesterAverage;
      if (avg !== null && avg !== undefined) return Number(avg);
    }
    return null;
  }

  private async resolveActiveAppointment(
    personId: string,
    appointmentType: 'DepartmentHead' | 'HeadOfGrade',
    preloaded?: Appointment,
  ): Promise<Appointment> {
    const now = new Date();
    if (
      preloaded &&
      preloaded.appointmentType === appointmentType &&
      preloaded.status === 'Active' &&
      new Date(preloaded.startDate) <= now &&
      new Date(preloaded.endDate) >= now
    ) {
      return preloaded;
    }

    const active = await this.prisma.appointment.findFirst({
      where: {
        employee: { personId },
        appointmentType,
        status: 'Active',
        startDate: { lte: now },
        endDate: { gte: now },
      },
    });
    if (!active) {
      throw Errors.forbidden(
        `Action requires an active temporal appointment as '${appointmentType}' (IC-11).`,
        'APPOINTMENT_EXPIRED_OR_INACTIVE',
      );
    }
    return active;
  }

  /**
   * Resolves all active DepartmentHead appointments held by this employee (one per department).
   * Preserves strict department boundaries while letting one authorized head manage multiple departments
   * when explicitly appointed by the School Director.
   */
  private async resolveDepartmentHeadScope(
    personId: string,
    preloaded?: Appointment,
  ): Promise<{
    appointments: Appointment[];
    primaryAppointment: Appointment;
    departmentIds: string[];
    appointmentFor: (departmentId: string | null | undefined) => Appointment | null;
  }> {
    const now = new Date();
    const queried =
      typeof (this.prisma as any).appointment?.findMany === 'function'
        ? await this.prisma.appointment.findMany({
            where: {
              employee: { personId },
              appointmentType: 'DepartmentHead',
              status: 'Active',
              startDate: { lte: now },
              endDate: { gte: now },
            },
            orderBy: { startDate: 'asc' },
            take: 50,
          })
        : [];

    const appointments: Appointment[] = [...queried];
    if (
      preloaded &&
      preloaded.appointmentType === 'DepartmentHead' &&
      preloaded.status === 'Active' &&
      new Date(preloaded.startDate) <= now &&
      new Date(preloaded.endDate) >= now &&
      !appointments.some((a) => a.id === preloaded.id)
    ) {
      appointments.unshift(preloaded);
    }

    if (appointments.length === 0) {
      const single = await this.resolveActiveAppointment(personId, 'DepartmentHead', preloaded);
      appointments.push(single);
    }

    const withDept = appointments.filter((a) => Boolean(a.departmentId));
    const departmentIds = [...new Set(withDept.map((a) => a.departmentId!))];
    const primaryAppointment = withDept[0] || appointments[0]!;

    return {
      appointments,
      primaryAppointment,
      departmentIds,
      appointmentFor: (departmentId: string | null | undefined) =>
        departmentId ? appointments.find((a) => a.departmentId === departmentId) || null : null,
    };
  }

  /**
   * Confirms the Department Head scope from the database and, at the same time, runs `load` for the departments
   * the session already names. The early result is used only when the confirmed departments are exactly the same;
   * otherwise it is discarded and `load` runs again for the confirmed ones.
   */
  private async withDepartmentHeadScope<T>(
    session: SmisSession,
    preloaded: Appointment | undefined,
    load: (departmentIds: string[]) => Promise<T>,
  ): Promise<{ scope: Awaited<ReturnType<LeadershipOpsService['resolveDepartmentHeadScope']>>; data: () => Promise<T> }> {
    const now = Date.now();
    const known = [
      ...new Set(
        [...(session.appointments ?? []), ...(preloaded ? [preloaded] : [])]
          .filter(
            (a) =>
              a.appointmentType === 'DepartmentHead' &&
              a.status === 'Active' &&
              a.departmentId &&
              new Date(a.startDate).getTime() <= now &&
              new Date(a.endDate).getTime() >= now,
          )
          .map((a) => a.departmentId!),
      ),
    ];
    const early = known.length > 0 ? eager(() => load(known)) : null;
    const scope = await this.resolveDepartmentHeadScope(session.personId, preloaded);
    const same = known.length === scope.departmentIds.length && known.every((id) => scope.departmentIds.includes(id));
    return { scope, data: () => (early && same ? early : load(scope.departmentIds)) };
  }

  // =========================================================================
  // INTEGRATED DEPARTMENT HEAD OPERATIONS (ACT-09 · Scoped by departmentId)
  // =========================================================================

  async getDeptHeadOverview(session: SmisSession, activeAppointment?: Appointment) {
    const { scope, data } = await this.withDepartmentHeadScope(session, activeAppointment, (departmentIds) =>
      Promise.all([
        typeof (this.prisma as any).department?.findMany === 'function'
          ? this.prisma.department.findMany({ where: { id: { in: departmentIds } }, orderBy: { name: 'asc' } })
          : null,
        this.prisma.subject.findMany({
          where: { departmentId: { in: departmentIds } },
          orderBy: { name: 'asc' },
        }),
        this.prisma.academicYear.findFirst({
          where: { isCurrent: true },
          orderBy: { startDate: 'desc' },
        }),
        this.loadDeptOverviewFacts(departmentIds),
      ]),
    );
    const appointment = scope.primaryAppointment;
    if (scope.departmentIds.length === 0) {
      throw Errors.validation('Department Head appointment is missing a target department.');
    }

    const [foundDepartments, subjects, activeYear, facts] = await data();
    const single = foundDepartments ? null : await this.prisma.department.findUnique({ where: { id: appointment.departmentId! } });
    const departments = foundDepartments ?? (single ? [single] : []);
    const department = departments[0] || null;
    const deptLabel =
      departments.length > 1
        ? `${departments[0]!.name} (+${departments.length - 1} more)`
        : department?.name || 'Academic Department';

    const { assignments, employeeIds, sections: allSections, pendingModeration, reviewedModeration, marks } = facts;
    const currRows = activeYear && subjects.length > 0 ? facts.curriculum : null;

    const currentSections = activeYear
      ? allSections.filter((s) => s.academicYearId === activeYear.id)
      : allSections;
    const yearAssignments = activeYear
      ? assignments.filter((a) => a.academicYearId === activeYear.id)
      : assignments;
    const assignedEmployeeIds = new Set(yearAssignments.map((a) => a.employeeId));
    const unassignedFacultyCount = employeeIds.filter((id) => !assignedEmployeeIds.has(id)).length;
    const coveredPairs = new Set(yearAssignments.map((a) => `${a.sectionId}::${a.subjectId}`));

    let totalExpectedPairs = currentSections.length * subjects.filter((s) => s.isActive !== false).length;
    if (currRows) {
      const expectedSet = new Set<string>();
      for (const sec of currentSections) {
        for (const c of currRows) {
          if (c.gradeId !== sec.gradeId) continue;
          if (c.sectionId && c.sectionId !== sec.id) continue;
          if (c.streamId !== null && c.streamId !== (sec as any).streamId) continue;
          expectedSet.add(`${sec.id}::${c.subjectId}`);
        }
      }
      totalExpectedPairs = expectedSet.size;
    }
    const subjectCoveragePercent =
      totalExpectedPairs > 0 ? Math.min(100, Math.round((coveredPairs.size / totalExpectedPairs) * 100)) : 100;

    const markCount = marks.reduce((n, m) => n + m.count, 0);
    const avgPercent = markCount > 0 ? Math.round((marks.reduce((n, m) => n + m.sumPercent, 0) / markCount) * 10) / 10 : 0;

    return {
      appointment: {
        id: appointment.id,
        departmentId: appointment.departmentId,
        departmentName: deptLabel,
        departmentCode: department?.code || '',
        startDate: appointment.startDate.toISOString().split('T')[0],
        endDate: appointment.endDate.toISOString().split('T')[0],
      },
      metrics: {
        facultyCount: new Set([...assignments.map((a) => a.employeeId), ...employeeIds]).size,
        subjectsCount: subjects.length,
        pendingModerationCount: pendingModeration,
        approvedModerationCount: reviewedModeration,
        pendingLessonReviewsCount: facts.submittedLessonPlans,
        totalLessonPlansCount: facts.lessonPlans,
        averageScorePercent: avgPercent,
        unassignedFacultyCount,
        subjectCoveragePercent,
        uncoveredSlotsCount: Math.max(0, totalExpectedPairs - coveredPairs.size),
      },
    };
  }

  /** Everything the department overview counts, for all subjects of the departments, in one round trip. */
  private async loadDeptOverviewFacts(departmentIds: string[]) {
    type Facts = {
      assignments: Array<{ employeeId: string; academicYearId: string; sectionId: string; subjectId: string }>;
      employeeIds: string[];
      sections: Array<{ id: string; academicYearId: string; gradeId: string; streamId: string | null }>;
      curriculum: Array<{ gradeId: string; streamId: string | null; sectionId: string | null; subjectId: string }>;
      marks: Array<{ count: number; sumPercent: number }>;
      pendingModeration: number;
      reviewedModeration: number;
      lessonPlans: number;
      submittedLessonPlans: number;
    };
    const [row] = await this.prisma.$queryRaw<Facts[]>`
      WITH subj AS (SELECT id, is_active FROM subject WHERE department_id = ANY(${departmentIds}::uuid[])),
      plans AS (
        SELECT lp.status FROM lesson_plan lp JOIN teacher_assignment ta ON ta.id = lp.teacher_assignment_id
         WHERE ta.subject_id IN (SELECT id FROM subj) ORDER BY lp.id LIMIT 500)
      SELECT
        COALESCE((SELECT json_agg(x) FROM (
          SELECT ta.employee_id AS "employeeId", ta.academic_year_id AS "academicYearId", ta.section_id AS "sectionId", ta.subject_id AS "subjectId"
            FROM teacher_assignment ta WHERE ta.is_active AND ta.subject_id IN (SELECT id FROM subj) ORDER BY ta.id LIMIT 1000) x), '[]'::json) AS assignments,
        COALESCE((SELECT json_agg(x.id) FROM (
          SELECT id FROM employee WHERE department_id = ANY(${departmentIds}::uuid[]) AND employment_status = 'Active' ORDER BY id LIMIT 300) x), '[]'::json) AS "employeeIds",
        COALESCE((SELECT json_agg(x) FROM (
          SELECT sec.id, sec.academic_year_id AS "academicYearId", sec.grade_id AS "gradeId", sec.stream_id AS "streamId"
            FROM section sec JOIN academic_year ay ON ay.id = sec.academic_year_id
           WHERE ay.is_current AND sec.is_active ORDER BY sec.id LIMIT 500) x), '[]'::json) AS sections,
        COALESCE((SELECT json_agg(x) FROM (
          SELECT c.grade_id AS "gradeId", c.stream_id AS "streamId", c.section_id AS "sectionId", c.subject_id AS "subjectId"
            FROM curriculum c
           WHERE c.academic_year_id = (SELECT id FROM academic_year WHERE is_current ORDER BY start_date DESC LIMIT 1)
             AND c.is_active AND c.subject_id IN (SELECT id FROM subj WHERE is_active) ORDER BY c.id LIMIT 1500) x), '[]'::json) AS curriculum,
        -- Submitted marks only: a teacher's unsubmitted draft is not part of department statistics.
        COALESCE((SELECT json_agg(x) FROM (
          SELECT COUNT(*)::int AS "count",
                 COALESCE(SUM(CASE WHEN ac.max_score > 0 THEN (sm.raw_score / ac.max_score) * 100 ELSE 0 END), 0)::float8 AS "sumPercent"
            FROM student_mark sm JOIN assessment_component ac ON ac.id = sm.assessment_component_id
           WHERE ac.subject_id IN (SELECT id FROM subj) AND sm.status = 'LockedInSubmission'
           GROUP BY ac.subject_id) x), '[]'::json) AS marks,
        (SELECT COUNT(*)::int FROM mark_submission ms WHERE ms.subject_id IN (SELECT id FROM subj)
            AND ms.status IN ('Submitted', 'ReturnedToDeptHead')) AS "pendingModeration",
        (SELECT COUNT(*)::int FROM mark_submission ms WHERE ms.subject_id IN (SELECT id FROM subj)
            AND ms.status IN ('SubjectApproved', 'GradeApproved', 'Published')) AS "reviewedModeration",
        (SELECT COUNT(*)::int FROM plans) AS "lessonPlans",
        (SELECT COUNT(*)::int FROM plans WHERE status = 'Submitted') AS "submittedLessonPlans"`;
    return row!;
  }

  /**
   * Per-subject mark statistics (count, sum of percentages of each component's maximum, marks at or
   * above 50 %), computed in the database. Loading every mark of the department (tens of thousands
   * of rows) made the Department Head overview and analytics the slowest dashboard calls.
   */
  private async markStatsBySubject(
    subjectIds: string[],
  ): Promise<Map<string, { count: number; sumPercent: number; passCount: number }>> {
    const stats = new Map<string, { count: number; sumPercent: number; passCount: number }>();
    if (subjectIds.length === 0) return stats;
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const rows = await this.prisma.$queryRaw<
        Array<{ subjectId: string; count: unknown; sumPercent: unknown; passCount: unknown }>
      >`
        SELECT x.subject_id AS "subjectId",
               COUNT(*)::int AS "count",
               COALESCE(SUM(x.pct), 0)::float8 AS "sumPercent",
               COUNT(*) FILTER (WHERE x.pct >= 50)::int AS "passCount"
        FROM (
          SELECT ac.subject_id,
                 CASE WHEN ac.max_score > 0 THEN (sm.raw_score / ac.max_score) * 100 ELSE 0 END AS pct
          FROM student_mark sm
          JOIN assessment_component ac ON ac.id = sm.assessment_component_id
          WHERE ac.subject_id = ANY(${subjectIds}::uuid[])
            -- Submitted marks only: a teacher's unsubmitted draft is not part of department statistics.
            AND sm.status = 'LockedInSubmission'
        ) x
        GROUP BY x.subject_id
      `;
      for (const r of rows) {
        stats.set(String(r.subjectId), {
          count: Number(r.count) || 0,
          sumPercent: Number(r.sumPercent) || 0,
          passCount: Number(r.passCount) || 0,
        });
      }
      return stats;
    }
    const marks = await this.prisma.studentMark.findMany({
      where: { status: 'LockedInSubmission', assessmentComponent: { subjectId: { in: subjectIds } } },
      select: { rawScore: true, assessmentComponent: { select: { subjectId: true, maxScore: true } } },
    });
    for (const m of marks) {
      const max = Number(m.assessmentComponent.maxScore);
      const pct = max > 0 ? (Number(m.rawScore) / max) * 100 : 0;
      const cur = stats.get(m.assessmentComponent.subjectId) ?? { count: 0, sumPercent: 0, passCount: 0 };
      cur.count += 1;
      cur.sumPercent += pct;
      if (pct >= 50) cur.passCount += 1;
      stats.set(m.assessmentComponent.subjectId, cur);
    }
    return stats;
  }

  async listDeptModerationSubmissions(session: SmisSession, activeAppointment?: Appointment) {
    const { scope, data } = await this.withDepartmentHeadScope(session, activeAppointment, (departmentIds) =>
      this.loadDeptModerationRows(departmentIds),
    );
    if (scope.departmentIds.length === 0) return [];
    const rows = await data();

    const versionGroups = new Map<string, number>();
    const versionById = new Map<string, number>();
    for (const s of [...rows].reverse()) {
      const k = `${s.examinationId}::${s.sectionId}::${s.subjectId}`;
      const v = (versionGroups.get(k) || 0) + 1;
      versionGroups.set(k, v);
      versionById.set(s.id, v);
    }

    return rows.map((s) => {
      const lineScores = s.lines.map((l) => Number(l.totalWeightedScore));
      const averageScore =
        lineScores.length > 0
          ? Math.round((lineScores.reduce((a, b) => a + b, 0) / lineScores.length) * 10) / 10
          : 0;
      return {
        id: s.id,
        versionNo: versionById.get(s.id) || 1,
        examinationId: s.examinationId,
        examinationName: s.examinationName,
        subjectId: s.subjectId,
        subjectName: s.subjectName || s.subjectId,
        sectionId: s.sectionId,
        sectionName: s.sectionName ?? s.sectionId,
        submittedByUserId: s.submittedByUserId,
        submittedByName: s.submittedByName || 'Faculty Member',
        isSelfSubmission: s.submittedByUserId === session.userId,
        status: s.status,
        submittedAt: new Date(s.submittedAt ?? s.createdAt).toISOString(),
        studentCount: s.lines.length,
        averageScore,
        components: s.components,
        lines: s.lines,
        approvals: s.approvals.map((a) => ({ ...a, createdAt: new Date(a.createdAt).toISOString() })),
      };
    });
  }

  /**
   * The mark sheets of the departments' subjects with their lines, components and approvals in one round trip.
   * Of each line's breakdown only what the review page shows is read: name, raw score and maximum.
   */
  private loadDeptModerationRows(departmentIds: string[]) {
    return this.prisma.$queryRaw<
      Array<{
        id: string; examinationId: string; sectionId: string; subjectId: string; submittedByUserId: string; status: string;
        submittedAt: Date | null; createdAt: Date; examinationName: string; subjectName: string; sectionName: string | null;
        submittedByName: string | null;
        components: Array<{ id: string; name: string; maxScore: number; weightPercent: number }>;
        lines: Array<{
          id: string; studentCode: string; studentName: string; totalWeightedScore: number;
          componentBreakdown: Record<string, { name: string | null; rawScore: number | null; maxScore: number | null }> | null;
        }>;
        approvals: Array<{
          id: string; approvalStage: string; decision: string; comments: string | null; approverName: string; createdAt: string;
        }>;
      }>
    >`
      SELECT
        ms.id, ms.examination_id AS "examinationId", ms.section_id AS "sectionId",
        ms.subject_id AS "subjectId", ms.submitted_by_user_id AS "submittedByUserId",
        ms.status, ms.submitted_at AS "submittedAt", ms.created_at AS "createdAt",
        ex.name AS "examinationName", sub.name AS "subjectName", g.name || '-' || sec.name AS "sectionName",
        COALESCE(NULLIF(TRIM(CONCAT(sp.first_name, ' ', sp.last_name)), ''), su.username, 'Faculty Member') AS "submittedByName",
        COALESCE(
          (
            SELECT json_agg(json_build_object('id', ac.id, 'name', ac.name, 'maxScore', ac.max_score::float8, 'weightPercent', ac.weight_percent::float8) ORDER BY ac.name)
              FROM assessment_component ac WHERE ac.examination_id = ms.examination_id AND ac.subject_id = ms.subject_id
          ),
          '[]'::json
        ) AS components,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', msl.id,
                'studentCode', COALESCE(st.student_code, msl.student_enrollment_id::text),
                'studentName', COALESCE(NULLIF(TRIM(CONCAT(stp.first_name, ' ', stp.last_name)), ''), 'Student'),
                'totalWeightedScore', msl.total_weighted_score::double precision,
                'componentBreakdown', CASE WHEN jsonb_typeof(msl.component_breakdown_json) = 'object' THEN (
                  SELECT json_object_agg(b.key, json_build_object('name', b.value -> 'name', 'rawScore', b.value -> 'rawScore', 'maxScore', b.value -> 'maxScore'))
                    FROM jsonb_each(msl.component_breakdown_json) b) END
              )
            )
            FROM mark_submission_line msl
            LEFT JOIN student_enrollment se ON se.id = msl.student_enrollment_id
            LEFT JOIN student st ON st.id = se.student_id
            LEFT JOIN person stp ON stp.id = st.person_id
            WHERE msl.mark_submission_id = ms.id
          ),
          '[]'::json
        ) AS lines,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', ma.id,
                'approvalStage', ma.approval_stage,
                'decision', ma.decision,
                'comments', ma.comments,
                'approverName', COALESCE(NULLIF(TRIM(CONCAT(ap.first_name, ' ', ap.last_name)), ''), au.username, 'Reviewer'),
                'createdAt', ma.created_at
              )
              ORDER BY ma.created_at DESC
            )
            FROM mark_approval ma
            LEFT JOIN user_account au ON au.id = ma.approver_user_id
            LEFT JOIN person ap ON ap.id = au.person_id
            WHERE ma.mark_submission_id = ms.id
          ),
          '[]'::json
        ) AS approvals
      FROM mark_submission ms
      JOIN subject sub ON sub.id = ms.subject_id AND sub.department_id = ANY(${departmentIds}::uuid[])
      JOIN examination ex ON ex.id = ms.examination_id
      LEFT JOIN section sec ON sec.id = ms.section_id
      LEFT JOIN grade g ON g.id = sec.grade_id
      LEFT JOIN user_account su ON su.id = ms.submitted_by_user_id
      LEFT JOIN person sp ON sp.id = su.person_id
      -- The current version of each mark sheet only (older returned versions are history of the newer one),
      -- for examinations of academic years that are not closed.
      WHERE NOT EXISTS (
          SELECT 1 FROM mark_submission n
          WHERE n.examination_id = ms.examination_id AND n.section_id = ms.section_id
            AND n.subject_id = ms.subject_id AND n.created_at > ms.created_at
        )
        AND EXISTS (SELECT 1 FROM academic_year ay WHERE ay.id = ex.academic_year_id AND ay.status <> 'Closed')
      ORDER BY ms.created_at DESC`;
  }

  async reviewDeptModeration(
    dto: { markSubmissionId: string; decision: 'Approved' | 'Returned'; comments?: string },
    session: SmisSession,
    activeAppointment?: Appointment,
  ) {
    const submission$ = eager(() =>
      this.prisma.markSubmission.findUnique({
        where: { id: dto.markSubmissionId },
      }),
    );
    const scope = await this.resolveDepartmentHeadScope(session.personId, activeAppointment);
    const submission = await submission$;
    if (!submission) {
      throw Errors.notFound(`Mark submission ${dto.markSubmissionId} not found.`);
    }

    const subject = await this.prisma.subject.findUnique({ where: { id: submission.subjectId } });
    const matchingAppointment = scope.appointmentFor(subject?.departmentId);
    if (!subject || !matchingAppointment) {
      throw Errors.forbidden(
        'Department Head may only moderate submissions within their appointed department.',
        'DEPARTMENT_SCOPE_MISMATCH',
      );
    }

    return await this.markVerification.reviewDepartmentSubjectMarks(
      {
        markSubmissionId: dto.markSubmissionId,
        decision: dto.decision,
        comments: dto.comments,
        appointmentId: matchingAppointment.id,
      },
      session.userId,
      { submission, appointmentId: matchingAppointment.id },
    );
  }

  async listDeptLessonPlans(session: SmisSession, activeAppointment?: Appointment) {
    const { scope, data } = await this.withDepartmentHeadScope(session, activeAppointment, (departmentIds) =>
      this.prisma.subject.findMany({ where: { departmentId: { in: departmentIds } } }),
    );
    if (scope.departmentIds.length === 0) return [];

    const subjects = await data();
    const subjectIds = subjects.map((s) => s.id);
    if (subjectIds.length === 0) return [];
    // Section labels come from the short school-wide list, read together with the plans.
    const sections$ = eager(() => this.prisma.section.findMany({ select: { id: true, name: true, grade: { select: { name: true } } } }));
    const subjectMap = new Map(subjects.map((s) => [s.id, s]));

    const plans = await this.prisma.lessonPlan.findMany({
      where: { teacherAssignment: { subjectId: { in: subjectIds } } },
      include: {
        teacherAssignment: {
          include: { employee: { include: { person: true } } },
        },
      },
      orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
      take: 200,
    });
    const sections = plans.length > 0 ? await sections$ : [];

    const sectionMap = new Map(sections.map((s) => [s.id, `${s.grade.name}-${s.name}`]));

    return plans.map((lp) => {
      const emp = lp.teacherAssignment.employee;
      const subject = subjectMap.get(lp.teacherAssignment.subjectId);
      return {
        id: lp.id,
        title: lp.title,
        weekNumber: lp.weekNumber,
        objectives: lp.objectives,
        materialsSummary: lp.materialsSummary || '',
        status: lp.status,
        teacherName: [emp.person.firstName, emp.person.lastName].filter(Boolean).join(' '),
        teacherEmployeeCode: emp.employeeCode,
        isSelfPlan: emp.personId === session.personId,
        subjectName: subject?.name || '',
        sectionName: sectionMap.get(lp.teacherAssignment.sectionId) || '',
        reviewComment: lp.reviewComment || null,
        reviewedAt: lp.reviewedAt?.toISOString() || null,
        updatedAt: lp.updatedAt.toISOString(),
      };
    });
  }

  async reviewDeptLessonPlan(
    dto: { lessonPlanId: string; decision: 'Approved' | 'RevisionRequested'; reviewComment?: string },
    session: SmisSession,
    activeAppointment?: Appointment,
  ) {
    const plan$ = eager(() =>
      this.prisma.lessonPlan.findUnique({
        where: { id: dto.lessonPlanId },
        include: { teacherAssignment: { include: { employee: true } } },
      }),
    );
    const scope = await this.resolveDepartmentHeadScope(session.personId, activeAppointment);
    if (!['Approved', 'RevisionRequested'].includes(dto.decision)) {
      throw Errors.validation("Decision must be 'Approved' or 'RevisionRequested'.");
    }
    if (dto.decision === 'RevisionRequested' && !dto.reviewComment?.trim()) {
      throw Errors.validation('Review feedback is required when requesting revisions.');
    }

    const plan = await plan$;
    if (!plan) {
      throw Errors.notFound(`Lesson plan ${dto.lessonPlanId} not found.`);
    }

    const subject = await this.prisma.subject.findUnique({
      where: { id: plan.teacherAssignment.subjectId },
    });
    if (!subject || !scope.appointmentFor(subject.departmentId)) {
      throw Errors.forbidden('Lesson plan does not belong to your appointed department.');
    }

    if (plan.teacherAssignment.employee.personId === session.personId) {
      throw Errors.forbidden('Separation of duties (IC-05): You cannot approve your own lesson plan.');
    }

    const updated = await this.prisma.lessonPlan.update({
      where: { id: dto.lessonPlanId },
      data: {
        status: dto.decision,
        reviewedByUserId: session.userId,
        reviewComment: dto.reviewComment?.trim() || null,
        reviewedAt: new Date(),
      },
    });

    await this.audit.log({
      entityType: 'LessonPlan',
      entityId: updated.id,
      eventCategory: 'ACADEMIC',
      action: `DEPT_HEAD_LESSON_PLAN_${dto.decision.toUpperCase()}`,
      actorUserId: session.userId,
      actorCode: ActorCode.ACT_09,
      beforeState: { status: plan.status },
      afterState: { status: dto.decision, reviewComment: updated.reviewComment },
    });

    return updated;
  }

  private composeDeptFaculty(params: {
    subjects: Array<{ id: string; code?: string; name: string; departmentId?: string | null }>;
    sections: Array<{
      id: string;
      name: string;
      gradeId?: string;
      streamId?: string | null;
      grade: { id?: string; name: string; gradeNumber?: number; requiresStream?: boolean };
      stream?: { id?: string; name: string } | null;
    }>;
    assignments: Array<{
      id: string;
      employeeId: string;
      academicYearId: string;
      sectionId: string;
      subjectId: string;
      assignmentRole: string;
      isActive?: boolean;
      employee: {
        employeeCode: string;
        departmentId?: string | null;
        teachingMajor?: string | null;
        qualifiedSubjectIdsJson?: unknown;
        person: { firstName: string; lastName: string; primaryEmail: string | null };
      };
    }>;
    deptEmployees: Array<{
      id: string;
      employeeCode: string;
      departmentId?: string | null;
      teachingMajor?: string | null;
      qualifiedSubjectIdsJson?: unknown;
      person: {
        firstName: string;
        lastName: string;
        primaryEmail: string | null;
        userAccount?: { status?: string | null } | null;
      };
    }>;
    departments?: Array<{ id: string; code?: string; name: string }>;
    academicYears?: Array<{ id: string; name?: string | null; code?: string | null }>;
    maxWorkload: number;
  }) {
    const {
      subjects,
      sections,
      assignments,
      deptEmployees,
      departments = [],
      academicYears = [],
      maxWorkload,
    } = params;
    const deptMap = new Map(departments.map((d) => [d.id, d.name]));
    const yearMap = new Map(academicYears.map((y) => [y.id, y.name || y.code || String(y.id)]));
    const subjectById = new Map(subjects.map((s) => [s.id, s]));
    const sectionById = new Map(sections.map((s) => [s.id, s]));
    const subjectMap = new Map(subjects.map((s) => [s.id, s.name]));
    const sectionMap = new Map(
      sections.map((s) => {
        const gradeNumber = Number(s.grade?.gradeNumber ?? 0);
        const requiresStream = Boolean(s.grade?.requiresStream ?? gradeNumber >= 11);
        const streamLabel = requiresStream && s.stream?.name ? ` (${s.stream.name})` : '';
        return [s.id, `${s.grade.name}-${s.name}${streamLabel}`];
      }),
    );

    type FacultyAssignmentRow = {
      id: string;
      academicYearId: string;
      academicYearName: string;
      gradeId: string | null;
      gradeName: string;
      gradeNumber: number | null;
      requiresStream: boolean;
      streamId: string | null;
      streamName: string | null;
      sectionId: string;
      sectionName: string;
      sectionLabel: string;
      subjectId: string;
      subjectCode: string;
      subjectName: string;
      departmentId: string | null;
      departmentName: string | null;
      assignmentRole: string;
      isActive: boolean;
    };

    const byEmployee = new Map<
      string,
      {
        employeeId: string;
        employeeCode: string;
        fullName: string;
        email: string;
        departmentId: string | null;
        departmentName: string | null;
        teachingMajor: string | null;
        qualifiedSubjectIds: string[];
        qualifiedSubjectNames: string[];
        subjects: Set<string>;
        sections: Set<string>;
        assignments: FacultyAssignmentRow[];
        accountStatus: string | null;
      }
    >();

    for (const emp of deptEmployees) {
      const qualIds = parseStringList((emp as any).qualifiedSubjectIdsJson);
      const empDeptId = (emp as any).departmentId || null;
      byEmployee.set(emp.id, {
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        fullName: [emp.person.firstName, emp.person.lastName].filter(Boolean).join(' '),
        email: emp.person.primaryEmail || '',
        departmentId: empDeptId,
        departmentName: empDeptId ? deptMap.get(empDeptId) || null : null,
        teachingMajor: (emp as any).teachingMajor || null,
        qualifiedSubjectIds: qualIds,
        qualifiedSubjectNames: qualIds.map((id) => subjectMap.get(id) || id),
        subjects: new Set<string>(),
        sections: new Set<string>(),
        assignments: [] as FacultyAssignmentRow[],
        accountStatus: (emp.person as any).userAccount?.status ?? null,
      });
    }

    for (const a of assignments) {
      if (a.isActive === false) continue;
      const qualIds = parseStringList((a.employee as any).qualifiedSubjectIdsJson);
      const empDeptId = (a.employee as any).departmentId || null;
      const existing =
        byEmployee.get(a.employeeId) || {
          employeeId: a.employeeId,
          employeeCode: a.employee.employeeCode,
          fullName: [a.employee.person.firstName, a.employee.person.lastName]
            .filter(Boolean)
            .join(' '),
          email: a.employee.person.primaryEmail || '',
          departmentId: empDeptId,
          departmentName: empDeptId ? deptMap.get(empDeptId) || null : null,
          teachingMajor: (a.employee as any).teachingMajor || null,
          qualifiedSubjectIds: qualIds,
          qualifiedSubjectNames: qualIds.map((id) => subjectMap.get(id) || id),
          subjects: new Set<string>(),
          sections: new Set<string>(),
          assignments: [] as FacultyAssignmentRow[],
          accountStatus: null,
        };

      const subj = subjectById.get(a.subjectId);
      const sec = sectionById.get(a.sectionId);
      const gradeNumber = sec?.grade?.gradeNumber ?? null;
      const requiresStream = Boolean(sec?.grade?.requiresStream ?? (gradeNumber !== null && gradeNumber >= 11));
      const subjectName = subj?.name || a.subjectId;
      const sectionLabel = sectionMap.get(a.sectionId) || a.sectionId;
      const subDeptId = subj?.departmentId ?? null;
      existing.subjects.add(subjectName);
      existing.sections.add(sectionLabel);
      existing.assignments.push({
        id: a.id,
        academicYearId: a.academicYearId,
        academicYearName: yearMap.get(a.academicYearId) || a.academicYearId,
        gradeId: sec?.gradeId || sec?.grade?.id || null,
        gradeName: sec?.grade?.name || '',
        gradeNumber,
        requiresStream,
        // Grades 9 and 10 must never carry or expose stream values.
        streamId: requiresStream ? sec?.streamId ?? null : null,
        streamName: requiresStream ? sec?.stream?.name ?? null : null,
        sectionId: a.sectionId,
        sectionName: sec?.name || a.sectionId,
        sectionLabel,
        subjectId: a.subjectId,
        subjectCode: subj?.code || '',
        subjectName,
        departmentId: subDeptId,
        departmentName: subDeptId ? deptMap.get(subDeptId) || null : null,
        assignmentRole: a.assignmentRole,
        isActive: true,
      });
      byEmployee.set(a.employeeId, existing);
    }

    return [...byEmployee.values()].map((item) => ({
      employeeId: item.employeeId,
      employeeCode: item.employeeCode,
      fullName: item.fullName,
      email: item.email,
      departmentId: item.departmentId,
      departmentName: item.departmentName,
      teachingMajor: item.teachingMajor,
      qualifiedSubjectIds: item.qualifiedSubjectIds,
      qualifiedSubjectNames: item.qualifiedSubjectNames,
      subjects: [...item.subjects],
      sections: [...item.sections],
      assignments: item.assignments,
      activeAssignmentCount: item.assignments.length,
      assignmentStatus: item.assignments.length > 0 ? 'ASSIGNED' : 'AWAITING_ASSIGNMENT',
      accountStatus: item.accountStatus,
      maxWorkload,
    }));
  }

  private async resolveTeacherPersonIds(): Promise<Set<string>> {
    if (typeof (this.prisma as any).userRole?.findMany !== 'function') {
      return new Set<string>();
    }
    const rows = await this.prisma.userRole.findMany({
      where: {
        revokedAt: null,
        role: { code: ActorCode.ACT_08 },
      },
      select: { user: { select: { personId: true } } },
      take: 500,
    });
    return new Set(
      rows
        .map((r: any) => r.user?.personId)
        .filter((id: any): id is string => typeof id === 'string' && id.length > 0),
    );
  }

  private filterFacultyEmployees<
    T extends {
      id: string;
      personId?: string;
      departmentId?: string | null;
      teachingMajor?: string | null;
      qualifiedSubjectIdsJson?: unknown;
    },
  >(employees: T[], teacherPersonIds: Set<string>, assignedEmployeeIds: Set<string>, departmentId?: string | null): T[] {
    return employees.filter((emp) => {
      if (departmentId && emp.departmentId !== departmentId) return false;
      const qualIds = parseStringList((emp as any).qualifiedSubjectIdsJson);
      return (
        Boolean(emp.departmentId) ||
        Boolean((emp as any).teachingMajor) ||
        qualIds.length > 0 ||
        (emp.personId ? teacherPersonIds.has(emp.personId) : false) ||
        assignedEmployeeIds.has(emp.id)
      );
    });
  }

  private parseMaxWorkload(cfg: { valueJson?: unknown } | null): number {
    const configuredMax = Number((cfg?.valueJson as any)?.max ?? cfg?.valueJson);
    return !Number.isNaN(configuredMax) && configuredMax > 0 ? configuredMax : 24;
  }

  async listDeptFaculty(session: SmisSession, activeAppointment?: Appointment) {
    const appointment = await this.resolveActiveAppointment(
      session.personId,
      'DepartmentHead',
      activeAppointment,
    );
    if (!appointment.departmentId) return [];

    const [departments, subjects, assignments, activeEmployees, sections, academicYears, cfg, teacherPersonIds] =
      await Promise.all([
        typeof (this.prisma as any).department?.findMany === 'function'
          ? this.prisma.department.findMany({ orderBy: { name: 'asc' }, take: 100 })
          : Promise.resolve([]),
        this.prisma.subject.findMany({
          where: { isActive: true },
          orderBy: { name: 'asc' },
          take: 300,
        }),
        this.prisma.teacherAssignment.findMany({
          where: { isActive: true },
          include: {
            employee: { include: { person: true } },
          },
          take: 800,
        }),
        this.prisma.employee.findMany({
          where: { employmentStatus: 'Active' },
          include: { person: { include: { userAccount: { select: { status: true } } } } },
          orderBy: { employeeCode: 'asc' },
          take: 400,
        }),
        this.prisma.section.findMany({ include: { grade: true, stream: true }, take: 500 }),
        this.prisma.academicYear.findMany({ orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }], take: 50 }),
        this.prisma.systemConfig.findUnique({
          where: { key: 'hr.max_assignments_per_teacher' },
          select: { valueJson: true },
        }),
        this.resolveTeacherPersonIds(),
      ]);

    const assignedEmployeeIds = new Set((assignments as any[]).map((a) => a.employeeId));
    const deptEmployees = this.filterFacultyEmployees(
      activeEmployees as any[],
      teacherPersonIds,
      assignedEmployeeIds,
    );

    return this.composeDeptFaculty({
      subjects,
      sections,
      assignments: assignments as any,
      deptEmployees: deptEmployees as any,
      departments: departments as any,
      academicYears: academicYears as any,
      maxWorkload: this.parseMaxWorkload(cfg),
    });
  }

  /** School-wide reference lists of the teaching-assignment page (all read at once). */
  private loadAssignmentReference() {
    return Promise.all([
      typeof (this.prisma as any).department?.findMany === 'function'
        ? this.prisma.department.findMany({ orderBy: { name: 'asc' }, take: 100 })
        : Promise.resolve([]),
      this.prisma.subject.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        take: 300,
      }),
      this.prisma.academicYear.findMany({
        orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
        take: 50,
      }),
      typeof (this.prisma as any).grade?.findMany === 'function'
        ? this.prisma.grade.findMany({
            where: { isActive: true },
            orderBy: { gradeNumber: 'asc' },
            take: 30,
          })
        : Promise.resolve([]),
      this.prisma.employee.findMany({
        where: { employmentStatus: 'Active' },
        include: { person: { include: { userAccount: { select: { status: true } } } } },
        orderBy: { employeeCode: 'asc' },
        take: 400,
      }),
      this.prisma.systemConfig.findUnique({
        where: { key: 'hr.max_assignments_per_teacher' },
        select: { valueJson: true },
      }),
      typeof (this.prisma as any).stream?.findMany === 'function'
        ? this.prisma.stream.findMany({ orderBy: { code: 'asc' }, take: 20 })
        : Promise.resolve([]),
      this.resolveTeacherPersonIds(),
    ]);
  }

  async getDeptAssignmentOptions(
    session: SmisSession,
    activeAppointment?: Appointment,
    requestedAcademicYearId?: string,
    requestedDepartmentId?: string,
  ) {
    // None of these reads depends on the appointment, so they run while it is confirmed.
    const reference$ = eager(() => this.loadAssignmentReference());
    const scope = await this.resolveDepartmentHeadScope(session.personId, activeAppointment);
    const appointment = scope.primaryAppointment;
    if (!appointment.departmentId || scope.departmentIds.length === 0) {
      throw Errors.conflict('Department Head appointment has no department assigned.');
    }

    const filterDeptId =
      requestedDepartmentId && requestedDepartmentId.trim() && requestedDepartmentId !== 'ALL'
        ? requestedDepartmentId.trim()
        : null;

    const [
      departments,
      allSubjects,
      academicYears,
      allGrades,
      allEmployees,
      cfg,
      streams,
      teacherPersonIds,
    ] = await reference$;
    const primaryDept =
      (departments as any[]).find((d) => d.id === appointment.departmentId) ??
      (await this.prisma.department.findUnique({ where: { id: appointment.departmentId } }));

    const deptList =
      (departments as any[]).length > 0
        ? (departments as any[])
        : [
            {
              id: appointment.departmentId,
              code: primaryDept?.code || '',
              name: primaryDept?.name || 'Academic Department',
            },
          ];
    const deptMap = new Map(deptList.map((d) => [d.id, d.name]));

    const activeYear =
      (requestedAcademicYearId && academicYears.find((y) => y.id === requestedAcademicYearId)) ||
      academicYears.find((y) => y.isCurrent) ||
      academicYears[0];
    const targetYearId = activeYear?.id;

    const scopedSubjects = filterDeptId
      ? allSubjects.filter((s) => s.departmentId === filterDeptId)
      : allSubjects;
    const scopedSubjectIds = scopedSubjects.map((s) => s.id);
    const allSubjectIds = allSubjects.map((s) => s.id);

    const [sections, assignments, curriculumRows, sectionEnrollmentCounts] = await Promise.all([
      this.prisma.section.findMany({
        where: {
          isActive: true,
          ...(targetYearId ? { academicYearId: targetYearId } : {}),
        },
        include: { grade: true, stream: true },
        orderBy: [{ name: 'asc' }],
        take: 500,
      }),
      allSubjectIds.length > 0
        ? this.prisma.teacherAssignment.findMany({
            where: {
              ...(targetYearId ? { academicYearId: targetYearId } : {}),
              subjectId: { in: filterDeptId ? scopedSubjectIds : allSubjectIds },
            },
            include: { employee: { include: { person: true } } },
            orderBy: { createdAt: 'desc' },
            take: 1000,
          })
        : Promise.resolve([]),
      scopedSubjectIds.length > 0 && typeof (this.prisma as any).curriculum?.findMany === 'function'
        ? this.prisma.curriculum.findMany({
            where: {
              ...(targetYearId ? { academicYearId: targetYearId } : {}),
              subjectId: { in: scopedSubjectIds },
              isActive: true,
            },
            include: { grade: true, stream: true, subject: true },
            orderBy: [{ displayOrder: 'asc' }],
            take: 1500,
          })
        : Promise.resolve([]),
      typeof (this.prisma as any).studentEnrollment?.groupBy === 'function'
        ? this.prisma.studentEnrollment.groupBy({
            by: ['sectionId'],
            where: {
              ...(targetYearId ? { academicYearId: targetYearId } : {}),
              status: { in: ['Active', 'Repeating'] },
              sectionId: { not: null },
            },
            _count: { _all: true },
          })
        : Promise.resolve([]),
    ]);

    const enrolledCountMap = new Map(
      (sectionEnrollmentCounts as any[]).map((c) => [c.sectionId as string, c._count._all as number]),
    );

    const activeAssignmentsRaw = (assignments as any[]).filter((a) => a.isActive !== false);
    const assignedEmpIds = new Set(activeAssignmentsRaw.map((a) => a.employeeId));
    // Always include active teaching staff so cross-department assignments & specialist selection work smoothly.
    const eligibleEmployees = this.filterFacultyEmployees(
      allEmployees as any[],
      teacherPersonIds,
      assignedEmpIds,
    );

    const faculty = this.composeDeptFaculty({
      subjects: allSubjects,
      sections,
      assignments: activeAssignmentsRaw,
      deptEmployees: eligibleEmployees as any,
      departments: deptList,
      academicYears: academicYears as any,
      maxWorkload: this.parseMaxWorkload(cfg),
    });

    const subjectById = new Map(allSubjects.map((s) => [s.id, s]));
    const sectionById = new Map(sections.map((s: any) => [s.id, s]));
    const yearById = new Map(academicYears.map((y) => [y.id, y.name || y.code || String(y.id)]));

    const allAssignmentsList = (assignments as any[]).map((a) => {
      const subj = subjectById.get(a.subjectId);
      const sec = sectionById.get(a.sectionId);
      const gradeNumber = sec?.grade?.gradeNumber ?? null;
      const requiresStream = Boolean(sec?.grade?.requiresStream ?? (gradeNumber !== null && gradeNumber >= 11));
      const streamName = requiresStream ? sec?.stream?.name ?? null : null;
      const subDeptId = subj?.departmentId ?? null;
      return {
        id: a.id,
        employeeId: a.employeeId,
        employeeCode: a.employee?.employeeCode || '',
        teacherName: [a.employee?.person?.firstName, a.employee?.person?.lastName]
          .filter(Boolean)
          .join(' '),
        teachingMajor: (a.employee as any)?.teachingMajor || null,
        departmentId: subDeptId,
        departmentName: subDeptId ? deptMap.get(subDeptId) || null : null,
        gradeId: sec?.gradeId || sec?.grade?.id || null,
        gradeName: sec?.grade?.name || '',
        gradeNumber,
        requiresStream,
        // Never expose streams for Grades 9 & 10.
        streamId: requiresStream ? sec?.streamId ?? null : null,
        streamName,
        sectionId: a.sectionId,
        sectionName: sec?.name || '',
        sectionLabel: sec
          ? `${sec.grade?.name || ''} - ${sec.name}${streamName ? ` (${streamName})` : ''}`.trim()
          : a.sectionId,
        subjectId: a.subjectId,
        subjectCode: subj?.code || '',
        subjectName: subj?.name || a.subjectId,
        academicYearId: a.academicYearId,
        academicYearName: yearById.get(a.academicYearId) || a.academicYearId,
        assignmentRole: a.assignmentRole,
        isActive: a.isActive !== false,
        status: a.isActive !== false ? ('Active' as const) : ('Inactive' as const),
        createdAt: a.createdAt ? new Date(a.createdAt).toISOString() : null,
      };
    });

    const activeSections = targetYearId
      ? sections.filter((s) => s.academicYearId === targetYearId)
      : sections;
    const activeYearAssignments = faculty.flatMap((f) =>
      f.assignments.map((a) => ({ ...a, teacherName: f.fullName, employeeId: f.employeeId })),
    );

    const coveredKeySet = new Set(
      activeYearAssignments.map((a) => `${a.sectionId}::${a.subjectId}`),
    );
    const uncoveredSlots: {
      sectionId: string;
      sectionLabel: string;
      gradeId: string;
      gradeName: string;
      gradeNumber: number | null;
      streamId: string | null;
      streamName: string | null;
      subjectId: string;
      subjectCode: string;
      subjectName: string;
      departmentId: string | null;
      departmentName: string | null;
    }[] = [];

    let totalExpected = 0;
    const scopedSubjectById = new Map(scopedSubjects.map((s) => [s.id, s]));
    if (curriculumRows.length > 0) {
      const seenPair = new Set<string>();
      for (const sec of activeSections) {
        const gNum = Number(sec.grade?.gradeNumber ?? 0);
        const secRequiresStream = Boolean(sec.grade?.requiresStream ?? gNum >= 11);
        for (const c of curriculumRows) {
          if (c.gradeId !== sec.gradeId) continue;
          if (c.sectionId && c.sectionId !== sec.id) continue;
          if (secRequiresStream) {
            if (c.streamId !== null && c.streamId !== (sec as any).streamId) continue;
          } else if (c.streamId !== null) {
            continue;
          }
          const sub = scopedSubjectById.get(c.subjectId);
          if (!sub) continue;
          const pairKey = `${sec.id}::${sub.id}`;
          if (seenPair.has(pairKey)) continue;
          seenPair.add(pairKey);
          totalExpected++;
          if (!coveredKeySet.has(pairKey)) {
            const secStreamName = secRequiresStream ? (sec as any).stream?.name ?? null : null;
            uncoveredSlots.push({
              sectionId: sec.id,
              sectionLabel: `${sec.grade.name} - ${sec.name}${secStreamName ? ` (${secStreamName})` : ''}`,
              gradeId: sec.gradeId,
              gradeName: sec.grade.name,
              gradeNumber: gNum || null,
              streamId: secRequiresStream ? (sec as any).streamId ?? null : null,
              streamName: secStreamName,
              subjectId: sub.id,
              subjectCode: sub.code,
              subjectName: sub.name,
              departmentId: sub.departmentId || null,
              departmentName: sub.departmentId ? deptMap.get(sub.departmentId) || null : null,
            });
          }
        }
      }
    }

    const assignedSectionIds = new Set(activeYearAssignments.map((a) => a.sectionId));
    const unassignedSections = activeSections
      .filter((sec: any) => !assignedSectionIds.has(sec.id))
      .map((sec: any) => {
        const gNum = Number(sec.grade?.gradeNumber ?? 0);
        const reqStream = Boolean(sec.grade?.requiresStream ?? gNum >= 11);
        const streamName = reqStream ? sec.stream?.name ?? null : null;
        return {
          sectionId: sec.id,
          sectionName: sec.name,
          gradeId: sec.gradeId,
          gradeName: sec.grade?.name || '',
          gradeNumber: gNum || null,
          streamId: reqStream ? sec.streamId ?? null : null,
          streamName,
          label: `${sec.grade?.name || ''} - ${sec.name}${streamName ? ` (${streamName})` : ''}`.trim(),
        };
      });

    const slotAssignmentCounts = new Map<string, typeof activeYearAssignments>();
    for (const a of activeYearAssignments) {
      if (a.assignmentRole !== 'Primary') continue;
      const key = `${a.sectionId}::${a.subjectId}`;
      const list = slotAssignmentCounts.get(key) || [];
      list.push(a);
      slotAssignmentCounts.set(key, list);
    }
    const duplicateAssignments = [...slotAssignmentCounts.entries()]
      .filter(([, list]) => list.length > 1)
      .map(([key, list]) => ({
        key,
        sectionLabel: list[0]!.sectionLabel,
        subjectName: list[0]!.subjectName,
        teachers: list.map((l) => l.teacherName),
      }));

    const teachersWithoutAssignments = faculty
      .filter((f) => f.activeAssignmentCount === 0)
      .map((f) => ({
        employeeId: f.employeeId,
        employeeCode: f.employeeCode,
        fullName: f.fullName,
        departmentName: f.departmentName,
        teachingMajor: f.teachingMajor,
      }));

    // Build all active high school Grades 9-12 directly from Grade table (even before sections are added),
    // falling back to grades present in sections only when Grade table mock omits them.
    const rawGrades = (allGrades as any[]).length > 0
      ? (allGrades as any[])
      : [...new Map(sections.map((s) => [s.gradeId, s.grade])).values()];
    const highSchoolGrades = rawGrades.filter((g) => g.isActive !== false && g.gradeNumber >= 9 && g.gradeNumber <= 12);
    const normalizedGrades = (highSchoolGrades.length > 0 ? highSchoolGrades : rawGrades.filter((g) => g.isActive !== false))
      .sort((a, b) => a.gradeNumber - b.gradeNumber)
      .map((g) => {
        const requiresStream = Boolean((g as any).requiresStream ?? Number(g.gradeNumber) >= 11);
        return {
          id: g.id,
          name: g.name,
          gradeNumber: g.gradeNumber,
          requiresStream,
        };
      });

    // Deduplicate active curriculum rows per (year, grade, stream, subject) while keeping accurate period/semester info.
    const normalizedCurricula = curriculumRows
      .filter((c: any) => c.subject?.isActive !== false && c.grade?.isActive !== false)
      .map((c: any) => {
        const gradeNumber = c.grade?.gradeNumber ?? null;
        const requiresStream = Boolean(c.grade?.requiresStream ?? (gradeNumber !== null && gradeNumber >= 11));
        const subDeptId = c.subject?.departmentId || scopedSubjectById.get(c.subjectId)?.departmentId || null;
        return {
          id: c.id,
          academicYearId: c.academicYearId,
          gradeId: c.gradeId,
          gradeName: c.grade?.name || '',
          gradeNumber,
          requiresStream,
          // Never expose stream on Grades 9 & 10 curricula.
          streamId: requiresStream ? (c.streamId ?? null) : null,
          streamName: requiresStream ? (c.stream?.name || null) : null,
          subjectId: c.subjectId,
          subjectCode: c.subject?.code || scopedSubjectById.get(c.subjectId)?.code || '',
          subjectName: c.subject?.name || scopedSubjectById.get(c.subjectId)?.name || '',
          departmentId: subDeptId,
          departmentName: subDeptId ? deptMap.get(subDeptId) || null : null,
          semester: c.semester,
          weeklyPeriods: c.weeklyPeriods,
          passingMark: c.passingMark !== null && c.passingMark !== undefined ? Number(c.passingMark) : 50,
          maxMarks: c.maxMarks !== null && c.maxMarks !== undefined ? Number(c.maxMarks) : 100,
        };
      });

    return {
      departmentId: appointment.departmentId,
      departmentName: primaryDept?.name || 'Academic Department',
      appointedDepartmentIds: scope.departmentIds,
      selectedDepartmentId: filterDeptId,
      departments: deptList.map((d) => ({
        id: d.id,
        code: d.code || '',
        name: d.name,
        isAppointed: scope.departmentIds.includes(d.id),
      })),
      academicYearId: targetYearId ?? null,
      subjects: scopedSubjects.map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        departmentId: s.departmentId || null,
        departmentName: s.departmentId ? deptMap.get(s.departmentId) || null : null,
      })),
      streams: streams.map((st: any) => ({ id: st.id, code: st.code, name: st.name })),
      curricula: normalizedCurricula,
      grades: normalizedGrades,
      sections: sections
        .filter((s) => s.isActive)
        .sort((a: any, b: any) => (a.grade?.gradeNumber ?? 0) - (b.grade?.gradeNumber ?? 0) || String(a.name).localeCompare(String(b.name)))
        .map((s: any) => {
          const gradeNumber = Number(s.grade?.gradeNumber ?? 0);
          const requiresStream = Boolean(s.grade?.requiresStream ?? gradeNumber >= 11);
          const streamName = requiresStream ? (s.stream?.name ?? null) : null;
          return {
            id: s.id,
            name: s.name,
            gradeId: s.gradeId,
            gradeName: s.grade?.name || '',
            gradeNumber: gradeNumber || null,
            requiresStream,
            streamId: requiresStream ? (s.streamId ?? null) : null,
            streamName,
            academicYearId: s.academicYearId,
            capacity: s.capacity ?? null,
            enrolledCount: enrolledCountMap.get(s.id) ?? 0,
            label: `${s.grade?.name || ''} - ${s.name}${streamName ? ` (${streamName})` : ''}`.trim(),
          };
        }),
      academicYears: academicYears.map((y) => ({
        id: y.id,
        name: y.name || y.code || String(y.id),
        status: y.status,
        isActive: y.isCurrent,
      })),
      faculty,
      assignments: allAssignmentsList,
      coverage: {
        totalExpectedSlots: totalExpected,
        coveredSlotsCount: coveredKeySet.size,
        coveragePercent:
          totalExpected > 0 ? Math.min(100, Math.round((coveredKeySet.size / totalExpected) * 100)) : 100,
        uncoveredSlots,
        unassignedSections,
        duplicateAssignments,
        teachersWithoutAssignments,
      },
    };
  }

  async assignDeptTeacher(
    dto: {
      academicYearId?: string;
      departmentId?: string;
      gradeId?: string;
      streamId?: string | null;
      sectionId: string;
      subjectId: string;
      employeeId: string;
      assignmentRole?: 'Primary' | 'CoTeacher';
    },
    session: SmisSession,
    activeAppointment?: Appointment,
  ) {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const currentYear$ = dto.academicYearId?.trim()
      ? null
      : eager(() =>
          this.prisma.academicYear.findFirst({
            where: { isCurrent: true },
            orderBy: { startDate: 'desc' },
          }),
        );
    const subject$ =
      uuid.test(dto.subjectId || '') && typeof (this.prisma as any).subject?.findUnique === 'function'
        ? eager(() =>
            this.prisma.subject.findUnique({
              where: { id: dto.subjectId },
              select: { id: true, name: true, departmentId: true },
            }),
          )
        : null;
    const scope = await this.resolveDepartmentHeadScope(session.personId, activeAppointment);
    if (scope.departmentIds.length === 0) {
      throw Errors.conflict('Department Head appointment has no department scope.');
    }

    let academicYearId = dto.academicYearId?.trim() || '';
    if (!academicYearId) {
      const activeYear = await currentYear$;
      if (!activeYear) {
        throw Errors.conflict('No active academic year found for teaching assignment.');
      }
      academicYearId = activeYear.id;
    }

    const selectedDeptId =
      dto.departmentId?.trim() && dto.departmentId.trim() !== 'ALL'
        ? dto.departmentId.trim()
        : undefined;

    let targetDeptId = selectedDeptId || scope.primaryAppointment.departmentId!;
    if (subject$) {
      const subject = await subject$;
      if (subject) {
        const matchedApt = scope.appointmentFor(subject.departmentId);
        if (!matchedApt) {
          throw Errors.forbidden(
            `Subject "${subject.name}" does not belong to your appointed department(s). A Department Head appointment for its department is required.`,
            'SUBJECT_DEPARTMENT_MISMATCH',
          );
        }
        if (selectedDeptId && subject.departmentId !== selectedDeptId) {
          throw Errors.forbidden(
            `Subject "${subject.name}" does not belong to the selected department.`,
            'SUBJECT_DEPARTMENT_MISMATCH',
          );
        }
        targetDeptId = matchedApt.departmentId!;
      }
    }

    if (this.teacherAssignment) {
      return await this.teacherAssignment.assignTeacher(
        {
          academicYearId,
          departmentId: targetDeptId,
          gradeId: dto.gradeId?.trim() || undefined,
          streamId: dto.streamId?.trim() || undefined,
          sectionId: dto.sectionId,
          subjectId: dto.subjectId,
          employeeId: dto.employeeId,
          assignmentRole: dto.assignmentRole || 'Primary',
        },
        session.userId,
        { departmentId: targetDeptId },
      );
    }

    throw Errors.conflict('Teacher assignment service is unavailable.');
  }

  async deactivateDeptAssignment(
    assignmentId: string,
    session: SmisSession,
    activeAppointment?: Appointment,
  ) {
    const assignment$ = eager(() => this.prisma.teacherAssignment.findUnique({ where: { id: assignmentId } }));
    const scope = await this.resolveDepartmentHeadScope(session.personId, activeAppointment);
    if (scope.departmentIds.length === 0) {
      throw Errors.conflict('Department Head appointment has no department scope.');
    }
    const assignment = await assignment$;
    if (!assignment) {
      throw Errors.notFound(`Teaching assignment ${assignmentId} not found.`);
    }
    if (typeof (this.prisma as any).subject?.findUnique === 'function') {
      const subject = await this.prisma.subject.findUnique({
        where: { id: assignment.subjectId },
        select: { departmentId: true },
      });
      if (subject && !scope.appointmentFor(subject.departmentId)) {
        throw Errors.forbidden(
          'Cannot modify teaching assignment outside your appointed department(s).',
          'SUBJECT_DEPARTMENT_MISMATCH',
        );
      }
    }
    if (!this.teacherAssignment) {
      throw Errors.conflict('Teacher assignment service is unavailable.');
    }
    return await this.teacherAssignment.deactivateAssignment(assignmentId, session.userId);
  }

  async reassignDeptTeacher(
    assignmentId: string,
    dto: {
      employeeId?: string;
      assignmentRole?: 'Primary' | 'CoTeacher';
      academicYearId?: string;
      gradeId?: string;
      streamId?: string | null;
      sectionId?: string;
      subjectId?: string;
      departmentId?: string;
      isActive?: boolean;
    },
    session: SmisSession,
    activeAppointment?: Appointment,
  ) {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const loadSubject = (id: string) =>
      this.prisma.subject.findUnique({
        where: { id },
        select: { departmentId: true, name: true },
      });
    const canReadSubjects = typeof (this.prisma as any).subject?.findUnique === 'function';
    const requestedSubjectId = dto.subjectId?.trim() || '';
    const requestedSubject$ =
      canReadSubjects && uuid.test(requestedSubjectId) ? eager(() => loadSubject(requestedSubjectId)) : null;
    const assignment$ = eager(() => this.prisma.teacherAssignment.findUnique({ where: { id: assignmentId } }));
    const scope = await this.resolveDepartmentHeadScope(session.personId, activeAppointment);
    if (scope.departmentIds.length === 0) {
      throw Errors.conflict('Department Head appointment has no department scope.');
    }
    const assignment = await assignment$;
    if (!assignment) throw Errors.notFound(`Teaching assignment ${assignmentId} not found.`);
    if (!this.teacherAssignment) {
      throw Errors.conflict('Teacher assignment service is unavailable.');
    }

    const existingSubj = canReadSubjects ? await loadSubject(assignment.subjectId) : null;
    if (existingSubj && !scope.appointmentFor(existingSubj.departmentId)) {
      throw Errors.forbidden(
        'Cannot modify teaching assignment outside your appointed department(s).',
        'SUBJECT_DEPARTMENT_MISMATCH',
      );
    }

    const targetSubjectId = requestedSubjectId || assignment.subjectId;
    let targetDeptId = existingSubj?.departmentId || scope.primaryAppointment.departmentId!;
    if (uuid.test(targetSubjectId) && canReadSubjects) {
      const targetSubj = requestedSubject$ ? await requestedSubject$ : existingSubj;
      if (targetSubj) {
        const matchedApt = scope.appointmentFor(targetSubj.departmentId);
        if (!matchedApt) {
          throw Errors.forbidden(
            `Subject "${targetSubj.name}" does not belong to your appointed department(s).`,
            'SUBJECT_DEPARTMENT_MISMATCH',
          );
        }
        targetDeptId = matchedApt.departmentId!;
      }
    }

    return await this.teacherAssignment.reassignAssignment(assignmentId, dto, session.userId, {
      departmentId: targetDeptId,
    });
  }

  async listDeptTimetables(session: SmisSession, activeAppointment?: Appointment) {
    const liveIds$ = eager(() => liveTimetableIdsForCurrentYears(this.prisma));
    const { scope, data } = await this.withDepartmentHeadScope(session, activeAppointment, (departmentIds) =>
      this.prisma.subject.findMany({
        where: { departmentId: { in: departmentIds } },
        select: { id: true },
      }),
    );
    if (scope.departmentIds.length === 0) return [];

    const subjects = await data();
    const subjectIds = subjects.map((s) => s.id);
    if (subjectIds.length === 0) return [];

    const liveIds = await liveIds$;
    // Teacher names of the same slots, read together with them.
    const teacherNames$ =
      typeof (this.prisma as any).$queryRaw === 'function'
        ? eager(() =>
            this.prisma.$queryRaw<Array<{ id: string; firstName: string | null; lastName: string | null }>>`
              SELECT e.id::text AS id, p.first_name AS "firstName", p.last_name AS "lastName"
              FROM employee e JOIN person p ON p.id = e.person_id
              WHERE e.id IN (
                SELECT ts.teacher_employee_id FROM timetable_slot ts
                WHERE ts.timetable_id = ANY(${liveIds}::uuid[]) AND ts.subject_id = ANY(${subjectIds}::uuid[])
              )`,
          )
        : null;
    const slots = await this.prisma.timetableSlot.findMany({
      where: { subjectId: { in: subjectIds }, timetableId: { in: liveIds } },
      include: {
        subject: true,
        section: { include: { grade: true } },
        classroom: true,
        timetable: { include: { term: true } },
      },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
      take: 2000,
    });

    const teacherNames = teacherNames$
      ? await teacherNames$
      : (
          await this.prisma.employee.findMany({
            where: { id: { in: [...new Set(slots.map((s) => s.teacherEmployeeId))] } },
            include: { person: true },
          })
        ).map((e) => ({ id: e.id, firstName: e.person.firstName, lastName: e.person.lastName }));
    const empMap = new Map(teacherNames.map((e) => [e.id, [e.firstName, e.lastName].filter(Boolean).join(' ')]));

    return slots.map((s) => ({
      id: s.id,
      dayOfWeek: s.dayOfWeek,
      periodNo: s.periodNo,
      startTime: s.startTime.toISOString().slice(11, 16),
      endTime: s.endTime.toISOString().slice(11, 16),
      subjectName: s.subject.name,
      sectionName: `${s.section.grade.name}-${s.section.name}`,
      teacherName: empMap.get(s.teacherEmployeeId) || s.teacherEmployeeId,
      roomCode: s.classroom.roomCode,
      termName: s.timetable.term.name,
    }));
  }

  async listDeptCurriculum(
    session: SmisSession,
    activeAppointment?: Appointment,
    filters?: { academicYearId?: string; gradeId?: string; streamId?: string; includeInactive?: boolean },
  ) {
    const { scope, data } = await this.withDepartmentHeadScope(session, activeAppointment, (departmentIds) =>
      Promise.all([
        this.prisma.subject.findMany({
          where: { departmentId: { in: departmentIds }, isActive: true },
          orderBy: { name: 'asc' },
          take: 200,
        }),
        this.prisma.grade.findMany({ where: { isActive: true }, orderBy: { gradeNumber: 'asc' }, take: 20 }),
        typeof (this.prisma as any).stream?.findMany === 'function'
          ? this.prisma.stream.findMany({ orderBy: { code: 'asc' }, take: 20 })
          : Promise.resolve([]),
        this.prisma.academicYear.findMany({ orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }], take: 50 }),
      ]),
    );
    if (scope.departmentIds.length === 0) return { subjects: [], curricula: [], grades: [], streams: [], academicYears: [] };

    const [subjects, grades, streams, academicYears] = await data();

    const subjectIds = subjects.map((s) => s.id);
    const curricula =
      subjectIds.length > 0
        ? await this.prisma.curriculum.findMany({
            where: {
              subjectId: { in: subjectIds },
              ...(filters?.includeInactive ? {} : { isActive: true }),
              ...(filters?.academicYearId ? { academicYearId: filters.academicYearId } : {}),
              ...(filters?.gradeId ? { gradeId: filters.gradeId } : {}),
              ...(filters?.streamId !== undefined ? { streamId: filters.streamId || null } : {}),
            },
            include: { grade: true, subject: true, academicYear: true, stream: true },
            orderBy: [{ grade: { gradeNumber: 'asc' } }, { subject: { name: 'asc' } }],
            take: 500,
          })
        : [];

    return {
      subjects,
      grades,
      streams,
      academicYears,
      curricula: curricula.map((c: any) => ({
        id: c.id,
        academicYearId: c.academicYearId,
        academicYearName: c.academicYear.name,
        gradeId: c.gradeId,
        gradeNumber: c.grade.gradeNumber,
        gradeName: c.grade.name,
        streamId: c.streamId ?? null,
        streamName: c.stream?.name || 'All Streams',
        subjectId: c.subjectId,
        subjectCode: c.subject.code,
        subjectName: c.subject.name,
        semester: c.semester || 'Both',
        weeklyPeriods: c.weeklyPeriods,
        passingMark: c.passingMark !== null ? Number(c.passingMark) : 50,
        maxMarks: c.maxMarks !== null ? Number(c.maxMarks) : 100,
        isActive: c.isActive !== false,
      })),
    };
  }

  async addDeptCurriculumItem(
    dto: {
      academicYearId?: string;
      gradeId: string;
      streamId?: string | null;
      subjectCode?: string;
      subjectName?: string;
      subjectId?: string;
      weeklyPeriods: number;
      passingMark?: number;
      maxMarks?: number;
      semester?: string;
    },
    session: SmisSession,
    activeAppointment?: Appointment,
  ) {
    // Read together; each result is judged below in the original order.
    const year$ = eager(() =>
      dto.academicYearId
        ? this.prisma.academicYear.findUnique({ where: { id: dto.academicYearId } })
        : this.prisma.academicYear.findFirst({ where: { isCurrent: true } }),
    );
    const subject$ = dto.subjectId ? eager(() => this.prisma.subject.findUnique({ where: { id: dto.subjectId! } })) : null;
    const grade$ = eager(() => this.prisma.grade.findUnique({ where: { id: dto.gradeId } }));
    const scope = await this.resolveDepartmentHeadScope(session.personId, activeAppointment);
    if (scope.departmentIds.length === 0) {
      throw Errors.validation('Department Head appointment has no department scope.');
    }

    const year = await year$;
    if (!year) {
      throw Errors.notFound('Active academic year not found.');
    }
    if (year.status === 'Closed') {
      throw Errors.illegalState('Academic year is closed; curriculum changes are blocked to protect historical records.', 'ACADEMIC_YEAR_CLOSED');
    }

    const weeklyPeriods = Number(dto.weeklyPeriods || 4);
    if (!Number.isInteger(weeklyPeriods) || weeklyPeriods < 1 || weeklyPeriods > 10) {
      throw Errors.validation('Weekly periods must be between 1 and 10 periods per week.');
    }
    const passingMark = Number(dto.passingMark ?? 50);
    if (!Number.isFinite(passingMark) || passingMark < 0 || passingMark > 100) {
      throw Errors.validation('Passing mark must be between 0 and 100.');
    }
    const maxMarks = Number(dto.maxMarks ?? 100);
    if (!Number.isFinite(maxMarks) || maxMarks <= 0 || maxMarks > 1000) {
      throw Errors.validation('Maximum marks must be between 1 and 1000.');
    }
    const semester = normalizeCurriculumSemester(dto.semester);
    if (!['Semester 1', 'Semester 2', 'Both'].includes(semester)) {
      throw Errors.validation("Semester must be 'Semester 1', 'Semester 2', or 'Both'.");
    }

    let subjectId = dto.subjectId;
    let mappedDeptId = scope.primaryAppointment.departmentId!;
    if (!subjectId) {
      // Courses come only from the Registrar's official catalog; a typed name would create a course that no
      // other module (registration, results, reports) knows about.
      throw Errors.validation(
        'Choose a course from the official school catalog. New courses are created by the Registrar in Course Management.',
        undefined,
        'COURSE_NOT_IN_CATALOG',
      );
    } else {
      const existingSub = await subject$;
      if (!existingSub || !scope.appointmentFor(existingSub.departmentId)) {
        throw Errors.forbidden('Subject does not belong to your appointed department.');
      }
      if (existingSub.isActive === false) {
        throw Errors.validation(`${existingSub.name} is inactive and cannot be added to active grade curriculum.`);
      }
      mappedDeptId = existingSub.departmentId;
    }

    const grade = await grade$;
    if (!grade) throw Errors.notFound('Grade not found.');
    const streamId = dto.streamId || null;
    if (grade.requiresStream && !streamId) {
      throw Errors.validation(`${grade.name} requires a stream (Natural Science or Social Science) for its subjects.`);
    }
    if (!grade.requiresStream && streamId) {
      throw Errors.validation(`${grade.name} has no streams.`);
    }
    const duplicate = await this.prisma.curriculum.findFirst({
      where: {
        academicYearId: year.id,
        gradeId: dto.gradeId,
        streamId,
        subjectId,
        sectionId: null,
        ...(semester === 'Both' ? {} : { semester: { in: [semester, 'Both'] } }),
      },
      select: { id: true, isActive: true },
    });
    if (duplicate && duplicate.isActive) {
      throw Errors.conflict('This subject is already assigned to the grade for this year.', 'CURRICULUM_DUPLICATE');
    }

    const curriculum = duplicate
      ? await this.prisma.curriculum.update({
          where: { id: duplicate.id },
          data: {
            isActive: true,
            semester,
            weeklyPeriods,
            passingMark: new Prisma.Decimal(passingMark),
            maxMarks: new Prisma.Decimal(maxMarks),
          },
          include: { grade: true, subject: true, academicYear: true, stream: true },
        })
      : await this.prisma.curriculum.create({
          data: {
            academicYearId: year.id,
            gradeId: dto.gradeId,
            streamId,
            subjectId,
            semester,
            weeklyPeriods,
            passingMark: new Prisma.Decimal(passingMark),
            maxMarks: new Prisma.Decimal(maxMarks),
            isActive: true,
          },
          include: { grade: true, subject: true, academicYear: true, stream: true },
        });

    await syncCourseRegistrationsForScope(this.prisma, {
      academicYearId: year.id,
      gradeId: dto.gradeId,
      streamId,
      subjectId,
      semester,
      maxMarks,
      isActive: true,
      actorUserId: session.userId,
    });

    await this.audit.log({
      entityType: 'Curriculum',
      entityId: curriculum.id,
      eventCategory: 'ACADEMIC',
      action: duplicate ? 'DEPT_HEAD_CURRICULUM_REACTIVATED' : 'DEPT_HEAD_CURRICULUM_MAPPED',
      actorUserId: session.userId,
      actorCode: ActorCode.ACT_09,
      afterState: {
        departmentId: mappedDeptId,
        subjectId,
        gradeId: dto.gradeId,
        streamId,
        weeklyPeriods: curriculum.weeklyPeriods,
      },
    });

    bumpSyncEpoch('academics');
    bumpSyncEpoch('registrar');
    bumpSyncEpoch('students');
    this.realtime?.publish({ domain: 'academics', action: 'CURRICULUM_MAPPED', actorCode: ActorCode.ACT_09 });
    this.realtime?.publish({ domain: 'registrar', action: 'CURRICULUM_MAPPED', actorCode: ActorCode.ACT_09 });
    return curriculum;
  }

  async updateDeptCurriculumItem(
    id: string,
    dto: { isActive?: boolean; semester?: string; weeklyPeriods?: number; passingMark?: number; maxMarks?: number },
    session: SmisSession,
    activeAppointment?: Appointment,
  ) {
    const existing$ = eager(() =>
      this.prisma.curriculum.findUnique({
        where: { id },
        include: { subject: { select: { departmentId: true, name: true, isActive: true } }, academicYear: { select: { status: true } } },
      }),
    );
    const scope = await this.resolveDepartmentHeadScope(session.personId, activeAppointment);
    const existing = await existing$;
    if (!existing) throw Errors.notFound(`Curriculum item ${id} not found.`);
    if (!scope.appointmentFor(existing.subject.departmentId)) {
      throw Errors.forbidden('Cannot update curriculum items outside your appointed department.');
    }
    if (existing.academicYear.status === 'Closed') {
      throw Errors.illegalState('The academic year is closed; historical curriculum cannot be modified.', 'ACADEMIC_YEAR_CLOSED');
    }
    const data: Record<string, unknown> = {};
    if (dto.isActive !== undefined) {
      if (dto.isActive && !existing.subject.isActive) {
        throw Errors.validation(`${existing.subject.name} is inactive. Ask Registrar to activate the subject first.`);
      }
      data.isActive = Boolean(dto.isActive);
    }
    if (dto.semester !== undefined) {
      if (!['Semester 1', 'Semester 2', 'Both'].includes(dto.semester)) {
        throw Errors.validation("Semester must be 'Semester 1', 'Semester 2', or 'Both'.");
      }
      data.semester = dto.semester;
    }
    if (dto.weeklyPeriods !== undefined) {
      const wp = Number(dto.weeklyPeriods);
      if (!Number.isInteger(wp) || wp < 1 || wp > 10) throw Errors.validation('Weekly periods must be between 1 and 10.');
      data.weeklyPeriods = wp;
    }
    if (dto.passingMark !== undefined) {
      const pm = Number(dto.passingMark);
      if (!Number.isFinite(pm) || pm < 0 || pm > 100) throw Errors.validation('Passing mark must be between 0 and 100.');
      data.passingMark = pm;
    }
    if (dto.maxMarks !== undefined) {
      const mm = Number(dto.maxMarks);
      if (!Number.isFinite(mm) || mm <= 0 || mm > 1000) throw Errors.validation('Max marks must be between 1 and 1000.');
      data.maxMarks = mm;
    }
    if (Object.keys(data).length === 0) throw Errors.validation('Nothing to update.');

    const affectsPublishedScale =
      data.maxMarks !== undefined ||
      data.passingMark !== undefined ||
      data.semester !== undefined ||
      data.isActive === false;
    if (affectsPublishedScale && typeof this.prisma.publishedResult?.count === 'function') {
      const publishedCount = await this.prisma.publishedResult.count({
        where: {
          subjectId: existing.subjectId,
          studentEnrollment: {
            academicYearId: existing.academicYearId,
            gradeId: existing.gradeId,
            ...(existing.streamId ? { streamId: existing.streamId } : {}),
            ...(existing.sectionId ? { sectionId: existing.sectionId } : {}),
          },
        },
      });
      if (publishedCount > 0) {
        throw Errors.illegalState(
          'Published results already exist for this course. Marking scale, passing mark, semester, and active status are locked to protect historical grades.',
          'PUBLISHED_RESULTS_LOCKED',
        );
      }
    }

    const updated = await this.prisma.curriculum.update({
      where: { id },
      data,
      include: { grade: true, subject: true, academicYear: true, stream: true },
    });
    await syncCourseRegistrationsForScope(this.prisma, {
      academicYearId: existing.academicYearId,
      gradeId: existing.gradeId,
      streamId: existing.streamId,
      sectionId: existing.sectionId,
      subjectId: existing.subjectId,
      semester: updated.semester,
      maxMarks: Number(updated.maxMarks),
      isActive: updated.isActive,
      actorUserId: session.userId,
    });
    await this.audit.log({
      entityType: 'Curriculum',
      entityId: id,
      eventCategory: 'ACADEMIC',
      action: 'DEPT_HEAD_CURRICULUM_UPDATED',
      actorUserId: session.userId,
      actorCode: ActorCode.ACT_09,
      afterState: data,
    });
    bumpSyncEpoch('academics');
    bumpSyncEpoch('registrar');
    bumpSyncEpoch('students');
    this.realtime?.publish({ domain: 'academics', action: 'CURRICULUM_MAPPED', actorCode: ActorCode.ACT_09 });
    return updated;
  }

  async getDeptAnalytics(session: SmisSession, activeAppointment?: Appointment) {
    const { scope, data } = await this.withDepartmentHeadScope(session, activeAppointment, (departmentIds) =>
      this.prisma.subject.findMany({ where: { departmentId: { in: departmentIds } } }),
    );
    if (scope.departmentIds.length === 0) return [];

    const subjects = await data();

    // One aggregate query for the whole department instead of loading every mark.
    const statsBySubject = await this.markStatsBySubject(subjects.map((s) => s.id));

    const analytics = [];
    for (const sub of subjects) {
      const stat = statsBySubject.get(sub.id) ?? { count: 0, sumPercent: 0, passCount: 0 };
      const avg = stat.count > 0 ? Math.round((stat.sumPercent / stat.count) * 10) / 10 : 0;
      const passRate = stat.count > 0 ? Math.round((stat.passCount / stat.count) * 100) : 0;

      analytics.push({
        subjectId: sub.id,
        subjectCode: sub.code,
        subjectName: sub.name,
        assessedCount: stat.count,
        averagePercent: avg,
        passRatePercent: passRate,
      });
    }

    return analytics;
  }

  async getDeptDiscrepancies(session: SmisSession, activeAppointment?: Appointment) {
    const openYears$ =
      typeof this.prisma.academicYear?.findMany === 'function'
        ? eager(() =>
            this.prisma.academicYear.findMany({
              where: { status: { notIn: ['Closed', 'Archived'] } },
              select: { id: true },
              take: 50,
            }),
          )
        : null;
    const { scope, data } = await this.withDepartmentHeadScope(session, activeAppointment, (departmentIds) =>
      this.prisma.subject.findMany({ where: { departmentId: { in: departmentIds } } }),
    );
    if (scope.departmentIds.length === 0) return { corrections: [], returnedSubmissions: [] };

    const subjects = await data();
    const subjectIds = subjects.map((s) => s.id);
    if (subjectIds.length === 0) return { corrections: [], returnedSubmissions: [] };
    const subjectMap = new Map(subjects.map((s) => [s.id, s.name]));

    const openYearIds = openYears$ ? (await openYears$).map((y) => y.id) : [];
    const [corrections, returnedSubmissions] = await Promise.all([
      this.prisma.correctionRequest.findMany({
        where: {
          subjectId: { in: subjectIds },
          ...(openYearIds.length > 0 ? { studentEnrollment: { academicYearId: { in: openYearIds } } } : {}),
        },
        include: { studentEnrollment: { include: { student: { include: { person: true } } } } },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      this.prisma.markSubmission.findMany({
        where: {
          subjectId: { in: subjectIds },
          status: { in: ['ReturnedToTeacher', 'ReturnedToDeptHead'] },
          ...(openYearIds.length > 0 ? { examination: { academicYearId: { in: openYearIds } } } : {}),
        },
        include: { examination: true, markApprovals: { orderBy: { createdAt: 'desc' }, take: 1 } },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
    ]);

    return {
      corrections: corrections.map((c) => ({
        id: c.id,
        subjectName: subjectMap.get(c.subjectId) || c.subjectId,
        studentCode: c.studentEnrollment.student.studentCode,
        studentName: `${c.studentEnrollment.student.person.firstName} ${c.studentEnrollment.student.person.lastName}`,
        proposedScore: Number(c.proposedScore),
        reason: c.reason,
        status: c.status,
        createdAt: c.createdAt.toISOString(),
      })),
      returnedSubmissions: returnedSubmissions.map((s) => ({
        id: s.id,
        examinationName: s.examination.name,
        subjectName: subjectMap.get(s.subjectId) || s.subjectId,
        status: s.status,
        latestComment: s.markApprovals[0]?.comments || null,
        submittedAt: (s.submittedAt || s.createdAt).toISOString(),
      })),
    };
  }

  // =========================================================================
  // INTEGRATED HEAD OF GRADE OPERATIONS (ACT-10 · Scoped by gradeId)
  // =========================================================================

  async getGradeHeadOverview(session: SmisSession, activeAppointment?: Appointment) {
    const appointment = await this.resolveActiveAppointment(
      session.personId,
      'HeadOfGrade',
      activeAppointment,
    );
    if (!appointment.gradeId) {
      throw Errors.validation('Head of Grade appointment is missing a target grade.');
    }

    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const [row] = await this.prisma.$queryRaw<
        Array<{
          gradeName: string | null;
          gradeNumber: number | null;
          enrolledStudentsCount: number;
          sectionsCount: number;
          openDisciplinaryCasesCount: number;
          activeProbationCount: number;
          pendingGradeMarkApprovals: number;
          pendingDeptHeadStageCount: number;
          pendingConferencesCount: number;
          totalAttendance: number;
          presentAttendance: number;
          coveredPairs: number;
          activeSubjectsCount: number;
        }>
      >`
        WITH active_ay AS (
          SELECT id FROM academic_year WHERE is_current = true OR status = 'Active'
          ORDER BY is_current DESC, start_date DESC LIMIT 1
        ),
        sec AS (
          SELECT id FROM section
          WHERE grade_id = ${appointment.gradeId}::uuid
            AND is_active = true
            AND ((SELECT id FROM active_ay) IS NULL OR academic_year_id = (SELECT id FROM active_ay))
        ),
        enr AS (
          SELECT id, student_id
          FROM student_enrollment
          WHERE grade_id = ${appointment.gradeId}::uuid
            AND status IN ('Active', 'Repeating')
            AND ((SELECT id FROM active_ay) IS NULL OR academic_year_id = (SELECT id FROM active_ay))
        ),
        att AS (
          SELECT COUNT(*)::int AS total_cnt,
                 COUNT(*) FILTER (WHERE ar.status IN ('Present', 'Late', 'PartialDay'))::int AS present_cnt
          FROM attendance_record ar
          WHERE ar.student_enrollment_id IN (SELECT id FROM enr)
        )
        SELECT
          (SELECT name FROM grade WHERE id = ${appointment.gradeId}::uuid LIMIT 1) AS "gradeName",
          (SELECT grade_number FROM grade WHERE id = ${appointment.gradeId}::uuid LIMIT 1) AS "gradeNumber",
          (SELECT COUNT(*)::int FROM enr) AS "enrolledStudentsCount",
          (SELECT COUNT(*)::int FROM sec) AS "sectionsCount",
          (
            SELECT COUNT(*)::int FROM disciplinary_case dc
            WHERE dc.status <> 'Closed'
              AND EXISTS (SELECT 1 FROM enr WHERE enr.student_id = dc.student_id)
          ) AS "openDisciplinaryCasesCount",
          (
            SELECT COUNT(*)::int FROM academic_probation_case apc
            WHERE apc.grade_id = ${appointment.gradeId}::uuid AND apc.status IN ('Active', 'Monitoring')
          ) AS "activeProbationCount",
          (
            SELECT COUNT(*)::int FROM mark_submission ms
            WHERE ms.section_id IN (SELECT id FROM sec) AND ms.status = 'SubjectApproved'
          ) AS "pendingGradeMarkApprovals",
          (
            SELECT COUNT(*)::int FROM mark_submission ms
            WHERE ms.section_id IN (SELECT id FROM sec) AND ms.status = 'Submitted'
          ) AS "pendingDeptHeadStageCount",
          (
            SELECT COUNT(*)::int FROM meeting_request mr
            WHERE mr.status = 'Pending' AND mr.student_id IN (SELECT DISTINCT student_id FROM enr)
          ) AS "pendingConferencesCount",
          (SELECT total_cnt FROM att) AS "totalAttendance",
          (SELECT present_cnt FROM att) AS "presentAttendance",
          (
            SELECT COUNT(*)::int FROM (
              SELECT DISTINCT ta.section_id, ta.subject_id
              FROM teacher_assignment ta
              WHERE ta.section_id IN (SELECT id FROM sec) AND ta.is_active = true
            ) cov
          ) AS "coveredPairs",
          (
            SELECT COUNT(*)::int FROM (
              SELECT DISTINCT sec2.id AS section_id, cur.subject_id
              FROM section sec2
              JOIN curriculum cur
                ON cur.academic_year_id = sec2.academic_year_id
               AND cur.grade_id = sec2.grade_id
               AND cur.is_active = true
               AND (cur.section_id IS NULL OR cur.section_id = sec2.id)
               AND (cur.stream_id IS NULL OR cur.stream_id = sec2.stream_id)
              JOIN subject sub2 ON sub2.id = cur.subject_id AND sub2.is_active = true
              WHERE sec2.grade_id = ${appointment.gradeId}::uuid AND sec2.is_active = true
            ) exp
          ) AS "activeSubjectsCount"`;

      const sectionsCount = Number(row?.sectionsCount ?? 0);
      const expectedPairs = Number(row?.activeSubjectsCount ?? 0);
      const coveredPairs = Number(row?.coveredPairs ?? 0);
      const totalAttendance = Number(row?.totalAttendance ?? 0);
      const presentAttendance = Number(row?.presentAttendance ?? 0);

      return {
        appointment: {
          id: appointment.id,
          gradeId: appointment.gradeId,
          gradeName: row?.gradeName || 'Grade Cohort',
          gradeNumber: row?.gradeNumber ?? null,
          startDate: appointment.startDate.toISOString().split('T')[0],
          endDate: appointment.endDate.toISOString().split('T')[0],
        },
        metrics: {
          enrolledStudentsCount: Number(row?.enrolledStudentsCount ?? 0),
          sectionsCount,
          openDisciplinaryCasesCount: Number(row?.openDisciplinaryCasesCount ?? 0),
          activeProbationCount: Number(row?.activeProbationCount ?? 0),
          pendingGradeMarkApprovals: Number(row?.pendingGradeMarkApprovals ?? 0),
          pendingDeptHeadStageCount: Number(row?.pendingDeptHeadStageCount ?? 0),
          pendingConferencesCount: Number(row?.pendingConferencesCount ?? 0),
          assignmentCoveragePercent:
            expectedPairs > 0 ? Math.min(100, Math.round((coveredPairs / expectedPairs) * 100)) : 100,
          uncoveredSubjectSlotsCount: Math.max(0, expectedPairs - coveredPairs),
          cohortAttendanceRate:
            totalAttendance > 0 ? Math.round((presentAttendance / totalAttendance) * 100) : 100,
        },
      };
    }

    const [grade, sections, enrollments, cases, probationCount] = await Promise.all([
      this.prisma.grade.findUnique({ where: { id: appointment.gradeId } }),
      this.prisma.section.findMany({
        where: { gradeId: appointment.gradeId },
        include: { stream: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.studentEnrollment.findMany({
        where: { gradeId: appointment.gradeId, status: { in: ['Active', 'Repeating'] } },
        select: { id: true, studentId: true, sectionId: true },
      }),
      this.prisma.disciplinaryCase.findMany({
        where: {
          student: { enrollments: { some: { gradeId: appointment.gradeId } } },
        },
        select: { id: true, status: true, severity: true },
      }),
      this.prisma.academicProbationCase.count({
        where: { gradeId: appointment.gradeId, status: { in: ['Active', 'Monitoring'] } },
      }),
    ]);

    const enrollmentIds = enrollments.map((e) => e.id);
    const sectionIds = sections.map((s) => s.id);
    const studentIds = [...new Set(enrollments.map((e) => e.studentId))];

    const [totalAttendance, presentAttendance, pendingMarksCount, pendingDeptStageCount, pendingConferencesCount, gradeAssignments, activeSubjects] =
      await Promise.all([
        enrollmentIds.length > 0
          ? this.prisma.attendanceRecord.count({ where: { studentEnrollmentId: { in: enrollmentIds } } })
          : Promise.resolve(0),
        enrollmentIds.length > 0
          ? this.prisma.attendanceRecord.count({
              where: {
                studentEnrollmentId: { in: enrollmentIds },
                status: { in: ['Present', 'Late', 'PartialDay'] },
              },
            })
          : Promise.resolve(0),
        sectionIds.length > 0
          ? this.prisma.markSubmission.count({
              where: { sectionId: { in: sectionIds }, status: 'SubjectApproved' },
            })
          : Promise.resolve(0),
        sectionIds.length > 0
          ? this.prisma.markSubmission.count({
              where: { sectionId: { in: sectionIds }, status: 'Submitted' },
            })
          : Promise.resolve(0),
        studentIds.length > 0
          ? this.prisma.meetingRequest.count({
              where: { studentId: { in: studentIds }, status: 'Pending' },
            })
          : Promise.resolve(0),
        sectionIds.length > 0
          ? this.prisma.teacherAssignment.findMany({
              where: { sectionId: { in: sectionIds }, isActive: true },
              select: { sectionId: true, subjectId: true },
            })
          : Promise.resolve([]),
        this.prisma.subject.findMany({
          where: { isActive: true },
          select: { id: true },
        }),
      ]);

    const coveredPairs = new Set(gradeAssignments.map((a) => `${a.sectionId}::${a.subjectId}`)).size;
    let expectedPairs = sectionIds.length * activeSubjects.length;
    if (typeof (this.prisma as any).curriculum?.findMany === 'function') {
      const currRows = await this.prisma.curriculum.findMany({
        where: { gradeId: appointment.gradeId, isActive: true },
        select: { academicYearId: true, sectionId: true, streamId: true, subjectId: true },
        take: 500,
      });
      const expectedSet = new Set<string>();
      for (const sec of sections) {
        for (const c of currRows) {
          if (c.academicYearId !== sec.academicYearId) continue;
          if (c.sectionId && c.sectionId !== sec.id) continue;
          if (c.streamId !== null && c.streamId !== (sec as any).streamId) continue;
          expectedSet.add(`${sec.id}::${c.subjectId}`);
        }
      }
      expectedPairs = expectedSet.size;
    }
    const assignmentCoveragePercent =
      expectedPairs > 0 ? Math.min(100, Math.round((coveredPairs / expectedPairs) * 100)) : 100;

    return {
      appointment: {
        id: appointment.id,
        gradeId: appointment.gradeId,
        gradeName: grade?.name || 'Grade Cohort',
        gradeNumber: grade?.gradeNumber || null,
        startDate: appointment.startDate.toISOString().split('T')[0],
        endDate: appointment.endDate.toISOString().split('T')[0],
      },
      metrics: {
        enrolledStudentsCount: enrollments.length,
        sectionsCount: sections.length,
        openDisciplinaryCasesCount: cases.filter((c) => c.status !== 'Closed').length,
        activeProbationCount: probationCount,
        pendingGradeMarkApprovals: pendingMarksCount,
        pendingDeptHeadStageCount: pendingDeptStageCount,
        pendingConferencesCount,
        assignmentCoveragePercent,
        uncoveredSubjectSlotsCount: Math.max(0, expectedPairs - coveredPairs),
        cohortAttendanceRate:
          totalAttendance > 0 ? Math.round((presentAttendance / totalAttendance) * 100) : 100,
      },
    };
  }

  /**
   * The grade's current students in one query with only the columns the pages show (it used to be three
   * chained queries loading every column of enrollment, student and person for ~900 students).
   */
  private gradeRoster(gradeId: string) {
    return this.prisma.$queryRaw<
      Array<{ id: string; student_id: string; student_code: string; first_name: string | null; last_name: string | null; gender: string | null; section_id: string | null }>
    >`
      SELECT se.id::text, se.student_id::text, st.student_code, p.first_name, p.last_name, p.gender::text, se.section_id::text
      FROM student_enrollment se
      JOIN student st ON st.id = se.student_id
      JOIN person p ON p.id = st.person_id
      WHERE se.grade_id = ${gradeId}::uuid AND se.status IN ('Active', 'Repeating')`;
  }

  async listGradeCases(session: SmisSession, activeAppointment?: Appointment) {
    const appointment = await this.resolveActiveAppointment(
      session.personId,
      'HeadOfGrade',
      activeAppointment,
    );
    if (!appointment.gradeId) return { cases: [], students: [], academicYears: [] };

    const [allCases, enrollments, academicYears] = await Promise.all([
      this.prisma.disciplinaryCase.findMany({
        where: {
          student: { enrollments: { some: { gradeId: appointment.gradeId } } },
        },
        include: { student: { select: { studentCode: true, person: { select: { firstName: true, lastName: true } } } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.gradeRoster(appointment.gradeId),
      this.prisma.academicYear.findMany({ orderBy: { startDate: 'desc' } }),
    ]);

    return {
      cases: allCases.map((c) => ({
        id: c.id,
        studentId: c.studentId,
        studentCode: c.student.studentCode,
        studentName: `${c.student.person.firstName} ${c.student.person.lastName}`.trim(),
        severity: c.severity,
        status: c.status,
        summary: c.summary,
        createdAt: c.createdAt.toISOString(),
      })),
      students: enrollments.map((e) => ({
        studentId: e.student_id,
        studentEnrollmentId: e.id,
        studentCode: e.student_code,
        studentName: `${e.first_name ?? ''} ${e.last_name ?? ''}`.trim(),
      })),
      academicYears,
    };
  }

  async createGradeCase(
    dto: { studentId: string; academicYearId?: string; severity: DisciplinarySeverity; summary: string },
    session: SmisSession,
    activeAppointment?: Appointment,
  ) {
    const appointment = await this.resolveActiveAppointment(
      session.personId,
      'HeadOfGrade',
      activeAppointment,
    );
    const enrollment = await this.prisma.studentEnrollment.findFirst({
      where: { studentId: dto.studentId, gradeId: appointment.gradeId! },
    });
    if (!enrollment) {
      throw Errors.forbidden(
        'Head of Grade may only record cases for students enrolled in their appointed grade.',
      );
    }

    const yearId = dto.academicYearId || enrollment.academicYearId;
    return await this.disciplinary.recordCase(
      {
        studentId: dto.studentId,
        academicYearId: yearId,
        severity: dto.severity,
        summary: dto.summary,
      },
      session.userId,
    );
  }

  async transitionGradeCase(
    caseId: string,
    dto: { newStatus: DisciplinaryStatus; notes?: string },
    session: SmisSession,
    activeAppointment?: Appointment,
  ) {
    const appointment = await this.resolveActiveAppointment(
      session.personId,
      'HeadOfGrade',
      activeAppointment,
    );
    const inGrade$ = eager(() =>
      this.prisma.studentEnrollment.findFirst({
        where: { student: { disciplinaryCases: { some: { id: caseId } } }, gradeId: appointment.gradeId! },
      }),
    );
    const existing = await this.prisma.disciplinaryCase.findUnique({
      where: { id: caseId },
    });
    if (!existing) throw Errors.notFound(`Disciplinary case ${caseId} not found.`);

    const inGrade = await inGrade$;
    if (!inGrade) {
      throw Errors.forbidden('Disciplinary case belongs to a student outside your appointed grade.');
    }

    return await this.disciplinary.transitionStatus(
      { caseId, newStatus: dto.newStatus, notes: dto.notes },
      session.userId,
    );
  }

  /** One submission's student lines, for the Head of Grade's own grade only (loaded when the row is expanded). */
  async getGradeSubmissionLines(session: SmisSession, submissionId: string, activeAppointment?: Appointment) {
    const appointment = await this.resolveActiveAppointment(session.personId, 'HeadOfGrade', activeAppointment);
    if (!appointment.gradeId || !/^[0-9a-f-]{36}$/i.test(submissionId)) throw Errors.notFound('Submission not found.');
    const rows = await this.prisma.$queryRaw<
      Array<{ id: string; enrollment_id: string; student_code: string | null; name: string | null; score: number; breakdown: any }>
    >`
      SELECT l.id::text, l.student_enrollment_id::text AS enrollment_id, st.student_code,
             trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')) AS name,
             l.total_weighted_score::float8 AS score,
             l.component_breakdown_json AS breakdown
      FROM mark_submission ms
      JOIN section sec ON sec.id = ms.section_id AND sec.grade_id = ${appointment.gradeId}::uuid
      JOIN mark_submission_line l ON l.mark_submission_id = ms.id
      LEFT JOIN student_enrollment se ON se.id = l.student_enrollment_id
      LEFT JOIN student st ON st.id = se.student_id
      LEFT JOIN person p ON p.id = st.person_id
      WHERE ms.id = ${submissionId}::uuid
      ORDER BY p.first_name, p.last_name`;
    if (rows.length === 0) {
      // An empty sheet of this grade, or a submission outside it (answered the same way: not found).
      const own = await this.prisma.$queryRaw<Array<{ ok: number }>>`
        SELECT 1 AS ok FROM mark_submission ms JOIN section sec ON sec.id = ms.section_id
        WHERE ms.id = ${submissionId}::uuid AND sec.grade_id = ${appointment.gradeId}::uuid`;
      if (own.length === 0) throw Errors.notFound('Submission not found.');
    }
    return {
      submissionId,
      lines: rows.map((r) => ({
        id: r.id,
        studentEnrollmentId: r.enrollment_id,
        studentCode: r.student_code || r.enrollment_id,
        studentName: r.name || 'Student',
        totalWeightedScore: Number(r.score),
        componentBreakdown: r.breakdown ?? null,
      })),
    };
  }

  async getGradeAcademics(session: SmisSession, activeAppointment?: Appointment) {
    const appointment = await this.resolveActiveAppointment(
      session.personId,
      'HeadOfGrade',
      activeAppointment,
    );
    if (!appointment.gradeId) return { submissions: [], sectionSummaries: [] };

    const [sections, subjects, publications, currRows, submissions, activeAssignments] = await Promise.all([
      this.prisma.section.findMany({
        where: { gradeId: appointment.gradeId },
        include: { grade: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.subject.findMany({ where: { isActive: true }, orderBy: { name: 'asc' }, take: 200 }),
      this.prisma.resultPublication.findMany({
        where: { gradeId: appointment.gradeId, isCurrent: true },
        orderBy: { publishedAt: 'desc' },
        take: 100,
      }),
      typeof (this.prisma as any).curriculum?.findMany === 'function'
        ? this.prisma.curriculum.findMany({
            where: { gradeId: appointment.gradeId, isActive: true, subject: { isActive: true } },
            select: { academicYearId: true, sectionId: true, streamId: true, subjectId: true },
            take: 1000,
          })
        : Promise.resolve([]),
      // Lines are not sent here (they were most of a 0.5 MB response): the page loads one submission's lines when
      // it is expanded (getGradeSubmissionLines). Count, average and the people's names come with each row.
      this.prisma.$queryRaw<
        Array<{
          id: string; examinationId: string; sectionId: string; subjectId: string; submittedByUserId: string; status: string;
          submittedAt: Date | null; createdAt: Date; examinationName: string; submittedByName: string | null;
          studentCount: number; average: number | null;
          approvals: Array<{ id: string; approvalStage: string; decision: string; comments: string | null; createdAt: string; approverName: string | null }>;
        }>
      >`
        SELECT ms.id, ms.examination_id AS "examinationId", ms.section_id AS "sectionId", ms.subject_id AS "subjectId",
               ms.submitted_by_user_id AS "submittedByUserId", ms.status, ms.submitted_at AS "submittedAt", ms.created_at AS "createdAt",
               ex.name AS "examinationName",
               COALESCE(NULLIF(concat_ws(' ', NULLIF(sp.first_name, ''), NULLIF(sp.last_name, '')), ''), su.username) AS "submittedByName",
               COALESCE(ln.n, 0) AS "studentCount", ln.average,
               COALESCE((
                 SELECT json_agg(json_build_object(
                          'id', ma.id, 'approvalStage', ma.approval_stage, 'decision', ma.decision, 'comments', ma.comments,
                          'createdAt', ma.created_at,
                          'approverName', COALESCE(NULLIF(concat_ws(' ', NULLIF(ap.first_name, ''), NULLIF(ap.last_name, '')), ''), au.username)
                        ) ORDER BY ma.created_at DESC)
                   FROM mark_approval ma
                   LEFT JOIN user_account au ON au.id = ma.approver_user_id
                   LEFT JOIN person ap ON ap.id = au.person_id
                  WHERE ma.mark_submission_id = ms.id
               ), '[]'::json) AS approvals
          FROM mark_submission ms
          JOIN section sec ON sec.id = ms.section_id AND sec.grade_id = ${appointment.gradeId}::uuid
          JOIN examination ex ON ex.id = ms.examination_id
          LEFT JOIN user_account su ON su.id = ms.submitted_by_user_id
          LEFT JOIN person sp ON sp.id = su.person_id
          LEFT JOIN LATERAL (
            SELECT count(*)::int AS n, avg(l.total_weighted_score)::float8 AS average
              FROM mark_submission_line l WHERE l.mark_submission_id = ms.id
          ) ln ON TRUE
         ORDER BY ms.created_at DESC
         LIMIT 250`,
      this.prisma.$queryRaw<Array<{ sectionId: string; subjectId: string; firstName: string | null; lastName: string | null }>>`
        SELECT ta.section_id AS "sectionId", ta.subject_id AS "subjectId", p.first_name AS "firstName", p.last_name AS "lastName"
          FROM teacher_assignment ta
          JOIN section sec ON sec.id = ta.section_id AND sec.grade_id = ${appointment.gradeId}::uuid
          JOIN employee e ON e.id = ta.employee_id
          JOIN person p ON p.id = e.person_id
         WHERE ta.is_active
         ORDER BY ta.id
         LIMIT 500`,
    ]);
    const sectionMap = new Map(sections.map((s) => [s.id, `${s.grade.name}-${s.name}`]));

    const subjectMap = new Map(subjects.map((s) => [s.id, s.name]));

    const ascendingSubs = [...submissions].reverse();
    const versionGroups = new Map<string, number>();
    const versionById = new Map<string, number>();
    for (const s of ascendingSubs) {
      const k = `${s.examinationId}::${s.sectionId}::${s.subjectId}`;
      const v = (versionGroups.get(k) || 0) + 1;
      versionGroups.set(k, v);
      versionById.set(s.id, v);
    }

    const formattedSubmissions = submissions.map((s) => {
      const studentCount = Number(s.studentCount);
      const averageScore = studentCount > 0 && s.average != null ? Math.round(s.average * 10) / 10 : 0;
      return {
        id: s.id,
        versionNo: versionById.get(s.id) || 1,
        examinationId: s.examinationId,
        examinationName: s.examinationName,
        sectionId: s.sectionId,
        sectionName: sectionMap.get(s.sectionId) || s.sectionId,
        subjectId: s.subjectId,
        subjectName: subjectMap.get(s.subjectId) || s.subjectId,
        submittedByName: s.submittedByName || 'Teacher',
        status: s.status,
        studentCount,
        averageScore,
        isSelfSubmission: s.submittedByUserId === session.userId,
        submittedAt: (s.submittedAt || s.createdAt).toISOString(),
        approvals: s.approvals.map((a) => ({
          id: a.id,
          approvalStage: a.approvalStage,
          decision: a.decision,
          comments: a.comments,
          approverName: a.approverName || 'Reviewer',
          createdAt: new Date(a.createdAt).toISOString(),
        })),
      };
    });

    // Pre-index submissions, publications, and assignments in O(1) Maps instead of nested .filter()/.find().
    const subsBySectionName = new Map<string, typeof formattedSubmissions>();
    for (const sub of formattedSubmissions) {
      const list = subsBySectionName.get(sub.sectionName) ?? [];
      list.push(sub);
      subsBySectionName.set(sub.sectionName, list);
    }
    const pubVersionByExamId = new Map<string, number>();
    for (const p of publications) {
      if (!pubVersionByExamId.has(p.examinationId)) pubVersionByExamId.set(p.examinationId, p.versionNo);
    }
    const assignmentByPair = new Map<string, (typeof activeAssignments)[number]>();
    for (const a of activeAssignments) {
      const key = `${a.sectionId}::${a.subjectId}`;
      if (!assignmentByPair.has(key)) assignmentByPair.set(key, a);
    }

    const sectionSummaries = sections.map((sec) => {
      const secSubs = subsBySectionName.get(`${sec.grade.name}-${sec.name}`) ?? [];
      const avg =
        secSubs.length > 0
          ? Math.round((secSubs.reduce((a, b) => a + b.averageScore, 0) / secSubs.length) * 10) / 10
          : 0;
      return {
        sectionId: sec.id,
        sectionName: `${sec.grade.name}-${sec.name}`,
        submissionCount: secSubs.length,
        subjectApprovedCount: secSubs.filter((s) => s.status === 'SubjectApproved').length,
        gradeApprovedCount: secSubs.filter((s) => ['GradeApproved', 'Published'].includes(s.status)).length,
        averageScore: avg,
      };
    });

    // Grade-level assessment/result packages grouped by examination
    const examPackagesMap = new Map<
      string,
      {
        examinationId: string;
        examinationName: string;
        submittedCount: number;
        subjectApprovedCount: number;
        gradeApprovedCount: number;
        publishedCount: number;
        returnedCount: number;
        latestPublicationVersion: number | null;
      }
    >();
    for (const sub of formattedSubmissions) {
      const pkg = examPackagesMap.get(sub.examinationId) || {
        examinationId: sub.examinationId,
        examinationName: sub.examinationName,
        submittedCount: 0,
        subjectApprovedCount: 0,
        gradeApprovedCount: 0,
        publishedCount: 0,
        returnedCount: 0,
        latestPublicationVersion: pubVersionByExamId.get(sub.examinationId) ?? null,
      };
      if (sub.status === 'Submitted') pkg.submittedCount += 1;
      else if (sub.status === 'SubjectApproved') pkg.subjectApprovedCount += 1;
      else if (sub.status === 'GradeApproved') pkg.gradeApprovedCount += 1;
      else if (sub.status === 'Published') pkg.publishedCount += 1;
      else if (sub.status === 'ReturnedToTeacher' || sub.status === 'ReturnedToDeptHead') pkg.returnedCount += 1;
      examPackagesMap.set(sub.examinationId, pkg);
    }

    // Grade teacher assignment coverage matrix derived strictly from active grade/stream Curriculum (not unrelated subjects)
    const subjectById = new Map(subjects.map((s) => [s.id, s]));
    const coverageMatrix: {
      sectionId: string;
      sectionName: string;
      subjectId: string;
      subjectName: string;
      teacherName: string | null;
      isCovered: boolean;
    }[] = [];
    const seenPairs = new Set<string>();
    for (const sec of sections) {
      if ((sec as any).isActive === false) continue;
      const applicableSubjIds =
        currRows.length > 0
          ? currRows
              .filter(
                (c: any) =>
                  c.academicYearId === sec.academicYearId &&
                  (!c.sectionId || c.sectionId === sec.id) &&
                  (c.streamId === null || c.streamId === (sec as any).streamId),
              )
              .map((c: any) => c.subjectId)
          : subjects.map((s) => s.id);
      for (const sid of applicableSubjIds) {
        const subj = subjectById.get(sid);
        if (!subj) continue;
        const pairKey = `${sec.id}::${subj.id}`;
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);
        const match = assignmentByPair.get(pairKey);
        coverageMatrix.push({
          sectionId: sec.id,
          sectionName: `${sec.grade.name}-${sec.name}`,
          subjectId: subj.id,
          subjectName: subj.name,
          teacherName: match
            ? [match.firstName, match.lastName].filter(Boolean).join(' ')
            : null,
          isCovered: Boolean(match),
        });
      }
    }

    const approvalHistory = formattedSubmissions
      .flatMap((s) =>
        s.approvals.map((a) => ({
          ...a,
          submissionId: s.id,
          examinationName: s.examinationName,
          sectionName: s.sectionName,
          subjectName: s.subjectName,
        })),
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 50);

    return {
      submissions: formattedSubmissions,
      sectionSummaries,
      gradePackages: [...examPackagesMap.values()],
      teacherCoverage: {
        totalExpectedSlots: coverageMatrix.length,
        coveredSlotsCount: coverageMatrix.filter((c) => c.isCovered).length,
        coveragePercent:
          coverageMatrix.length > 0
            ? Math.round((coverageMatrix.filter((c) => c.isCovered).length / coverageMatrix.length) * 100)
            : 100,
        uncoveredSlots: coverageMatrix.filter((c) => !c.isCovered),
      },
      approvalHistory,
    };
  }

  /**
   * Head of Grade review of the semester ranking before forwarding to the Registrar. Uses the same rule as
   * published results: students of this grade, year and semester; the average over every course the student
   * is registered in for the semester; ties share a rank (1, 2, 2, 4); only students with every course
   * approved are ranked. Built from mark sheets the Department Head has approved (or later), so it is a
   * provisional rank until the Registrar publishes.
   */
  async getGradeRankPreview(examinationId: string, session: SmisSession, activeAppointment?: Appointment) {
    const appointment = await this.resolveActiveAppointment(session.personId, 'HeadOfGrade', activeAppointment);
    if (!appointment.gradeId) throw Errors.forbidden('You have no grade assigned.');
    if (!examinationId) throw Errors.validation('Choose an examination.');
    const term$ = eager(() =>
      this.prisma.$queryRaw<Array<{ name: string; sequenceNo: number }>>`
        SELECT t.name, t.sequence_no AS "sequenceNo" FROM term t
        WHERE t.id = (SELECT e.term_id FROM examination e WHERE e.id = ${examinationId}::uuid)`,
    );
    const exam = await this.prisma.examination.findUnique({
      where: { id: examinationId },
      select: { id: true, name: true, gradeId: true, academicYearId: true, termId: true },
    });
    if (!exam || exam.gradeId !== appointment.gradeId) throw Errors.notFound('Examination not found for your grade.');
    const term = (await term$)[0] ?? null;
    const semester = semesterForTerm(term);
    if (!semester) throw Errors.validation('The examination term is not a semester.');

    const [lines, expected, sheets] = await Promise.all([
      this.prisma.$queryRaw<Array<{ enrollment_id: string; subject_id: string; total: string }>>`
        WITH latest AS (
          SELECT DISTINCT ON (ms.section_id, ms.subject_id) ms.id, ms.status
          FROM mark_submission ms JOIN section sec ON sec.id = ms.section_id
          WHERE ms.examination_id = ${exam.id}::uuid AND sec.grade_id = ${exam.gradeId}::uuid
          ORDER BY ms.section_id, ms.subject_id, ms.created_at DESC
        )
        SELECT l.student_enrollment_id::text AS enrollment_id, ms.subject_id::text AS subject_id,
               l.total_weighted_score::text AS total
        FROM latest JOIN mark_submission ms ON ms.id = latest.id
        JOIN mark_submission_line l ON l.mark_submission_id = latest.id
        WHERE latest.status IN ('SubjectApproved', 'GradeApproved', 'Published')`,
      this.prisma.$queryRaw<
        Array<{ enrollment_id: string; courses: number; subjects: string[]; student_code: string; first_name: string | null; last_name: string | null; section_name: string | null }>
      >`
        SELECT se.id::text AS enrollment_id, count(DISTINCT cr.subject_id)::int AS courses,
               array_agg(DISTINCT cr.subject_id::text) AS subjects, st.student_code,
               p.first_name, p.last_name, sec.name AS section_name
        FROM course_registration cr
        JOIN student_enrollment se ON se.id = cr.student_enrollment_id
        JOIN student st ON st.id = se.student_id
        JOIN person p ON p.id = st.person_id
        LEFT JOIN section sec ON sec.id = se.section_id
        WHERE cr.academic_year_id = ${exam.academicYearId}::uuid AND cr.grade_id = ${exam.gradeId}::uuid
          AND cr.semester = ${semester} AND cr.status = 'Registered'
          AND se.status IN ('Active', 'Repeating')
        GROUP BY se.id, st.student_code, p.first_name, p.last_name, sec.name`,
      this.prisma.$queryRaw<Array<{ status: string; n: number }>>`
        WITH latest AS (
          SELECT DISTINCT ON (ms.section_id, ms.subject_id) ms.status
          FROM mark_submission ms JOIN section sec ON sec.id = ms.section_id
          WHERE ms.examination_id = ${exam.id}::uuid AND sec.grade_id = ${exam.gradeId}::uuid
          ORDER BY ms.section_id, ms.subject_id, ms.created_at DESC
        )
        SELECT status, count(*)::int AS n FROM latest GROUP BY status`,
    ]);

    // Only lines of courses the student is registered in count; another course never stands in for a missing one.
    const registeredBy = new Map(expected.map((e) => [e.enrollment_id, new Set(e.subjects ?? [])]));
    const totals = new Map<string, { sum: number; count: number }>();
    for (const l of lines) {
      if (!registeredBy.get(l.enrollment_id)?.has(l.subject_id)) continue;
      const t = totals.get(l.enrollment_id) ?? { sum: 0, count: 0 };
      t.sum += Number(l.total);
      t.count += 1;
      totals.set(l.enrollment_id, t);
    }
    const averages = new Map<string, number>();
    for (const e of expected) {
      const t = totals.get(e.enrollment_id);
      if (t && e.courses > 0 && t.count >= e.courses) averages.set(e.enrollment_id, round2(t.sum / e.courses));
    }
    const ranks = competitionRanks(averages);
    const students = expected
      .map((e) => {
        const t = totals.get(e.enrollment_id);
        return {
          studentEnrollmentId: e.enrollment_id,
          studentCode: e.student_code,
          studentName: [e.first_name, e.last_name].filter(Boolean).join(' ') || 'Student',
          sectionName: e.section_name,
          coursesRegistered: e.courses,
          coursesApproved: t?.count ?? 0,
          totalMarks: t ? round2(t.sum) : null,
          average: averages.get(e.enrollment_id) ?? null,
          rank: ranks.get(e.enrollment_id) ?? null,
        };
      })
      .sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || a.studentName.localeCompare(b.studentName));
    const sheetCount = (st: string[]) => sheets.filter((x) => st.includes(x.status)).reduce((n, x) => n + x.n, 0);

    return {
      examinationId: exam.id,
      examinationName: exam.name,
      semester,
      provisional: true,
      sheets: {
        approved: sheetCount(['SubjectApproved', 'GradeApproved', 'Published']),
        waitingForDepartment: sheetCount(['Submitted', 'ReturnedToDeptHead']),
        withTeachers: sheetCount(['ReturnedToTeacher']),
      },
      studentsInGrade: expected.length,
      rankedStudents: averages.size,
      students,
    };
  }

  /**
   * Every grade the person currently heads (one active HeadOfGrade appointment per grade) and the appointment
   * for the requested grade (default: the guard's appointment, else the first). A Head of Grade may hold
   * Grade 9 and Grade 10 at once; each consolidated action is scoped to the grade it names.
   */
  private async resolveHeadOfGradeScope(
    personId: string,
    gradeId: string | undefined | null,
    preloaded?: Appointment,
    loaded?: ReturnType<LeadershipOpsService['loadHeadOfGradeAppointments']>,
  ): Promise<{ appointment: Appointment; grades: Array<{ id: string; name: string; appointmentId: string; sectionId: string | null }> }> {
    const [appointments, gradeRows] = await (loaded ?? this.loadHeadOfGradeAppointments(personId));
    if (appointments.length === 0) {
      throw Errors.forbidden("Action requires an active temporal appointment as 'HeadOfGrade' (IC-11).", 'APPOINTMENT_EXPIRED_OR_INACTIVE');
    }
    const gradeById = new Map(gradeRows.map((g) => [g.id, g]));
    const grades = appointments
      .map((a) => ({ id: a.gradeId!, name: gradeById.get(a.gradeId!)?.name ?? 'Grade', appointmentId: a.id, sectionId: a.sectionId ?? null, level: gradeById.get(a.gradeId!)?.gradeNumber ?? 0 }))
      .filter((g, i, all) => all.findIndex((x) => x.id === g.id) === i)
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
      .map(({ level: _level, ...g }) => g);
    let appointment: Appointment | undefined;
    if (gradeId) {
      appointment = appointments.find((a) => a.gradeId === gradeId);
      if (!appointment) throw Errors.forbidden('You are not the Head of Grade of that grade.', 'GRADE_SCOPE_MISMATCH');
    } else {
      appointment = appointments.find((a) => preloaded && a.id === preloaded.id) ?? appointments.find((a) => a.gradeId === grades[0]!.id)!;
    }
    return { appointment, grades };
  }

  /** The person's active HeadOfGrade appointments and the school's (few) grades, read together. */
  private loadHeadOfGradeAppointments(personId: string) {
    const now = new Date();
    return Promise.all([
      this.prisma.appointment.findMany({
        where: {
          employee: { personId },
          appointmentType: 'HeadOfGrade',
          status: 'Active',
          startDate: { lte: now },
          endDate: { gte: now },
          gradeId: { not: null },
        },
        orderBy: { startDate: 'asc' },
        take: 20,
      }),
      this.prisma.grade.findMany({ select: { id: true, name: true, gradeNumber: true } }),
    ]);
  }

  /** Examinations of the Head of Grade's grade (optionally one academic year), with their semester. */
  async listGradeConsolidatedExaminations(
    session: SmisSession,
    academicYearId?: string,
    activeAppointment?: Appointment,
    gradeId?: string,
  ) {
    // The grade the scope will most likely confirm; its examinations are discarded if it confirms another one.
    const likelyGradeId = gradeId || activeAppointment?.gradeId;
    const early = likelyGradeId ? eager(() => this.consolidated!.listExaminations(likelyGradeId, academicYearId || undefined)) : null;
    const years$ = eager(() =>
      this.prisma.academicYear.findMany({ select: { id: true, name: true, code: true, status: true, isCurrent: true }, orderBy: { startDate: 'desc' }, take: 50 }),
    );
    const { appointment, grades } = await this.resolveHeadOfGradeScope(session.personId, gradeId, activeAppointment);
    const [examinations, years] = await Promise.all([
      early && appointment.gradeId === likelyGradeId
        ? early
        : this.consolidated!.listExaminations(appointment.gradeId!, academicYearId || undefined),
      years$,
    ]);
    return {
      gradeId: appointment.gradeId,
      grades,
      academicYears: years.map((y) => ({ id: y.id, name: y.name || y.code, status: y.status, isCurrent: y.isCurrent })),
      examinations,
    };
  }

  /** The result registers (every year) of the grades this Head of Grade is responsible for, and nothing else. */
  async getGradeRegister(session: SmisSession, query: RegisterQuery, activeAppointment?: Appointment) {
    if (query.gradeId && !/^[0-9a-f-]{36}$/i.test(query.gradeId)) throw Errors.validation('gradeId must be a UUID.');
    const { appointment, grades } = await this.resolveHeadOfGradeScope(session.personId, query.gradeId, activeAppointment);
    const result = await this.registers!.read(
      { ...query, gradeId: appointment.gradeId! },
      { gradeIds: [appointment.gradeId!], sectionId: appointment.sectionId ?? null },
    );
    return { ...result, grades };
  }

  /**
   * The Head of Grade's academic-year results table: First Semester, Second Semester and Average per subject of
   * every student of a section, with totals, averages and ranks, calculated from the marks received from the
   * teachers (Department-Head-approved sheets), the Registrar's published results and previous-school records.
   */
  async getGradeYearResults(
    session: SmisSession,
    query: { academicYearId?: string; gradeId?: string; sectionId?: string },
    activeAppointment?: Appointment,
  ) {
    for (const [k, v] of Object.entries(query)) {
      if (v && !/^[0-9a-f-]{36}$/i.test(v)) throw Errors.validation(`${k} must be a UUID.`);
    }
    const currentYearId$ = query.academicYearId ? null : eager(() => this.yearResults!.currentYearId());
    const { appointment, grades } = await this.resolveHeadOfGradeScope(session.personId, query.gradeId, activeAppointment);
    if (appointment.sectionId && query.sectionId && query.sectionId !== appointment.sectionId) {
      throw Errors.forbidden('You are Head of Grade for another section of this grade.', 'GRADE_SCOPE_MISMATCH');
    }
    const yearId = query.academicYearId || (await currentYearId$!);
    const [table, years] = await Promise.all([
      this.yearResults!.build(yearId, appointment.gradeId!, true),
      this.yearResults!.yearsForGrade(appointment.gradeId!),
    ]);
    const sliced = this.yearResults!.slice(table, { sectionId: appointment.sectionId || query.sectionId || null });
    const sections = appointment.sectionId ? sliced.sections.filter((x) => x.id === appointment.sectionId) : sliced.sections;
    // Without a chosen section the first one is shown: a whole grade at once is too large to read.
    if (!sliced.sectionId && sections[0]) {
      return { ...this.yearResults!.slice(table, { sectionId: sections[0].id }), sections, grades, years };
    }
    return { ...sliced, sections, grades, years };
  }

  /**
   * The year results a teacher may see: the sections and subjects they teach. A Department Head also sees every
   * section where a subject of their department is taught, limited to the department's subjects. A Head of Grade
   * uses the grade view instead.
   */
  async getTeachingYearResults(session: SmisSession, query: { academicYearId?: string; sectionId?: string }) {
    for (const [k, v] of Object.entries(query)) {
      if (v && !/^[0-9a-f-]{36}$/i.test(v)) throw Errors.validation(`${k} must be a UUID.`);
    }
    const yearId = query.academicYearId || (await this.yearResults!.currentYearId());
    const taught$ = eager(() => this.prisma.$queryRaw<Array<{ section_id: string; section_name: string | null; grade_id: string; grade_name: string | null; subject_id: string }>>`
      SELECT DISTINCT ta.section_id::text, s.name AS section_name, g.id::text AS grade_id, g.name AS grade_name, ta.subject_id::text
      FROM teacher_assignment ta JOIN section s ON s.id = ta.section_id JOIN grade g ON g.id = s.grade_id
      WHERE ta.employee_id = (SELECT e.id FROM employee e WHERE e.person_id = ${session.personId}::uuid)
        AND ta.is_active AND ta.academic_year_id = ${yearId}::uuid`);
    const now = Date.now();
    const departmentIds = (session.appointments ?? [])
      .filter((a) => a.appointmentType === 'DepartmentHead' && a.status === 'Active' && a.departmentId &&
        new Date(a.startDate).getTime() <= now && new Date(a.endDate).getTime() >= now)
      .map((a) => a.departmentId!);
    const ofDepartment$ = departmentIds.length > 0
      ? eager(() => this.prisma.$queryRaw<Awaited<typeof taught$>>`
        SELECT DISTINCT r.section_id::text, s.name AS section_name, g.id::text AS grade_id, g.name AS grade_name, r.subject_id::text
        FROM course_registration r JOIN subject sub ON sub.id = r.subject_id
        JOIN section s ON s.id = r.section_id JOIN grade g ON g.id = s.grade_id
        WHERE r.academic_year_id = ${yearId}::uuid AND r.status <> 'Dropped' AND sub.department_id = ANY(${departmentIds}::uuid[])`)
      : [];
    const scopes = (await Promise.all([taught$, ofDepartment$])).flat();
    const bySection = new Map<string, { id: string; name: string; gradeId: string; gradeName: string | null; subjectIds: Set<string> }>();
    for (const r of scopes) {
      const e = bySection.get(r.section_id) ?? { id: r.section_id, name: r.section_name ?? 'Section', gradeId: r.grade_id, gradeName: r.grade_name, subjectIds: new Set<string>() };
      e.subjectIds.add(r.subject_id);
      bySection.set(r.section_id, e);
    }
    const sections = [...bySection.values()].sort((a, b) => `${a.gradeName} ${a.name}`.localeCompare(`${b.gradeName} ${b.name}`));
    const sectionList = sections.map((x) => ({ id: x.id, name: x.name, gradeId: x.gradeId, gradeName: x.gradeName }));
    if (query.sectionId && !bySection.has(query.sectionId)) {
      throw Errors.forbidden('You do not teach in that section.', 'SECTION_SCOPE_MISMATCH');
    }
    const chosen = query.sectionId ? bySection.get(query.sectionId)! : sections[0];
    if (!chosen) return { academicYearId: yearId, sections: sectionList, table: null };
    const table = await this.yearResults!.build(yearId, chosen.gradeId, true);
    return { academicYearId: yearId, sections: sectionList, table: this.yearResults!.slice(table, { sectionId: chosen.id, subjectIds: chosen.subjectIds }) };
  }

  /**
   * The result register for a teacher: the students of the sections they teach and only the subjects they teach there
   * (a Department Head also reads the department's subjects), in every academic year they taught.
   */
  async getTeachingRegister(session: SmisSession, query: RegisterQuery) {
    const now = Date.now();
    const departmentIds = (session.appointments ?? [])
      .filter((a) => a.appointmentType === 'DepartmentHead' && a.status === 'Active' && a.departmentId &&
        new Date(a.startDate).getTime() <= now && new Date(a.endDate).getTime() >= now)
      .map((a) => a.departmentId!);
    const listed$ = eager(() => this.registers!.list());
    const scopes = await this.prisma.$queryRaw<Array<{ year_id: string; section_id: string; grade_id: string; subject_id: string }>>`
      SELECT DISTINCT ta.academic_year_id::text AS year_id, ta.section_id::text, s.grade_id::text, ta.subject_id::text
      FROM teacher_assignment ta
      JOIN section s ON s.id = ta.section_id
      JOIN subject sub ON sub.id = ta.subject_id
      WHERE (ta.is_active AND ta.employee_id = (SELECT e.id FROM employee e WHERE e.person_id = ${session.personId}::uuid))
         OR sub.department_id = ANY(${departmentIds}::uuid[])
      UNION
      SELECT DISTINCT r.academic_year_id::text, r.section_id::text, s.grade_id::text, r.subject_id::text
      FROM course_registration r
      JOIN subject sub ON sub.id = r.subject_id
      JOIN section s ON s.id = r.section_id
      WHERE sub.department_id = ANY(${departmentIds}::uuid[]) AND r.status <> 'Dropped'`;
    const taught = new Map<string, Set<string>>();
    for (const r of scopes) {
      const key = `${r.year_id}|${r.section_id}`;
      if (!taught.has(key)) taught.set(key, new Set());
      taught.get(key)!.add(r.subject_id);
    }
    return this.registers!.read(query, {
      gradeIds: [...new Set(scopes.map((r) => r.grade_id))],
      registerKeys: new Set(scopes.map((r) => `${r.year_id}|${r.grade_id}`)),
      taught,
    }, listed$);
  }

  /** The consolidated class results of one examination of the Head of Grade's grade (optionally one section). */
  async getGradeConsolidatedResults(
    session: SmisSession,
    query: { examinationId: string; sectionId?: string; gradeId?: string },
    activeAppointment?: Appointment,
  ) {
    const likely = {
      gradeId: query.gradeId || activeAppointment?.gradeId || null,
      sectionId: query.sectionId || activeAppointment?.sectionId || null,
    };
    const early = likely.gradeId ? eager(() => this.consolidated!.build(String(query.examinationId ?? ''), likely)) : null;
    const { appointment } = await this.resolveHeadOfGradeScope(session.personId, query.gradeId, activeAppointment);
    // An appointment limited to one section only sees that section.
    if (appointment.sectionId && query.sectionId && query.sectionId !== appointment.sectionId) {
      throw Errors.forbidden('You are Head of Grade for another section of this grade.', 'GRADE_SCOPE_MISMATCH');
    }
    const sectionId = query.sectionId || appointment.sectionId || null;
    // The results read while the scope was confirmed are used only for exactly the confirmed grade and section.
    if (early && appointment.gradeId === likely.gradeId && sectionId === likely.sectionId) return early;
    return this.consolidated!.build(String(query.examinationId ?? ''), { gradeId: appointment.gradeId, sectionId });
  }

  /**
   * The Head of Grade approves a section's consolidated results and forwards them to the Registrar: every
   * Department-Head-approved course sheet of the section moves to GradeApproved together. Refused while any
   * student of the section has a course missing or not yet approved by the Department Head.
   */
  async forwardGradeSectionResults(
    session: SmisSession,
    dto: { examinationId: string; sectionId: string; comments?: string; gradeId?: string },
    activeAppointment?: Appointment,
  ) {
    if (!dto?.sectionId) throw Errors.validation('Choose the section to forward.');
    const { appointment } = await this.resolveHeadOfGradeScope(session.personId, dto.gradeId, activeAppointment);
    if (appointment.sectionId && appointment.sectionId !== dto.sectionId) {
      throw Errors.forbidden('You are Head of Grade for another section of this grade.', 'GRADE_SCOPE_MISMATCH');
    }
    const view = await this.consolidated!.build(String(dto.examinationId ?? ''), {
      gradeId: appointment.gradeId,
      sectionId: dto.sectionId,
    });
    const readiness = view.sectionReadiness.find((r) => r.sectionId === dto.sectionId);
    if (!readiness || readiness.students === 0) throw Errors.validation('No students with registered courses in this section.');
    const incomplete = view.students.filter((s) => s.coursesRegistered > 0 && !s.complete);
    if (incomplete.length > 0) {
      const sample = incomplete
        .slice(0, 5)
        .map((s) => `${s.studentName}: ${[...s.missingCourses.map((m) => m.subjectName), ...s.issues].join(', ')}`)
        .join('; ');
      throw Errors.conflict(
        `Results cannot be forwarded yet: ${incomplete.length} student(s) have courses missing, not approved by the Department Head or with incomplete marks (${sample}${incomplete.length > 5 ? '; …' : ''}).`,
        'RESULTS_INCOMPLETE',
      );
    }
    const toApprove = view.courseSheets.filter((c) => c.sheetStatus === 'SubjectApproved' && c.markSubmissionId);
    if (toApprove.length === 0) {
      throw Errors.conflict('Nothing to forward: every course of this section is already with the Registrar or published.', 'NOTHING_TO_FORWARD');
    }
    // Separation of duties is checked for every sheet before any is approved, so the section moves as one.
    const ids = toApprove.map((c) => c.markSubmissionId!) ;
    const [sheets, ownDeptApproved] = await Promise.all([
      this.prisma.markSubmission.findMany({ where: { id: { in: ids } }, take: ids.length }),
      this.prisma.markApproval.findMany({
        where: { markSubmissionId: { in: ids }, approvalStage: 'DepartmentHead', decision: 'Approved', approverUserId: session.userId },
        select: { markSubmissionId: true },
      }),
    ]);
    const conflicts = new Set([...sheets.filter((x) => x.submittedByUserId === session.userId).map((x) => x.id), ...ownDeptApproved.map((x) => x.markSubmissionId)]);
    if (conflicts.size > 0) {
      const names = toApprove.filter((c) => conflicts.has(c.markSubmissionId!)).map((c) => c.subjectName);
      throw Errors.forbidden(
        `You submitted or approved (as Department Head) these courses, so another reviewer must approve them: ${names.join(', ')}.`,
        'SEPARATION_OF_DUTIES',
      );
    }
    const sheetById = new Map(sheets.map((x) => [x.id, x]));
    const approved: string[] = [];
    // Each sheet keeps its own transaction; a few run at a time and the first failure stops the next group.
    for (let i = 0; i < toApprove.length; i += FORWARD_CONCURRENCY) {
      const group = toApprove.slice(i, i + FORWARD_CONCURRENCY);
      const results = await Promise.allSettled(
        group.map((c) =>
          this.markVerification.reviewHeadOfGradeMarks(
            { markSubmissionId: c.markSubmissionId!, decision: 'Approved', comments: dto.comments?.trim() || undefined, appointmentId: appointment.id },
            session.userId,
            // Checked above: the section is in the appointed grade and nobody reviews their own work.
            sheetById.has(c.markSubmissionId!) ? { submission: sheetById.get(c.markSubmissionId!)!, appointmentId: appointment.id } : undefined,
          ),
        ),
      );
      const failed = results.find((x): x is PromiseRejectedResult => x.status === 'rejected');
      if (failed) throw failed.reason;
      approved.push(...group.map((c) => c.subjectName));
    }
    await this.audit.log({
      actorUserId: session.userId,
      action: 'HEAD_OF_GRADE_SECTION_FORWARDED',
      entityType: 'Examination',
      entityId: view.examination.id,
      details: { sectionId: dto.sectionId, courses: approved, students: readiness.students },
    });
    this.realtime?.publish({ domain: 'results', action: 'GRADE_RESULTS_FORWARDED' });
    this.realtime?.publish({ domain: 'academics', action: 'GRADE_RESULTS_FORWARDED' });
    this.realtime?.publish({ domain: 'registrar', action: 'GRADE_RESULTS_FORWARDED' });
    return { forwarded: approved.length, courses: approved, sectionId: dto.sectionId, examinationId: view.examination.id };
  }

  async reviewGradeMarkSubmission(
    dto: { markSubmissionId: string; decision: 'Approved' | 'Returned'; comments?: string },
    session: SmisSession,
    activeAppointment?: Appointment,
  ) {
    if (!/^[0-9a-f-]{36}$/i.test(String(dto?.markSubmissionId ?? ''))) throw Errors.validation('Choose a mark sheet.');
    const appointments$ = eager(() => this.loadHeadOfGradeAppointments(session.personId));
    const submission = await this.prisma.markSubmission.findUnique({
      where: { id: dto.markSubmissionId },
    });
    if (!submission) throw Errors.notFound(`Mark submission ${dto.markSubmissionId} not found.`);

    const section = await this.prisma.section.findUnique({ where: { id: submission.sectionId } });
    let appointment: Appointment;
    try {
      ({ appointment } = await this.resolveHeadOfGradeScope(session.personId, section?.gradeId ?? '00000000-0000-0000-0000-000000000000', activeAppointment, appointments$));
    } catch {
      throw Errors.forbidden(
        'Head of Grade may only verify mark batches belonging to their appointed grade.',
        'GRADE_SCOPE_MISMATCH',
      );
    }
    if (!section || (appointment.sectionId && appointment.sectionId !== section.id)) {
      throw Errors.forbidden('Head of Grade may only verify mark batches belonging to their appointed grade.', 'GRADE_SCOPE_MISMATCH');
    }

    // Approving sends results to the Registrar, which is only allowed once the whole section is complete:
    // every student has every registered course approved by the Department Head, with every component.
    if (dto.decision === 'Approved') {
      const view = await this.consolidated!.build(submission.examinationId, { gradeId: section.gradeId, sectionId: section.id });
      const incomplete = view.students.filter((st) => st.coursesRegistered > 0 && !st.complete);
      if (incomplete.length > 0) {
        throw Errors.conflict(
          `Section ${section.name} is not complete yet (${incomplete.length} student(s) with missing, unapproved or inconsistent courses). Review it in Consolidated results and forward the section when it is complete.`,
          'RESULTS_INCOMPLETE',
        );
      }
    }

    return await this.markVerification.reviewHeadOfGradeMarks(
      {
        markSubmissionId: dto.markSubmissionId,
        decision: dto.decision,
        comments: dto.comments,
        appointmentId: appointment.id,
      },
      session.userId,
    );
  }

  async listProbationCases(session: SmisSession, activeAppointment?: Appointment) {
    const appointment = await this.resolveActiveAppointment(
      session.personId,
      'HeadOfGrade',
      activeAppointment,
    );
    if (!appointment.gradeId) return { cases: [], students: [] };

    const [cases, enrollments] = await Promise.all([
      this.prisma.academicProbationCase.findMany({
        where: { gradeId: appointment.gradeId },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.studentEnrollment.findMany({
        where: { gradeId: appointment.gradeId, status: { in: ['Active', 'Repeating'] } },
        select: { id: true, student: { select: { studentCode: true, person: { select: { firstName: true, lastName: true } } } } },
      }),
    ]);

    const enrollmentMap = new Map(enrollments.map((e) => [e.id, e]));

    return {
      cases: cases.map((c) => {
        const enr = enrollmentMap.get(c.studentEnrollmentId);
        return {
          id: c.id,
          studentEnrollmentId: c.studentEnrollmentId,
          studentCode: enr?.student.studentCode || '',
          studentName: enr
            ? `${enr.student.person.firstName} ${enr.student.person.lastName}`.trim()
            : 'Student',
          triggerReason: c.triggerReason,
          averageScore: c.averageScore !== null ? Number(c.averageScore) : null,
          absencePercent: c.absencePercent !== null ? Number(c.absencePercent) : null,
          status: c.status,
          interventionPlan: c.interventionPlan,
          createdAt: c.createdAt.toISOString(),
        };
      }),
      students: enrollments.map((e) => ({
        studentEnrollmentId: e.id,
        studentCode: e.student.studentCode,
        studentName: `${e.student.person.firstName} ${e.student.person.lastName}`.trim(),
      })),
    };
  }

  async createProbationCase(
    dto: { studentEnrollmentId: string; triggerReason: string; interventionPlan: string; averageScore?: number },
    session: SmisSession,
    activeAppointment?: Appointment,
  ) {
    const appointment = await this.resolveActiveAppointment(
      session.personId,
      'HeadOfGrade',
      activeAppointment,
    );
    if (!dto.triggerReason?.trim() || !dto.interventionPlan?.trim()) {
      throw Errors.validation('Trigger reason and intervention plan are required.');
    }

    const enrollment = await this.prisma.studentEnrollment.findUnique({
      where: { id: dto.studentEnrollmentId },
    });
    if (!enrollment || enrollment.gradeId !== appointment.gradeId) {
      throw Errors.forbidden('Student enrollment does not belong to your appointed grade.');
    }

    // Read-only: only the absence rate is recorded on the case; alerts use the explicit alert workflow.
    const [thresholdEval, calculatedAverage] = await Promise.all([
      this.absenceThreshold.evaluateStudentAbsences(dto.studentEnrollmentId).catch(() => null),
      this.calculatedSemesterAverage(enrollment.studentId, enrollment.academicYearId),
    ]);

    const created = await this.prisma.academicProbationCase.create({
      data: {
        studentEnrollmentId: enrollment.id,
        gradeId: enrollment.gradeId,
        academicYearId: enrollment.academicYearId,
        triggerReason: dto.triggerReason.trim(),
        interventionPlan: dto.interventionPlan.trim(),
        // Calculated, never typed: the student's latest semester average from the published results.
        averageScore: calculatedAverage !== null ? new Prisma.Decimal(calculatedAverage) : null,
        absencePercent:
          thresholdEval ? new Prisma.Decimal(thresholdEval.absenceRatePercentage) : null,
        status: 'Active',
        assignedByUserId: session.userId,
      },
    });

    await this.audit.log({
      entityType: 'AcademicProbationCase',
      entityId: created.id,
      eventCategory: 'GOVERNANCE',
      action: 'ACADEMIC_PROBATION_OPENED',
      actorUserId: session.userId,
      actorCode: ActorCode.ACT_10,
      afterState: { studentEnrollmentId: enrollment.id, gradeId: enrollment.gradeId },
    });

    return created;
  }

  async updateProbationStatus(
    caseId: string,
    dto: { status: 'Active' | 'Monitoring' | 'Cleared' | 'Escalated'; interventionPlan?: string },
    session: SmisSession,
    activeAppointment?: Appointment,
  ) {
    const appointment = await this.resolveActiveAppointment(
      session.personId,
      'HeadOfGrade',
      activeAppointment,
    );
    const existing = await this.prisma.academicProbationCase.findUnique({ where: { id: caseId } });
    if (!existing) throw Errors.notFound(`Probation case ${caseId} not found.`);
    if (existing.gradeId !== appointment.gradeId) {
      throw Errors.forbidden('Probation case does not belong to your appointed grade.');
    }

    const updated = await this.prisma.academicProbationCase.update({
      where: { id: caseId },
      data: {
        status: dto.status,
        ...(dto.interventionPlan?.trim() ? { interventionPlan: dto.interventionPlan.trim() } : {}),
        reviewedAt: new Date(),
      },
    });

    await this.audit.log({
      entityType: 'AcademicProbationCase',
      entityId: caseId,
      eventCategory: 'GOVERNANCE',
      action: 'ACADEMIC_PROBATION_UPDATED',
      actorUserId: session.userId,
      actorCode: ActorCode.ACT_10,
      beforeState: { status: existing.status },
      afterState: { status: dto.status },
    });

    return updated;
  }

  async getGradeAttendanceOverview(session: SmisSession, activeAppointment?: Appointment) {
    const appointment = await this.resolveActiveAppointment(
      session.personId,
      'HeadOfGrade',
      activeAppointment,
    );
    if (!appointment.gradeId) return { sections: [], flaggedStudents: [] };

    const sections = await this.prisma.section.findMany({
      where: { gradeId: appointment.gradeId },
      include: { grade: true },
      orderBy: { name: 'asc' },
    });

    const sectionStats = [];
    const flaggedStudents = [];

    // Read-only dashboard: viewing it never records alerts or emails guardians (explicit workflow:
    // POST /attendance/thresholds/section/:sectionId/alerts). Both reads cover every section at once
    // instead of two queries per student, section after section.
    const sectionIds = sections.map((sec) => sec.id);
    const [groupedAll, flaggedBySection] = await Promise.all([
      sectionIds.length > 0
        ? this.prisma.attendanceRecord.groupBy({
            by: ['sectionId', 'status'],
            where: { sectionId: { in: sectionIds } },
            _count: { id: true },
          })
        : Promise.resolve([] as Array<{ sectionId: string; status: string; _count: { id: number } }>),
      this.absenceThreshold.scanSectionsAbsenceThresholds(sectionIds).catch((err: any) => {
        Logger.warn(`Grade attendance threshold scan failed: ${err?.message || err}`, 'LeadershipOpsService');
        return new Map<string, Awaited<ReturnType<AttendanceAbsenceThresholdService['scanSectionAbsenceThresholds']>>>();
      }),
    ]);

    for (const sec of sections) {
      const grouped = groupedAll.filter((g) => g.sectionId === sec.id);
      const thresholdRows = flaggedBySection.get(sec.id) ?? [];

      const countByStatus = new Map(grouped.map((g) => [g.status, g._count.id]));
      const total = grouped.reduce((sum, g) => sum + g._count.id, 0);
      const present = (countByStatus.get('Present') || 0) + (countByStatus.get('Late') || 0);
      const unexcused = countByStatus.get('AbsentUnexcused') || 0;
      const excused = countByStatus.get('AbsentExcused') || 0;

      sectionStats.push({
        sectionId: sec.id,
        sectionName: `${sec.grade.name}-${sec.name}`,
        totalRecords: total,
        attendanceRatePercent: total > 0 ? Math.round((present / total) * 100) : 100,
        unexcusedAbsences: unexcused,
        excusedAbsences: excused,
        alertStudentsCount: thresholdRows.length,
      });

      for (const flag of thresholdRows) {
        flaggedStudents.push({
          ...flag,
          sectionName: `${sec.grade.name}-${sec.name}`,
        });
      }
    }

    return { sections: sectionStats, flaggedStudents };
  }

  async listGradeSections(session: SmisSession, activeAppointment?: Appointment) {
    const appointment = await this.resolveActiveAppointment(
      session.personId,
      'HeadOfGrade',
      activeAppointment,
    );
    if (!appointment.gradeId) return { sections: [], enrollments: [] };

    const [sections, enrollments] = await Promise.all([
      this.prisma.section.findMany({
        where: { gradeId: appointment.gradeId },
        include: { grade: true, stream: true, classroom: true },
        orderBy: { name: 'asc' },
      }),
      this.gradeRoster(appointment.gradeId),
    ]);

    const countBySection = new Map<string, number>();
    const maleBySection = new Map<string, number>();
    const femaleBySection = new Map<string, number>();

    for (const e of enrollments) {
      if (!e.section_id) continue;
      countBySection.set(e.section_id, (countBySection.get(e.section_id) || 0) + 1);
      // Stored as 'Male' / 'Female' / 'UNSPECIFIED'; this used to compare with 'MALE', so every student counted as female.
      const g = (e.gender ?? '').toUpperCase();
      if (g === 'MALE') {
        maleBySection.set(e.section_id, (maleBySection.get(e.section_id) || 0) + 1);
      } else if (g === 'FEMALE') {
        femaleBySection.set(e.section_id, (femaleBySection.get(e.section_id) || 0) + 1);
      }
    }

    return {
      sections: sections.map((s) => ({
        id: s.id,
        name: `${s.grade.name}-${s.name}`,
        rawName: s.name,
        streamName: s.stream?.name || 'General',
        roomCode: s.classroom?.roomCode || 'Unassigned',
        capacity: s.capacity,
        enrolledCount: countBySection.get(s.id) || 0,
        maleCount: maleBySection.get(s.id) || 0,
        femaleCount: femaleBySection.get(s.id) || 0,
      })),
      enrollments: enrollments.map((e) => ({
        id: e.id,
        studentCode: e.student_code,
        studentName: `${e.first_name ?? ''} ${e.last_name ?? ''}`.trim(),
        gender: e.gender,
        sectionId: e.section_id,
      })),
    };
  }

  async reassignStudentSection(
    dto: { studentEnrollmentId: string; targetSectionId: string },
    session: SmisSession,
    activeAppointment?: Appointment,
  ) {
    const appointment = await this.resolveActiveAppointment(
      session.personId,
      'HeadOfGrade',
      activeAppointment,
    );
    const [enrollment, targetSection] = await Promise.all([
      this.prisma.studentEnrollment.findUnique({ where: { id: dto.studentEnrollmentId } }),
      this.prisma.section.findUnique({ where: { id: dto.targetSectionId } }),
    ]);
    if (!enrollment || enrollment.gradeId !== appointment.gradeId) {
      throw Errors.forbidden('Student enrollment is outside your appointed grade.');
    }
    if (!targetSection || targetSection.gradeId !== appointment.gradeId) {
      throw Errors.forbidden('Target section is outside your appointed grade.');
    }
    if (targetSection.academicYearId !== enrollment.academicYearId) {
      throw Errors.validation('Target section does not belong to the student’s enrolled academic year.');
    }
    if (targetSection.streamId && enrollment.streamId && targetSection.streamId !== enrollment.streamId) {
      throw Errors.validation('Target section belongs to a different academic stream than the student.');
    }

    const currentInTarget = await this.prisma.studentEnrollment.count({
      where: {
        sectionId: targetSection.id,
        academicYearId: targetSection.academicYearId,
        status: { in: ['Active', 'Repeating'] },
      },
    });
    if (currentInTarget >= targetSection.capacity) {
      throw Errors.conflict(`Section ${targetSection.name} is at full capacity (${targetSection.capacity}).`);
    }

    const updated =
      typeof (this.prisma as any).$transaction === 'function'
        ? await this.prisma.$transaction(async (tx) => {
            const enr = await tx.studentEnrollment.update({
              where: { id: enrollment.id },
              data: { sectionId: targetSection.id },
            });
            if (typeof (tx as any).studentCourseRegistration?.updateMany === 'function') {
              await tx.studentCourseRegistration.updateMany({
                where: { studentEnrollmentId: enrollment.id, status: { not: 'Dropped' } },
                data: { sectionId: targetSection.id },
              });
            }
            if (enrollment.sectionId !== targetSection.id) {
              await emitStudentNewsTx(tx, [
                { news: 'SectionAssigned', studentEnrollmentId: enrollment.id, sectionId: targetSection.id, sectionName: targetSection.name },
              ]);
            }
            return enr;
          })
        : await this.prisma.studentEnrollment.update({
            where: { id: enrollment.id },
            data: { sectionId: targetSection.id },
          });

    await this.audit.log({
      entityType: 'StudentEnrollment',
      entityId: enrollment.id,
      eventCategory: 'ACADEMIC',
      action: 'GRADE_HEAD_SECTION_BALANCED',
      actorUserId: session.userId,
      actorCode: ActorCode.ACT_10,
      beforeState: { sectionId: enrollment.sectionId },
      afterState: { sectionId: targetSection.id },
    });

    bumpSyncEpoch('students');
    bumpSyncEpoch('academics');
    bumpSyncEpoch('results');
    this.realtime?.publish({ domain: 'students', action: 'SECTION_REASSIGNED', targetStudentId: enrollment.studentId });
    this.realtime?.publish({ domain: 'academics', action: 'SECTION_REASSIGNED' });
    this.realtime?.publish({ domain: 'results', action: 'SECTION_REASSIGNED', targetStudentId: enrollment.studentId });

    return updated;
  }

  async listHouses(session: SmisSession, activeAppointment?: Appointment) {
    const appointment = await this.resolveActiveAppointment(
      session.personId,
      'HeadOfGrade',
      activeAppointment,
    );
    if (!appointment.gradeId) return { leaderboard: [], records: [], sections: [] };

    const [records, sections] = await Promise.all([
      this.prisma.houseRecord.findMany({
        where: { gradeId: appointment.gradeId },
        orderBy: { awardedAt: 'desc' },
      }),
      this.prisma.section.findMany({
        where: { gradeId: appointment.gradeId },
        include: { grade: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    const houseTotals = new Map<string, number>();
    for (const r of records) {
      houseTotals.set(r.houseName, (houseTotals.get(r.houseName) || 0) + r.points);
    }

    const leaderboard = [...houseTotals.entries()]
      .map(([houseName, totalPoints]) => ({ houseName, totalPoints }))
      .sort((a, b) => b.totalPoints - a.totalPoints);

    return {
      leaderboard,
      records: records.map((r) => ({
        id: r.id,
        houseName: r.houseName,
        category: r.category,
        points: r.points,
        prefectTitle: r.prefectTitle,
        reason: r.reason,
        awardedAt: r.awardedAt.toISOString(),
      })),
      sections: sections.map((s) => ({
        id: s.id,
        name: `${s.grade.name}-${s.name}`,
      })),
    };
  }

  async createHouseRecord(
    dto: {
      houseName: string;
      category?: string;
      points: number;
      prefectTitle?: string;
      reason: string;
      sectionId?: string;
    },
    session: SmisSession,
    activeAppointment?: Appointment,
  ) {
    const appointment = await this.resolveActiveAppointment(
      session.personId,
      'HeadOfGrade',
      activeAppointment,
    );
    const houseName = dto.houseName?.trim() || '';
    const reason = dto.reason?.trim() || '';
    const category = dto.category?.trim() || 'Conduct';
    const prefectTitle = dto.prefectTitle?.trim() || null;
    if (!houseName || !reason) {
      throw Errors.validation('House name and citation reason are required.');
    }
    if (houseName.length > 80 || category.length > 60 || reason.length > 500 || (prefectTitle && prefectTitle.length > 80)) {
      throw Errors.validation('House record field length exceeds allowed maximum.');
    }
    const points = Number(dto.points);
    if (!Number.isFinite(points) || !Number.isInteger(points) || points === 0 || points < -100 || points > 100) {
      throw Errors.validation('Points must be a non-zero integer between -100 and 100.');
    }
    if (dto.sectionId) {
      const section = await this.prisma.section.findFirst({
        where: { id: dto.sectionId, gradeId: appointment.gradeId! },
        select: { id: true },
      });
      if (!section) {
        throw Errors.forbidden('Selected section does not belong to your appointed grade.');
      }
    }

    const created = await this.prisma.houseRecord.create({
      data: {
        gradeId: appointment.gradeId!,
        sectionId: dto.sectionId || null,
        houseName,
        category,
        points,
        prefectTitle,
        reason,
        awardedByUserId: session.userId,
      },
    });

    await this.audit.log({
      entityType: 'HouseRecord',
      entityId: created.id,
      eventCategory: 'GOVERNANCE',
      action: 'HOUSE_POINTS_AWARDED',
      actorUserId: session.userId,
      actorCode: ActorCode.ACT_10,
      afterState: { houseName: created.houseName, points: created.points, gradeId: appointment.gradeId },
    });

    return created;
  }

  async listConferences(session: SmisSession, activeAppointment?: Appointment) {
    const appointment = await this.resolveActiveAppointment(
      session.personId,
      'HeadOfGrade',
      activeAppointment,
    );
    if (!appointment.gradeId) return { conferences: [], students: [] };

    // The grade's requests by sub-select, read together with the students.
    const requests$ =
      typeof (this.prisma as any).$queryRaw === 'function'
        ? eager(() =>
            this.prisma.$queryRaw<Array<{ id: string; studentId: string | null; proposedSlot: Date; status: string; createdAt: Date }>>`
              SELECT mr.id::text AS id, mr.student_id::text AS "studentId", mr.proposed_slot AS "proposedSlot",
                     mr.status::text AS status, mr.created_at AS "createdAt"
              FROM meeting_request mr
              WHERE mr.student_id IN (
                SELECT se.student_id FROM student_enrollment se
                WHERE se.grade_id = ${appointment.gradeId}::uuid AND se.status IN ('Active', 'Repeating')
              )
              ORDER BY mr.proposed_slot DESC`,
          )
        : null;
    const enrollments = await this.prisma.studentEnrollment.findMany({
      where: { gradeId: appointment.gradeId, status: { in: ['Active', 'Repeating'] } },
      // Only the fields the list shows: names, code and the first verified guardian.
      select: {
        studentId: true,
        student: {
          select: {
            studentCode: true,
            person: { select: { firstName: true, lastName: true } },
            parentStudentLinks: {
              where: { verificationStatus: 'Verified', isActive: true },
              orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
              select: { guardian: { select: { personId: true, person: { select: { firstName: true, lastName: true } } } } },
              take: 1,
            },
          },
        },
      },
    });

    const studentIds = enrollments.map((e) => e.studentId);
    const requests = requests$
      ? await requests$
      : studentIds.length > 0
        ? await this.prisma.meetingRequest.findMany({
            where: { studentId: { in: studentIds } },
            orderBy: { proposedSlot: 'desc' },
          })
        : [];

    const studentMap = new Map(enrollments.map((e) => [e.studentId, e.student]));

    return {
      conferences: requests.map((r) => {
        const stu = r.studentId ? studentMap.get(r.studentId) : undefined;
        const verifiedGuardian = stu?.parentStudentLinks[0]?.guardian.person;
        return {
          id: r.id,
          studentId: r.studentId,
          studentCode: stu?.studentCode || '',
          studentName: stu ? `${stu.person.firstName} ${stu.person.lastName}`.trim() : 'Student',
          guardianName: verifiedGuardian
            ? `${verifiedGuardian.firstName} ${verifiedGuardian.lastName}`.trim()
            : 'Parent / Guardian',
          proposedSlot: r.proposedSlot.toISOString(),
          status: r.status,
          createdAt: r.createdAt.toISOString(),
        };
      }),
      students: enrollments.map((e) => ({
        studentId: e.studentId,
        studentCode: e.student.studentCode,
        studentName: `${e.student.person.firstName} ${e.student.person.lastName}`.trim(),
        guardianPersonId: e.student.parentStudentLinks[0]?.guardian.personId || null,
      })),
    };
  }

  async scheduleConference(
    dto: { studentId: string; proposedSlot: string },
    session: SmisSession,
    activeAppointment?: Appointment,
  ) {
    const appointment = await this.resolveActiveAppointment(
      session.personId,
      'HeadOfGrade',
      activeAppointment,
    );
    const proposedSlot = new Date(dto.proposedSlot);
    if (isNaN(proposedSlot.getTime())) {
      throw Errors.validation('Valid meeting date and time required.');
    }
    if (proposedSlot.getTime() <= Date.now()) {
      throw Errors.validation('Choose a meeting time that is not in the past.');
    }

    const enrollment = await this.prisma.studentEnrollment.findFirst({
      where: { studentId: dto.studentId, gradeId: appointment.gradeId!, status: { in: ['Active', 'Repeating'] } },
      include: {
        student: {
          include: {
            parentStudentLinks: {
              where: { verificationStatus: 'Verified', isActive: true, notificationAccess: true },
              orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
              include: { guardian: { include: { person: { select: { userAccount: { select: { id: true } } } } } } },
            },
          },
        },
      },
    });
    if (!enrollment) {
      throw Errors.forbidden('Student does not belong to your appointed grade.');
    }

    const guardians = enrollment.student.parentStudentLinks;
    const parentUser = guardians[0]?.guardian.person?.userAccount ?? null;

    // The worker tells the guardians: in-app, by email, and by SMS if they chose it.
    const meeting = await this.prisma.$transaction(async (tx) => {
      const created = await tx.meetingRequest.create({
        data: {
          requesterUserId: parentUser?.id || session.userId,
          staffUserId: session.userId,
          studentId: dto.studentId,
          proposedSlot,
          status: 'Accepted',
        },
      });
      await emitStudentNewsTx(tx, [
        { news: 'MeetingScheduled', studentEnrollmentId: enrollment.id, meetingId: created.id, at: proposedSlot.toISOString() },
      ]);
      return created;
    });

    await this.audit.log({
      entityType: 'MeetingRequest',
      entityId: meeting.id,
      eventCategory: 'COMMUNICATIONS',
      action: 'GRADE_HEAD_CONFERENCE_SCHEDULED',
      actorUserId: session.userId,
      actorCode: ActorCode.ACT_10,
      afterState: { studentId: dto.studentId, proposedSlot: proposedSlot.toISOString() },
    });

    return { ...meeting, guardiansInvited: guardians.length };
  }

  async updateConferenceStatus(
    id: string,
    dto: { status: 'Accepted' | 'Declined' | 'Completed' },
    session: SmisSession,
    activeAppointment?: Appointment,
  ) {
    const appointment = await this.resolveActiveAppointment(session.personId, 'HeadOfGrade', activeAppointment);
    const existing = await this.prisma.meetingRequest.findUnique({ where: { id } });
    if (!existing) throw Errors.notFound(`Conference ${id} not found.`);
    if (existing.status === dto.status) return existing;
    let enrollmentId: string | null = null;
    if (existing.studentId) {
      const inGrade = await this.prisma.studentEnrollment.findFirst({
        where: {
          studentId: existing.studentId,
          gradeId: appointment.gradeId ?? undefined,
          status: { in: ['Active', 'Repeating'] },
        },
        select: { id: true },
      });
      if (!inGrade) {
        throw Errors.forbidden('Conference belongs to a student outside your appointed grade.', 'GRADE_SCOPE_MISMATCH');
      }
      enrollmentId = inGrade.id;
    }

    return await this.prisma.$transaction(async (tx) => {
      // Two clicks at once: only the first one changes the meeting and tells the guardians.
      const changed = await tx.meetingRequest.updateMany({ where: { id, status: existing.status }, data: { status: dto.status } });
      if (changed.count === 0) throw Errors.conflict('This meeting was changed in the meantime. Refresh the page.', 'MEETING_CHANGED');
      if (enrollmentId && dto.status !== 'Completed') {
        await emitStudentNewsTx(tx, [
          {
            news: dto.status === 'Accepted' ? 'MeetingScheduled' : 'MeetingCancelled',
            studentEnrollmentId: enrollmentId,
            meetingId: id,
            at: existing.proposedSlot.toISOString(),
          },
        ]);
      }
      return { ...existing, status: dto.status };
    });
  }
}
