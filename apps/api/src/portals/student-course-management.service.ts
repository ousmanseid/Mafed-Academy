import { Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { ACADEMIC_SEMESTERS, expandCurriculumSemester, semesterForTerm, type AcademicSemester } from '../academics/course-enrollment.js';

type Caller = { userId: string; actorCode: string };

const STUDENT_WITH_ENROLLMENTS = {
  id: true,
  studentCode: true,
  enrollments: {
    orderBy: { enrolledAt: 'desc' },
    select: { id: true, academicYearId: true, gradeId: true, streamId: true, sectionId: true, status: true },
    take: 50,
  },
} as const;
type EnrollmentRow = { id: string; academicYearId: string; gradeId: string; streamId: string | null; sectionId: string | null; status: string };

/**
 * Registrar management of ONE student's course registrations for an academic-year enrollment.
 *
 * Courses always come from the official curriculum (Curriculum rows of the enrollment's year, grade and
 * stream, active subject and active curriculum row): there is no free-text course. A course registration is
 * what makes the student appear in the teacher's gradebook, in assignments and in results, so adding or
 * dropping here flows through every module. A semester that already holds marks, a submitted sheet or a
 * published result cannot be dropped (history is never destroyed).
 */
@Injectable()
export class StudentCourseManagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  private async resolveStudent(studentIdOrCode: string) {
    const student = await this.prisma.student.findFirst({
      where: { OR: [{ id: studentIdOrCode }, { studentCode: studentIdOrCode }] },
      select: STUDENT_WITH_ENROLLMENTS,
    });
    if (!student) throw Errors.notFound(`Student '${studentIdOrCode}' not found.`);
    return student;
  }

  private resolveEnrollment(enrollments: EnrollmentRow[], academicYearId?: string, enrollmentId?: string) {
    if (enrollments.length === 0) throw Errors.notFound('This student has no academic-year enrollment yet.');
    const pick = enrollmentId
      ? enrollments.find((e) => e.id === enrollmentId)
      : academicYearId
        ? enrollments.find((e) => e.academicYearId === academicYearId)
        : enrollments[0];
    if (!pick) throw Errors.notFound('The student has no enrollment in that academic year.');
    return { enrollments, enrollment: pick };
  }

  /** Subjects (with semesters) the curriculum offers this enrollment's year, grade and stream. */
  private async eligibleCourses(e: { academicYearId: string; gradeId: string; streamId: string | null; sectionId: string | null }) {
    const [grade, offered] = await Promise.all([
      this.prisma.grade.findUnique({ where: { id: e.gradeId }, select: { requiresStream: true, name: true } }),
      this.prisma.curriculum.findMany({
        where: {
          academicYearId: e.academicYearId,
          gradeId: e.gradeId,
          ...(e.streamId ? { OR: [{ streamId: e.streamId }, { streamId: null }] } : { streamId: null }),
          AND: [{ OR: [{ sectionId: null }, ...(e.sectionId ? [{ sectionId: e.sectionId }] : [])] }],
          isActive: true,
          subject: { isActive: true },
        },
        select: { subjectId: true, semester: true, maxMarks: true, streamId: true, subject: { select: { code: true, name: true } } },
        take: 500,
      }),
    ]);
    // Stream courses apply only to grades that are split into streams.
    const rows = grade?.requiresStream ? offered : offered.filter((r) => r.streamId === null);
    const bySubject = new Map<string, { subjectId: string; code: string; name: string; semesters: Set<AcademicSemester>; maxMarks: Prisma.Decimal }>();
    for (const r of rows) {
      const entry =
        bySubject.get(r.subjectId) ??
        { subjectId: r.subjectId, code: r.subject.code, name: r.subject.name, semesters: new Set<AcademicSemester>(), maxMarks: r.maxMarks };
      for (const s of expandCurriculumSemester(r.semester)) entry.semesters.add(s);
      bySubject.set(r.subjectId, entry);
    }
    return {
      requiresStream: Boolean(grade?.requiresStream),
      streamMissing: Boolean(grade?.requiresStream && !e.streamId),
      courses: [...bySubject.values()].sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  /** Semesters that already hold marks, submitted sheets or published results, for every subject of an enrollment. */
  private async semestersWithHistoryMap(enrollmentId: string): Promise<Map<string, Set<AcademicSemester>>> {
    const out = new Map<string, Set<AcademicSemester>>();
    const rows = await this.prisma.$queryRaw<Array<{ subject_id: string; name: string; sequence_no: number }>>(Prisma.sql`
      SELECT ac.subject_id::text AS subject_id, t.name, t.sequence_no FROM student_mark sm
        JOIN assessment_component ac ON ac.id = sm.assessment_component_id
        JOIN examination e ON e.id = ac.examination_id
        JOIN term t ON t.id = e.term_id
       WHERE sm.student_enrollment_id = ${enrollmentId}::uuid
      UNION
      SELECT ms.subject_id::text AS subject_id, t.name, t.sequence_no FROM mark_submission_line l
        JOIN mark_submission ms ON ms.id = l.mark_submission_id
        JOIN examination e ON e.id = ms.examination_id
        JOIN term t ON t.id = e.term_id
       WHERE l.student_enrollment_id = ${enrollmentId}::uuid
      UNION
      SELECT pr.subject_id::text AS subject_id, t.name, t.sequence_no FROM published_result pr
        JOIN result_publication rp ON rp.id = pr.result_publication_id
        JOIN examination e ON e.id = rp.examination_id
        JOIN term t ON t.id = e.term_id
       WHERE pr.student_enrollment_id = ${enrollmentId}::uuid
    `);
    for (const r of rows) {
      const set = out.get(r.subject_id) ?? new Set<AcademicSemester>();
      const sem = semesterForTerm({ name: r.name, sequenceNo: Number(r.sequence_no) });
      if (sem) set.add(sem);
      else ACADEMIC_SEMESTERS.forEach((s) => set.add(s));
      out.set(r.subject_id, set);
    }
    return out;
  }

  /** Semesters of a subject that already carry marks, submitted sheets or published results for this enrollment. */
  private async semestersWithHistory(enrollmentId: string, subjectId: string): Promise<Set<AcademicSemester>> {
    const map = await this.semestersWithHistoryMap(enrollmentId);
    return map.get(subjectId) ?? new Set<AcademicSemester>();
  }

  async listStudentCourses(studentIdOrCode: string, query: { academicYearId?: string; enrollmentId?: string }) {
    const student = await this.resolveStudent(studentIdOrCode);
    const { enrollments, enrollment } = this.resolveEnrollment(student.enrollments, query.academicYearId, query.enrollmentId);
    const [years, grades, streams, sections, regs, eligible, history] = await Promise.all([
      this.prisma.academicYear.findMany({ where: { id: { in: enrollments.map((e) => e.academicYearId) } }, select: { id: true, name: true, code: true, status: true }, take: 50 }),
      this.prisma.grade.findMany({ where: { id: { in: enrollments.map((e) => e.gradeId) } }, select: { id: true, name: true, gradeNumber: true }, take: 50 }),
      this.prisma.stream.findMany({ select: { id: true, name: true }, take: 50 }),
      this.prisma.section.findMany({ where: { id: { in: enrollments.map((e) => e.sectionId).filter((x): x is string => Boolean(x)) } }, select: { id: true, name: true }, take: 50 }),
      this.prisma.studentCourseRegistration.findMany({
        where: { studentEnrollmentId: enrollment.id },
        select: { id: true, subjectId: true, semester: true, status: true, maxMarks: true, subject: { select: { code: true, name: true, isActive: true } } },
        orderBy: [{ subject: { name: 'asc' } }, { semester: 'asc' }],
        take: 500,
      }),
      this.eligibleCourses(enrollment),
      this.semestersWithHistoryMap(enrollment.id),
    ]);
    const yearOf = new Map(years.map((y) => [y.id, y]));
    const gradeOf = new Map(grades.map((g) => [g.id, g]));
    const streamOf = new Map(streams.map((s) => [s.id, s.name]));
    const sectionOf = new Map(sections.map((s) => [s.id, s.name]));


    const eligibleIds = new Set(eligible.courses.map((c) => c.subjectId));
    const registeredSemesters = new Map<string, Set<string>>();
    for (const r of regs) {
      if (r.status !== 'Registered') continue;
      const set = registeredSemesters.get(r.subjectId) ?? new Set<string>();
      set.add(r.semester);
      registeredSemesters.set(r.subjectId, set);
    }
    const year = yearOf.get(enrollment.academicYearId);

    return {
      student: { id: student.id, studentCode: student.studentCode },
      enrollments: enrollments.map((e) => ({
        id: e.id,
        academicYearId: e.academicYearId,
        academicYearName: yearOf.get(e.academicYearId)?.name ?? null,
        gradeName: gradeOf.get(e.gradeId)?.name ?? null,
        status: e.status,
      })),
      enrollment: {
        id: enrollment.id,
        academicYearId: enrollment.academicYearId,
        academicYearName: year?.name ?? null,
        academicYearStatus: year?.status ?? null,
        gradeId: enrollment.gradeId,
        gradeName: gradeOf.get(enrollment.gradeId)?.name ?? null,
        streamId: enrollment.streamId,
        streamName: enrollment.streamId ? streamOf.get(enrollment.streamId) ?? null : null,
        sectionId: enrollment.sectionId,
        sectionName: enrollment.sectionId ? sectionOf.get(enrollment.sectionId) ?? null : null,
        status: enrollment.status,
        editable: year?.status !== 'Closed' && year?.status !== 'Archived' && !['Withdrawn', 'Completed'].includes(enrollment.status),
        requiresStream: eligible.requiresStream,
        streamMissing: eligible.streamMissing,
      },
      registered: regs.map((r) => ({
        registrationId: r.id,
        subjectId: r.subjectId,
        code: r.subject.code,
        name: r.subject.name,
        semester: r.semester,
        status: r.status,
        maxMarks: Number(r.maxMarks),
        inCurriculum: eligibleIds.has(r.subjectId),
        subjectActive: r.subject.isActive,
        hasMarks: history.get(r.subjectId)?.has(r.semester as AcademicSemester) ?? false,
      })),
      eligible: eligible.courses.map((c) => {
        const have = registeredSemesters.get(c.subjectId) ?? new Set<string>();
        const semesters = [...c.semesters].sort();
        return {
          subjectId: c.subjectId,
          code: c.code,
          name: c.name,
          semesters,
          registeredSemesters: semesters.filter((s) => have.has(s)),
          fullyRegistered: semesters.every((s) => have.has(s)),
        };
      }),
    };
  }

  async addStudentCourse(
    studentIdOrCode: string,
    body: { enrollmentId?: string; academicYearId?: string; subjectId?: string; semesters?: string[] },
    caller: Caller,
  ) {
    const student = await this.resolveStudent(studentIdOrCode);
    const subjectId = String(body?.subjectId || '').trim();
    if (!subjectId) throw Errors.validation('Choose a course from the curriculum list.');
    const { enrollment } = this.resolveEnrollment(student.enrollments, body.academicYearId, body.enrollmentId);
    const [year, eligible] = await Promise.all([
      this.prisma.academicYear.findUnique({ where: { id: enrollment.academicYearId }, select: { status: true, name: true } }),
      this.eligibleCourses(enrollment),
    ]);
    if (year?.status === 'Closed') throw Errors.conflict('Courses of a closed academic year cannot be changed.', 'ACADEMIC_YEAR_CLOSED');
    if (!['Active', 'Repeating', 'Pending'].includes(enrollment.status)) {
      throw Errors.conflict(`Courses cannot be added to a ${enrollment.status} enrollment.`, 'ENROLLMENT_NOT_ACTIVE');
    }

    if (eligible.streamMissing) {
      throw Errors.validation('Assign the student a stream (Natural or Social Science) before choosing Grade 11–12 courses.', undefined, 'STREAM_REQUIRED');
    }
    const course = eligible.courses.find((c) => c.subjectId === subjectId);
    if (!course) {
      throw Errors.validation(
        'That course is not offered in this grade and stream curriculum for the academic year (or it is deactivated).',
        undefined,
        'COURSE_NOT_IN_CURRICULUM',
      );
    }
    const requested = (body.semesters?.length ? body.semesters : [...course.semesters]).filter((s): s is AcademicSemester =>
      (ACADEMIC_SEMESTERS as readonly string[]).includes(s),
    );
    const semesters = requested.filter((s) => course.semesters.has(s));
    if (semesters.length === 0) throw Errors.validation(`${course.name} is not offered in the chosen semester.`);

    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.studentCourseRegistration.findMany({
        where: { studentEnrollmentId: enrollment.id, subjectId, semester: { in: semesters } },
        select: { id: true, semester: true, status: true },
        take: 10,
      });
      const alreadyRegistered = existing.filter((r) => r.status === 'Registered').map((r) => r.semester);
      const toAdd = semesters.filter((s) => !alreadyRegistered.includes(s));
      if (toAdd.length === 0) {
        throw Errors.conflict(`${course.name} is already registered for ${alreadyRegistered.join(' and ')}.`, 'DUPLICATE_COURSE');
      }
      const inserted = await tx.studentCourseRegistration.createMany({
        data: toAdd.map((semester) => ({
          studentId: student.id,
          studentEnrollmentId: enrollment.id,
          academicYearId: enrollment.academicYearId,
          gradeId: enrollment.gradeId,
          sectionId: enrollment.sectionId,
          subjectId,
          semester,
          maxMarks: course.maxMarks,
          status: 'Registered',
          registeredByUserId: caller.userId,
        })),
        skipDuplicates: true,
      });
      // A previously dropped registration of the same course and semester is re-activated, never duplicated.
      if (inserted.count < toAdd.length) {
        await tx.studentCourseRegistration.updateMany({
          where: { studentEnrollmentId: enrollment.id, subjectId, semester: { in: toAdd } },
          data: { status: 'Registered', sectionId: enrollment.sectionId, gradeId: enrollment.gradeId, registeredByUserId: caller.userId },
        });
      }
      await this.audit.log(
        {
          entityType: 'StudentCourseRegistration',
          entityId: enrollment.id,
          action: 'COURSE_ADDED',
          actorCode: caller.actorCode,
          actorUserId: caller.userId,
          afterState: { studentCode: student.studentCode, subjectId, subjectName: course.name, semesters: toAdd, academicYear: year?.name },
        },
        tx,
      );
      return { added: toAdd, alreadyRegistered };
    });
    this.afterChange(student.id, caller);
    return { subjectId, subjectName: course.name, ...result };
  }

  async dropStudentCourse(studentIdOrCode: string, registrationId: string, caller: Caller) {
    const regRead = this.prisma.studentCourseRegistration.findFirst({
      where: { id: registrationId, student: { OR: [{ id: studentIdOrCode }, { studentCode: studentIdOrCode }] } },
      select: { id: true, studentEnrollmentId: true, academicYearId: true, subjectId: true, semester: true, status: true, subject: { select: { name: true } } },
    });
    regRead.catch(() => undefined);
    const student = await this.resolveStudent(studentIdOrCode);
    const reg = await regRead;
    if (!reg) throw Errors.notFound('Course registration not found for this student.');
    if (reg.status !== 'Registered') throw Errors.conflict(`${reg.subject.name} (${reg.semester}) is not currently registered.`, 'COURSE_NOT_REGISTERED');
    const [year, history] = await Promise.all([
      this.prisma.academicYear.findUnique({ where: { id: reg.academicYearId }, select: { status: true } }),
      this.semestersWithHistory(reg.studentEnrollmentId, reg.subjectId),
    ]);
    if (year?.status === 'Closed') throw Errors.conflict('Courses of a closed academic year cannot be changed.', 'ACADEMIC_YEAR_CLOSED');
    if (history.has(reg.semester as AcademicSemester)) {
      throw Errors.conflict(
        `${reg.subject.name} (${reg.semester}) already has marks or results for this student and cannot be removed.`,
        'COURSE_HAS_MARKS',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      // Dropped, not deleted: the registration history stays.
      await tx.studentCourseRegistration.update({ where: { id: reg.id }, data: { status: 'Dropped' } });
      await this.audit.log(
        {
          entityType: 'StudentCourseRegistration',
          entityId: reg.id,
          action: 'COURSE_DROPPED',
          actorCode: caller.actorCode,
          actorUserId: caller.userId,
          beforeState: { studentCode: student.studentCode, subjectId: reg.subjectId, subjectName: reg.subject.name, semester: reg.semester, status: 'Registered' },
          afterState: { status: 'Dropped' },
        },
        tx,
      );
    });
    this.afterChange(student.id, caller);
    return { registrationId: reg.id, subjectName: reg.subject.name, semester: reg.semester, status: 'Dropped' };
  }

  private afterChange(studentId: string, caller: Caller) {
    // Gradebook rosters, assignments and results read course registrations: refresh them everywhere.
    bumpSyncEpoch('academics');
    bumpSyncEpoch('registrar');
    bumpSyncEpoch('students');
    this.realtime?.publish({ domain: 'academics', action: 'COURSE_REGISTRATION_CHANGED', targetStudentId: studentId, actorCode: caller.actorCode });
    this.realtime?.publish({ domain: 'registrar', action: 'COURSE_REGISTRATION_CHANGED', targetStudentId: studentId, actorCode: caller.actorCode });
  }
}
