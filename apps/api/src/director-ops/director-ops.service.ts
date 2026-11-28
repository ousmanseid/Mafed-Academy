import { Injectable } from '@nestjs/common';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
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
import { AnnouncementService } from '../communications/announcement.service.js';
import { InstitutionalRequestService } from '../communications/institutional-request.service.js';
import { SystemConfigService } from '../config/system-config.service.js';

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
  ) {}

  async getExecutiveOverview(session: SmisSession, academicYearId?: string) {
    const [
      institutionalMetrics,
      profile,
      pendingHiringCount,
      pendingCorrectionsCount,
      pendingAppealsCount,
      escalatedDisciplinaryCount,
      activeAppointmentsCount,
      openRequestsCount,
      recentHiring,
      recentCorrections,
    ] = await Promise.all([
      this.metrics.getExecutiveOverview(academicYearId),
      this.staffProfile.getMyProfile(session.userId, session.personId).catch(() => null),
      this.prisma.recruitmentApplication.count({
        where: { status: { in: ['SelectedForDirector', 'AwaitingDirectorApproval', 'RecommendedForHiring'] } },
      }),
      this.prisma.correctionRequest.count({ where: { status: 'CorrectionRequested' } }),
      this.prisma.restrictionReview.count({ where: { outcome: 'Pending' } }),
      this.prisma.disciplinaryCase.count({
        where: { severity: { in: ['Major', 'Severe'] }, status: { not: 'Closed' } },
      }),
      this.prisma.appointment.count({ where: { status: 'Active' } }),
      this.prisma.institutionalRequest.count({
        where: { status: { in: ['Submitted', 'Assigned', 'InProgress'] } },
      }),
      this.hrWorkflow.listHiringDocket(),
      this.prisma.correctionRequest.findMany({
        where: { status: 'CorrectionRequested' },
        include: { studentEnrollment: { include: { student: { include: { person: true } } } } },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
    ]);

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
        .filter((h) => ['SelectedForDirector', 'AwaitingDirectorApproval', 'RecommendedForHiring'].includes(h.status))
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
    const [overview, grades, departments, enrollmentsByGrade] = await Promise.all([
      this.metrics.getExecutiveOverview(academicYearId),
      this.prisma.grade.findMany({ orderBy: { gradeNumber: 'asc' } }),
      this.prisma.department.findMany({ include: { subjects: true }, orderBy: { name: 'asc' } }),
      this.prisma.studentEnrollment.groupBy({
        by: ['gradeId'],
        where: { status: { in: ['Active', 'Repeating'] } },
        _count: { id: true },
      }),
    ]);

    const enrollmentCountByGrade = new Map(
      enrollmentsByGrade.map((e) => [e.gradeId, e._count.id]),
    );

    const subjectToDept = new Map<string, string>();
    for (const d of departments) {
      for (const s of d.subjects) {
        subjectToDept.set(s.id, d.id);
      }
    }

    const activeAssignments = await this.prisma.teacherAssignment.findMany({
      where: { isActive: true },
      select: { employeeId: true, subjectId: true },
    });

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
    const [hiringDocket, corrections, restrictionAppeals, disciplinaryCases, subjects] =
      await Promise.all([
        this.hrWorkflow.listHiringDocket(),
        this.prisma.correctionRequest.findMany({
          include: { studentEnrollment: { include: { student: { include: { person: true } } } } },
          orderBy: { createdAt: 'desc' },
        }),
        this.prisma.restrictionReview.findMany({
          include: {
            accountRestriction: { include: { governanceDecision: true } },
          },
          orderBy: { createdAt: 'desc' },
        }),
        this.prisma.disciplinaryCase.findMany({
          include: { student: { include: { person: true } } },
          orderBy: { createdAt: 'desc' },
        }),
        this.prisma.subject.findMany(),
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
      hiringDocket,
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
    const [appointments, employees, departments, grades] = await Promise.all([
      this.prisma.appointment.findMany({
        include: { employee: { include: { person: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.staffProfile.listEmployees({ employmentStatus: 'Active' }),
      this.staffProfile.listDepartments(),
      this.prisma.grade.findMany({ orderBy: { gradeNumber: 'asc' } }),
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
      employees,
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
      absenceWarningPercent,
      absenceCriticalPercent,
    ] = await Promise.all([
      this.prisma.academicYear.findMany({ orderBy: { startDate: 'desc' } }),
      this.prisma.grade.findMany({ orderBy: { gradeNumber: 'asc' } }),
      this.prisma.department.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.curriculum.findMany({
        include: {
          academicYear: true,
          grade: true,
          stream: true,
          subject: { include: { department: true } },
        },
        orderBy: [{ grade: { gradeNumber: 'asc' } }],
      }),
      this.config.getNumber('PASSING_SCORE_PERCENTAGE', 50),
      this.config.getNumber('ABSENCE_WARNING_THRESHOLD_PERCENT', 15),
      this.config.getNumber('ABSENCE_CRITICAL_THRESHOLD_PERCENT', 20),
    ]);

    return {
      academicYears,
      grades,
      departments,
      policies: {
        passingScorePercentage,
        absenceWarningPercent,
        absenceCriticalPercent,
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
        passingMark: c.passingMark !== null ? Number(c.passingMark) : passingScorePercentage,
      })),
    };
  }

  async updateAcademicPolicies(
    dto: {
      passingScorePercentage?: number;
      absenceWarningPercent?: number;
      absenceCriticalPercent?: number;
    },
    session: SmisSession,
  ) {
    if (dto.passingScorePercentage !== undefined) {
      const val = Number(dto.passingScorePercentage);
      if (isNaN(val) || val < 1 || val > 100) {
        throw Errors.validation('Passing score percentage must be between 1 and 100.');
      }
      await this.config.set('PASSING_SCORE_PERCENTAGE', val, session.personId, 'Director update');
    }
    if (dto.absenceWarningPercent !== undefined) {
      const val = Number(dto.absenceWarningPercent);
      if (isNaN(val) || val < 1 || val > 100) {
        throw Errors.validation('Absence warning threshold must be between 1 and 100.');
      }
      await this.config.set(
        'ABSENCE_WARNING_THRESHOLD_PERCENT',
        val,
        session.personId,
        'Director update',
      );
    }
    if (dto.absenceCriticalPercent !== undefined) {
      const val = Number(dto.absenceCriticalPercent);
      if (isNaN(val) || val < 1 || val > 100) {
        throw Errors.validation('Absence critical threshold must be between 1 and 100.');
      }
      await this.config.set(
        'ABSENCE_CRITICAL_THRESHOLD_PERCENT',
        val,
        session.personId,
        'Director update',
      );
    }

    await this.audit.log({
      entityType: 'SystemConfig',
      entityId: session.userId,
      eventCategory: 'GOVERNANCE',
      action: 'DIRECTOR_ACADEMIC_POLICY_UPDATED',
      actorUserId: session.userId,
      actorCode: ActorCode.ACT_03,
      afterState: dto,
    });

    return await this.getCurriculumGovernance();
  }

  async listFacultyGovernance() {
    const [employees, contractsRes, departments] = await Promise.all([
      this.staffProfile.listEmployees(),
      this.contracts.listContracts(),
      this.staffProfile.listDepartments(),
    ]);
    return {
      employees,
      contractSummary: contractsRes.summary,
      departments,
    };
  }

  async listCirculars() {
    const rows = await this.prisma.announcement.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((a) => ({
      id: a.id,
      title: a.title,
      bodySanitized: a.bodySanitized,
      audienceScope: a.audienceScope,
      status: a.status,
      publishedAt: a.publishedAt?.toISOString() || null,
      createdAt: a.createdAt.toISOString(),
    }));
  }

  async createCircular(
    dto: { title: string; body: string; audienceScope: string; publishImmediately?: boolean },
    session: SmisSession,
  ) {
    const draft = await this.announcements.createDraft(
      {
        title: dto.title,
        body: dto.body,
        audienceScope: dto.audienceScope as any,
      },
      session.userId,
    );
    if (dto.publishImmediately) {
      return await this.announcements.publishAnnouncement(draft.id, session.userId);
    }
    return draft;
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
