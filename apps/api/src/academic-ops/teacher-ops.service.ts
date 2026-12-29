import { Injectable, Optional } from '@nestjs/common';
import { Prisma, type Examination } from '@prisma/client';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import type { SmisSession } from '../auth/session.service.js';
import { MarkEntryService } from '../examinations/mark-entry.service.js';
import { describeStructureProblem } from '../examinations/assessment-weighting.service.js';
import { componentCategory, componentOrder, examAssessments, followsMarkingPolicy } from '../examinations/assessment-structure.js';
import { closedReason, describeWindows, entryCategory, loadEntryWindows } from '../examinations/assessment-entry-windows.js';
import { semesterForTerm } from '../academics/course-enrollment.js';
import { allowsNotification, filterRecipientsByPreference } from '../notification-preferences/notification-preference.policy.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { liveTimetableIdsForCurrentYears } from '../academics/grade-timetable.service.js';
import { eager } from './eager.js';

type SheetExamination = Pick<
  Examination,
  'id' | 'academicYearId' | 'termId' | 'gradeId' | 'name' | 'status' | 'requiredAssessments'
>;

const todayDowNow = () => {
  const js = new Date().getDay(); // 0=Sun..6=Sat -> Mon=1..Sun=7
  return js === 0 ? 7 : js;
};

/** The person's active teaching assignments with everything they are shown with. */
const teachingScopeSql = (personId: string) => Prisma.sql`
  SELECT ta.id, ta.employee_id, ta.academic_year_id, ta.section_id, ta.subject_id, ta.assignment_role,
         ay.name AS year_name, ay.code AS year_code, s.name AS section_name,
         g.id AS grade_id, g.name AS grade_name, st.name AS stream_name,
         sub.code AS subject_code, sub.name AS subject_name, sub.department_id, d.name AS department_name,
         COALESCE(ec.enrolled, 0)::int AS enrolled
    FROM teacher_assignment ta
    LEFT JOIN academic_year ay ON ay.id = ta.academic_year_id
    LEFT JOIN section s ON s.id = ta.section_id
    LEFT JOIN grade g ON g.id = s.grade_id
    LEFT JOIN stream st ON st.id = s.stream_id
    LEFT JOIN subject sub ON sub.id = ta.subject_id
    LEFT JOIN department d ON d.id = sub.department_id
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS enrolled FROM student_enrollment se
       WHERE se.section_id = ta.section_id
         AND se.academic_year_id = ta.academic_year_id
         AND se.status IN ('Active', 'Repeating')
    ) ec ON TRUE
   WHERE ta.employee_id = (SELECT e.id FROM employee e WHERE e.person_id = ${personId}::uuid) AND ta.is_active = TRUE`;

@Injectable()
export class TeacherOpsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly markEntry: MarkEntryService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly mailer?: IamMailerService,
  ) {}

  async getEmployeeByPersonId(personId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { personId },
      include: { person: true },
    });
    if (!employee) {
      throw Errors.forbidden(
        'No active employee profile is linked to this account.',
        'TEACHER_EMPLOYEE_NOT_FOUND',
      );
    }
    return employee;
  }

  /**
   * One round trip: the teacher's active assignments with year, section, grade, stream, subject,
   * department and live enrollment count. Every teacher page needs this scope; it used to take
   * 9 queries in 4 sequential round trips per request (including full grade/stream/department reads).
   */
  private async getEnrichedAssignmentsSql(personId: string) {
    const rows = await this.prisma.$queryRaw<Array<{
      id: string; employee_id: string; academic_year_id: string; section_id: string; subject_id: string;
      assignment_role: string; year_name: string | null; year_code: string | null; section_name: string | null;
      grade_id: string | null; grade_name: string | null; stream_name: string | null; subject_code: string | null;
      subject_name: string | null; department_id: string | null; department_name: string | null; enrolled: number;
    }>>`${teachingScopeSql(personId)}`;
    return rows.map((r) => ({
      id: r.id,
      employeeId: r.employee_id,
      academicYearId: r.academic_year_id,
      academicYearName: r.year_name || r.year_code || r.academic_year_id,
      sectionId: r.section_id,
      sectionName: `${r.grade_name ? `${r.grade_name}-` : ''}${r.section_name || r.section_id}${r.stream_name ? ` (${r.stream_name})` : ''}`,
      gradeId: r.grade_id || null,
      gradeName: r.grade_name || null,
      subjectId: r.subject_id,
      subjectCode: r.subject_code || '',
      subjectName: r.subject_name || r.subject_id,
      departmentId: r.department_id || null,
      departmentName: r.department_name || null,
      assignmentRole: r.assignment_role,
      enrolledStudentsCount: Number(r.enrolled) || 0,
    }));
  }

  /** The signed-in teacher's employee profile and active assignments, loaded together in one round trip. */
  private async loadTeacherScope(personId: string) {
    const assignments$ =
      typeof (this.prisma as any).$queryRaw === 'function' ? eager(() => this.getEnrichedAssignmentsSql(personId)) : null;
    const employee = await this.getEmployeeByPersonId(personId);
    return { employee, assignments: await (assignments$ ?? this.getEnrichedAssignments(employee.id)) };
  }

  private async getEnrichedAssignments(employeeId: string) {
    const assignments = await this.prisma.teacherAssignment.findMany({
      where: { employeeId, isActive: true },
    });
    if (assignments.length === 0) return [];

    const [years, sections, subjects, grades, streams, departments] = await Promise.all([
      this.prisma.academicYear.findMany({
        where: { id: { in: [...new Set(assignments.map((a) => a.academicYearId))] } },
      }),
      this.prisma.section.findMany({
        where: { id: { in: [...new Set(assignments.map((a) => a.sectionId))] } },
      }),
      this.prisma.subject.findMany({
        where: { id: { in: [...new Set(assignments.map((a) => a.subjectId))] } },
      }),
      this.prisma.grade.findMany(),
      this.prisma.stream.findMany(),
      this.prisma.department.findMany(),
    ]);

    const yearMap = new Map(years.map((y) => [y.id, y]));
    const sectionMap = new Map(sections.map((s) => [s.id, s]));
    const subjectMap = new Map(subjects.map((s) => [s.id, s]));
    const gradeMap = new Map(grades.map((g) => [g.id, g]));
    const streamMap = new Map(streams.map((s) => [s.id, s]));
    const deptMap = new Map(departments.map((d) => [d.id, d]));

    const sectionIds = [...new Set(assignments.map((a) => a.sectionId))];
    const enrollmentCounts = await this.prisma.studentEnrollment.groupBy({
      by: ['sectionId'],
      where: {
        sectionId: { in: sectionIds },
        status: { in: ['Active', 'Repeating'] },
      },
      _count: { id: true },
    });
    const countMap = new Map(enrollmentCounts.map((c) => [c.sectionId || '', c._count.id]));

    return assignments.map((a) => {
      const year = yearMap.get(a.academicYearId);
      const section = sectionMap.get(a.sectionId);
      const subject = subjectMap.get(a.subjectId);
      const grade = section ? gradeMap.get(section.gradeId) : undefined;
      const stream = section?.streamId ? streamMap.get(section.streamId) : undefined;
      const department = subject ? deptMap.get(subject.departmentId) : undefined;

      return {
        id: a.id,
        employeeId: a.employeeId,
        academicYearId: a.academicYearId,
        academicYearName: year?.name || year?.code || a.academicYearId,
        sectionId: a.sectionId,
        sectionName: `${grade ? `${grade.name}-` : ''}${section?.name || a.sectionId}${stream ? ` (${stream.name})` : ''}`,
        gradeId: grade?.id || null,
        gradeName: grade?.name || null,
        subjectId: a.subjectId,
        subjectCode: subject?.code || '',
        subjectName: subject?.name || a.subjectId,
        departmentId: subject?.departmentId || null,
        departmentName: department?.name || null,
        assignmentRole: a.assignmentRole,
        enrolledStudentsCount: countMap.get(a.sectionId) || 0,
      };
    });
  }

  /**
   * The gradebook in one round trip, read together with the teaching scope: the examinations, terms and sections of
   * every class the person teaches, and the mark sheet that will be shown. The sheet is chosen here in the same order
   * of preference as in getGradebookWorkbench, which uses it only when it is the very sheet it chose itself.
   */
  private async loadGradebookReads(
    personId: string,
    filters?: { examinationId?: string; sectionId?: string; subjectId?: string; academicYearId?: string },
  ) {
    const wanted = { year: filters?.academicYearId || null, section: filters?.sectionId || null, subject: filters?.subjectId || null };
    const [row] = await this.prisma.$queryRaw<
      Array<{
        examinations: SheetExamination[];
        terms: Array<{ id: string; name: string; sequenceNo: number; academicYearId: string }>;
        sections: Array<{ id: string; academicYearId: string; gradeId: string }>;
        sheet: {
          academicYearId: string; sectionId: string; subjectId: string; examinationId: string | null;
          components: Array<{ id: string; name: string; maxScore: number; weightPercent: number }>;
          submissions: Array<{
            id: string; status: string; submittedAt: string | null;
            markApprovals: Array<{
              id: string; markSubmissionId: string; approvalStage: string; approverUserId: string; appointmentId: string | null;
              decision: string; comments: string | null; createdAt: string;
            }>;
          }>;
          marks: Array<{ studentEnrollmentId: string; assessmentComponentId: string; rawScore: number; status: string }>;
          windows: Array<{ examination_id: string; category: string; opens_at: string; closes_at: string; is_active: boolean }>;
          enrollments: Array<{
            id: string; admissionSemester: number | null; semesters: string[] | null;
            student: { studentCode: string; person: { firstName: string; middleName: string | null; lastName: string } };
          }>;
        } | null;
      }>
    >`
      WITH scope AS MATERIALIZED (${teachingScopeSql(personId)}),
      taught AS (
        SELECT DISTINCT sc.academic_year_id AS year_id, s.id AS section_id, s.academic_year_id, s.grade_id
          FROM scope sc JOIN section s ON s.id = sc.section_id),
      exams AS (
        SELECT ex.*, row_number() OVER (ORDER BY ex.exam_window_start DESC) AS row_no FROM examination ex
         WHERE EXISTS (SELECT 1 FROM taught t WHERE t.year_id = ex.academic_year_id AND t.grade_id = ex.grade_id)),
      class AS (
        SELECT n.* FROM (SELECT scope.*, row_number() OVER () AS row_no FROM scope) n
         ORDER BY ((${wanted.section}::text IS NULL OR n.section_id::text = ${wanted.section}) AND (${wanted.subject}::text IS NULL OR n.subject_id::text = ${wanted.subject})) DESC,
                  (${wanted.year}::text IS NULL OR n.academic_year_id::text = ${wanted.year}) DESC, n.row_no
         LIMIT 1),
      sheet AS (
        SELECT class.academic_year_id, class.section_id, class.subject_id,
               (SELECT ex.id FROM exams ex
                 WHERE ex.academic_year_id = class.academic_year_id AND ex.grade_id = class.grade_id AND ex.status <> 'Draft'
                 ORDER BY COALESCE(ex.id::text = ${filters?.examinationId || null}::text, FALSE) DESC, (ex.status = 'Active') DESC, ex.row_no
                 LIMIT 1) AS examination_id
          FROM class)
      SELECT
        COALESCE((SELECT json_agg(json_build_object(
          'id', ex.id, 'academicYearId', ex.academic_year_id, 'termId', ex.term_id, 'gradeId', ex.grade_id, 'name', ex.name,
          'status', ex.status, 'requiredAssessments', ex.assessment_components) ORDER BY ex.row_no) FROM exams ex), '[]'::json) AS examinations,
        COALESCE((SELECT json_agg(json_build_object('id', t.id, 'name', t.name, 'sequenceNo', t.sequence_no, 'academicYearId', t.academic_year_id))
          FROM term t WHERE t.id IN (SELECT term_id FROM exams)), '[]'::json) AS terms,
        COALESCE((SELECT json_agg(json_build_object('id', t.section_id, 'academicYearId', t.academic_year_id, 'gradeId', t.grade_id))
          FROM taught t), '[]'::json) AS sections,
        (SELECT json_build_object(
          'academicYearId', sh.academic_year_id, 'sectionId', sh.section_id, 'subjectId', sh.subject_id, 'examinationId', sh.examination_id,
          'components', COALESCE((SELECT json_agg(json_build_object('id', ac.id, 'name', ac.name, 'maxScore', ac.max_score, 'weightPercent', ac.weight_percent) ORDER BY ac.name)
            FROM assessment_component ac WHERE ac.examination_id = sh.examination_id AND ac.subject_id = sh.subject_id), '[]'::json),
          'submissions', COALESCE((SELECT json_agg(json_build_object('id', ms.id, 'status', ms.status, 'submittedAt', ms.submitted_at,
              'markApprovals', COALESCE((SELECT json_agg(json_build_object(
                  'id', ma.id, 'markSubmissionId', ma.mark_submission_id, 'approvalStage', ma.approval_stage, 'approverUserId', ma.approver_user_id,
                  'appointmentId', ma.appointment_id, 'decision', ma.decision, 'comments', ma.comments, 'createdAt', ma.created_at) ORDER BY ma.created_at DESC)
                FROM mark_approval ma WHERE ma.mark_submission_id = ms.id), '[]'::json)) ORDER BY ms.created_at DESC)
            FROM mark_submission ms
           WHERE ms.examination_id = sh.examination_id AND ms.section_id = sh.section_id AND ms.subject_id = sh.subject_id), '[]'::json),
          'marks', COALESCE((SELECT json_agg(json_build_object('studentEnrollmentId', sm.student_enrollment_id, 'assessmentComponentId', sm.assessment_component_id,
              'rawScore', sm.raw_score, 'status', sm.status))
            FROM student_mark sm
            JOIN assessment_component ac ON ac.id = sm.assessment_component_id AND ac.examination_id = sh.examination_id AND ac.subject_id = sh.subject_id
            JOIN student_enrollment se ON se.id = sm.student_enrollment_id AND se.academic_year_id = sh.academic_year_id AND se.section_id = sh.section_id), '[]'::json),
          'windows', COALESCE((SELECT json_agg(json_build_object('examination_id', w.examination_id, 'category', w.category, 'opens_at', w.opens_at,
              'closes_at', w.closes_at, 'is_active', w.is_active)) FROM assessment_entry_window w WHERE w.examination_id = sh.examination_id), '[]'::json),
          'enrollments', COALESCE((SELECT json_agg(json_build_object('id', se.id, 'admissionSemester', se.admission_semester,
              'semesters', (SELECT json_agg(cr.semester) FROM course_registration cr
                             WHERE cr.student_enrollment_id = se.id AND cr.subject_id = sh.subject_id AND cr.status = 'Registered'),
              'student', json_build_object('studentCode', st.student_code,
                'person', json_build_object('firstName', p.first_name, 'middleName', p.middle_name, 'lastName', p.last_name))))
            FROM student_enrollment se JOIN student st ON st.id = se.student_id JOIN person p ON p.id = st.person_id
           WHERE se.academic_year_id = sh.academic_year_id AND se.section_id = sh.section_id AND se.status IN ('Active', 'Repeating')), '[]'::json))
          FROM sheet sh) AS sheet`;
    return row!;
  }

  /**
   * The parts of the dashboard that depend on who the teacher is (students taught, department name, the week's
   * published slots, figures of the departments and grades they lead), read together with the teaching scope.
   */
  private async loadOverviewFacts(personId: string) {
    const [row] = await this.prisma.$queryRaw<
      Array<{
        studentCount: number;
        departmentName: string | null;
        departments: Array<{ id: string; name: string; marks: number; lessons: number }>;
        grades: Array<{ id: string; name: string; cases: number; reviews: number; probation: number }>;
        slots: Array<{
          id: string; timetableId: string; dayOfWeek: number; periodNo: number; subjectName: string; sectionName: string;
          roomCode: string; building: string; startTime: string; endTime: string;
        }>;
      }>
    >`
      WITH me AS (SELECT id, department_id FROM employee WHERE person_id = ${personId}::uuid),
      led AS (
        SELECT ap.appointment_type, ap.department_id, ap.grade_id FROM appointment ap JOIN me ON me.id = ap.employee_id
         WHERE ap.status = 'Active' AND ap.appointment_type IN ('DepartmentHead', 'HeadOfGrade'))
      SELECT
        (SELECT COUNT(*)::int FROM student_enrollment se
          WHERE se.status IN ('Active', 'Repeating')
            AND se.section_id IN (SELECT ta.section_id FROM teacher_assignment ta JOIN me ON me.id = ta.employee_id WHERE ta.is_active)) AS "studentCount",
        (SELECT d.name FROM department d JOIN me ON me.department_id = d.id) AS "departmentName",
        COALESCE((SELECT json_agg(json_build_object('id', d.id, 'name', d.name,
            'marks', (SELECT COUNT(*) FROM mark_submission ms JOIN subject s ON s.id = ms.subject_id
                       WHERE s.department_id = d.id AND ms.status = 'Submitted'),
            'lessons', (SELECT COUNT(*) FROM lesson_plan lp
                          JOIN teacher_assignment ta ON ta.id = lp.teacher_assignment_id
                          JOIN subject s ON s.id = ta.subject_id
                         WHERE s.department_id = d.id AND lp.status = 'Submitted')))
          FROM department d WHERE d.id IN (SELECT department_id FROM led WHERE appointment_type = 'DepartmentHead')), '[]'::json) AS departments,
        COALESCE((SELECT json_agg(json_build_object('id', g.id, 'name', g.name,
            'cases', (SELECT COUNT(*) FROM disciplinary_case dc
                       WHERE dc.status IN ('Open', 'Investigating', 'HearingScheduled')
                         AND EXISTS (SELECT 1 FROM student_enrollment se WHERE se.student_id = dc.student_id AND se.grade_id = g.id)),
            'reviews', (SELECT COUNT(*) FROM mark_submission ms JOIN section s ON s.id = ms.section_id
                         WHERE s.grade_id = g.id AND ms.status = 'SubjectApproved'),
            'probation', (SELECT COUNT(*) FROM academic_probation_case pc
                           WHERE pc.grade_id = g.id AND pc.status IN ('Active', 'Monitoring'))))
          FROM grade g WHERE g.id IN (SELECT grade_id FROM led WHERE appointment_type = 'HeadOfGrade')), '[]'::json) AS grades,
        COALESCE((SELECT json_agg(json_build_object(
            'id', ts.id, 'timetableId', ts.timetable_id, 'dayOfWeek', ts.day_of_week, 'periodNo', ts.period_no,
            'subjectName', sub.name, 'sectionName', g.name || '-' || sec.name, 'roomCode', c.room_code, 'building', c.building,
            'startTime', to_char(ts.start_time, 'HH24:MI'), 'endTime', to_char(ts.end_time, 'HH24:MI')) ORDER BY ts.start_time)
          FROM timetable_slot ts
          JOIN me ON me.id = ts.teacher_employee_id
          JOIN timetable tt ON tt.id = ts.timetable_id AND tt.status = 'Published'
          JOIN academic_year ay ON ay.id = tt.academic_year_id AND ay.is_current
          JOIN subject sub ON sub.id = ts.subject_id
          JOIN section sec ON sec.id = ts.section_id
          JOIN grade g ON g.id = sec.grade_id
          JOIN classroom c ON c.id = ts.classroom_id), '[]'::json) AS slots`;
    return row!;
  }

  async getOverview(session: SmisSession) {
    const facts$ =
      typeof (this.prisma as any).$queryRaw === 'function' ? eager(() => this.loadOverviewFacts(session.personId)) : null;
    // The live timetable ids do not depend on who the teacher is: start loading them straight away.
    const liveIdsPromise = eager(() => liveTimetableIdsForCurrentYears(this.prisma));
    // Everything reachable from the signed-in person starts together with the employee lookup.
    const ownAssignments = { employee: { personId: session.personId }, isActive: true };
    const pendingSubmissions$ = eager(() =>
      this.prisma.assignmentSubmission.count({
        where: { assignment: { teacherAssignment: ownAssignments }, feedbacks: { none: {} } },
      }),
    );
    const lessonPlansCount$ = eager(() => this.prisma.lessonPlan.count({ where: { teacherAssignment: ownAssignments } }));
    // Both leadership appointments in one query (was two).
    const leadership$ = eager(() =>
      this.prisma.appointment.findMany({
        where: {
          employee: { personId: session.personId },
          appointmentType: { in: ['DepartmentHead', 'HeadOfGrade'] },
          status: 'Active',
          startDate: { lte: new Date() },
          endDate: { gte: new Date() },
        },
        orderBy: { startDate: 'asc' },
        take: 200,
      }),
    );
    const account$ = eager(() =>
      this.prisma.userAccount.findUnique({
        where: { id: session.userId },
        select: { status: true, activatedAt: true, username: true },
      }),
    );
    const contract$ = eager(() =>
      this.prisma.employmentContract.findFirst({
        where: { employee: { personId: session.personId }, status: 'Active' },
        orderBy: { versionNo: 'desc' },
        select: { contractType: true, startDate: true, endDate: true, status: true, versionNo: true },
      }),
    );
    const { employee, assignments } = await this.loadTeacherScope(session.personId);
    const uniqueSectionIds = [...new Set(assignments.map((a) => a.sectionId))];
    const facts = await facts$;

    const studentCount$ = eager(() =>
      facts ? facts.studentCount : uniqueSectionIds.length > 0
        ? this.prisma.studentEnrollment.count({
            where: { sectionId: { in: uniqueSectionIds }, status: { in: ['Active', 'Repeating'] } },
          })
        : 0,
    );
    const employeeDept$ = eager(() =>
      facts ? { name: facts.departmentName } : employee.departmentId
        ? this.prisma.department.findUnique({ where: { id: employee.departmentId }, select: { name: true } })
        : null,
    );
    const activeSlots$ = eager(async () => {
      const liveIds = await liveIdsPromise;
      // The whole week: periods/week is counted from it.
      if (facts) return facts.slots.filter((s) => liveIds.includes(s.timetableId)).slice(0, 200);
      const slots = await this.prisma.timetableSlot.findMany({
        where: { teacherEmployeeId: employee.id, timetableId: { in: liveIds } },
        include: { subject: true, section: { include: { grade: true } }, classroom: true },
        orderBy: [{ startTime: 'asc' }],
        take: 200,
      });
      return slots.map((s) => ({
        id: s.id,
        dayOfWeek: s.dayOfWeek,
        periodNo: s.periodNo,
        subjectName: s.subject.name,
        sectionName: `${s.section.grade.name}-${s.section.name}`,
        roomCode: s.classroom.roomCode,
        building: s.classroom.building,
        startTime: s.startTime.toISOString().slice(11, 16),
        endTime: s.endTime.toISOString().slice(11, 16),
      }));
    });
    const leadershipAppointments = await leadership$;
    const deptHeadAppointment = leadershipAppointments.find((a) => a.appointmentType === 'DepartmentHead') ?? null;
    const gradeHeadAppointment = leadershipAppointments.find((a) => a.appointmentType === 'HeadOfGrade') ?? null;

    // The two leadership summaries are independent: load them at the same time, not one after the other.
    const loadDepartmentLeadership = async (): Promise<{
      appointmentId: string;
      departmentId: string;
      departmentName: string;
      pendingMarkSubmissions: number;
      pendingLessonReviews: number;
    } | null> => {
      if (deptHeadAppointment?.departmentId) {
        const led = facts?.departments.find((d) => d.id === deptHeadAppointment.departmentId);
        if (led) {
          return {
            appointmentId: deptHeadAppointment.id,
            departmentId: led.id,
            departmentName: led.name || 'Academic Department',
            pendingMarkSubmissions: led.marks,
            pendingLessonReviews: led.lessons,
          };
        }
        const [dept, [pending]] = await Promise.all([
          this.prisma.department.findUnique({ where: { id: deptHeadAppointment.departmentId } }),
          this.prisma.$queryRaw<Array<{ marks: number; lessons: number }>>`
            SELECT (SELECT COUNT(*)::int FROM mark_submission ms JOIN subject s ON s.id = ms.subject_id
                     WHERE s.department_id = ${deptHeadAppointment.departmentId}::uuid AND ms.status = 'Submitted') AS marks,
                   (SELECT COUNT(*)::int FROM lesson_plan lp
                      JOIN teacher_assignment ta ON ta.id = lp.teacher_assignment_id
                      JOIN subject s ON s.id = ta.subject_id
                     WHERE s.department_id = ${deptHeadAppointment.departmentId}::uuid AND lp.status = 'Submitted') AS lessons`,
        ]);
        const pendingMarkSubmissions = Number(pending?.marks ?? 0);
        const pendingLessonReviews = Number(pending?.lessons ?? 0);

        return {
          appointmentId: deptHeadAppointment.id,
          departmentId: deptHeadAppointment.departmentId,
          departmentName: dept?.name || 'Academic Department',
          pendingMarkSubmissions,
          pendingLessonReviews,
        };
      }

      return null;
    };
    const loadGradeLeadership = async (): Promise<{
      appointmentId: string;
      gradeId: string;
      gradeName: string;
      openDisciplinaryCases: number;
      pendingGradeMarkReviews: number;
      activeProbationCases: number;
    } | null> => {
      if (gradeHeadAppointment?.gradeId) {
        const led = facts?.grades.find((g) => g.id === gradeHeadAppointment.gradeId);
        if (led) {
          return {
            appointmentId: gradeHeadAppointment.id,
            gradeId: led.id,
            gradeName: led.name || 'Grade Cohort',
            openDisciplinaryCases: led.cases,
            pendingGradeMarkReviews: led.reviews,
            activeProbationCases: led.probation,
          };
        }
        const [grade, openDisciplinaryCases, [pendingReviews], activeProbationCases] = await Promise.all([
          this.prisma.grade.findUnique({ where: { id: gradeHeadAppointment.gradeId } }),
          this.prisma.disciplinaryCase.count({
            where: {
              status: { in: ['Open', 'Investigating', 'HearingScheduled'] },
              student: { enrollments: { some: { gradeId: gradeHeadAppointment.gradeId } } },
            },
          }),
          this.prisma.$queryRaw<Array<{ total: number }>>`
            SELECT COUNT(*)::int AS total FROM mark_submission ms JOIN section s ON s.id = ms.section_id
             WHERE s.grade_id = ${gradeHeadAppointment.gradeId}::uuid AND ms.status = 'SubjectApproved'`,
          this.prisma.academicProbationCase.count({
            where: { gradeId: gradeHeadAppointment.gradeId, status: { in: ['Active', 'Monitoring'] } },
          }),
        ]);

        return {
          appointmentId: gradeHeadAppointment.id,
          gradeId: gradeHeadAppointment.gradeId,
          gradeName: grade?.name || 'Grade Cohort',
          openDisciplinaryCases,
          pendingGradeMarkReviews: Number(pendingReviews?.total ?? 0),
          activeProbationCases,
        };
      }
      return null;
    };
    // Own profile, employment and account state are always shown, including while awaiting assignment.
    const [
      departmentLeadership,
      gradeLeadership,
      studentCount,
      pendingSubmissions,
      lessonPlansCount,
      activeSlots,
      account,
      employeeDept,
      activeContract,
    ] = await Promise.all([
      loadDepartmentLeadership(),
      loadGradeLeadership(),
      studentCount$,
      pendingSubmissions$,
      lessonPlansCount$,
      activeSlots$,
      account$,
      employeeDept$,
      contract$,
    ]);

    const todayDow = todayDowNow();
    const todaysSchedule = activeSlots
      .filter((s) => s.dayOfWeek === todayDow)
      .map((s) => ({
        id: s.id,
        periodNo: s.periodNo,
        subjectName: s.subjectName,
        sectionName: s.sectionName,
        roomCode: s.roomCode,
        building: s.building,
        startTime: s.startTime,
        endTime: s.endTime,
      }));

    return {
      teacher: {
        employeeId: employee.id,
        employeeCode: employee.employeeCode,
        fullName: [employee.person.firstName, employee.person.middleName, employee.person.lastName]
          .filter(Boolean)
          .join(' '),
        email: employee.person.primaryEmail || '',
        phone: employee.person.primaryPhone || '',
        username: account?.username || null,
        jobTitle: employee.jobTitle,
        departmentName: employeeDept?.name || null,
        hireDate: employee.hireDate.toISOString().split('T')[0],
        employmentStatus: employee.employmentStatus,
        accountStatus: account?.status || null,
        accountActivatedAt: account?.activatedAt ? account.activatedAt.toISOString() : null,
        contract: activeContract
          ? {
              contractType: activeContract.contractType,
              startDate: activeContract.startDate.toISOString().split('T')[0],
              endDate: activeContract.endDate ? activeContract.endDate.toISOString().split('T')[0] : null,
              status: activeContract.status,
              versionNo: activeContract.versionNo,
            }
          : null,
      },
      assignmentStatus: assignments.length > 0 ? 'ASSIGNED' : 'AWAITING_ASSIGNMENT',
      checkedAt: new Date().toISOString(),
      metrics: {
        assignedSectionsCount: uniqueSectionIds.length,
        assignedSubjectsCount: new Set(assignments.map((a) => a.subjectId)).size,
        totalStudentsCount: studentCount,
        pendingGradingCount: pendingSubmissions,
        lessonPlansCount,
        weeklyPeriodsCount: activeSlots.length,
      },
      assignments,
      todaysSchedule,
      departmentLeadership,
      gradeLeadership,
    };
  }

  async getTimetable(session: SmisSession) {
    // Only the live published timetables (current semester); drafts and archived versions never show.
    const liveIds$ = eager(() => liveTimetableIdsForCurrentYears(this.prisma));
    const employee = await this.getEmployeeByPersonId(session.personId);
    const liveIds = await liveIds$;
    const [slots] = await Promise.all([
      this.prisma.timetableSlot.findMany({
        where: { teacherEmployeeId: employee.id, timetableId: { in: liveIds } },
        include: {
          timetable: { include: { term: true, academicYear: true } },
          subject: true,
          section: { include: { grade: true } },
          classroom: true,
        },
        orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
        take: 500,
      }),
    ]);
    const active = slots;

    return active.map((s) => ({
      id: s.id,
      dayOfWeek: s.dayOfWeek,
      periodNo: s.periodNo,
      startTime: s.startTime.toISOString().slice(11, 16),
      endTime: s.endTime.toISOString().slice(11, 16),
      subjectId: s.subjectId,
      subjectCode: s.subject.code,
      subjectName: s.subject.name,
      sectionId: s.sectionId,
      sectionName: `${s.section.grade.name}-${s.section.name}`,
      roomCode: s.classroom.roomCode,
      building: s.classroom.building,
      termName: s.timetable.term.name,
      academicYearName: s.timetable.academicYear.name,
    }));
  }

  async getGradebookWorkbench(
    session: SmisSession,
    filters?: { examinationId?: string; sectionId?: string; subjectId?: string; academicYearId?: string },
    /** Called as soon as the shown class and examination are known, so a caller can load more alongside the marks. */
    onSheetKnown?: (sheet: {
      examinationId: string;
      academicYearId: string;
      sectionId: string;
      subjectId: string;
      gradeId: string | null;
    }) => void,
  ) {
    const taught$ =
      typeof (this.prisma as any).$queryRaw === 'function'
        ? eager(() => this.loadGradebookReads(session.personId, filters))
        : null;
    const { employee, assignments } = await this.loadTeacherScope(session.personId);
    if (assignments.length === 0) {
      return {
        employeeId: employee.id,
        assignments: [],
        examinations: [],
        components: [],
        roster: [],
        submissions: [],
      };
    }

    const activeAssignment =
      assignments.find(
        (a) =>
          (!filters?.academicYearId || a.academicYearId === filters.academicYearId) &&
          (!filters?.sectionId || a.sectionId === filters.sectionId) &&
          (!filters?.subjectId || a.subjectId === filters.subjectId),
      ) ||
      assignments.find(
        (a) =>
          (!filters?.sectionId || a.sectionId === filters.sectionId) &&
          (!filters?.subjectId || a.subjectId === filters.subjectId),
      ) ||
      assignments[0]!;

    // Known already unless the assigned section is gone (then it has no grade to match examinations by).
    const taught = taught$ && activeAssignment.gradeId ? await taught$ : null;
    const gradeExams = (taught?.examinations ?? []).filter(
      (e) => e.academicYearId === activeAssignment.academicYearId && e.gradeId === activeAssignment.gradeId,
    );
    // Examinations the Registrar has opened (Active) or finished; a Draft examination is not ready for marks.
    const requestedExamId =
      filters?.examinationId && /^[0-9a-f-]{36}$/i.test(filters.examinationId) ? filters.examinationId : null;
    const requestedExam$ = eager<SheetExamination | null>(() =>
      taught
        ? (gradeExams.find((e) => e.id === requestedExamId && e.status !== 'Draft') ?? null)
        : requestedExamId
        ? this.prisma.examination.findFirst({
            where: {
              id: requestedExamId,
              academicYearId: activeAssignment.academicYearId,
              ...(activeAssignment.gradeId ? { gradeId: activeAssignment.gradeId } : {}),
              status: { not: 'Draft' },
            },
          })
        : null,
    );
    // Read with the examinations so that only the roster and the marks themselves are left for the next trip.
    const yearTerms$ = eager(() =>
      taught?.terms ?? this.prisma.term.findMany({
        where: { academicYearId: activeAssignment.academicYearId },
        select: { id: true, name: true, sequenceNo: true, academicYearId: true },
        take: 50,
      }),
    );
    const section$ = eager(() =>
      taught
        ? (taught.sections.find((s) => s.id === activeAssignment.sectionId) ?? null)
        : this.prisma.section.findUnique({
        where: { id: activeAssignment.sectionId },
        select: { id: true, academicYearId: true, gradeId: true },
      }),
    );
    // Everyone enrolled in the section this year, registered in the course or not (explains an empty roster).
    const sectionEnrolledCount$ = eager(() =>
      taught ? activeAssignment.enrolledStudentsCount : this.prisma.studentEnrollment.count({
        where: {
          academicYearId: activeAssignment.academicYearId,
          sectionId: activeAssignment.sectionId,
          status: { in: ['Active', 'Repeating'] },
        },
      }),
    );
    const [examinations, draftExaminations]: [SheetExamination[], Array<{ name: string }>] = taught ? [
      gradeExams.filter((e) => e.status !== 'Draft').slice(0, 50),
      gradeExams.filter((e) => e.status === 'Draft').slice(0, 10),
    ] : await Promise.all([
      this.prisma.examination.findMany({
        where: {
          academicYearId: activeAssignment.academicYearId,
          ...(activeAssignment.gradeId ? { gradeId: activeAssignment.gradeId } : {}),
          status: { not: 'Draft' },
        },
        orderBy: { examWindowStart: 'desc' },
        take: 50,
      }),
      typeof (this.prisma as any).examination?.findMany === 'function'
        ? this.prisma.examination.findMany({
            where: {
              academicYearId: activeAssignment.academicYearId,
              ...(activeAssignment.gradeId ? { gradeId: activeAssignment.gradeId } : {}),
              status: 'Draft',
            },
            select: { name: true },
            orderBy: { examWindowStart: 'desc' },
            take: 10,
          })
        : Promise.resolve([]),
    ]);
    // An examination asked for by id is always shown, even when it falls outside the 50 most recent.
    if (requestedExamId && !examinations.some((e) => e.id === requestedExamId)) {
      const requested = await requestedExam$;
      if (requested) examinations.unshift(requested);
    }
    const examTerms = examinations.length ? await yearTerms$ : [];
    const termById = new Map(examTerms.map((t) => [t.id, t]));
    // An examination whose term sits in another academic year (bad data) still shows that term's name.
    const otherTermIds = [...new Set(examinations.map((e) => e.termId))].filter((id) => !termById.has(id));
    if (otherTermIds.length > 0) {
      const otherTerms = await this.prisma.term.findMany({
        where: { id: { in: otherTermIds } },
        select: { id: true, name: true, sequenceNo: true, academicYearId: true },
        take: otherTermIds.length,
      });
      for (const t of otherTerms) termById.set(t.id, t);
    }

    const activeExam =
      (filters?.examinationId && examinations.find((e) => e.id === filters.examinationId)) ||
      examinations.find((e) => e.status === 'Active') ||
      examinations[0] ||
      null;

    // Roster = students registered in this course for the examination's semester (the rule marks are saved by).
    const roster$ = activeExam
      ? this.markEntry.gradebookRosterWhere(activeExam, activeAssignment.sectionId, activeAssignment.subjectId, {
          section: await section$,
          term: termById.get(activeExam.termId) ?? null,
        })
      : Promise.resolve({
          semester: null,
          where: {
            academicYearId: activeAssignment.academicYearId,
            sectionId: activeAssignment.sectionId,
            status: { in: ['Active', 'Repeating'] },
            courseRegistrations: { some: { subjectId: activeAssignment.subjectId, status: 'Registered' } },
          },
        });
    const { semester: examSemester, where: rosterWhere } = await roster$;
    if (activeExam) onSheetKnown?.({ ...activeAssignment, examinationId: activeExam.id });

    const loadComponents = async () =>
      activeExam
        ? await this.prisma.assessmentComponent.findMany({
            where: {
              examinationId: activeExam.id,
              subjectId: activeAssignment.subjectId,
            },
            orderBy: { name: 'asc' },
          })
        : [];
    const read = taught?.sheet;
    const sheet =
      read &&
      read.academicYearId === activeAssignment.academicYearId &&
      read.sectionId === activeAssignment.sectionId &&
      read.subjectId === activeAssignment.subjectId &&
      read.examinationId === (activeExam?.id ?? null)
        ? read
        : null;
    const [enrollments, foundComponents, submissions, sectionEnrolledCount, foundMarks, examWindows] = sheet ? [
      // The rule of MarkEntryService.gradebookRosterWhere, on the section's enrollments already read.
      sheet.enrollments.filter(
        (e) =>
          (examSemester !== 'Semester 1' || e.admissionSemester === null || e.admissionSemester < 2) &&
          (e.semesters ?? []).some((semester) => !examSemester || semester === examSemester),
      ),
      sheet.components,
      sheet.submissions.map((s) => ({
        ...s,
        submittedAt: s.submittedAt ? new Date(s.submittedAt) : null,
        markApprovals: s.markApprovals.map((a) => ({ ...a, createdAt: new Date(a.createdAt) })),
      })),
      activeAssignment.enrolledStudentsCount,
      sheet.marks,
      activeExam ? await loadEntryWindows({ $queryRaw: async () => sheet.windows } as any, [activeExam.id]) : null,
    ] as const : await Promise.all([
      this.prisma.studentEnrollment.findMany({
        where: rosterWhere,
        include: {
          student: {
            select: {
              studentCode: true,
              person: { select: { firstName: true, middleName: true, lastName: true } },
            },
          },
        },
      }),
      loadComponents(),
      activeExam
        ? this.prisma.markSubmission.findMany({
            where: {
              examinationId: activeExam.id,
              sectionId: activeAssignment.sectionId,
              subjectId: activeAssignment.subjectId,
            },
            include: { markApprovals: { orderBy: { createdAt: 'desc' } } },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
      sectionEnrolledCount$,
      // Every mark of this course in the section; the roster below picks its own students' cells.
      activeExam
        ? this.prisma.studentMark.findMany({
            where: {
              assessmentComponent: { examinationId: activeExam.id, subjectId: activeAssignment.subjectId },
              studentEnrollment: { academicYearId: activeAssignment.academicYearId, sectionId: activeAssignment.sectionId },
            },
          })
        : Promise.resolve([]),
      activeExam ? loadEntryWindows(this.prisma, [activeExam.id]) : Promise.resolve(null),
    ]);
    // An open examination with no assessments for this subject gets the standard Test + Assignment + Final set.
    let components: Array<{ id: string; name: string; maxScore: unknown; weightPercent: unknown }> = [...foundComponents];
    if (activeExam && activeExam.status === 'Active' && components.length === 0) {
      await this.markEntry.ensurePolicyComponents(activeExam, activeAssignment.subjectId, session.userId);
      components = await loadComponents();
    }
    // Test, Assignment, Final Examination — the order marks are entered in.
    components.sort((a, b) => componentOrder(a.name) - componentOrder(b.name) || a.name.localeCompare(b.name));

    const markMap = new Map(
      foundMarks.map((m) => [`${m.studentEnrollmentId}:${m.assessmentComponentId}`, m]),
    );

    const roster = enrollments
      .map((e) => {
        const person = e.student.person;
        // rawScore null = not entered yet (never shown or counted as 0).
        const scoresByComponent: Record<string, { rawScore: number | null; status: string }> = {};
        let weightedTotal = 0;
        let entered = 0;

        for (const comp of components) {
          const mark = markMap.get(`${e.id}:${comp.id}`);
          const rawScore = mark ? Number(mark.rawScore) : null;
          scoresByComponent[comp.id] = {
            rawScore,
            status: mark?.status || 'NotEntered',
          };
          const max = Number(comp.maxScore);
          const weight = Number(comp.weightPercent);
          if (rawScore !== null && max > 0) {
            weightedTotal += (rawScore / max) * weight;
            entered += 1;
          }
        }

        return {
          studentEnrollmentId: e.id,
          studentCode: e.student.studentCode,
          studentName: [person.firstName, person.middleName, person.lastName].filter(Boolean).join(' '),
          scoresByComponent,
          weightedTotal: Math.round(weightedTotal * 100) / 100,
          complete: components.length > 0 && entered === components.length,
        };
      })
      .sort((a, b) => a.studentCode.localeCompare(b.studentCode));

    // Per component: how many students have a mark and how many are still missing.
    const componentProgress = components.map((c) => {
      const entered = roster.filter((r) => r.scoresByComponent[c.id]?.rawScore !== null).length;
      return { componentId: c.id, name: c.name, entered, missing: roster.length - entered, complete: roster.length > 0 && entered === roster.length };
    });
    const allEntered = roster.length > 0 && components.length > 0 && roster.every((r) => r.complete);
    const latestStatus = submissions[0]?.status ?? null;
    /**
     * Where this mark sheet is in the workflow, in the teacher's words:
     * Draft → Complete → Submitted → Under Review → Approved → Published (Returned = sent back for correction).
     */
    const workflowStage =
      latestStatus === 'Published'
        ? 'Published'
        : latestStatus === 'GradeApproved'
          ? 'Approved'
          : latestStatus === 'SubjectApproved' || latestStatus === 'ReturnedToDeptHead'
            ? 'Under Review'
            : latestStatus === 'Submitted'
              ? 'Submitted'
              : allEntered
                ? 'Complete'
                : 'Draft';

    // Registrar's mark-entry periods for this examination (one per assessment type), enforced again on save.
    const entryWindows = activeExam
      ? describeWindows(examWindows?.get(activeExam.id), examAssessments(activeExam.requiredAssessments))
      : [];
    const entryByCategory = new Map(entryWindows.map((w) => [w.category, w]));
    return {
      employeeId: employee.id,
      activeAssignment,
      assignments,
      workflowStage,
      returnedForCorrection: latestStatus === 'ReturnedToTeacher',
      componentProgress,
      sectionEnrolledCount,
      examinations: examinations.map((ex) => ({
        id: ex.id,
        name: ex.name,
        status: ex.status,
        gradeId: ex.gradeId,
        termName: termById.get(ex.termId)?.name ?? null,
        semester: semesterForTerm(termById.get(ex.termId)),
      })),
      draftExaminationNames: (draftExaminations ?? []).map((d) => d.name),
      activeExaminationId: activeExam?.id || null,
      semester: examSemester,
      /** Marks can be entered only while the Registrar has the examination open and at least one period is open. */
      marksOpen: activeExam?.status === 'Active' && entryWindows.some((w) => w.open),
      /** Per assessment type: whether its mark-entry period is open now, and why not. */
      entryWindows,
      /** Why marks cannot be submitted yet because of the assessment set-up (null when Test + Assignment + Final = 100). */
      structureProblem:
        activeExam && components.length > 0 &&
        (Math.abs(components.reduce((s, c) => s + Number(c.weightPercent), 0) - 100) >= 0.001 ||
          !followsMarkingPolicy(components, examAssessments(activeExam.requiredAssessments)))
          ? describeStructureProblem(components, examAssessments(activeExam.requiredAssessments))
          : activeExam && components.length === 0
            ? describeStructureProblem([], examAssessments(activeExam.requiredAssessments))
            : null,
      /** The assessments this examination uses: teachers enter marks only for these. */
      assessments: activeExam ? examAssessments(activeExam.requiredAssessments) : null,
      components: components.map((c) => ({
        id: c.id,
        name: c.name,
        maxScore: Number(c.maxScore),
        weightPercent: Number(c.weightPercent),
        entryOpen: activeExam?.status === 'Active' && Boolean(entryByCategory.get(entryCategory(c.name) as any)?.open),
        entryClosedReason: entryByCategory.get(entryCategory(c.name) as any)?.reason ?? null,
      })),
      roster,
      isLocked: Boolean(
        submissions[0] &&
          ['Submitted', 'SubjectApproved', 'ReturnedToDeptHead', 'GradeApproved', 'Published'].includes(submissions[0].status),
      ),
      submissions: submissions.map((s) => ({
        id: s.id,
        status: s.status,
        submittedAt: s.submittedAt,
        approvals: s.markApprovals,
      })),
    };
  }

  async saveDraftMarksForTeacher(
    body: {
      examinationId: string;
      sectionId: string;
      subjectId: string;
      assessmentComponentId: string;
      scores: { studentEnrollmentId: string; rawScore: number }[];
    },
    session: SmisSession,
    /** A check that must pass before anything else is reported; the lookups run alongside it. */
    precondition?: Promise<void>,
  ) {
    const sheet = this.markEntry.prefetchSheet?.(body);
    const employee$ = eager(() => this.getEmployeeByPersonId(session.personId));
    await precondition;
    const employee = await employee$;
    return await this.markEntry.saveDraftMarks(
      {
        ...body,
        employeeId: employee.id,
      },
      session.userId,
      sheet,
    );
  }

  /** Saves every cell of the teacher's gradebook in one call (all components, blanks = not entered). */
  async saveAllDraftMarksForTeacher(
    body: {
      examinationId: string;
      sectionId: string;
      subjectId: string;
      entries: { studentEnrollmentId: string; assessmentComponentId: string; rawScore: number | null }[];
    },
    session: SmisSession,
  ) {
    const target = {
      examinationId: String(body?.examinationId ?? ''),
      sectionId: String(body?.sectionId ?? ''),
      subjectId: String(body?.subjectId ?? ''),
    };
    const sheet = this.markEntry.prefetchSheet?.(target);
    const employee = await this.getEmployeeByPersonId(session.personId);
    return await this.markEntry.saveDraftMarksBulk(
      {
        ...target,
        entries: Array.isArray(body?.entries) ? body.entries : [],
        employeeId: employee.id,
      },
      session.userId,
      sheet,
    );
  }

  async submitMarksForTeacher(
    body: {
      examinationId: string;
      sectionId: string;
      subjectId: string;
    },
    session: SmisSession,
  ) {
    const sheet = this.markEntry.prefetchSheet?.(body);
    const employee = await this.getEmployeeByPersonId(session.personId);
    return await this.markEntry.submitMarksForReview(
      {
        ...body,
        employeeId: employee.id,
      },
      session.userId,
      sheet,
    );
  }

  /**
   * Roster + attendance summary + visible pastoral notes for the teacher's sections in two queries.
   * Previously: enrollment, student and person loads in sequence, then a Prisma groupBy with every
   * enrollment id bound as a parameter (~1,350 ids for a 10-section teacher). Same output shape.
   */
  private async listSectionStudentsSql(
    employeeId: string,
    assignments: Array<{ academicYearId: string; sectionId: string; subjectId: string; sectionName: string }>,
  ) {
    const yearIds = [...new Set(assignments.map((a) => a.academicYearId))];
    const sectionIds = [...new Set(assignments.map((a) => a.sectionId))];
    const allowedPairs = new Set(assignments.map((a) => `${a.academicYearId}::${a.sectionId}`));
    const [rows, notes, regs] = await Promise.all([
      this.prisma.$queryRaw<Array<{
        enrollment_id: string; student_id: string; academic_year_id: string; section_id: string | null; student_code: string;
        first_name: string | null; middle_name: string | null; last_name: string | null; gender: string | null;
        total_att: number; absent: number;
      }>>`
        SELECT se.id AS enrollment_id, se.student_id, se.academic_year_id, se.section_id, s.student_code,
               p.first_name, p.middle_name, p.last_name, p.gender::text AS gender,
               COALESCE(a.total, 0)::int AS total_att, COALESCE(a.absent, 0)::int AS absent
          FROM student_enrollment se
          JOIN student s ON s.id = se.student_id
          JOIN person p ON p.id = s.person_id
          LEFT JOIN LATERAL (
            SELECT COUNT(*) AS total,
                   COUNT(*) FILTER (WHERE ar.status IN ('AbsentUnexcused', 'AbsentExcused')) AS absent
              FROM attendance_record ar
             WHERE ar.student_enrollment_id = se.id
          ) a ON TRUE
         WHERE se.academic_year_id = ANY(${yearIds}::uuid[])
           AND se.section_id = ANY(${sectionIds}::uuid[])
           AND se.status IN ('Active', 'Repeating')`,
      this.prisma.$queryRaw<Array<{
        id: string; student_enrollment_id: string; note_type: string; summary: string;
        is_confidential: boolean; created_at: Date;
      }>>`
        SELECT n.id, n.student_enrollment_id, n.note_type, n.summary, n.is_confidential, n.created_at
          FROM teacher_pastoral_note n
          JOIN student_enrollment se ON se.id = n.student_enrollment_id
         WHERE se.academic_year_id = ANY(${yearIds}::uuid[])
           AND se.section_id = ANY(${sectionIds}::uuid[])
           AND se.status IN ('Active', 'Repeating')
           -- Confidential notes are visible only to the teacher who wrote them.
           AND (n.is_confidential = FALSE OR n.teacher_employee_id = ${employeeId}::uuid)
         ORDER BY n.created_at DESC`,
      // One row per set of subjects, with the students who take exactly that set: usually one row per class.
      this.prisma.$queryRaw<Array<{ enrollments: string[]; subjects: string[] }>>`
        SELECT array_agg(x.enrollment_id) AS enrollments, x.subjects
          FROM (
        SELECT cr.student_enrollment_id::text AS enrollment_id, array_agg(DISTINCT cr.subject_id::text) AS subjects
          FROM course_registration cr
          JOIN student_enrollment se ON se.id = cr.student_enrollment_id
         WHERE se.academic_year_id = ANY(${yearIds}::uuid[])
           AND se.section_id = ANY(${sectionIds}::uuid[])
           AND se.status IN ('Active', 'Repeating')
           AND cr.status = 'Registered'
         GROUP BY 1
               ) x
         GROUP BY x.subjects`,
    ]);

    const scopedRows = rows.filter((r) => r.section_id && allowedPairs.has(`${r.academic_year_id}::${r.section_id}`));
    const subjectsByEnrollment = new Map<string, string[]>();
    for (const r of regs) for (const id of r.enrollments) subjectsByEnrollment.set(id, r.subjects);

    const sectionNameMap = new Map(assignments.map((a) => [`${a.academicYearId}::${a.sectionId}`, a.sectionName]));
    const notesByEnrollment = new Map<string, typeof notes>();
    for (const n of notes) {
      const arr = notesByEnrollment.get(n.student_enrollment_id) || [];
      arr.push(n);
      notesByEnrollment.set(n.student_enrollment_id, arr);
    }
    return scopedRows
      .map((r) => {
        const totalAtt = Number(r.total_att) || 0;
        const absCount = Number(r.absent) || 0;
        const key = `${r.academic_year_id}::${r.section_id}`;
        return {
          studentEnrollmentId: r.enrollment_id,
          studentId: r.student_id,
          studentCode: r.student_code,
          fullName: [r.first_name, r.middle_name, r.last_name].filter(Boolean).join(' '),
          gender: r.gender,
          academicYearId: r.academic_year_id,
          sectionId: r.section_id,
          sectionName: r.section_id ? sectionNameMap.get(key) || r.section_id : 'Unassigned',
          registeredSubjectIds: subjectsByEnrollment.get(r.enrollment_id) ?? [],
          attendanceRate: totalAtt > 0 ? Math.round(((totalAtt - absCount) / totalAtt) * 100) : 100,
          absenceCount: absCount,
          pastoralNotes: (notesByEnrollment.get(r.enrollment_id) || []).map((n) => ({
            id: n.id,
            noteType: n.note_type,
            summary: n.summary,
            isConfidential: n.is_confidential,
            createdAt: new Date(n.created_at).toISOString(),
          })),
        };
      })
      .sort((a, b) => a.studentCode.localeCompare(b.studentCode));
  }

  async listStudentsWithPastoral(session: SmisSession) {
    const { employee, assignments } = await this.loadTeacherScope(session.personId);
    const sectionIds = [...new Set(assignments.map((a) => a.sectionId))];
    if (sectionIds.length === 0) return { students: [], assignments };

    if (typeof (this.prisma as any).$queryRaw === 'function') {
      return { students: await this.listSectionStudentsSql(employee.id, assignments as any), assignments };
    }

    const enrollments = await this.prisma.studentEnrollment.findMany({
      where: {
        OR: assignments.map((a) => ({ academicYearId: a.academicYearId, sectionId: a.sectionId })),
        status: { in: ['Active', 'Repeating'] },
      },
      select: {
        id: true,
        studentId: true,
        academicYearId: true,
        sectionId: true,
        student: {
          select: {
            studentCode: true,
            person: { select: { firstName: true, middleName: true, lastName: true, gender: true } },
          },
        },
        ...(typeof (this.prisma as any).studentCourseRegistration?.findMany === 'function'
          ? {}
          : {}),
      },
    });

    const enrollmentIds = enrollments.map((e) => e.id);
    const [notes, attendanceByStatus] = await Promise.all([
      enrollmentIds.length > 0
        ? this.prisma.teacherPastoralNote.findMany({
            where: {
              studentEnrollmentId: { in: enrollmentIds },
              // Confidential notes are visible only to the teacher who wrote them.
              OR: [{ isConfidential: false }, { teacherEmployeeId: employee.id }],
            },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
      // One aggregate pass gives both total and absent counts per enrollment.
      enrollmentIds.length > 0
        ? this.prisma.attendanceRecord.groupBy({
            by: ['studentEnrollmentId', 'status'],
            where: { studentEnrollmentId: { in: enrollmentIds } },
            _count: { _all: true },
          })
        : Promise.resolve([]),
    ]);

    const sectionNameMap = new Map(assignments.map((a) => [a.sectionId, a.sectionName]));
    const absenceMap = new Map<string, number>();
    const totalAttMap = new Map<string, number>();
    for (const row of attendanceByStatus as Array<{ studentEnrollmentId: string; status: string; _count: { _all: number } }>) {
      const n = row._count._all;
      totalAttMap.set(row.studentEnrollmentId, (totalAttMap.get(row.studentEnrollmentId) || 0) + n);
      if (row.status === 'AbsentUnexcused' || row.status === 'AbsentExcused') {
        absenceMap.set(row.studentEnrollmentId, (absenceMap.get(row.studentEnrollmentId) || 0) + n);
      }
    }
    const notesByEnrollment = new Map<string, typeof notes>();
    for (const n of notes) {
      const arr = notesByEnrollment.get(n.studentEnrollmentId) || [];
      arr.push(n);
      notesByEnrollment.set(n.studentEnrollmentId, arr);
    }

    const students = enrollments
      .map((e) => {
        const p = e.student.person;
        const totalAtt = totalAttMap.get(e.id) || 0;
        const absCount = absenceMap.get(e.id) || 0;
        const attendanceRate = totalAtt > 0 ? Math.round(((totalAtt - absCount) / totalAtt) * 100) : 100;
        const studentNotes = notesByEnrollment.get(e.id) || [];

        return {
          studentEnrollmentId: e.id,
          studentId: e.studentId,
          studentCode: e.student.studentCode,
          fullName: [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' '),
          gender: p.gender,
          sectionId: e.sectionId,
          sectionName: e.sectionId ? sectionNameMap.get(e.sectionId) || e.sectionId : 'Unassigned',
          attendanceRate,
          absenceCount: absCount,
          pastoralNotes: studentNotes.map((n) => ({
            id: n.id,
            noteType: n.noteType,
            summary: n.summary,
            isConfidential: n.isConfidential,
            createdAt: n.createdAt.toISOString(),
          })),
        };
      })
      .sort((a, b) => a.studentCode.localeCompare(b.studentCode));

    return { students, assignments };
  }

  async addPastoralNote(
    dto: {
      studentEnrollmentId: string;
      noteType?: string;
      summary: string;
      isConfidential?: boolean;
    },
    session: SmisSession,
  ) {
    const enrollment$ = eager(() =>
      this.prisma.studentEnrollment.findUnique({
        where: { id: dto.studentEnrollmentId },
      }),
    );
    const employee = await this.getEmployeeByPersonId(session.personId);
    if (!dto.summary || dto.summary.trim().length < 5) {
      throw Errors.validation('Pastoral note summary must be at least 5 characters.');
    }

    const enrollment = await enrollment$;
    if (!enrollment || !enrollment.sectionId) {
      throw Errors.notFound('Student enrollment not found.');
    }

    const hasAssignment = await this.prisma.teacherAssignment.findFirst({
      where: {
        employeeId: employee.id,
        sectionId: enrollment.sectionId,
        academicYearId: enrollment.academicYearId,
        isActive: true,
      },
    });
    if (!hasAssignment) {
      throw Errors.forbidden(
        'You can only record pastoral notes for students in your assigned sections (BR-017).',
      );
    }

    const noteType = ['Behavioral', 'Academic', 'Recognition', 'Pastoral'].includes(dto.noteType || '')
      ? dto.noteType!
      : 'Pastoral';

    const note = await this.prisma.teacherPastoralNote.create({
      data: {
        studentEnrollmentId: dto.studentEnrollmentId,
        teacherEmployeeId: employee.id,
        noteType,
        summary: dto.summary.trim(),
        isConfidential: Boolean(dto.isConfidential),
      },
    });

    await this.audit.log({
      entityType: 'TeacherPastoralNote',
      entityId: note.id,
      eventCategory: 'ACADEMIC',
      action: 'TEACHER_PASTORAL_NOTE_CREATED',
      actorUserId: session.userId,
      actorCode: session.actorCode,
      afterState: { studentEnrollmentId: dto.studentEnrollmentId, noteType },
    });

    return note;
  }

  async listAssignments(session: SmisSession) {
    const items$ = eager(() =>
      this.prisma.assignment.findMany({
        where: { teacherAssignment: { employee: { personId: session.personId }, isActive: true } },
        include: {
          assignmentSubmissions: {
            include: { feedbacks: true },
          },
        },
        orderBy: { dueAt: 'desc' },
      }),
    );
    const { assignments: enrichedAssignments } = await this.loadTeacherScope(session.personId);
    const taMap = new Map(enrichedAssignments.map((a) => [a.id, a]));

    if (enrichedAssignments.length === 0) return { teacherAssignments: [], coursework: [] };

    const items = await items$;

    return {
      teacherAssignments: enrichedAssignments,
      coursework: items.map((a) => {
        const ta = taMap.get(a.teacherAssignmentId);
        const totalSubs = a.assignmentSubmissions.length;
        const gradedCount = a.assignmentSubmissions.filter((s) => s.feedbacks.length > 0).length;
        return {
          id: a.id,
          teacherAssignmentId: a.teacherAssignmentId,
          sectionName: ta?.sectionName || '',
          subjectName: ta?.subjectName || '',
          title: a.title,
          instructions: a.instructions,
          maxScore: Number(a.maxScore),
          dueAt: a.dueAt.toISOString(),
          allowLate: a.allowLate,
          status: a.status,
          submissionsCount: totalSubs,
          gradedCount,
          pendingCount: Math.max(0, totalSubs - gradedCount),
        };
      }),
    };
  }

  /** The term that is running today; before or between terms, the first one. */
  private async termForNewWork(academicYearId: string) {
    const terms = await this.prisma.term.findMany({ where: { academicYearId }, orderBy: { sequenceNo: 'asc' } });
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Addis_Ababa' });
    const day = (d: Date) => d.toISOString().slice(0, 10);
    return terms.find((t) => day(t.startDate) <= today && today <= day(t.endDate)) ?? terms[0] ?? null;
  }

  async createAssignment(
    dto: {
      teacherAssignmentId: string;
      termId?: string;
      title: string;
      instructions: string;
      maxScore: number;
      dueAt: string;
      allowLate?: boolean;
      status?: 'Draft' | 'Published';
    },
    session: SmisSession,
  ) {
    const ta$ = eager(() =>
      this.prisma.teacherAssignment.findFirst({
        where: {
          id: dto.teacherAssignmentId,
          employee: { personId: session.personId },
          isActive: true,
        },
      }),
    );
    await this.getEmployeeByPersonId(session.personId);
    if (!dto.title?.trim() || !dto.instructions?.trim()) {
      throw Errors.validation('Assignment title and instructions are required.');
    }
    const maxScore = Number(dto.maxScore);
    if (isNaN(maxScore) || maxScore <= 0) {
      throw Errors.validation('Maximum score must be greater than zero.');
    }
    // A date without a time means the whole day in Addis Ababa. As midnight UTC it closed at 03:00 that morning.
    const dueAt = new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(dto.dueAt)) ? `${dto.dueAt}T23:59:59+03:00` : dto.dueAt);
    if (isNaN(dueAt.getTime())) {
      throw Errors.validation('Valid assignment due date is required.');
    }
    const targetStatus = dto.status === 'Draft' ? 'Draft' : 'Published';

    const ta = await ta$;
    if (!ta) {
      throw Errors.forbidden(
        'Selected class assignment is not assigned to you (BR-017).',
      );
    }

    const term$ = eager(() =>
      dto.termId
        ? this.prisma.term.findFirst({ where: { id: dto.termId, academicYearId: ta.academicYearId } })
        : this.termForNewWork(ta.academicYearId),
    );
    const checksCurriculum =
      typeof (this.prisma as any).section?.findUnique === 'function' &&
      typeof (this.prisma as any).curriculum?.findFirst === 'function';
    const section$ = eager(() =>
      checksCurriculum ? this.prisma.section.findUnique({ where: { id: ta.sectionId }, select: { gradeId: true, streamId: true } }) : null,
    );
    // The course must be active in the curriculum of the section's grade (and stream, for a streamed section).
    const activeCurriculum$ = eager(() =>
      checksCurriculum
        ? this.prisma.curriculum.findFirst({
            where: {
              academicYearId: ta.academicYearId,
              grade: { sections: { some: { id: ta.sectionId } } },
              subjectId: ta.subjectId,
              isActive: true,
              OR: [{ streamId: null }, { stream: { sections: { some: { id: ta.sectionId } } } }],
            },
            select: { id: true },
          })
        : null,
    );
    // Enforce active course policy: block new assignments if the subject or its grade curriculum was deactivated.
    if (typeof (this.prisma as any).subject?.findUnique === 'function') {
      const sub = await this.prisma.subject.findUnique({ where: { id: ta.subjectId }, select: { isActive: true, name: true } });
      if (sub && sub.isActive === false) {
        throw Errors.conflict(`Subject "${sub.name}" is inactive; new assignments cannot be created for inactive courses.`, 'SUBJECT_INACTIVE_FOR_COURSEWORK');
      }
    }
    if ((await section$) && !(await activeCurriculum$)) {
      throw Errors.conflict(
        'This course is inactive or removed from the grade curriculum for this academic year; historical coursework remains intact, but new assignments cannot be added.',
        'CURRICULUM_INACTIVE_FOR_COURSEWORK',
      );
    }

    const term = await term$;
    if (!term) {
      throw Errors.validation('No valid academic term exists for this academic year.');
    }

    const created = await this.prisma.assignment.create({
      data: {
        teacherAssignmentId: ta.id,
        termId: term.id,
        title: dto.title.trim(),
        instructions: dto.instructions.trim(),
        maxScore: new Prisma.Decimal(maxScore),
        dueAt,
        allowLate: Boolean(dto.allowLate),
        status: targetStatus,
      },
    });

    await this.audit.log({
      entityType: 'Assignment',
      entityId: created.id,
      eventCategory: 'ACADEMIC',
      action: 'TEACHER_ASSIGNMENT_CREATED',
      actorUserId: session.userId,
      actorCode: session.actorCode,
      afterState: { title: created.title, teacherAssignmentId: ta.id, maxScore, status: targetStatus },
    });

    bumpSyncEpoch('academics');
    bumpSyncEpoch('students');
    if (targetStatus === 'Published') {
      // Best effort (never throws): the class is told without the teacher waiting for it.
      void this.notifyClassStudentsOfPublishedAssignment(created.id, created.title, dueAt, ta);
    }

    return created;
  }

  private async notifyClassStudentsOfPublishedAssignment(
    assignmentId: string,
    title: string,
    dueAt: Date,
    ta: { academicYearId: string; sectionId: string; subjectId: string },
  ) {
    try {
      if (typeof (this.prisma as any).studentEnrollment?.findMany !== 'function') return;
      const enrollments = await this.prisma.studentEnrollment.findMany({
        where: {
          academicYearId: ta.academicYearId,
          sectionId: ta.sectionId,
          status: { in: ['Active', 'Repeating'] },
          courseRegistrations: { some: { subjectId: ta.subjectId, status: 'Registered' } },
        },
        select: {
          studentId: true,
          student: { select: { person: { select: { userAccount: { select: { id: true, status: true } } } } } },
        },
        take: 250,
      });
      const activeRecipientPairs = (enrollments as any[]).map((e) => {
        this.realtime?.publish({ domain: 'students', action: 'ASSIGNMENT_PUBLISHED', targetStudentId: e.studentId });
        this.realtime?.publish({ domain: 'parents', action: 'ASSIGNMENT_PUBLISHED', targetStudentId: e.studentId });
        const uid = e.student?.person?.userAccount?.status === 'Active' ? (e.student.person.userAccount.id as string) : null;
        return { studentId: e.studentId as string, uid };
      });
      const candidateUids = activeRecipientPairs.map((p) => p.uid).filter((uid): uid is string => Boolean(uid));
      const allowedSet = new Set(await filterRecipientsByPreference(this.prisma, candidateUids, 'Academic'));
      const notifiedUsers: string[] = [];
      const notifRows: Array<{ recipientUserId: string; studentContextId: string; category: string; title: string; body: string }> = [];
      const dueStr = dueAt.toISOString().slice(0, 10);
      for (const pair of activeRecipientPairs) {
        if (!pair.uid || !allowedSet.has(pair.uid)) continue;
        notifiedUsers.push(pair.uid);
        notifRows.push({
          recipientUserId: pair.uid,
          studentContextId: pair.studentId,
          category: 'Academic',
          title: `New Assignment Published: ${title}`.slice(0, 160),
          body: `An assignment "${title}" was published (due ${dueStr}).`,
        });
      }
      if (notifRows.length > 0 && typeof (this.prisma as any).notification?.createMany === 'function') {
        await this.prisma.notification.createMany({ data: notifRows });
        this.realtime?.pushNotifications(notifiedUsers);
      }
      this.realtime?.publish({ domain: 'academics', action: 'ASSIGNMENT_PUBLISHED' });
    } catch {
      // Non-blocking notification failure must never roll back coursework creation.
    }
  }

  async listSubmissions(session: SmisSession, assignmentId?: string) {
    const submissions$ = eager(() =>
      this.prisma.assignmentSubmission.findMany({
        where: {
          ...(assignmentId ? { assignmentId } : {}),
          assignment: { teacherAssignment: { employee: { personId: session.personId }, isActive: true } },
        },
        include: {
          assignment: true,
          studentEnrollment: {
            include: { student: { include: { person: true } } },
          },
          feedbacks: { orderBy: { createdAt: 'desc' } },
        },
        orderBy: { submittedAt: 'desc' },
      }),
    );
    const { assignments: enrichedAssignments } = await this.loadTeacherScope(session.personId);
    const taMap = new Map(enrichedAssignments.map((a) => [a.id, a]));

    if (enrichedAssignments.length === 0) return [];

    const submissions = await submissions$;

    return submissions.map((s) => {
      const ta = taMap.get(s.assignment.teacherAssignmentId);
      const p = s.studentEnrollment.student.person;
      const latestFeedback = s.feedbacks[0] || null;
      return {
        id: s.id,
        assignmentId: s.assignmentId,
        assignmentTitle: s.assignment.title,
        maxScore: Number(s.assignment.maxScore),
        sectionName: ta?.sectionName || '',
        subjectName: ta?.subjectName || '',
        studentCode: s.studentEnrollment.student.studentCode,
        studentName: [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' '),
        versionNo: s.versionNo,
        submittedAt: s.submittedAt.toISOString(),
        isLate: s.isLate,
        notes: s.notes,
        status: latestFeedback ? 'Graded' : 'Pending Review',
        score: latestFeedback?.score !== null && latestFeedback?.score !== undefined
          ? Number(latestFeedback.score)
          : null,
        comment: latestFeedback?.comment || null,
      };
    });
  }

  async gradeSubmission(
    submissionId: string,
    dto: { score?: number | null; comment?: string; action?: 'Graded' | 'ReturnForResubmission'; syncToGradebook?: boolean },
    session: SmisSession,
  ) {
    const submission$ = eager(() =>
      this.prisma.assignmentSubmission.findUnique({
        where: { id: submissionId },
        include: {
          assignment: { include: { teacherAssignment: true } },
          studentEnrollment: { include: { student: true } },
        },
      }),
    );
    const ofThisStudent = { enrollments: { some: { assignmentSubmissions: { some: { id: submissionId } } } } };
    const studentUser$ = eager(() =>
      this.prisma.userAccount.findFirst({
        where: { person: { student: ofThisStudent }, status: 'Active' },
        select: { id: true },
      }),
    );
    // Verified parents with notificationAccess also receive evaluation alerts.
    const parentLinks$ = eager(() =>
      typeof (this.prisma as any).parentStudentLink?.findMany === 'function'
        ? this.prisma.parentStudentLink.findMany({
            where: {
              student: ofThisStudent,
              verificationStatus: 'Verified',
              isActive: true,
              notificationAccess: true,
            },
            select: { guardian: { select: { person: { select: { userAccount: { select: { id: true, status: true } } } } } } },
            take: 10,
          })
        : [],
    );
    const employee = await this.getEmployeeByPersonId(session.personId);
    const submission = await submission$;
    if (!submission) {
      throw Errors.notFound(`Submission ${submissionId} not found.`);
    }
    if (submission.assignment.teacherAssignment.employeeId !== employee.id) {
      throw Errors.forbidden('You may only grade submissions for your own assignments (BR-017).');
    }

    const returnForResubmission = dto.action === 'ReturnForResubmission';
    const maxScore = Number(submission.assignment.maxScore);
    let score: number | null = null;
    if (returnForResubmission) {
      if (!dto.comment?.trim()) {
        throw Errors.validation('Provide clear correction feedback when returning an assignment for resubmission.');
      }
    } else {
      score = Number(dto.score);
      if (isNaN(score) || score < 0 || score > maxScore) {
        throw Errors.validation(`Score must be between 0 and ${maxScore}.`);
      }
    }

    const [studentUser, parentLinks] = await Promise.all([studentUser$, parentLinks$]);
    const parentUserIds = (parentLinks as any[])
      .map((l) => (l.guardian?.person?.userAccount?.status === 'Active' ? l.guardian.person.userAccount.id : null))
      .filter((id): id is string => Boolean(id));

    const storedComment = returnForResubmission
      ? `[RESUBMIT_REQUESTED] ${dto.comment!.trim()}`
      : dto.comment?.trim() || null;

    const syncContext = {
      teacherAssignmentId: submission.assignment.teacherAssignmentId,
      termId: submission.assignment.termId,
      academicYearId: submission.assignment.teacherAssignment.academicYearId,
      sectionId: submission.assignment.teacherAssignment.sectionId,
      subjectId: submission.assignment.teacherAssignment.subjectId,
      gradeId: submission.studentEnrollment.gradeId,
      studentEnrollmentId: submission.studentEnrollmentId,
    };
    const syncToGradebook = !returnForResubmission && dto.syncToGradebook !== false;
    const openExam$ = syncToGradebook ? eager(() => this.findOpenExamination(syncContext)) : null;
    // Settled before the transaction so the connection is not held while preferences are read.
    const recipientCandidates = [studentUser?.id, ...parentUserIds].filter((x): x is string => Boolean(x));
    const allowedUids = await filterRecipientsByPreference(this.prisma, [...new Set(recipientCandidates)], 'Academic');

    const notified: string[] = [];
    const feedback = await this.prisma.$transaction(async (tx) => {
      const fb = await tx.feedback.create({
        data: {
          assignmentSubmissionId: submissionId,
          teacherUserId: session.userId,
          score: score !== null ? new Prisma.Decimal(score) : null,
          comment: storedComment,
        },
      });

      const title = returnForResubmission
        ? `Resubmission Requested: ${submission.assignment.title}`
        : `Assignment Graded: ${submission.assignment.title}`;
      const body = returnForResubmission
        ? `Your teacher returned "${submission.assignment.title}" for correction. Feedback: ${dto.comment!.trim()}`
        : `Score recorded: ${score}/${maxScore}.${dto.comment?.trim() ? ` Feedback: ${dto.comment.trim()}` : ''}`;

      if (allowedUids.length > 0) {
        notified.push(...allowedUids);
        const rows = allowedUids.map((uid) => ({
          recipientUserId: uid,
          studentContextId: submission.studentEnrollment.studentId,
          category: 'Academic',
          title: title.slice(0, 160),
          body,
        }));
        if (typeof (tx.notification as any).createMany === 'function') {
          await tx.notification.createMany({ data: rows });
        } else {
          await Promise.all(rows.map((data) => tx.notification.create({ data })));
        }
      }

      await this.audit.log(
        {
          entityType: 'Feedback',
          entityId: fb.id,
          eventCategory: 'ACADEMIC',
          action: returnForResubmission ? 'ASSIGNMENT_RETURNED_FOR_RESUBMISSION' : 'ASSIGNMENT_SUBMISSION_GRADED',
          actorUserId: session.userId,
          actorCode: session.actorCode,
          afterState: { submissionId, score, maxScore, action: returnForResubmission ? 'ReturnForResubmission' : 'Graded' },
        },
        tx,
      );

      return fb;
    });

    // Connect graded coursework score into the draft AssessmentComponent ('Assignment') StudentMark so Gradebook & Semester Results stay linked.
    let gradebookSync: { synced: boolean; examinationId?: string; assessmentComponentId?: string; syncedScore?: number; reason?: string } = {
      synced: false,
      reason: returnForResubmission ? 'Returned for resubmission' : 'Not requested',
    };
    if (openExam$) {
      gradebookSync = await this.syncGradedAssignmentToStudentMark(syncContext, session.userId, openExam$);
    }

    bumpSyncEpoch('academics');
    bumpSyncEpoch('students');
    bumpSyncEpoch('parents');
    this.realtime?.pushNotifications(notified);
    this.realtime?.publish({ domain: 'students', action: 'ASSIGNMENT_GRADED', targetStudentId: submission.studentEnrollment.studentId });
    this.realtime?.publish({ domain: 'parents', action: 'ASSIGNMENT_GRADED', targetStudentId: submission.studentEnrollment.studentId });
    this.realtime?.publish({ domain: 'academics', action: 'ASSIGNMENT_GRADED' });

    if (this.mailer && typeof this.mailer.sendAssignmentGradedEmail === 'function' && notified.length > 0) {
      const scoreLabel = returnForResubmission ? 'Returned for resubmission' : `${score} / ${maxScore}`;
      const feedbackNote = dto.comment?.trim() || undefined;
      void this.emailAssignmentGraded(
        submissionId,
        submission.assignment.title,
        submission.studentEnrollment.studentId,
        scoreLabel,
        returnForResubmission,
        feedbackNote,
        notified,
      ).catch(() => undefined);
    }

    return { ...feedback, gradebookSync };
  }

  private async emailAssignmentGraded(
    submissionId: string,
    assignmentTitle: string,
    studentId: string,
    scoreLabel: string,
    returnedForResubmission: boolean,
    feedback: string | undefined,
    recipientUserIds: string[],
  ) {
    if (!this.mailer || typeof (this.prisma as any).userAccount?.findMany !== 'function') return;
    const [student, users] = await Promise.all([
      this.prisma.student.findUnique({ where: { id: studentId }, select: { person: { select: { firstName: true, lastName: true } } } }).catch(() => null),
      this.prisma.userAccount.findMany({
        where: { id: { in: recipientUserIds }, status: 'Active' },
        select: { id: true, email: true, username: true, person: { select: { firstName: true, lastName: true, primaryEmail: true } } },
        take: recipientUserIds.length,
      }).catch(() => []),
    ]);
    const studentName = `${student?.person?.firstName ?? ''} ${student?.person?.lastName ?? ''}`.trim() || 'Student';
    await Promise.allSettled(
      users
        .map((u) => ({
          u,
          toEmail: (u.email || u.person?.primaryEmail || '').trim(),
        }))
        .filter((item) => Boolean(item.toEmail))
        .map(({ u, toEmail }) => {
          const recipientName = `${u.person?.firstName ?? ''} ${u.person?.lastName ?? ''}`.trim() || u.username || 'User';
          return this.mailer!.sendAssignmentGradedEmail({
            toEmail,
            recipientName,
            studentName,
            assignmentTitle,
            scoreLabel,
            returnedForResubmission,
            feedback,
            dedupeKey: `asgn_${submissionId}_${returnedForResubmission ? 'ret' : 'grd'}_${u.id}`,
          });
        }),
    );
  }

  /** The open examination of a term and grade that a graded assignment counts towards. */
  private async findOpenExamination(ctx: { academicYearId: string; gradeId: string; termId: string }) {
    return await this.prisma.examination.findFirst({
      where: {
        academicYearId: ctx.academicYearId,
        gradeId: ctx.gradeId,
        termId: ctx.termId,
        status: 'Active',
      },
      orderBy: { examWindowStart: 'desc' },
    });
  }

  /**
   * Computes a student's cumulative graded coursework mark for (teacherAssignment, term) and writes
   * it to the open draft 'Assignment' AssessmentComponent mark, unless already submitted/approved/published.
   */
  private async syncGradedAssignmentToStudentMark(
    ctx: {
      teacherAssignmentId: string;
      termId: string;
      academicYearId: string;
      sectionId: string;
      subjectId: string;
      gradeId: string;
      studentEnrollmentId: string;
    },
    actorUserId: string,
    openExam$: ReturnType<TeacherOpsService['findOpenExamination']>,
  ): Promise<{ synced: boolean; examinationId?: string; assessmentComponentId?: string; syncedScore?: number; reason?: string }> {
    try {
      if (
        typeof (this.prisma as any).examination?.findFirst !== 'function' ||
        typeof (this.prisma as any).assessmentComponent?.findMany !== 'function' ||
        typeof (this.prisma as any).studentMark?.upsert !== 'function'
      ) {
        return { synced: false, reason: 'Assessment tables unavailable in context' };
      }

      const exam = await openExam$;
      if (!exam) {
        return { synced: false, reason: 'No active examination open for this term and grade yet' };
      }

      const components$ = eager(() =>
        this.prisma.assessmentComponent.findMany({
          where: { examinationId: exam.id, subjectId: ctx.subjectId },
          take: 50,
        }),
      );
      const windows$ = eager(() => loadEntryWindows(this.prisma, [exam.id]));
      const gradedSubs$ = eager(() =>
        this.prisma.assignmentSubmission.findMany({
          where: {
            studentEnrollmentId: ctx.studentEnrollmentId,
            assignment: { teacherAssignmentId: ctx.teacherAssignmentId, termId: ctx.termId },
          },
          include: {
            assignment: { select: { id: true, maxScore: true } },
            feedbacks: { where: { score: { not: null } }, orderBy: { createdAt: 'desc' }, take: 1 },
          },
          orderBy: { versionNo: 'desc' },
          take: 100,
        }),
      );
      const latestSub =
        typeof (this.prisma as any).markSubmission?.findFirst === 'function'
          ? await this.prisma.markSubmission.findFirst({
              where: { examinationId: exam.id, sectionId: ctx.sectionId, subjectId: ctx.subjectId },
              orderBy: { createdAt: 'desc' },
              select: { status: true },
            })
          : null;
      if (latestSub && !['Draft', 'ReturnedToTeacher'].includes(latestSub.status)) {
        return { synced: false, reason: `Marks already ${latestSub.status}; assignment mark not overwritten` };
      }

      const components = await components$;
      const assignComp = components.find((c) => componentCategory(c.name) === 'assignment');
      if (!assignComp) {
        return { synced: false, reason: 'No Assignment assessment component configured on the examination' };
      }
      // The Registrar's Assignment mark-entry period governs this write like any other mark entry.
      const closed = closedReason('assignment', (await windows$).get(exam.id)?.get('assignment'));
      if (closed) return { synced: false, reason: closed };

      const gradedSubs = await gradedSubs$;

      const latestByAssignment = new Map<string, { score: number; max: number }>();
      for (const s of gradedSubs) {
        if (latestByAssignment.has(s.assignmentId)) continue;
        const fb = s.feedbacks[0];
        if (!fb || fb.score === null || fb.score === undefined) continue;
        const max = Number(s.assignment.maxScore);
        if (max > 0) latestByAssignment.set(s.assignmentId, { score: Number(fb.score), max });
      }
      if (latestByAssignment.size === 0) {
        return { synced: false, reason: 'No scored assignment submission found' };
      }

      let earnedSum = 0;
      let possibleSum = 0;
      for (const item of latestByAssignment.values()) {
        earnedSum += item.score;
        possibleSum += item.max;
      }
      const compMax = Number(assignComp.maxScore);
      const scaled = possibleSum > 0 ? Math.min(compMax, Math.max(0, Math.round(((earnedSum / possibleSum) * compMax) * 100) / 100)) : 0;

      await this.prisma.studentMark.upsert({
        where: {
          assessmentComponentId_studentEnrollmentId: {
            assessmentComponentId: assignComp.id,
            studentEnrollmentId: ctx.studentEnrollmentId,
          },
        },
        update: {
          rawScore: new Prisma.Decimal(scaled),
          enteredByUserId: actorUserId,
          status: 'Draft',
        },
        create: {
          assessmentComponentId: assignComp.id,
          studentEnrollmentId: ctx.studentEnrollmentId,
          rawScore: new Prisma.Decimal(scaled),
          enteredByUserId: actorUserId,
          status: 'Draft',
        },
      });

      return {
        synced: true,
        examinationId: exam.id,
        assessmentComponentId: assignComp.id,
        syncedScore: scaled,
      };
    } catch {
      return { synced: false, reason: 'Gradebook sync deferred' };
    }
  }

  async listLessonPlans(session: SmisSession) {
    const plans$ = eager(() =>
      this.prisma.lessonPlan.findMany({
        where: { teacherAssignment: { employee: { personId: session.personId }, isActive: true } },
        orderBy: [{ weekNumber: 'asc' }, { updatedAt: 'desc' }],
      }),
    );
    const { assignments } = await this.loadTeacherScope(session.personId);
    const taMap = new Map(assignments.map((a) => [a.id, a]));

    if (assignments.length === 0) return { teacherAssignments: [], lessonPlans: [] };

    const plans = await plans$;

    return {
      teacherAssignments: assignments,
      lessonPlans: plans.map((lp) => {
        const ta = taMap.get(lp.teacherAssignmentId);
        return {
          id: lp.id,
          teacherAssignmentId: lp.teacherAssignmentId,
          sectionName: ta?.sectionName || '',
          subjectName: ta?.subjectName || '',
          weekNumber: lp.weekNumber,
          title: lp.title,
          objectives: lp.objectives,
          materialsSummary: lp.materialsSummary || '',
          status: lp.status,
          reviewComment: lp.reviewComment || null,
          reviewedAt: lp.reviewedAt?.toISOString() || null,
          updatedAt: lp.updatedAt.toISOString(),
        };
      }),
    };
  }

  async createLessonPlan(
    dto: {
      teacherAssignmentId: string;
      weekNumber: number;
      title: string;
      objectives: string;
      materialsSummary?: string;
      submitNow?: boolean;
    },
    session: SmisSession,
  ) {
    const ta$ = eager(() =>
      this.prisma.teacherAssignment.findFirst({
        where: {
          id: dto.teacherAssignmentId,
          employee: { personId: session.personId },
          isActive: true,
        },
      }),
    );
    await this.getEmployeeByPersonId(session.personId);
    if (!dto.title?.trim() || !dto.objectives?.trim()) {
      throw Errors.validation('Lesson title and learning objectives are required.');
    }

    const ta = await ta$;
    if (!ta) {
      throw Errors.forbidden('Selected teaching assignment is not assigned to you (BR-017).');
    }

    const term = await this.prisma.term.findFirst({
      where: { academicYearId: ta.academicYearId },
      orderBy: { sequenceNo: 'asc' },
    });
    if (!term) {
      throw Errors.validation('No term configured for this academic year.');
    }

    const status = dto.submitNow ? 'Submitted' : 'Draft';
    const created = await this.prisma.lessonPlan.create({
      data: {
        teacherAssignmentId: ta.id,
        termId: term.id,
        weekNumber: Math.max(1, Number(dto.weekNumber || 1)),
        title: dto.title.trim(),
        objectives: dto.objectives.trim(),
        materialsSummary: dto.materialsSummary?.trim() || null,
        status,
      },
    });

    await this.audit.log({
      entityType: 'LessonPlan',
      entityId: created.id,
      eventCategory: 'ACADEMIC',
      action: 'LESSON_PLAN_CREATED',
      actorUserId: session.userId,
      actorCode: session.actorCode,
      afterState: { title: created.title, weekNumber: created.weekNumber, status },
    });

    return created;
  }

  async submitLessonPlan(lessonPlanId: string, session: SmisSession) {
    const plan$ = eager(() =>
      this.prisma.lessonPlan.findUnique({
        where: { id: lessonPlanId },
        include: { teacherAssignment: true },
      }),
    );
    const employee = await this.getEmployeeByPersonId(session.personId);
    const plan = await plan$;
    if (!plan) {
      throw Errors.notFound(`Lesson plan ${lessonPlanId} not found.`);
    }
    if (plan.teacherAssignment.employeeId !== employee.id) {
      throw Errors.forbidden('You can only submit your own lesson plans.');
    }

    const updated = await this.prisma.lessonPlan.update({
      where: { id: lessonPlanId },
      data: { status: 'Submitted' },
    });

    await this.audit.log({
      entityType: 'LessonPlan',
      entityId: lessonPlanId,
      eventCategory: 'ACADEMIC',
      action: 'LESSON_PLAN_SUBMITTED',
      actorUserId: session.userId,
      actorCode: session.actorCode,
      beforeState: { status: plan.status },
      afterState: { status: 'Submitted' },
    });

    return updated;
  }

  async getProfile(session: SmisSession) {
    const appointments$ = eager(() =>
      this.prisma.appointment.findMany({
        where: { employee: { personId: session.personId }, status: 'Active' },
        orderBy: { startDate: 'desc' },
      }),
    );
    const { employee, assignments } = await this.loadTeacherScope(session.personId);
    const appointments = await appointments$;

    return {
      employeeId: employee.id,
      employeeCode: employee.employeeCode,
      fullName: [employee.person.firstName, employee.person.middleName, employee.person.lastName]
        .filter(Boolean)
        .join(' '),
      email: employee.person.primaryEmail || '',
      phone: employee.person.primaryPhone || '',
      hireDate: employee.hireDate.toISOString().split('T')[0],
      employmentStatus: employee.employmentStatus,
      assignments,
      appointments,
    };
  }

  async updateContact(dto: { phone?: string }, session: SmisSession) {
    const employee = await this.getEmployeeByPersonId(session.personId);
    const phone = dto.phone?.trim();
    if (!phone) {
      throw Errors.validation('Phone number is required.');
    }

    const updated = await this.prisma.person.update({
      where: { id: employee.personId },
      data: { primaryPhone: phone },
    });

    await this.audit.log({
      entityType: 'Person',
      entityId: employee.personId,
      eventCategory: 'STAFF',
      action: 'TEACHER_CONTACT_UPDATED',
      actorUserId: session.userId,
      actorCode: session.actorCode,
      afterState: { primaryPhone: phone },
    });

    return { phone: updated.primaryPhone || '' };
  }
}
