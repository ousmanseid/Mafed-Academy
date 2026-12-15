import { Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import type { SmisSession } from '../auth/session.service.js';
import { MarkEntryService } from '../examinations/mark-entry.service.js';
import { describeStructureProblem } from '../examinations/assessment-weighting.service.js';
import { semesterForTerm } from '../academics/course-enrollment.js';
import { allowsNotification } from '../notification-preferences/notification-preference.policy.js';

@Injectable()
export class TeacherOpsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly markEntry: MarkEntryService,
    @Optional() private readonly realtime?: RealtimeService,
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
  private async getEnrichedAssignmentsSql(employeeId: string) {
    const rows = await this.prisma.$queryRaw<Array<{
      id: string; employee_id: string; academic_year_id: string; section_id: string; subject_id: string;
      assignment_role: string; year_name: string | null; year_code: string | null; section_name: string | null;
      grade_id: string | null; grade_name: string | null; stream_name: string | null; subject_code: string | null;
      subject_name: string | null; department_id: string | null; department_name: string | null; enrolled: number;
    }>>`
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
           WHERE se.section_id = ta.section_id AND se.status IN ('Active', 'Repeating')
        ) ec ON TRUE
       WHERE ta.employee_id = ${employeeId}::uuid AND ta.is_active = TRUE`;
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

  private async getEnrichedAssignments(employeeId: string) {
    if (typeof (this.prisma as any).$queryRaw === 'function') return this.getEnrichedAssignmentsSql(employeeId);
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

  async getOverview(session: SmisSession) {
    const employee = await this.getEmployeeByPersonId(session.personId);
    const assignments = await this.getEnrichedAssignments(employee.id);
    const assignmentIds = assignments.map((a) => a.id);
    const uniqueSectionIds = [...new Set(assignments.map((a) => a.sectionId))];

    const [
      studentCount,
      pendingSubmissions,
      lessonPlans,
      timetableSlots,
      publishedTimetables,
      deptHeadAppointment,
      gradeHeadAppointment,
    ] = await Promise.all([
      uniqueSectionIds.length > 0
        ? this.prisma.studentEnrollment.count({
            where: { sectionId: { in: uniqueSectionIds }, status: { in: ['Active', 'Repeating'] } },
          })
        : Promise.resolve(0),
      assignmentIds.length > 0
        ? this.prisma.assignmentSubmission.count({
            where: {
              assignment: { teacherAssignmentId: { in: assignmentIds } },
              feedbacks: { none: {} },
            },
          })
        : Promise.resolve(0),
      assignmentIds.length > 0
        ? this.prisma.lessonPlan.findMany({
            where: { teacherAssignmentId: { in: assignmentIds } },
            select: { id: true, status: true },
          })
        : Promise.resolve([]),
      this.prisma.timetableSlot.findMany({
        where: { teacherEmployeeId: employee.id },
        include: { subject: true, section: { include: { grade: true } }, classroom: true },
        orderBy: [{ dayOfWeek: 'asc' }, { periodNo: 'asc' }],
      }),
      this.prisma.timetable.findMany({
        where: { status: 'Published' },
        select: { id: true },
      }),
      this.prisma.appointment.findFirst({
        where: {
          employeeId: employee.id,
          appointmentType: 'DepartmentHead',
          status: 'Active',
          startDate: { lte: new Date() },
          endDate: { gte: new Date() },
        },
      }),
      this.prisma.appointment.findFirst({
        where: {
          employeeId: employee.id,
          appointmentType: 'HeadOfGrade',
          status: 'Active',
          startDate: { lte: new Date() },
          endDate: { gte: new Date() },
        },
      }),
    ]);

    const publishedIds = new Set(publishedTimetables.map((t) => t.id));
    const activeSlots = publishedIds.size > 0
      ? timetableSlots.filter((s) => publishedIds.has(s.timetableId))
      : timetableSlots;

    const todayJs = new Date().getDay(); // 0=Sun..6=Sat -> convert Mon=1..Sun=7
    const todayDow = todayJs === 0 ? 7 : todayJs;
    const todaysSchedule = activeSlots
      .filter((s) => s.dayOfWeek === todayDow)
      .map((s) => ({
        id: s.id,
        periodNo: s.periodNo,
        subjectName: s.subject.name,
        sectionName: `${s.section.grade.name}-${s.section.name}`,
        roomCode: s.classroom.roomCode,
        building: s.classroom.building,
        startTime: s.startTime.toISOString().slice(11, 16),
        endTime: s.endTime.toISOString().slice(11, 16),
      }));

    // The two leadership summaries are independent: load them at the same time, not one after the other.
    const loadDepartmentLeadership = async (): Promise<{
      appointmentId: string;
      departmentId: string;
      departmentName: string;
      pendingMarkSubmissions: number;
      pendingLessonReviews: number;
    } | null> => {
      if (deptHeadAppointment?.departmentId) {
        const [dept, deptSubjects] = await Promise.all([
          this.prisma.department.findUnique({ where: { id: deptHeadAppointment.departmentId } }),
          this.prisma.subject.findMany({
            where: { departmentId: deptHeadAppointment.departmentId },
            select: { id: true },
          }),
        ]);
        const subjectIds = deptSubjects.map((s) => s.id);
        const [pendingMarkSubmissions, pendingLessonReviews] =
          subjectIds.length > 0
            ? await Promise.all([
                this.prisma.markSubmission.count({
                  where: { subjectId: { in: subjectIds }, status: 'Submitted' },
                }),
                this.prisma.lessonPlan.count({
                  where: {
                    status: 'Submitted',
                    teacherAssignment: { subjectId: { in: subjectIds } },
                  },
                }),
              ])
            : [0, 0];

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
        const [grade, gradeSections] = await Promise.all([
          this.prisma.grade.findUnique({ where: { id: gradeHeadAppointment.gradeId } }),
          this.prisma.section.findMany({
            where: { gradeId: gradeHeadAppointment.gradeId },
            select: { id: true },
          }),
        ]);
        const sectionIds = gradeSections.map((s) => s.id);
        const [openDisciplinaryCases, pendingGradeMarkReviews, activeProbationCases] = await Promise.all([
          this.prisma.disciplinaryCase.count({
            where: {
              status: { in: ['Open', 'Investigating', 'HearingScheduled'] },
              student: { enrollments: { some: { gradeId: gradeHeadAppointment.gradeId } } },
            },
          }),
          sectionIds.length > 0
            ? this.prisma.markSubmission.count({
                where: { sectionId: { in: sectionIds }, status: 'SubjectApproved' },
              })
            : Promise.resolve(0),
          this.prisma.academicProbationCase.count({
            where: { gradeId: gradeHeadAppointment.gradeId, status: { in: ['Active', 'Monitoring'] } },
          }),
        ]);

        return {
          appointmentId: gradeHeadAppointment.id,
          gradeId: gradeHeadAppointment.gradeId,
          gradeName: grade?.name || 'Grade Cohort',
          openDisciplinaryCases,
          pendingGradeMarkReviews,
          activeProbationCases,
        };
      }
      return null;
    };
    const [departmentLeadership, gradeLeadership] = await Promise.all([loadDepartmentLeadership(), loadGradeLeadership()]);

    // Own profile, employment and account state (always shown, including while awaiting assignment).
    const [account, employeeDept, activeContract] = await Promise.all([
      this.prisma.userAccount.findUnique({
        where: { id: session.userId },
        select: { status: true, activatedAt: true, username: true },
      }),
      employee.departmentId
        ? this.prisma.department.findUnique({ where: { id: employee.departmentId }, select: { name: true } })
        : Promise.resolve(null),
      this.prisma.employmentContract.findFirst({
        where: { employeeId: employee.id, status: 'Active' },
        orderBy: { versionNo: 'desc' },
        select: { contractType: true, startDate: true, endDate: true, status: true, versionNo: true },
      }),
    ]);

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
        lessonPlansCount: lessonPlans.length,
        weeklyPeriodsCount: activeSlots.length,
      },
      assignments,
      todaysSchedule,
      departmentLeadership,
      gradeLeadership,
    };
  }

  async getTimetable(session: SmisSession) {
    const employee = await this.getEmployeeByPersonId(session.personId);
    const [slots, published] = await Promise.all([
      this.prisma.timetableSlot.findMany({
        where: { teacherEmployeeId: employee.id },
        include: {
          timetable: { include: { term: true, academicYear: true } },
          subject: true,
          section: { include: { grade: true } },
          classroom: true,
        },
        orderBy: [{ dayOfWeek: 'asc' }, { periodNo: 'asc' }],
      }),
      this.prisma.timetable.findMany({
        where: { status: 'Published' },
        select: { id: true },
      }),
    ]);

    const publishedSet = new Set(published.map((t) => t.id));
    const active = publishedSet.size > 0 ? slots.filter((s) => publishedSet.has(s.timetableId)) : slots;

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
    filters?: { examinationId?: string; sectionId?: string; subjectId?: string },
  ) {
    const employee = await this.getEmployeeByPersonId(session.personId);
    const assignments = await this.getEnrichedAssignments(employee.id);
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
          (!filters?.sectionId || a.sectionId === filters.sectionId) &&
          (!filters?.subjectId || a.subjectId === filters.subjectId),
      ) || assignments[0]!;

    // Examinations the Registrar has opened (Active) or finished; a Draft examination is not ready for marks.
    const examinations = await this.prisma.examination.findMany({
      where: {
        academicYearId: activeAssignment.academicYearId,
        ...(activeAssignment.gradeId ? { gradeId: activeAssignment.gradeId } : {}),
        status: { not: 'Draft' },
      },
      orderBy: { examWindowStart: 'desc' },
    });
    const examTerms = examinations.length
      ? await this.prisma.term.findMany({
          where: { id: { in: [...new Set(examinations.map((e) => e.termId))] } },
          select: { id: true, name: true, sequenceNo: true },
        })
      : [];
    const termById = new Map(examTerms.map((t) => [t.id, t]));

    const activeExam =
      (filters?.examinationId && examinations.find((e) => e.id === filters.examinationId)) ||
      examinations.find((e) => e.status === 'Active') ||
      examinations[0] ||
      null;

    // Roster = students registered in this course for the examination's semester (the rule marks are saved by).
    const roster$ = activeExam
      ? this.markEntry.gradebookRosterWhere(activeExam, activeAssignment.sectionId, activeAssignment.subjectId)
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

    const [enrollments, components, submissions] = await Promise.all([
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
      activeExam
        ? this.prisma.assessmentComponent.findMany({
            where: {
              examinationId: activeExam.id,
              subjectId: activeAssignment.subjectId,
            },
            orderBy: { name: 'asc' },
          })
        : Promise.resolve([]),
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
    ]);

    const componentIds = components.map((c) => c.id);
    const enrollmentIds = enrollments.map((e) => e.id);
    const existingMarks =
      componentIds.length > 0 && enrollmentIds.length > 0
        ? await this.prisma.studentMark.findMany({
            where: {
              assessmentComponentId: { in: componentIds },
              studentEnrollmentId: { in: enrollmentIds },
            },
          })
        : [];

    const markMap = new Map(
      existingMarks.map((m) => [`${m.studentEnrollmentId}:${m.assessmentComponentId}`, m]),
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

    return {
      employeeId: employee.id,
      activeAssignment,
      assignments,
      examinations: examinations.map((ex) => ({
        id: ex.id,
        name: ex.name,
        status: ex.status,
        gradeId: ex.gradeId,
        termName: termById.get(ex.termId)?.name ?? null,
        semester: semesterForTerm(termById.get(ex.termId)),
      })),
      activeExaminationId: activeExam?.id || null,
      semester: examSemester,
      /** Marks can be entered only while the Registrar has the examination open. */
      marksOpen: activeExam?.status === 'Active',
      /** Why marks cannot be submitted yet because of the assessment set-up (null when Test + Assignment + Final = 100). */
      structureProblem:
        activeExam && Math.abs(components.reduce((s, c) => s + Number(c.weightPercent), 0) - 100) >= 0.001
          ? describeStructureProblem(components)
          : null,
      components: components.map((c) => ({
        id: c.id,
        name: c.name,
        maxScore: Number(c.maxScore),
        weightPercent: Number(c.weightPercent),
      })),
      roster,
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
  ) {
    const employee = await this.getEmployeeByPersonId(session.personId);
    return await this.markEntry.saveDraftMarks(
      {
        ...body,
        employeeId: employee.id,
      },
      session.userId,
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
    const employee = await this.getEmployeeByPersonId(session.personId);
    return await this.markEntry.saveDraftMarksBulk(
      {
        examinationId: String(body?.examinationId ?? ''),
        sectionId: String(body?.sectionId ?? ''),
        subjectId: String(body?.subjectId ?? ''),
        entries: Array.isArray(body?.entries) ? body.entries : [],
        employeeId: employee.id,
      },
      session.userId,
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
    const employee = await this.getEmployeeByPersonId(session.personId);
    return await this.markEntry.submitMarksForReview(
      {
        ...body,
        employeeId: employee.id,
      },
      session.userId,
    );
  }

  /**
   * Roster + attendance summary + visible pastoral notes for the teacher's sections in two queries.
   * Previously: enrollment, student and person loads in sequence, then a Prisma groupBy with every
   * enrollment id bound as a parameter (~1,350 ids for a 10-section teacher). Same output shape.
   */
  private async listSectionStudentsSql(
    employeeId: string,
    sectionIds: string[],
    assignments: Array<{ sectionId: string; sectionName: string }>,
  ) {
    const [rows, notes] = await Promise.all([
      this.prisma.$queryRaw<Array<{
        enrollment_id: string; student_id: string; section_id: string | null; student_code: string;
        first_name: string | null; middle_name: string | null; last_name: string | null; gender: string | null;
        total_att: number; absent: number;
      }>>`
        SELECT se.id AS enrollment_id, se.student_id, se.section_id, s.student_code,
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
         WHERE se.section_id = ANY(${sectionIds}::uuid[])
           AND se.status IN ('Active', 'Repeating')`,
      this.prisma.$queryRaw<Array<{
        id: string; student_enrollment_id: string; note_type: string; summary: string;
        is_confidential: boolean; created_at: Date;
      }>>`
        SELECT n.id, n.student_enrollment_id, n.note_type, n.summary, n.is_confidential, n.created_at
          FROM teacher_pastoral_note n
          JOIN student_enrollment se ON se.id = n.student_enrollment_id
         WHERE se.section_id = ANY(${sectionIds}::uuid[])
           AND se.status IN ('Active', 'Repeating')
           -- Confidential notes are visible only to the teacher who wrote them.
           AND (n.is_confidential = FALSE OR n.teacher_employee_id = ${employeeId}::uuid)
         ORDER BY n.created_at DESC`,
    ]);

    const sectionNameMap = new Map(assignments.map((a) => [a.sectionId, a.sectionName]));
    const notesByEnrollment = new Map<string, typeof notes>();
    for (const n of notes) {
      const arr = notesByEnrollment.get(n.student_enrollment_id) || [];
      arr.push(n);
      notesByEnrollment.set(n.student_enrollment_id, arr);
    }
    return rows
      .map((r) => {
        const totalAtt = Number(r.total_att) || 0;
        const absCount = Number(r.absent) || 0;
        return {
          studentEnrollmentId: r.enrollment_id,
          studentId: r.student_id,
          studentCode: r.student_code,
          fullName: [r.first_name, r.middle_name, r.last_name].filter(Boolean).join(' '),
          gender: r.gender,
          sectionId: r.section_id,
          sectionName: r.section_id ? sectionNameMap.get(r.section_id) || r.section_id : 'Unassigned',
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
    const employee = await this.getEmployeeByPersonId(session.personId);
    const assignments = await this.getEnrichedAssignments(employee.id);
    const sectionIds = [...new Set(assignments.map((a) => a.sectionId))];
    if (sectionIds.length === 0) return { students: [], assignments };

    if (typeof (this.prisma as any).$queryRaw === 'function') {
      return { students: await this.listSectionStudentsSql(employee.id, sectionIds, assignments), assignments };
    }

    const enrollments = await this.prisma.studentEnrollment.findMany({
      where: {
        sectionId: { in: sectionIds },
        status: { in: ['Active', 'Repeating'] },
      },
      select: {
        id: true,
        studentId: true,
        sectionId: true,
        student: {
          select: {
            studentCode: true,
            person: { select: { firstName: true, middleName: true, lastName: true, gender: true } },
          },
        },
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
    const employee = await this.getEmployeeByPersonId(session.personId);
    if (!dto.summary || dto.summary.trim().length < 5) {
      throw Errors.validation('Pastoral note summary must be at least 5 characters.');
    }

    const enrollment = await this.prisma.studentEnrollment.findUnique({
      where: { id: dto.studentEnrollmentId },
    });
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
    const employee = await this.getEmployeeByPersonId(session.personId);
    const enrichedAssignments = await this.getEnrichedAssignments(employee.id);
    const taMap = new Map(enrichedAssignments.map((a) => [a.id, a]));
    const taIds = enrichedAssignments.map((a) => a.id);

    if (taIds.length === 0) return { teacherAssignments: [], coursework: [] };

    const items = await this.prisma.assignment.findMany({
      where: { teacherAssignmentId: { in: taIds } },
      include: {
        assignmentSubmissions: {
          include: { feedbacks: true },
        },
      },
      orderBy: { dueAt: 'desc' },
    });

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

  async createAssignment(
    dto: {
      teacherAssignmentId: string;
      title: string;
      instructions: string;
      maxScore: number;
      dueAt: string;
      allowLate?: boolean;
    },
    session: SmisSession,
  ) {
    const employee = await this.getEmployeeByPersonId(session.personId);
    if (!dto.title?.trim() || !dto.instructions?.trim()) {
      throw Errors.validation('Assignment title and instructions are required.');
    }
    const maxScore = Number(dto.maxScore);
    if (isNaN(maxScore) || maxScore <= 0) {
      throw Errors.validation('Maximum score must be greater than zero.');
    }
    const dueAt = new Date(dto.dueAt);
    if (isNaN(dueAt.getTime())) {
      throw Errors.validation('Valid assignment due date is required.');
    }

    const ta = await this.prisma.teacherAssignment.findFirst({
      where: {
        id: dto.teacherAssignmentId,
        employeeId: employee.id,
        isActive: true,
      },
    });
    if (!ta) {
      throw Errors.forbidden(
        'Selected class assignment is not assigned to you (BR-017).',
      );
    }

    const term = await this.prisma.term.findFirst({
      where: { academicYearId: ta.academicYearId },
      orderBy: { sequenceNo: 'asc' },
    });
    if (!term) {
      throw Errors.validation('No academic term exists for this academic year.');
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
        status: 'Published',
      },
    });

    await this.audit.log({
      entityType: 'Assignment',
      entityId: created.id,
      eventCategory: 'ACADEMIC',
      action: 'TEACHER_ASSIGNMENT_CREATED',
      actorUserId: session.userId,
      actorCode: session.actorCode,
      afterState: { title: created.title, teacherAssignmentId: ta.id, maxScore },
    });

    return created;
  }

  async listSubmissions(session: SmisSession, assignmentId?: string) {
    const employee = await this.getEmployeeByPersonId(session.personId);
    const enrichedAssignments = await this.getEnrichedAssignments(employee.id);
    const taMap = new Map(enrichedAssignments.map((a) => [a.id, a]));
    const taIds = enrichedAssignments.map((a) => a.id);

    if (taIds.length === 0) return [];

    const submissions = await this.prisma.assignmentSubmission.findMany({
      where: {
        ...(assignmentId ? { assignmentId } : {}),
        assignment: { teacherAssignmentId: { in: taIds } },
      },
      include: {
        assignment: true,
        studentEnrollment: {
          include: { student: { include: { person: true } } },
        },
        feedbacks: { orderBy: { createdAt: 'desc' } },
      },
      orderBy: { submittedAt: 'desc' },
    });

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
    dto: { score: number; comment?: string },
    session: SmisSession,
  ) {
    const employee = await this.getEmployeeByPersonId(session.personId);
    const submission = await this.prisma.assignmentSubmission.findUnique({
      where: { id: submissionId },
      include: {
        assignment: { include: { teacherAssignment: true } },
        studentEnrollment: { include: { student: true } },
      },
    });
    if (!submission) {
      throw Errors.notFound(`Submission ${submissionId} not found.`);
    }
    if (submission.assignment.teacherAssignment.employeeId !== employee.id) {
      throw Errors.forbidden('You may only grade submissions for your own assignments (BR-017).');
    }

    const score = Number(dto.score);
    const maxScore = Number(submission.assignment.maxScore);
    if (isNaN(score) || score < 0 || score > maxScore) {
      throw Errors.validation(`Score must be between 0 and ${maxScore}.`);
    }

    const studentUser = await this.prisma.userAccount.findFirst({
      where: { personId: submission.studentEnrollment.student.personId, status: 'Active' },
      select: { id: true },
    });

    const notified: string[] = [];
    const feedback = await this.prisma.$transaction(async (tx) => {
      const fb = await tx.feedback.create({
        data: {
          assignmentSubmissionId: submissionId,
          teacherUserId: session.userId,
          score: new Prisma.Decimal(score),
          comment: dto.comment?.trim() || null,
        },
      });

      if (studentUser && (await allowsNotification(this.prisma, studentUser.id, 'Academic'))) {
        notified.push(studentUser.id);
        await tx.notification.create({
          data: {
            recipientUserId: studentUser.id,
            studentContextId: submission.studentEnrollment.studentId,
            category: 'Academic',
            title: `Assignment Graded: ${submission.assignment.title}`,
            body: `Score recorded: ${score}/${maxScore}.${dto.comment?.trim() ? ` Feedback: ${dto.comment.trim()}` : ''}`,
          },
        });
      }

      await this.audit.log(
        {
          entityType: 'Feedback',
          entityId: fb.id,
          eventCategory: 'ACADEMIC',
          action: 'ASSIGNMENT_SUBMISSION_GRADED',
          actorUserId: session.userId,
          actorCode: session.actorCode,
          afterState: { submissionId, score, maxScore },
        },
        tx,
      );

      return fb;
    });
    this.realtime?.pushNotifications(notified); // after commit

    return feedback;
  }

  async listLessonPlans(session: SmisSession) {
    const employee = await this.getEmployeeByPersonId(session.personId);
    const assignments = await this.getEnrichedAssignments(employee.id);
    const taMap = new Map(assignments.map((a) => [a.id, a]));
    const taIds = assignments.map((a) => a.id);

    if (taIds.length === 0) return { teacherAssignments: [], lessonPlans: [] };

    const plans = await this.prisma.lessonPlan.findMany({
      where: { teacherAssignmentId: { in: taIds } },
      orderBy: [{ weekNumber: 'asc' }, { updatedAt: 'desc' }],
    });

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
    const employee = await this.getEmployeeByPersonId(session.personId);
    if (!dto.title?.trim() || !dto.objectives?.trim()) {
      throw Errors.validation('Lesson title and learning objectives are required.');
    }

    const ta = await this.prisma.teacherAssignment.findFirst({
      where: {
        id: dto.teacherAssignmentId,
        employeeId: employee.id,
        isActive: true,
      },
    });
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
    const employee = await this.getEmployeeByPersonId(session.personId);
    const plan = await this.prisma.lessonPlan.findUnique({
      where: { id: lessonPlanId },
      include: { teacherAssignment: true },
    });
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
    const employee = await this.getEmployeeByPersonId(session.personId);
    const [assignments, appointments] = await Promise.all([
      this.getEnrichedAssignments(employee.id),
      this.prisma.appointment.findMany({
        where: { employeeId: employee.id, status: 'Active' },
        orderBy: { startDate: 'desc' },
      }),
    ]);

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
