import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ActorCode } from '@mafed/shared';
import type { KelemeCallerContext } from './keleme-rbac.guard.js';
import type { AuthorizedApiContextSummary, AuthorizedApiSource } from './llm-adapter.service.js';

export interface KelemeCredentials {
  cookie?: string;
  authorization?: string;
}

interface EndpointSpec {
  id: string;
  path: string;
  label: string;
  office: string;
  allowedActors: string[];
  matchKeywords: string[];
  summarize: (data: any) => string;
}

@Injectable()
export class KelemeContextResolverService {
  private readonly logger = new Logger(KelemeContextResolverService.name);

  constructor(@Optional() private readonly config?: ConfigService) {}

  private getInternalApiBaseUrl(): string {
    const port = this.config?.get<number | string>('PORT') ?? process.env.PORT ?? 4000;
    return `http://127.0.0.1:${port}/api/v1`;
  }

  /**
   * Role-scoped system navigation directory so Keleme only guides users to dashboards/offices they are permitted to open.
   */
  getPermittedNavigationGuide(prompt: string, callerContext: KelemeCallerContext): string {
    const lower = prompt.toLowerCase();
    const asksNavigation =
      /\b(where|how do i|navigate|find|go to|open|which page|which office|dashboard|portal|menu|submit|contact|track|bole|bulbula|campus|address|email|help|can you do|what can you)\b/i.test(
        lower,
      );
    if (!asksNavigation && !callerContext.isAnonymous) {
      return '';
    }

    const roleSet = new Set<string>([
      callerContext.actorCode,
      ...(callerContext.roles ?? []),
    ]);

    const routes: string[] = [];

    if (callerContext.isAnonymous || roleSet.has('ACT-PUBLIC') || roleSet.has(ActorCode.ACT_13)) {
      routes.push(
        '• Admissions Application: /admissions/apply (Registrar & Admissions Office)',
        '• Application Status Tracker: /admissions/status (track using your Application Number & lookup details)',
        '• School Contact & Campus Inquiry: /contact (Bole Bulbula Campus, Addis Ababa, Ethiopia · Email: mafedacademyteam@gmail.com)',
        '• Open Teaching Vacancies & Contract Tracker: /vacancies & /vacancies/track',
        '• Receipt Verification: /verify/receipt/[receiptNumber] · Student ID Verification: /verify/id-card/[serial]',
      );
      return routes.join('\n');
    }

    if (roleSet.has(ActorCode.ACT_08)) {
      routes.push(
        '• Teacher Dashboard Overview: /teacher (classes today, pending attendance & marks KPIs)',
        '• Timetable: /teacher/timetable (daily & weekly teaching schedule, classroom assignments, conflict view)',
        '• Attendance: /teacher/attendance (record daily/period attendance, correction history, review student/parent absence notes)',
        '• Assignments & Grading: /teacher/assignments & /teacher/submissions',
        '• Teaching Materials & Lesson Plans: /teacher/lessons',
        '• Examination Marks Gradebook: /teacher/gradebook (save drafts, submit for Dept Head moderation, resubmit returned marks, request post-publication corrections)',
        '• Teacher Profile & Password: /teacher/profile',
      );
    }
    if (roleSet.has(ActorCode.ACT_09)) {
      routes.push(
        '• Department Head Overview (active appointment): /teacher/department',
        '• Faculty & Teaching Assignments: /teacher/department/faculty',
        '• Subject Mark Moderation: /teacher/department/moderation (approve or return with mandatory comments)',
        '• Curriculum & Lesson Reviews: /teacher/department/curriculum & /teacher/department/lesson-reviews',
      );
    }
    if (roleSet.has(ActorCode.ACT_10)) {
      routes.push(
        '• Head of Grade Overview (active appointment): /teacher/grade',
        '• Grade-Level Assessment Packages & Marks Approval: /teacher/grade/academics',
        '• Grade Sections & Teacher Coverage: /teacher/grade/sections',
        '• Attendance Escalations, Probation & Cases: /teacher/grade/attendance, /teacher/grade/probation, /teacher/grade/cases',
      );
    }
    if (roleSet.has(ActorCode.ACT_06)) {
      routes.push(
        '• HR Portal & Overview: /hr',
        '• Recruitment Vacancies, Applicants & Interviews: /hr/recruitment',
        '• Employee Directory, Contracts & Onboarding: /hr/employees & /hr/contracts',
        '• Leave Requests: /hr/leaves',
      );
    }
    if (roleSet.has(ActorCode.ACT_03)) {
      routes.push(
        '• Director Executive Dashboard: /director',
        '• Hiring & Final Offer Approvals: /director/hiring',
        '• Leadership Appointments (Dept Head / Head of Grade): /director/appointments',
        '• Appeals & Circulars: /director/appeals · /director/keleme (Keleme RAG Knowledge Repository)',
      );
    }
    if (roleSet.has(ActorCode.ACT_14)) {
      routes.push(
        '• IT Support Portal & Overview: /it-support',
        '• Incident Tickets: /it-support/tickets',
        '• Password Support (SC-05 bounded): /it-support/passwords',
        '• Workstations & Telemetry: /it-support/workstations · /it-support/telemetry',
      );
    }
    if (roleSet.has(ActorCode.ACT_01)) {
      routes.push(
        '• Super Admin Console: /admin/super',
        '• RBAC Roles & Permissions: /admin/super/roles · Sessions: /admin/super/sessions · Lockouts: /admin/super/security',
        '• Audit Logs: /admin/super/audit · Backups: /admin/super/backups',
        '• Integrations & Keleme AI Management: /admin/super/integrations · /admin/super/telemetry · /admin/super/keleme',
      );
    }
    if (roleSet.has(ActorCode.ACT_02)) {
      routes.push(
        '• School Admin Operations: /admin',
        '• Sections & Timetables: /admin/sections · /admin/timetables',
        '• Facilities, Calendar & Announcements: /admin/facilities · /admin/calendar · /admin/announcements',
      );
    }
    if (roleSet.has(ActorCode.ACT_04)) {
      routes.push(
        '• Registrar Office: /registrar',
        '• Enrollments, Students, Sections & Guardians: /registrar/admissions · /registrar/students · /registrar/sections · /registrar/guardians',
        '• Transcripts & ID Cards: /registrar/transcripts · /registrar/id-cards',
      );
    }
    if (roleSet.has(ActorCode.ACT_05)) {
      routes.push(
        '• Admissions Portal: /admissions',
        '• Campaigns, Applicants & Screening: /admissions/campaigns · /admissions/applicants · /admissions/documents · /admissions/decisions',
      );
    }
    if (roleSet.has(ActorCode.ACT_07)) {
      routes.push(
        '• Finance & Bursar Office: /finance',
        '• Fee Tariffs, Payments, Refunds & Receipts: /finance/tariffs · /finance/payments · /finance/refunds · /finance/receipts',
      );
    }
    if (roleSet.has(ActorCode.ACT_11)) {
      routes.push(
        '• Student Portal: /student',
        '• My Timetable, Attendance, Assignments, Exams & Results: /student/timetable · /student/attendance · /student/assignments · /student/examinations · /student/results',
        '• My Tuition Fees & Service Requests: /student/finance · /student/requests',
      );
    }
    if (roleSet.has(ActorCode.ACT_12)) {
      routes.push('• Parent Portal (Ward overview, attendance, results & fees): /parent');
    }
    if (roleSet.has(ActorCode.ACT_15)) {
      routes.push('• School Board Governance Portal: /board');
    }
    if (roleSet.has(ActorCode.ACT_16)) {
      routes.push('• Institutional Audit Portal: /admin/super/audit');
    }

    return routes.join('\n');
  }

  /**
   * Call existing authorized backend API endpoints using the authenticated caller's credentials and verified roles.
   * Never queries backend resources for anonymous callers or unauthorized role scopes.
   */
  async resolveAuthorizedApiContext(
    prompt: string,
    callerContext: KelemeCallerContext,
    credentials?: KelemeCredentials,
    fetcher: typeof fetch = fetch,
  ): Promise<AuthorizedApiContextSummary> {
    if (callerContext.isAnonymous || !callerContext.userId) {
      return { hasData: false, contextText: '', sources: [] };
    }

    // Must have real HTTP caller credentials to invoke guarded backend APIs without bypassing auth
    if (!credentials?.cookie && !credentials?.authorization) {
      return { hasData: false, contextText: '', sources: [] };
    }

    const lower = prompt.toLowerCase();
    const roleSet = new Set<string>([
      callerContext.actorCode,
      ...(callerContext.roles ?? []),
    ]);

    const specs = this.getEndpointCatalog().filter((spec) => {
      const hasActor = spec.allowedActors.some((actor) => roleSet.has(actor));
      if (!hasActor) return false;
      return spec.matchKeywords.some((kw) => lower.includes(kw));
    });

    if (specs.length === 0) {
      return { hasData: false, contextText: '', sources: [] };
    }

    const baseUrl = this.getInternalApiBaseUrl().replace(/\/$/, '');
    const headers: Record<string, string> = {};
    if (credentials.cookie) headers.cookie = credentials.cookie;
    if (credentials.authorization) headers.authorization = credentials.authorization;

    const selectedSpecs = specs.slice(0, 3);
    const contextSections: string[] = [];
    const sources: AuthorizedApiSource[] = [];
    const deniedApis: string[] = [];

    await Promise.all(
      selectedSpecs.map(async (spec) => {
        try {
          const res = await fetcher(`${baseUrl}${spec.path}`, {
            method: 'GET',
            headers,
            signal: AbortSignal.timeout(3500),
          });
          if (res.status === 401 || res.status === 403) {
            deniedApis.push(spec.id);
            return;
          }
          if (!res.ok) return;
          const payload = await res.json();
          const summary = spec.summarize(payload);
          if (summary.trim()) {
            contextSections.push(`[API: ${spec.label} (${spec.office})]\n${summary.trim()}`);
            sources.push({
              documentId: `api:${spec.id}`,
              documentTitle: spec.label,
              sourceOffice: spec.office,
              kind: 'authorized_api',
            });
          }
        } catch (err: any) {
          this.logger.warn(`Authorized API lookup failed for ${spec.path}: ${err?.message || err}`);
        }
      }),
    );

    return {
      hasData: contextSections.length > 0,
      contextText: contextSections.join('\n\n'),
      sources,
      deniedApis: deniedApis.length > 0 ? deniedApis : undefined,
    };
  }

  private getEndpointCatalog(): EndpointSpec[] {
    return [
      {
        id: 'teacher-overview',
        path: '/teacher/overview',
        label: 'Teacher Workspace Overview API',
        office: 'Teacher Workspace',
        allowedActors: [ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10],
        matchKeywords: [
          'my class',
          'my classes',
          'classes today',
          'my overview',
          'dashboard',
          'outstanding',
          'awaiting grading',
          'pending',
          'attendance not recorded',
          'marks outstanding',
          'returned mark',
          'assigned',
        ],
        summarize: (d) => {
          const m = d?.metrics || d || {};
          const classes = Array.isArray(d?.assignedClasses)
            ? d.assignedClasses.slice(0, 8).map((c: any) => `${c.subjectName || c.subject} (${c.gradeName || c.grade} ${c.sectionName || c.section})`).join(', ')
            : '';
          return [
            `Classes today: ${m.classesToday ?? 0}; Attendance not recorded: ${m.attendanceNotRecorded ?? 0}; Assignments awaiting grading: ${m.assignmentsAwaitingGrading ?? 0}; Marks outstanding: ${m.marksOutstanding ?? 0}; Returned mark submissions: ${m.returnedMarkSubmissions ?? 0}.`,
            classes ? `Assigned classes: ${classes}.` : '',
          ]
            .filter(Boolean)
            .join(' ');
        },
      },
      {
        id: 'teacher-timetable',
        path: '/teacher/timetable/details',
        label: 'Teacher Assigned Timetable API',
        office: 'Teacher Workspace',
        allowedActors: [ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10],
        matchKeywords: ['timetable', 'schedule', 'period', 'classroom', 'conflict', 'today'],
        summarize: (d) => {
          const slots = Array.isArray(d?.slots) ? d.slots : Array.isArray(d) ? d : [];
          const conflicts = Array.isArray(d?.conflicts) ? d.conflicts : [];
          if (slots.length === 0) return 'No published timetable slots currently assigned to your account.';
          const preview = slots
            .slice(0, 10)
            .map((s: any) => `${s.dayOfWeek || s.day} P${s.periodNo || s.period} (${s.startTime}-${s.endTime}): ${s.subjectName || s.subject} - ${s.sectionName || s.section}${s.classroomCode ? ` [${s.classroomCode}]` : ''}`)
            .join('; ');
          return `Assigned timetable (${slots.length} slots): ${preview}. Detected conflicts: ${conflicts.length}.`;
        },
      },
      {
        id: 'teacher-profile',
        path: '/teacher/profile/details',
        label: 'Teacher Profile & Appointments API',
        office: 'Teacher Workspace',
        allowedActors: [ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10],
        matchKeywords: ['my profile', 'my appointment', 'my role', 'my subject', 'employee code'],
        summarize: (d) => {
          const emp = d?.employee || d || {};
          const appts = Array.isArray(d?.appointments)
            ? d.appointments.filter((a: any) => a.status === 'Active').map((a: any) => `${a.appointmentType} (${a.departmentName || a.gradeName || 'Active'})`).join(', ')
            : '';
          return `Employee Code: ${emp.employeeCode || 'N/A'}; Job Title: ${emp.jobTitle || 'Teacher'}; Active leadership appointments: ${appts || 'None'}.`;
        },
      },
      {
        id: 'depthead-overview',
        path: '/depthead/overview',
        label: 'Department Head Overview API',
        office: 'Department Head',
        allowedActors: [ActorCode.ACT_09],
        matchKeywords: ['department', 'moderation', 'approval', 'unassigned', 'subject coverage', 'faculty'],
        summarize: (d) => {
          const dept = d?.department?.name || d?.departmentName || 'Appointed Department';
          const m = d?.metrics || d || {};
          return `Department: ${dept}; Pending departmental mark approvals: ${m.pendingMarkSubmissions ?? m.pendingModerationCount ?? 0}; Pending lesson reviews: ${m.pendingLessonReviews ?? 0}; Unassigned faculty count: ${m.unassignedFacultyCount ?? 0}; Subject coverage: ${m.subjectCoveragePercent ?? 0}%.`;
        },
      },
      {
        id: 'gradehead-overview',
        path: '/gradehead/overview',
        label: 'Head of Grade Overview API',
        office: 'Head of Grade',
        allowedActors: [ActorCode.ACT_10],
        matchKeywords: ['grade', 'section', 'package', 'approval', 'probation', 'coverage'],
        summarize: (d) => {
          const g = d?.grade?.name || d?.gradeName || 'Appointed Grade';
          const m = d?.metrics || d || {};
          return `Appointed Grade: ${g}; Pending grade result packages: ${m.pendingGradePackages ?? m.pendingApprovals ?? 0}; Teacher coverage: ${m.teacherCoveragePercent ?? 0}%; Active sections: ${Array.isArray(d?.sections) ? d.sections.length : 0}.`;
        },
      },
      {
        id: 'hr-overview',
        path: '/hr/overview',
        label: 'HR Recruitment & Workforce Overview API',
        office: 'Human Resources Office',
        allowedActors: [ActorCode.ACT_06, ActorCode.ACT_03, ActorCode.ACT_02],
        matchKeywords: ['hr', 'vacanc', 'recruit', 'applicant', 'candidate', 'leave', 'headcount', 'employee'],
        summarize: (d) => {
          const m = d?.metrics || d || {};
          return `Active vacancies: ${m.activeVacancies ?? m.publishedVacancies ?? 0}; Recruitment applications: ${m.totalRecruitmentApplications ?? m.applicantsCount ?? 0}; Pending leave requests: ${m.pendingLeaveRequests ?? 0}; Active employees: ${m.activeEmployees ?? m.totalEmployees ?? 0}.`;
        },
      },
      {
        id: 'director-overview',
        path: '/director/overview',
        label: 'Director Executive Overview API',
        office: 'School Director Office',
        allowedActors: [ActorCode.ACT_03],
        matchKeywords: ['director', 'hiring docket', 'awaiting approval', 'appeals', 'appointment', 'school operations', 'overview'],
        summarize: (d) => {
          const m = d?.metrics || d || {};
          return `Director overview — Pending hiring decisions: ${m.pendingHiringApprovals ?? 0}; Active leadership appointments: ${m.activeAppointments ?? 0}; Open executive appeals: ${m.pendingAppeals ?? 0}; Total students: ${m.totalStudents ?? 0}.`;
        },
      },
      {
        id: 'itsupport-overview',
        path: '/itsupport/overview',
        label: 'IT Support Operations API',
        office: 'IT Support Desk',
        allowedActors: [ActorCode.ACT_14, ActorCode.ACT_01],
        matchKeywords: ['ticket', 'incident', 'workstation', 'it support', 'outage', 'health', 'password'],
        summarize: (d) => {
          const m = d?.metrics || d || {};
          return `IT Support queue — Open tickets: ${m.openTickets ?? 0}; High/Critical incidents: ${m.criticalIncidents ?? 0}; Monitored workstations: ${m.totalWorkstations ?? 0}.`;
        },
      },
      {
        id: 'superadmin-telemetry',
        path: '/superadmin/telemetry',
        label: 'Super Admin Telemetry API',
        office: 'Super Admin Console',
        allowedActors: [ActorCode.ACT_01],
        matchKeywords: ['telemetry', 'backup', 'audit log', 'session', 'keleme', 'health', 'system status'],
        summarize: (d) => {
          const c = d?.counts || {};
          return `System Telemetry — DB connected: ${Boolean(d?.databaseConnected)}; Audit trigger IC-14 active: ${Boolean(d?.immutableAuditTriggerActive)}; Keleme AI configured: ${Boolean(d?.kelemeAiConfigured)}; Users: ${c.users ?? 0}; Active sessions: ${c.activeSessions ?? 0}; Audit entries: ${c.auditLogs ?? 0}.`;
        },
      },
      {
        id: 'student-self',
        path: '/students/me',
        label: 'Student Profile & Enrollment API',
        office: 'Registrar & Student Portal',
        allowedActors: [ActorCode.ACT_11],
        matchKeywords: ['my grade', 'my mark', 'my attendance', 'my timetable', 'my fee', 'my section', 'my status'],
        summarize: (d) => {
          if (!d) return '';
          return `Student code: ${d.studentCode || 'N/A'}; Enrollment status: ${d.enrollmentStatus || d.status || 'Active'}; Grade/Section: ${d.gradeName || ''} ${d.sectionName || ''}.`;
        },
      },
      {
        id: 'parent-children',
        path: '/parents/children',
        label: 'Parent Verified Ward Links API',
        office: 'Parent Portal',
        allowedActors: [ActorCode.ACT_12],
        matchKeywords: ['my child', 'my ward', 'my son', 'my daughter'],
        summarize: (d) => {
          const kids = Array.isArray(d) ? d : Array.isArray(d?.children) ? d.children : [];
          if (kids.length === 0) return 'No verified student ward links are attached to your guardian account.';
          return `Verified linked wards (${kids.length}): ${kids.map((k: any) => `${k.fullName || k.studentCode} (${k.gradeName || k.grade || ''})`).join(', ')}.`;
        },
      },
    ];
  }
}
