import { Injectable } from '@nestjs/common';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService, runWithConcurrency } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import type { SmisSession } from '../auth/session.service.js';
import { InstitutionalMetricsService } from '../reports/institutional-metrics.service.js';
import { HrWorkflowService } from '../staff/hr-workflow.service.js';
import { LeadershipAppointmentService } from '../staff/leadership-appointment.service.js';
import { StaffProfileService } from '../staff/staff-profile.service.js';
import { EmploymentContractService } from '../staff/employment-contract.service.js';
import { AccountRestrictionService } from '../governance/account-restriction.service.js';
import {
  DisciplinaryCaseService,
  type DisciplinaryStatus,
} from '../governance/disciplinary-case.service.js';
import { MarksAuditAdjustmentService } from '../examinations/marks-audit-adjustment.service.js';
import { AnnouncementService, type AnnouncementSms } from '../communications/announcement.service.js';
import { STAFF_ROLE_CODES } from '../communications/announcement-audience.js';
import { readSmsStatus } from '../communications/sms-state.js';
import { InstitutionalRequestService } from '../communications/institutional-request.service.js';
import { SystemConfigService } from '../config/system-config.service.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { normalizeSupplementaryPolicy, type SupplementaryScoreRule } from '../examinations/academic-calculation.js';

/**
 * Stage 2 / B: upper bound on the director dashboards' own concurrent reads.
 *
 * The institutional metrics (`InstitutionalMetricsService.getExecutiveOverview`) already fan out
 * into ~13 concurrent queries. Previously the director's own reads were started at the same time,
 * so one /director/overview request asked for 23–26 pooled connections at once (more than the whole
 * 20-connection pool) and /director/analytics for 15–16, starving every other user's request.
 * The dashboards now run the metrics first and then their own reads at most this many at a time,
 * so a single dashboard request never needs more connections than the metrics' own fan-out.
 * The same queries run against the same data; nothing is cached, so nothing can be stale.
 *
 * Why 9 and not lower: the per-request peak is set by the metrics phase (~13), so running the
 * overview's 9 own reads in one wave does not raise it, while a bound of 4 (3 sequential waves) was
 * measured to make /director/overview ~470 ms slower at the median under director-heavy load.
 * Keep this at or below the metrics fan-out.
 */
export const DIRECTOR_DASHBOARD_QUERY_CONCURRENCY = 9;

const PENDING_HIRING_STATUSES = ['SelectedForDirector', 'AwaitingDirectorApproval', 'RecommendedForHiring'];

/**
 * The Director decides once, before HR sends the contract. Only undecided candidates belong in
 * the Director's sign-off queue; decided ones (contract sent/accepted/rejected, hired) are shown
 * read-only so an accepted contract never looks like it needs a second Director approval.
 */
function splitHiringDocket<T extends { status: string }>(docket: T[]) {
  return {
    hiringDocket: docket.filter((d) => PENDING_HIRING_STATUSES.includes(d.status)),
    hiringDecided: docket.filter((d) => !PENDING_HIRING_STATUSES.includes(d.status)).slice(0, 25),
  };
}

/** With "Mafed Academy: " in front it stays one SMS of 160 characters. */
const ANNOUNCEMENT_SMS_MAX = 145;

@Injectable()
export class DirectorOpsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly metrics: InstitutionalMetricsService,
    private readonly hrWorkflow: HrWorkflowService,
    private readonly appointments: LeadershipAppointmentService,
    private readonly staffProfile: StaffProfileService,
    private readonly contracts: EmploymentContractService,
    private readonly restrictions: AccountRestrictionService,
    private readonly disciplinary: DisciplinaryCaseService,
    private readonly marksAdjustment: MarksAuditAdjustmentService,
    private readonly announcements: AnnouncementService,
    private readonly requests: InstitutionalRequestService,
    private readonly config: SystemConfigService,
  ) { }

  async getExecutiveOverview(session: SmisSession, academicYearId?: string) {
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const [institutionalMetrics, profile, [summaryRow]] = await Promise.all([
        this.metrics.getExecutiveOverview(academicYearId),
        this.staffProfile.getMyProfile(session.userId, session.personId).catch(() => null),
        this.prisma.$queryRaw<Array<Record<string, any>>>`
          SELECT
            (SELECT COUNT(*)::int FROM recruitment_application WHERE status IN ('SelectedForDirector', 'AwaitingDirectorApproval', 'RecommendedForHiring')) AS "pendingHiringCount",
            (SELECT COUNT(*)::int FROM correction_request WHERE status = 'CorrectionRequested') AS "pendingCorrectionsCount",
            (SELECT COUNT(*)::int FROM restriction_review WHERE outcome = 'Pending') AS "pendingAppealsCount",
            (SELECT COUNT(*)::int FROM disciplinary_case WHERE severity IN ('Major', 'Severe') AND status <> 'Closed') AS "escalatedDisciplinaryCount",
            (SELECT COUNT(*)::int FROM appointment WHERE status = 'Active') AS "activeAppointmentsCount",
            (SELECT COUNT(*)::int FROM request WHERE status IN ('Submitted', 'Assigned', 'InProgress')) AS "openRequestsCount",
            COALESCE(
              (
                SELECT json_agg(
                  json_build_object(
                    'id', ra.id,
                    'applicationCode', ra.application_code,
                    'status', ra.status,
                    'teachingMajor', ra.teaching_major,
                    'experienceYears', ra.experience_years,
                    'submittedAt', to_char(ra.submitted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                    'vacancyTitle', COALESCE(v.title, ''),
                    'departmentName', COALESCE(d.name, ''),
                    'candidateName', TRIM(CONCAT(cp.first_name, ' ', cp.last_name))
                  )
                  ORDER BY ra.submitted_at DESC
                )
                FROM (
                  SELECT * FROM recruitment_application
                   WHERE status IN ('SelectedForDirector', 'AwaitingDirectorApproval', 'RecommendedForHiring')
                   ORDER BY submitted_at DESC
                   LIMIT 5
                ) ra
                LEFT JOIN vacancy v ON v.id = ra.vacancy_id
                LEFT JOIN department d ON d.id = v.department_id
                LEFT JOIN candidate c ON c.id = ra.candidate_id
                LEFT JOIN person cp ON cp.id = c.person_id
              ),
              '[]'::json
            ) AS "pendingHiringPreview",
            COALESCE(
              (
                SELECT json_agg(
                  json_build_object(
                    'id', cr.id,
                    'studentCode', COALESCE(st.student_code, ''),
                    'studentName', TRIM(CONCAT(p.first_name, ' ', p.last_name)),
                    'proposedScore', cr.proposed_score::double precision,
                    'reason', cr.reason,
                    'createdAt', to_char(cr.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
                  )
                  ORDER BY cr.created_at DESC
                )
                FROM (
                  SELECT * FROM correction_request WHERE status = 'CorrectionRequested' ORDER BY created_at DESC LIMIT 5
                ) cr
                LEFT JOIN student_enrollment se ON se.id = cr.student_enrollment_id
                LEFT JOIN student st ON st.id = se.student_id
                LEFT JOIN person p ON p.id = st.person_id
              ),
              '[]'::json
            ) AS "pendingCorrectionsPreview"
        `,
      ]);

      const pendingHiringCount = Number(summaryRow?.pendingHiringCount ?? 0);
      const pendingCorrectionsCount = Number(summaryRow?.pendingCorrectionsCount ?? 0);
      const pendingAppealsCount = Number(summaryRow?.pendingAppealsCount ?? 0);

      return {
        director: profile,
        institutionalMetrics,
        dockets: {
          pendingHiringCount,
          pendingCorrectionsCount,
          pendingAppealsCount,
          escalatedDisciplinaryCount: Number(summaryRow?.escalatedDisciplinaryCount ?? 0),
          activeAppointmentsCount: Number(summaryRow?.activeAppointmentsCount ?? 0),
          openRequestsCount: Number(summaryRow?.openRequestsCount ?? 0),
          totalPendingApprovals:
            pendingHiringCount + pendingCorrectionsCount + pendingAppealsCount,
        },
        pendingHiringPreview: Array.isArray(summaryRow?.pendingHiringPreview)
          ? summaryRow.pendingHiringPreview
          : [],
        pendingCorrectionsPreview: Array.isArray(summaryRow?.pendingCorrectionsPreview)
          ? summaryRow.pendingCorrectionsPreview
          : [],
      };
    }

    // Metrics first (they run their own concurrent reads), then the director's reads, bounded.
    const institutionalMetrics = await this.metrics.getExecutiveOverview(academicYearId);
    // Longest query chains first so they are not left for last; results keep their positions.
    const [
      recentCorrections,
      recentHiring,
      profile,
      pendingHiringCount,
      pendingCorrectionsCount,
      pendingAppealsCount,
      escalatedDisciplinaryCount,
      activeAppointmentsCount,
      openRequestsCount,
    ] = await runWithConcurrency(
      [
        () =>
          this.prisma.correctionRequest.findMany({
            where: { status: 'CorrectionRequested' },
            include: { studentEnrollment: { include: { student: { include: { person: true } } } } },
            orderBy: { createdAt: 'desc' },
            take: 5,
          }),
        () => this.hrWorkflow.listHiringDocket(),
        () => this.staffProfile.getMyProfile(session.userId, session.personId).catch(() => null),
        () =>
          this.prisma.recruitmentApplication.count({
            where: { status: { in: PENDING_HIRING_STATUSES } },
          }),
        () => this.prisma.correctionRequest.count({ where: { status: 'CorrectionRequested' } }),
        () => this.prisma.restrictionReview.count({ where: { outcome: 'Pending' } }),
        () =>
          this.prisma.disciplinaryCase.count({
            where: { severity: { in: ['Major', 'Severe'] }, status: { not: 'Closed' } },
          }),
        () => this.prisma.appointment.count({ where: { status: 'Active' } }),
        () =>
          this.prisma.institutionalRequest.count({
            where: { status: { in: ['Submitted', 'Assigned', 'InProgress'] } },
          }),
      ] as const,
      DIRECTOR_DASHBOARD_QUERY_CONCURRENCY,
    );

    return {
      director: profile,
      institutionalMetrics,
      dockets: {
        pendingHiringCount,
        pendingCorrectionsCount,
        pendingAppealsCount,
        escalatedDisciplinaryCount,
        activeAppointmentsCount,
        openRequestsCount,
        totalPendingApprovals:
          pendingHiringCount + pendingCorrectionsCount + pendingAppealsCount,
      },
      pendingHiringPreview: recentHiring
        .filter((h) => PENDING_HIRING_STATUSES.includes(h.status))
        .slice(0, 5),
      pendingCorrectionsPreview: recentCorrections.map((c) => ({
        id: c.id,
        studentCode: c.studentEnrollment.student.studentCode,
        studentName: `${c.studentEnrollment.student.person.firstName} ${c.studentEnrollment.student.person.lastName}`.trim(),
        proposedScore: Number(c.proposedScore),
        reason: c.reason,
        createdAt: c.createdAt.toISOString(),
      })),
    };
  }

  async getAnalytics(academicYearId?: string) {
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const [overview, [analyticsRow]] = await Promise.all([
        this.metrics.getExecutiveOverview(academicYearId),
        this.prisma.$queryRaw<Array<Record<string, any>>>`
          SELECT
            COALESCE(
              (
                SELECT json_agg(
                  json_build_object(
                    'gradeId', g.id,
                    'gradeName', g.name,
                    'gradeNumber', g.grade_number,
                    'enrolledCount', COALESCE(ec.cnt, 0),
                    'promotedCount', COALESCE(dc.promoted, 0),
                    'notPromotedCount', COALESCE(dc.not_promoted, 0),
                    'undecidedCount', COALESCE(dc.undecided, 0)
                  )
                  ORDER BY g.grade_number ASC
                )
                FROM grade g
                LEFT JOIN (
                  SELECT grade_id, COUNT(*)::int AS cnt
                    FROM student_enrollment
                   WHERE status IN ('Active', 'Repeating')
                     AND (
                       COALESCE(${academicYearId ?? null}::uuid, (SELECT id FROM academic_year WHERE is_current = TRUE LIMIT 1)) IS NULL
                       OR academic_year_id = COALESCE(${academicYearId ?? null}::uuid, (SELECT id FROM academic_year WHERE is_current = TRUE LIMIT 1))
                     )
                   GROUP BY grade_id
                ) ec ON ec.grade_id = g.id
                LEFT JOIN (
                  -- The stored annual decisions, the same ones the Registrar and the students see.
                  SELECT se.grade_id,
                         COUNT(*) FILTER (WHERE ad.decision_outcome = 'Pass')::int AS promoted,
                         COUNT(*) FILTER (WHERE ad.decision_outcome = 'Fail')::int AS not_promoted,
                         COUNT(*) FILTER (WHERE COALESCE(ad.decision_outcome, 'Pending') = 'Pending')::int AS undecided
                    FROM student_enrollment se
                    LEFT JOIN annual_academic_decision ad ON ad.student_enrollment_id = se.id
                   WHERE se.status IN ('Active', 'Repeating', 'Completed')
                     AND se.academic_year_id = COALESCE(${academicYearId ?? null}::uuid, (SELECT id FROM academic_year WHERE is_current = TRUE LIMIT 1))
                   GROUP BY se.grade_id
                ) dc ON dc.grade_id = g.id
              ),
              '[]'::json
            ) AS "gradeDistribution",
            COALESCE(
              (
                SELECT json_agg(
                  json_build_object(
                    'departmentId', d.id,
                    'code', d.code,
                    'name', d.name,
                    'subjectsCount', COALESCE(sc.cnt, 0),
                    'assignedFacultyCount', COALESCE(fc.cnt, 0)
                  )
                  ORDER BY d.name ASC
                )
                FROM department d
                LEFT JOIN (
                  SELECT department_id, COUNT(*)::int AS cnt
                    FROM subject
                   GROUP BY department_id
                ) sc ON sc.department_id = d.id
                LEFT JOIN (
                  SELECT s.department_id, COUNT(DISTINCT ta.employee_id)::int AS cnt
                    FROM teacher_assignment ta
                    JOIN subject s ON s.id = ta.subject_id
                   WHERE ta.is_active = TRUE
                   GROUP BY s.department_id
                ) fc ON fc.department_id = d.id
              ),
              '[]'::json
            ) AS "departmentMetrics"
        `,
      ]);

      return {
        overview,
        gradeDistribution: Array.isArray(analyticsRow?.gradeDistribution)
          ? analyticsRow.gradeDistribution
          : [],
        departmentMetrics: Array.isArray(analyticsRow?.departmentMetrics)
          ? analyticsRow.departmentMetrics
          : [],
      };
    }

    // Metrics first (they run their own concurrent reads), then the analytics reads, bounded.
    // The teacher-assignment read does not depend on the others, so it joins the same bounded batch
    // instead of running as an extra sequential step afterwards.
    const overview = await this.metrics.getExecutiveOverview(academicYearId);
    const [departments, grades, enrollmentsByGrade, activeAssignments] = await runWithConcurrency(
      [
        () => this.prisma.department.findMany({ include: { subjects: true }, orderBy: { name: 'asc' } }),
        () => this.prisma.grade.findMany({ orderBy: { gradeNumber: 'asc' } }),
        () =>
          this.prisma.studentEnrollment.groupBy({
            by: ['gradeId'],
            where: {
              status: { in: ['Active', 'Repeating'] },
              ...(overview?.academicYear?.id ? { academicYearId: overview.academicYear.id } : {}),
            },
            _count: { id: true },
          }),
        () =>
          this.prisma.teacherAssignment.findMany({
            where: { isActive: true },
            select: { employeeId: true, subjectId: true },
          }),
      ] as const,
      DIRECTOR_DASHBOARD_QUERY_CONCURRENCY,
    );

    const enrollmentCountByGrade = new Map(
      enrollmentsByGrade.map((e) => [e.gradeId, e._count.id]),
    );

    const subjectToDept = new Map<string, string>();
    for (const d of departments) {
      for (const s of d.subjects) {
        subjectToDept.set(s.id, d.id);
      }
    }

    const teachersByDept = new Map<string, Set<string>>();
    for (const a of activeAssignments) {
      const deptId = subjectToDept.get(a.subjectId);
      if (!deptId) continue;
      const set = teachersByDept.get(deptId) || new Set<string>();
      set.add(a.employeeId);
      teachersByDept.set(deptId, set);
    }

    return {
      overview,
      gradeDistribution: grades.map((g) => ({
        gradeId: g.id,
        gradeName: g.name,
        gradeNumber: g.gradeNumber,
        enrolledCount: enrollmentCountByGrade.get(g.id) || 0,
      })),
      departmentMetrics: departments.map((d) => ({
        departmentId: d.id,
        code: d.code,
        name: d.name,
        subjectsCount: d.subjects.length,
        assignedFacultyCount: teachersByDept.get(d.id)?.size || 0,
      })),
    };
  }

  async listAppealsAndApprovals() {
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const [hiringDocket, [payloadRow]] = await Promise.all([
        this.hrWorkflow.listHiringDocket(),
        this.prisma.$queryRaw<Array<Record<string, any>>>`
          SELECT
            COALESCE(
              (
                SELECT json_agg(
                  json_build_object(
                    'id', c.id,
                    'subjectName', COALESCE(c.subject_name, c.subject_id::text),
                    'studentCode', COALESCE(c.student_code, ''),
                    'studentName', TRIM(CONCAT(c.first_name, ' ', c.last_name)),
                    'proposedScore', c.proposed_score::double precision,
                    'reason', c.reason,
                    'status', c.status,
                    'createdAt', to_char(c.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
                  )
                  ORDER BY c.created_at DESC
                )
                FROM (
                  SELECT c.id, c.subject_id, sub.name AS subject_name, st.student_code, p.first_name, p.last_name,
                         c.proposed_score, c.reason, c.status, c.created_at
                  FROM correction_request c
                  LEFT JOIN subject sub ON sub.id = c.subject_id
                  LEFT JOIN student_enrollment se ON se.id = c.student_enrollment_id
                  LEFT JOIN student st ON st.id = se.student_id
                  LEFT JOIN person p ON p.id = st.person_id
                  ORDER BY c.created_at DESC
                  LIMIT 200
                ) c
              ),
              '[]'::json
            ) AS "correctionRequests",
            COALESCE(
              (
                SELECT json_agg(
                  json_build_object(
                    'id', rr.id,
                    'restrictionId', rr.account_restriction_id,
                    'username', COALESCE(rr.username, rr.user_id::text),
                    'fullName', COALESCE(NULLIF(TRIM(CONCAT(rr.first_name, ' ', rr.last_name)), ''), 'Account Holder'),
                    'restrictionReason', rr.restriction_reason,
                    'appealText', rr.appeal_text,
                    'outcome', rr.outcome,
                    'decisionNotes', rr.decision_notes,
                    'createdAt', to_char(rr.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
                  )
                  ORDER BY rr.created_at DESC
                )
                FROM (
                  SELECT rr.id, rr.account_restriction_id, rr.appeal_text, rr.outcome, rr.decision_notes, rr.created_at,
                         ar.user_id, ar.reason AS restriction_reason, ua.username, up.first_name, up.last_name
                  FROM restriction_review rr
                  JOIN account_restriction ar ON ar.id = rr.account_restriction_id
                  LEFT JOIN user_account ua ON ua.id = ar.user_id
                  LEFT JOIN person up ON up.id = ua.person_id
                  ORDER BY rr.created_at DESC
                  LIMIT 200
                ) rr
              ),
              '[]'::json
            ) AS "restrictionAppeals",
            COALESCE(
              (
                SELECT json_agg(
                  json_build_object(
                    'id', dc.id,
                    'studentCode', COALESCE(dc.student_code, ''),
                    'studentName', TRIM(CONCAT(dc.first_name, ' ', dc.last_name)),
                    'severity', dc.severity,
                    'status', dc.status,
                    'summary', dc.summary,
                    'createdAt', to_char(dc.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
                  )
                  ORDER BY dc.created_at DESC
                )
                FROM (
                  SELECT dc.id, st.student_code, p.first_name, p.last_name, dc.severity, dc.status, dc.summary, dc.created_at
                  FROM disciplinary_case dc
                  LEFT JOIN student st ON st.id = dc.student_id
                  LEFT JOIN person p ON p.id = st.person_id
                  ORDER BY dc.created_at DESC
                  LIMIT 200
                ) dc
              ),
              '[]'::json
            ) AS "disciplinaryCases"
        `,
      ]);

      return {
        ...splitHiringDocket(hiringDocket),
        correctionRequests: Array.isArray(payloadRow?.correctionRequests)
          ? payloadRow.correctionRequests
          : [],
        restrictionAppeals: Array.isArray(payloadRow?.restrictionAppeals)
          ? payloadRow.restrictionAppeals
          : [],
        disciplinaryCases: Array.isArray(payloadRow?.disciplinaryCases)
          ? payloadRow.disciplinaryCases
          : [],
      };
    }

    const [hiringDocket, corrections, restrictionAppeals, disciplinaryCases, subjects] =
      await Promise.all([
        this.hrWorkflow.listHiringDocket(),
        this.prisma.correctionRequest.findMany({
          include: { studentEnrollment: { include: { student: { include: { person: true } } } } },
          orderBy: { createdAt: 'desc' },
          take: 200,
        }),
        this.prisma.restrictionReview.findMany({
          include: {
            accountRestriction: { include: { governanceDecision: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 200,
        }),
        this.prisma.disciplinaryCase.findMany({
          include: { student: { include: { person: true } } },
          orderBy: { createdAt: 'desc' },
          take: 200,
        }),
        this.prisma.subject.findMany({ take: 500 }),
      ]);

    const subjectMap = new Map(subjects.map((s) => [s.id, s.name]));

    const userIds = [
      ...new Set(restrictionAppeals.map((r) => r.accountRestriction.userId)),
    ];
    const users =
      userIds.length > 0
        ? await this.prisma.userAccount.findMany({
          where: { id: { in: userIds } },
          include: { person: true },
        })
        : [];
    const userMap = new Map(
      users.map((u) => [
        u.id,
        {
          username: u.username,
          fullName: `${u.person.firstName} ${u.person.lastName}`.trim(),
        },
      ]),
    );

    return {
      ...splitHiringDocket(hiringDocket),
      correctionRequests: corrections.map((c) => ({
        id: c.id,
        subjectName: subjectMap.get(c.subjectId) || c.subjectId,
        studentCode: c.studentEnrollment.student.studentCode,
        studentName: `${c.studentEnrollment.student.person.firstName} ${c.studentEnrollment.student.person.lastName}`.trim(),
        proposedScore: Number(c.proposedScore),
        reason: c.reason,
        status: c.status,
        createdAt: c.createdAt.toISOString(),
      })),
      restrictionAppeals: restrictionAppeals.map((r) => {
        const usr = userMap.get(r.accountRestriction.userId);
        return {
          id: r.id,
          restrictionId: r.accountRestrictionId,
          username: usr?.username || r.accountRestriction.userId,
          fullName: usr?.fullName || 'Account Holder',
          restrictionReason: r.accountRestriction.reason,
          appealText: r.appealText,
          outcome: r.outcome,
          decisionNotes: r.decisionNotes,
          createdAt: r.createdAt.toISOString(),
        };
      }),
      disciplinaryCases: disciplinaryCases.map((d) => ({
        id: d.id,
        studentCode: d.student.studentCode,
        studentName: `${d.student.person.firstName} ${d.student.person.lastName}`.trim(),
        severity: d.severity,
        status: d.status,
        summary: d.summary,
        createdAt: d.createdAt.toISOString(),
      })),
    };
  }

  async reviewHiringDecision(
    applicationId: string,
    dto: { decision: 'Approved' | 'Rejected'; reason?: string },
    session: SmisSession,
  ) {
    return await this.hrWorkflow.recordDirectorHiringDecision(
      applicationId,
      dto,
      session.userId,
      ActorCode.ACT_03,
    );
  }

  async reviewCorrection(
    requestId: string,
    dto: { decision: 'Approved' | 'Rejected'; reviewReason?: string },
    session: SmisSession,
  ) {
    return await this.marksAdjustment.reviewCorrectionRequest(
      { requestId, decision: dto.decision, reviewReason: dto.reviewReason },
      session.userId,
    );
  }

  async publishCorrection(requestId: string, session: SmisSession) {
    return await this.marksAdjustment.publishCorrectionRevision(requestId, session.userId);
  }

  async reviewRestrictionAppeal(
    reviewId: string,
    dto: { outcome: 'Upheld' | 'Restored'; decisionNotes?: string },
    session: SmisSession,
  ) {
    return await this.restrictions.reviewAppeal(
      { reviewId, outcome: dto.outcome, decisionNotes: dto.decisionNotes },
      session.userId,
    );
  }

  async transitionDisciplinaryCase(
    caseId: string,
    dto: { newStatus: DisciplinaryStatus; notes?: string },
    session: SmisSession,
  ) {
    return await this.disciplinary.transitionStatus(
      { caseId, newStatus: dto.newStatus, notes: dto.notes },
      session.userId,
    );
  }

  async listAppointmentsWorkbench() {
    const [appointments, activeEmployees, departments, grades] = await Promise.all([
      this.prisma.appointment.findMany({
        select: {
          id: true,
          employeeId: true,
          appointmentType: true,
          departmentId: true,
          gradeId: true,
          startDate: true,
          endDate: true,
          status: true,
          employee: {
            select: {
              employeeCode: true,
              person: { select: { firstName: true, lastName: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 500,
      }),
      // Direct lightweight employee projection instead of StaffProfileService.listEmployees (which runs 6 heavy subqueries per row).
      this.prisma.employee.findMany({
        where: { employmentStatus: 'Active' },
        select: {
          id: true,
          employeeCode: true,
          jobTitle: true,
          departmentId: true,
          person: { select: { firstName: true, middleName: true, lastName: true } },
        },
        orderBy: { employeeCode: 'asc' },
        take: 1000,
      }),
      this.staffProfile.listDepartments(),
      this.prisma.grade.findMany({
        select: { id: true, name: true, gradeNumber: true },
        orderBy: { gradeNumber: 'asc' },
      }),
    ]);

    const deptMap = new Map(departments.map((d) => [d.id, d.name]));
    const gradeMap = new Map(grades.map((g) => [g.id, g.name]));

    return {
      appointments: appointments.map((a) => ({
        id: a.id,
        employeeId: a.employeeId,
        employeeCode: a.employee.employeeCode,
        employeeName: `${a.employee.person.firstName} ${a.employee.person.lastName}`.trim(),
        appointmentType: a.appointmentType,
        departmentId: a.departmentId,
        departmentName: a.departmentId ? deptMap.get(a.departmentId) || null : null,
        gradeId: a.gradeId,
        gradeName: a.gradeId ? gradeMap.get(a.gradeId) || null : null,
        startDate: a.startDate.toISOString().split('T')[0],
        endDate: a.endDate.toISOString().split('T')[0],
        status: a.status,
      })),
      employees: activeEmployees.map((e) => ({
        id: e.id,
        employeeCode: e.employeeCode,
        fullName: [e.person.firstName, e.person.middleName, e.person.lastName].filter(Boolean).join(' '),
        jobTitle: e.jobTitle,
        departmentId: e.departmentId,
        departmentName: e.departmentId ? deptMap.get(e.departmentId) || null : null,
      })),
      departments,
      grades,
    };
  }

  async createAppointment(
    dto: {
      employeeId: string;
      appointmentType: 'DepartmentHead' | 'HeadOfGrade';
      departmentId?: string;
      gradeId?: string;
      startDate: string;
      endDate: string;
      activateImmediately?: boolean;
    },
    session: SmisSession,
  ) {
    const created = await this.appointments.createAppointment(dto, session.userId);
    if (dto.activateImmediately) {
      return await this.appointments.activateAppointment(created.id, session.userId);
    }
    return created;
  }

  async activateAppointment(appointmentId: string, session: SmisSession) {
    return await this.appointments.activateAppointment(appointmentId, session.userId);
  }

  async endAppointment(appointmentId: string, reason: string, session: SmisSession) {
    if (!reason || reason.trim().length < 5) {
      throw Errors.validation('Documented reason (minimum 5 characters) required to end an appointment.');
    }
    return await this.appointments.endAppointment(appointmentId, session.userId, reason.trim());
  }

  async getCurriculumGovernance() {
    const [
      academicYears,
      grades,
      departments,
      curricula,
      passingScorePercentage,
      legacyPassMark,
      absenceWarningPercent,
      absenceCriticalPercent,
      supplementaryPolicyRaw,
    ] = await Promise.all([
      this.prisma.academicYear.findMany({ orderBy: { startDate: 'desc' } }),
      this.prisma.grade.findMany({ orderBy: { gradeNumber: 'asc' } }),
      this.prisma.department.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.curriculum.findMany({
        where: { isActive: true },
        include: {
          academicYear: true,
          grade: true,
          stream: true,
          subject: { include: { department: true } },
        },
        orderBy: [{ grade: { gradeNumber: 'asc' } }],
      }),
      this.config.getNumber('PASSING_SCORE_PERCENTAGE', 50),
      this.config.getNumber('academics.pass_mark', 50),
      this.config.getNumber('ABSENCE_WARNING_THRESHOLD_PERCENT', 15),
      this.config.getNumber('ABSENCE_CRITICAL_THRESHOLD_PERCENT', 20),
      typeof (this.config as any)?.get === 'function'
        ? this.config.get<unknown>('academics.supplementary_policy', null)
        : Promise.resolve(null),
    ]);
    const effectivePassingScore = passingScorePercentage || legacyPassMark || 50;
    const supplementaryPolicy = normalizeSupplementaryPolicy(supplementaryPolicyRaw);

    return {
      academicYears,
      grades,
      departments,
      policies: {
        passingScorePercentage: effectivePassingScore,
        absenceWarningPercent,
        absenceCriticalPercent,
        supplementaryPolicy,
      },
      curricula: curricula.map((c) => ({
        id: c.id,
        academicYearName: c.academicYear.name,
        gradeName: c.grade.name,
        streamName: c.stream?.name || 'All Streams',
        departmentName: c.subject.department.name,
        subjectCode: c.subject.code,
        subjectName: c.subject.name,
        weeklyPeriods: c.weeklyPeriods,
        passingMark: c.passingMark !== null ? Number(c.passingMark) : effectivePassingScore,
      })),
    };
  }

  async updateAcademicPolicies(
    dto: {
      passingScorePercentage?: number;
      absenceWarningPercent?: number;
      absenceCriticalPercent?: number;
      supplementaryPolicy?: {
        configured?: boolean;
        passingMark?: number | null;
        maxAttempts?: number | null;
        maxFailedSubjectsAllowed?: number | null;
        scoreCalculationRule?: SupplementaryScoreRule;
        notes?: string;
      };
    },
    session: SmisSession,
  ) {
    // Every value is checked first; then the settings are saved together.
    const saves: Array<() => Promise<unknown>> = [];
    if (dto.passingScorePercentage !== undefined) {
      const val = Number(dto.passingScorePercentage);
      if (isNaN(val) || val < 1 || val > 100) {
        throw Errors.validation('Passing score percentage must be between 1 and 100.');
      }
      saves.push(
        () => this.config.set('PASSING_SCORE_PERCENTAGE', val, session.personId, 'Director update'),
        () => this.config.set('academics.pass_mark', val, session.personId, 'Synchronized Director passing threshold'),
      );
    }
    if (dto.absenceWarningPercent !== undefined) {
      const val = Number(dto.absenceWarningPercent);
      if (isNaN(val) || val < 1 || val > 100) {
        throw Errors.validation('Absence warning threshold must be between 1 and 100.');
      }
      saves.push(() => this.config.set(
        'ABSENCE_WARNING_THRESHOLD_PERCENT',
        val,
        session.personId,
        'Director update',
      ));
    }
    if (dto.absenceCriticalPercent !== undefined) {
      const val = Number(dto.absenceCriticalPercent);
      if (isNaN(val) || val < 1 || val > 100) {
        throw Errors.validation('Absence critical threshold must be between 1 and 100.');
      }
      saves.push(() => this.config.set(
        'ABSENCE_CRITICAL_THRESHOLD_PERCENT',
        val,
        session.personId,
        'Director update',
      ));
    }
    if (dto.supplementaryPolicy !== undefined) {
      const p = dto.supplementaryPolicy;
      if (p.configured === false) {
        saves.push(() => this.config.set(
          'academics.supplementary_policy',
          {
            configured: false,
            passingMark: null,
            maxAttempts: null,
            maxFailedSubjectsAllowed: null,
            scoreCalculationRule: p.scoreCalculationRule === 'AVERAGE_WITH_ORIGINAL' ? 'AVERAGE_WITH_ORIGINAL' : 'REPLACE_ANNUAL',
            updatedAt: new Date().toISOString(),
            updatedByUserId: session.userId,
          },
          session.personId,
          'Supplementary policy disabled/reset by Director',
        ));
      } else {
        const pm = Number(p.passingMark);
        const ma = Number(p.maxAttempts);
        const mf =
          p.maxFailedSubjectsAllowed === null || p.maxFailedSubjectsAllowed === undefined || String(p.maxFailedSubjectsAllowed) === ''
            ? null
            : Number(p.maxFailedSubjectsAllowed);
        if (!Number.isFinite(pm) || pm < 1 || pm > 100) {
          throw Errors.validation('Supplementary exam passing mark must be between 1 and 100.');
        }
        if (!Number.isInteger(ma) || ma < 1 || ma > 5) {
          throw Errors.validation('Supplementary exam max attempts must be a whole number from 1 to 5.');
        }
        if (mf !== null && (!Number.isInteger(mf) || mf < 1 || mf > 20)) {
          throw Errors.validation('Maximum failed subjects allowed for supplementary must be between 1 and 20, or blank.');
        }
        const rule: SupplementaryScoreRule =
          p.scoreCalculationRule === 'AVERAGE_WITH_ORIGINAL' ? 'AVERAGE_WITH_ORIGINAL' : 'REPLACE_ANNUAL';
        saves.push(() => this.config.set(
          'academics.supplementary_policy',
          {
            configured: true,
            passingMark: Math.round(pm * 100) / 100,
            maxAttempts: ma,
            maxFailedSubjectsAllowed: mf,
            scoreCalculationRule: rule,
            notes: typeof p.notes === 'string' ? p.notes.trim() : '',
            updatedAt: new Date().toISOString(),
            updatedByUserId: session.userId,
          },
          session.personId,
          'Supplementary exam policy ratified by Director',
        ));
      }
    }
    await Promise.all(saves.map((save) => save()));

    await this.audit.log({
      entityType: 'SystemConfig',
      entityId: session.userId,
      eventCategory: 'GOVERNANCE',
      action: 'DIRECTOR_ACADEMIC_POLICY_UPDATED',
      actorUserId: session.userId,
      actorCode: ActorCode.ACT_03,
      afterState: dto,
    });

    bumpSyncEpoch('academics');
    bumpSyncEpoch('results');
    bumpSyncEpoch('registrar');
    return await this.getCurriculumGovernance();
  }

  async listFacultyGovernance() {
    const [employees, contractSummary, departments] = await Promise.all([
      this.staffProfile.listEmployees(),
      typeof (this.contracts as any).getContractSummary === 'function'
        ? this.contracts.getContractSummary()
        : this.contracts.listContracts().then((r) => r.summary),
      this.staffProfile.listDepartments(),
    ]);
    return {
      employees,
      contractSummary,
      departments,
    };
  }

  async listCirculars(audienceScope?: string) {
    const scope = audienceScope && audienceScope !== 'ALL' ? audienceScope : undefined;
    const rows = await this.prisma.announcement.findMany({
      where: scope ? { audienceScope: scope } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map((a) => ({
      id: a.id,
      title: a.title,
      bodySanitized: a.bodySanitized,
      audienceScope: a.audienceScope,
      gradeName: (a.audienceFilterJson as { gradeName?: string } | null)?.gradeName ?? null,
      sms: (a.audienceFilterJson as { sms?: { mode?: string } } | null)?.sms?.mode ?? null,
      status: a.status,
      publishedAt: a.publishedAt?.toISOString() || null,
      createdAt: a.createdAt.toISOString(),
    }));
  }

  async createCircular(
    dto: {
      title: string;
      body: string;
      audienceScope: string;
      gradeId?: string;
      publishImmediately?: boolean;
      sms?: { mode?: string; text?: string };
    },
    session: SmisSession,
  ) {
    const sms = dto.sms ? await this.checkAnnouncementSms(dto) : undefined;
    const draft = await this.announcements.createDraft(
      {
        title: dto.title,
        body: dto.body,
        audienceScope: dto.audienceScope as any,
        // "Staff & faculty" and "One grade" are the two narrow audiences the Director's page offers.
        audienceFilterJson:
          dto.audienceScope === 'Role' ? { roleCodes: STAFF_ROLE_CODES } : dto.audienceScope === 'Grade' ? { gradeId: dto.gradeId } : undefined,
      },
      session.userId,
      sms,
    );
    if (dto.publishImmediately) {
      return await this.announcements.publishAnnouncement(draft.id, session.userId);
    }
    return draft;
  }

  /** Refused rather than skipped: the Director must never think families were texted when they were not. */
  private async checkAnnouncementSms(dto: { audienceScope: string; publishImmediately?: boolean; sms?: { mode?: string; text?: string } }): Promise<AnnouncementSms> {
    const mode = dto.sms?.mode;
    const text = String(dto.sms?.text ?? '').replace(/\s+/g, ' ').trim();
    if (mode !== 'Chosen' && mode !== 'Emergency') throw Errors.validation('Choose who gets the SMS.');
    if (dto.audienceScope === 'Role') throw Errors.validation('SMS goes to guardians only, so it cannot be added to a staff announcement.');
    if (!dto.publishImmediately) throw Errors.validation('An SMS can only be added when the announcement is published.');
    if (text.length < 10 || text.length > ANNOUNCEMENT_SMS_MAX) throw Errors.validation(`The SMS text must have 10 to ${ANNOUNCEMENT_SMS_MAX} characters.`);
    const status = await readSmsStatus(this.prisma);
    if (status.state !== 'ON' || !status.workerOnline) {
      throw Errors.conflict('SMS is not available at the moment, so nothing was published. Publish without SMS, or ask the Super Admin to switch it on.', 'SMS_NOT_AVAILABLE');
    }
    return { mode, text };
  }

  async publishCircular(id: string, session: SmisSession) {
    return await this.announcements.publishAnnouncement(id, session.userId);
  }

  async withdrawCircular(id: string, session: SmisSession) {
    return await this.announcements.withdrawAnnouncement(
      id,
      'Withdrawn by School Director',
      session.userId,
    );
  }

  async listStrategicRequests() {
    return await this.requests.listStaffQueue();
  }

  async respondOrResolveRequest(
    requestId: string,
    dto: { action: 'assign' | 'comment' | 'resolve' | 'close'; message?: string; ownerUserId?: string },
    session: SmisSession,
  ) {
    if (dto.action === 'assign') {
      return await this.requests.assignRequest(
        requestId,
        dto.ownerUserId || session.userId,
        session.userId,
      );
    }
    if (dto.action === 'comment') {
      return await this.requests.addComment(
        requestId,
        {
          body: dto.message || '',
          isInternalNote: false,
        },
        session.userId,
      );
    }
    if (dto.action === 'resolve') {
      return await this.requests.resolveRequest(
        requestId,
        dto.message || 'Resolved by School Director Office',
        session.userId,
      );
    }
    return await this.requests.closeRequest(
      requestId,
      dto.message || 'Closed by School Director',
      session.userId,
    );
  }

  async getProfile(session: SmisSession) {
    return await this.staffProfile.getMyProfile(session.userId, session.personId);
  }

  async updateProfileContact(
    dto: { phone?: string; officeLocation?: string; executiveStatement?: string },
    session: SmisSession,
  ) {
    return await this.staffProfile.updateMyContact(
      session.userId,
      session.personId,
      dto,
      ActorCode.ACT_03,
    );
  }
}
