import { Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors, isEnrollmentGradeNumber } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { syncCourseRegistrationsForScope } from './course-enrollment.js';
import { normalizeCurriculumSemester } from './curriculum.service.js';

/**
 * Academic state of a registered course (one subject of one grade, stream and section in one year):
 *  - Published: approved results of this course are published for at least one student (never modified).
 *  - MarksEntered: marks, mark submissions or graded work exist (kept on every change).
 *  - NoMarks: students are registered, nothing is assessed yet (may follow the new registration).
 *  - NewlyRegistered: no student registration and no marks yet.
 */
export type CourseAcademicStatus = 'Published' | 'MarksEntered' | 'NoMarks' | 'NewlyRegistered';

export interface CourseScope {
  academicYearId: string;
  gradeId: string;
  streamId?: string | null;
  sectionId?: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidOrNull = (v: unknown, label: string) => {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (!UUID.test(s)) throw Errors.validation(`${label} is not a valid id.`);
  return s;
};

@Injectable()
export class CourseManagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  /** Validates year (open), grade (9–12), stream rule (BR-004) and optional section of a course scope. */
  private async resolveScope(raw: Partial<CourseScope>, opts: { requireOpenYear: boolean }) {
    const academicYearId = uuidOrNull(raw.academicYearId, 'Academic year');
    const gradeId = uuidOrNull(raw.gradeId, 'Grade');
    if (!academicYearId) throw Errors.validation('Choose the academic year.');
    if (!gradeId) throw Errors.validation('Choose the grade.');
    const streamId = uuidOrNull(raw.streamId, 'Stream');
    const sectionId = uuidOrNull(raw.sectionId, 'Section');
    const [year, grade, streamLink, section] = await Promise.all([
      this.prisma.academicYear.findUnique({ where: { id: academicYearId }, select: { id: true, name: true, code: true, status: true } }),
      this.prisma.grade.findUnique({ where: { id: gradeId }, select: { id: true, name: true, gradeNumber: true, requiresStream: true, isActive: true } }),
      streamId ? this.prisma.streamGrade.findUnique({ where: { streamId_gradeId: { streamId, gradeId } } }) : Promise.resolve(null),
      sectionId
        ? this.prisma.section.findUnique({ where: { id: sectionId }, select: { id: true, name: true, gradeId: true, academicYearId: true, streamId: true } })
        : Promise.resolve(null),
    ]);
    if (!year) throw Errors.notFound('Academic year not found.');
    if (!grade || !isEnrollmentGradeNumber(Number(grade.gradeNumber))) throw Errors.notFound('Grade not found.');
    if (opts.requireOpenYear && year.status === 'Closed') {
      throw Errors.illegalState(`${year.name} is closed: its courses are kept as history and cannot change.`, 'ACADEMIC_YEAR_CLOSED');
    }
    if (grade.requiresStream && !streamId && opts.requireOpenYear) {
      throw Errors.validation(`${grade.name} courses are registered per stream: choose Natural Science or Social Science.`, undefined, 'STREAM_REQUIRED');
    }
    if (!grade.requiresStream && streamId) {
      throw Errors.validation(`${grade.name} has no streams.`, undefined, 'STREAM_NOT_APPLICABLE');
    }
    if (streamId && !streamLink) throw Errors.validation(`The selected stream is not offered in ${grade.name}.`);
    if (sectionId) {
      if (!section) throw Errors.notFound('Section not found.');
      if (section.gradeId !== gradeId || section.academicYearId !== academicYearId) {
        throw Errors.validation(`Section ${section.name} is not a ${grade.name} section of ${year.name}.`, undefined, 'SECTION_SCOPE_MISMATCH');
      }
      if (streamId && section.streamId && section.streamId !== streamId) {
        throw Errors.validation(`Section ${section.name} belongs to another stream.`, undefined, 'SECTION_SCOPE_MISMATCH');
      }
    }
    return { year, grade, streamId, sectionId, section };
  }

  /**
   * Course storage: the registered courses of one academic year (optionally one grade, department, stream or
   * section, and a name/code search), each with its department, order, number of enrolled students and academic
   * status; plus, when a grade is chosen, the grade's subjects that are not registered yet (drag source).
   */
  async getCourseStorage(filters: {
    academicYearId?: string;
    gradeId?: string;
    streamId?: string;
    sectionId?: string;
    departmentId?: string;
    q?: string;
    includeInactive?: boolean;
  }) {
    const academicYearId =
      uuidOrNull(filters.academicYearId, 'Academic year') ??
      (await this.prisma.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } }))?.id ??
      null;
    if (!academicYearId) throw Errors.notFound('No academic year is configured.');
    const gradeId = uuidOrNull(filters.gradeId, 'Grade');
    const streamId = uuidOrNull(filters.streamId, 'Stream');
    const sectionId = uuidOrNull(filters.sectionId, 'Section');
    const departmentId = uuidOrNull(filters.departmentId, 'Department');
    const q = String(filters.q ?? '').trim().slice(0, 60);
    const subjectFilter: Prisma.SubjectWhereInput = {
      ...(departmentId ? { departmentId } : {}),
      ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { code: { contains: q, mode: 'insensitive' } }] } : {}),
    };

    const [year, rows] = await Promise.all([
      this.prisma.academicYear.findUnique({ where: { id: academicYearId }, select: { id: true, code: true, name: true, status: true, isCurrent: true } }),
      this.prisma.curriculum.findMany({
        where: {
          academicYearId,
          ...(gradeId ? { gradeId } : {}),
          // A stream view shows the stream's own courses and the grade's common ones.
          ...(streamId ? { OR: [{ streamId }, { streamId: null }] } : {}),
          // A section view shows the grade-wide courses and that section's own ones.
          ...(sectionId ? { AND: [{ OR: [{ sectionId: null }, { sectionId }] }] } : {}),
          ...(filters.includeInactive ? {} : { isActive: true }),
          subject: subjectFilter,
        },
        select: {
          id: true,
          gradeId: true,
          streamId: true,
          sectionId: true,
          subjectId: true,
          semester: true,
          weeklyPeriods: true,
          passingMark: true,
          maxMarks: true,
          isActive: true,
          displayOrder: true,
          createdAt: true,
          grade: { select: { id: true, name: true, gradeNumber: true } },
          stream: { select: { id: true, code: true, name: true } },
          subject: {
            select: {
              id: true,
              code: true,
              name: true,
              description: true,
              isActive: true,
              department: { select: { id: true, code: true, name: true } },
            },
          },
        },
        orderBy: [{ grade: { gradeNumber: 'asc' } }, { displayOrder: 'asc' }, { subject: { name: 'asc' } }],
        take: 1000,
      }),
    ]);
    if (!year) throw Errors.notFound('Academic year not found.');

    const gradeIds = [...new Set(rows.map((r) => r.gradeId))];
    const sectionIds = [...new Set(rows.map((r) => r.sectionId).filter((x): x is string => Boolean(x)))];
    const [stats, sectionNames] = await Promise.all([
      this.courseStats(academicYearId, gradeIds),
      sectionIds.length
        ? this.prisma.section.findMany({ where: { id: { in: sectionIds } }, select: { id: true, name: true } })
        : Promise.resolve([] as Array<{ id: string; name: string }>),
    ]);
    const sectionName = new Map(sectionNames.map((s) => [s.id, s.name]));

    const courses = rows.map((r) => {
      const st = stats.get(`${r.gradeId}|${r.subjectId}`);
      return {
        id: r.id,
        curriculumId: r.id,
        academicYearId,
        gradeId: r.gradeId,
        grade: r.grade,
        streamId: r.streamId,
        stream: r.stream,
        sectionId: r.sectionId,
        sectionName: r.sectionId ? sectionName.get(r.sectionId) ?? null : null,
        subjectId: r.subjectId,
        subject: r.subject,
        semester: r.semester,
        weeklyPeriods: r.weeklyPeriods,
        passingMark: r.passingMark !== null ? Number(r.passingMark) : null,
        maxMarks: Number(r.maxMarks),
        isActive: r.isActive,
        displayOrder: r.displayOrder,
        enrolledStudents: st?.enrolled ?? 0,
        studentsWithMarks: st?.withMarks ?? 0,
        studentsWithPublishedResults: st?.published ?? 0,
        academicStatus: this.statusOf(st),
      };
    });

    // The grade's subjects not registered yet in this scope (drag source / registration list).
    let available: Array<{ id: string; code: string; name: string; department: { id: string; code: string; name: string } | null }> = [];
    if (gradeId) {
      const registered = new Set(
        rows.filter((r) => r.isActive && (sectionId ? true : !r.sectionId) && (!streamId || !r.streamId || r.streamId === streamId)).map((r) => r.subjectId),
      );
      const subjects = await this.prisma.subject.findMany({
        where: { isActive: true, gradeLinks: { some: { gradeId } }, ...subjectFilter },
        select: { id: true, code: true, name: true, department: { select: { id: true, code: true, name: true } } },
        orderBy: { name: 'asc' },
        take: 300,
      });
      available = subjects.filter((s) => !registered.has(s.id));
    }

    return {
      academicYear: year,
      filters: { academicYearId, gradeId, streamId, sectionId, departmentId, q },
      summary: {
        courses: courses.length,
        active: courses.filter((c) => c.isActive).length,
        published: courses.filter((c) => c.academicStatus === 'Published').length,
        withMarks: courses.filter((c) => c.academicStatus === 'MarksEntered').length,
      },
      courses,
      available,
    };
  }

  private statusOf(st: { enrolled: number; withMarks: number; published: number } | undefined): CourseAcademicStatus {
    if (!st) return 'NewlyRegistered';
    if (st.published > 0) return 'Published';
    if (st.withMarks > 0) return 'MarksEntered';
    if (st.enrolled > 0) return 'NoMarks';
    return 'NewlyRegistered';
  }

  /**
   * Per grade and subject of a year: students registered, students with any mark / submission line / graded
   * coursework, and students with a published result. One query per measure, grouped (no per-course queries).
   */
  private async courseStats(academicYearId: string, gradeIds: string[]) {
    const out = new Map<string, { enrolled: number; withMarks: number; published: number }>();
    if (gradeIds.length === 0) return out;
    const gradeList = Prisma.join(gradeIds.map((g) => Prisma.sql`${g}::uuid`));
    const [enrolled, marks, published] = await Promise.all([
      this.prisma.$queryRaw<Array<{ grade_id: string; subject_id: string; n: bigint }>>`
        SELECT cr.grade_id, cr.subject_id, COUNT(DISTINCT cr.student_id) AS n
          FROM course_registration cr
         WHERE cr.academic_year_id = ${academicYearId}::uuid AND cr.grade_id IN (${gradeList}) AND cr.status = 'Registered'
         GROUP BY cr.grade_id, cr.subject_id`,
      this.prisma.$queryRaw<Array<{ grade_id: string; subject_id: string; n: bigint }>>`
        SELECT x.grade_id, x.subject_id, COUNT(DISTINCT x.enrollment_id) AS n FROM (
          SELECT se.grade_id, ac.subject_id, se.id AS enrollment_id
            FROM student_mark sm
            JOIN assessment_component ac ON ac.id = sm.assessment_component_id
            JOIN student_enrollment se ON se.id = sm.student_enrollment_id
           WHERE se.academic_year_id = ${academicYearId}::uuid AND se.grade_id IN (${gradeList})
          UNION ALL
          SELECT se.grade_id, ms.subject_id, se.id
            FROM mark_submission_line ml
            JOIN mark_submission ms ON ms.id = ml.mark_submission_id
            JOIN student_enrollment se ON se.id = ml.student_enrollment_id
           WHERE se.academic_year_id = ${academicYearId}::uuid AND se.grade_id IN (${gradeList})
        ) x GROUP BY x.grade_id, x.subject_id`,
      this.prisma.$queryRaw<Array<{ grade_id: string; subject_id: string; n: bigint }>>`
        SELECT se.grade_id, pr.subject_id, COUNT(DISTINCT se.id) AS n
          FROM published_result pr
          JOIN student_enrollment se ON se.id = pr.student_enrollment_id
         WHERE se.academic_year_id = ${academicYearId}::uuid AND se.grade_id IN (${gradeList})
         GROUP BY se.grade_id, pr.subject_id`,
    ]);
    const slot = (g: string, s: string) => {
      const k = `${g}|${s}`;
      if (!out.has(k)) out.set(k, { enrolled: 0, withMarks: 0, published: 0 });
      return out.get(k)!;
    };
    for (const r of enrolled) slot(r.grade_id, r.subject_id).enrolled = Number(r.n);
    for (const r of marks) slot(r.grade_id, r.subject_id).withMarks = Number(r.n);
    for (const r of published) slot(r.grade_id, r.subject_id).published = Number(r.n);
    return out;
  }

  /**
   * Subjects must exist and belong to the grade (subject_grade); subjects being ADDED must also be active.
   * Courses already registered in the scope are kept as they are, even when their subject has since been
   * archived (they stay for history). Unlinked legacy subjects are linked to the grade.
   */
  private async assertSubjectsOfGrade(subjectIds: string[], grade: { id: string; name: string }, alreadyRegistered: Set<string> = new Set()) {
    const subjects = await this.prisma.subject.findMany({
      where: { id: { in: subjectIds } },
      select: { id: true, name: true, code: true, isActive: true, gradeLinks: { select: { gradeId: true } } },
    });
    if (subjects.length !== subjectIds.length) throw Errors.notFound('One of the selected subjects does not exist.');
    const inactive = subjects.filter((s) => !s.isActive && !alreadyRegistered.has(s.id));
    if (inactive.length) {
      throw Errors.validation(`${inactive.map((s) => s.name).join(', ')} is archived. Restore the subject before registering it.`, undefined, 'SUBJECT_INACTIVE');
    }
    const wrong = subjects.filter((s) => !alreadyRegistered.has(s.id) && s.gradeLinks.length > 0 && !s.gradeLinks.some((l) => l.gradeId === grade.id));
    if (wrong.length) {
      throw Errors.validation(
        `${wrong.map((s) => `${s.name} (${s.code})`).join(', ')} ${wrong.length === 1 ? 'is not a' : 'are not'} ${grade.name} subject${wrong.length === 1 ? '' : 's'}.`,
        undefined,
        'SUBJECT_NOT_IN_GRADE',
      );
    }
    const unlinked = subjects.filter((s) => s.gradeLinks.length === 0);
    if (unlinked.length) {
      await this.prisma.subjectGrade.createMany({ data: unlinked.map((s) => ({ subjectId: s.id, gradeId: grade.id })), skipDuplicates: true });
    }
    return new Map(subjects.map((s) => [s.id, s]));
  }

  /**
   * Course registration for a grade: the selected subjects become the grade's (or one section's) courses for the
   * year. Students enrolled in that grade (and stream / section) are registered automatically, and students who
   * enroll later receive them at registration. Additive: existing courses and every academic record stay.
   */
  async registerGradeCourses(
    dto: CourseScope & { subjectIds: string[]; semester?: string; weeklyPeriods?: number; maxMarks?: number; passingMark?: number },
    actorUserId: string,
    actorCode: string = ActorCode.ACT_04,
  ) {
    const subjectIds = Array.from(new Set((Array.isArray(dto.subjectIds) ? dto.subjectIds : []).map((s) => String(s || '').trim()).filter(Boolean)));
    if (subjectIds.length === 0) throw Errors.validation('Select at least one subject to register.');
    if (subjectIds.length > 40) throw Errors.validation('At most 40 subjects can be registered at once.');
    const arrangement = await this.loadArrangement(dto);
    const keep = arrangement.rows.filter((r) => r.isActive).map((r) => r.subjectId);
    return this.saveCourseArrangement(
      { ...dto, subjectIds: [...keep, ...subjectIds.filter((id) => !keep.includes(id))], removeMissing: false },
      actorUserId,
      actorCode,
    );
  }

  private async loadArrangement(raw: Partial<CourseScope>) {
    const scope = await this.resolveScope(raw, { requireOpenYear: true });
    const rows = await this.prisma.curriculum.findMany({
      where: {
        academicYearId: scope.year.id,
        gradeId: scope.grade.id,
        streamId: scope.streamId,
        sectionId: scope.sectionId,
      },
      select: { id: true, subjectId: true, isActive: true, displayOrder: true, semester: true, maxMarks: true },
      orderBy: [{ displayOrder: 'asc' }],
    });
    return { scope, rows };
  }

  /**
   * Saves the Registrar's course arrangement of one scope (year + grade [+ stream] [+ section]) exactly as
   * arranged: `subjectIds` in display order. New subjects are registered (or re-activated), kept ones are
   * re-ordered, and — when `removeMissing` — courses left out are removed from the arrangement:
   *  - never used (no student registered, no mark, no teacher): the curriculum row is deleted;
   *  - otherwise it is deactivated: unassessed registrations are dropped, while registrations with marks,
   *    submissions or published results are kept untouched with their records.
   * Published results, marks and historical courses are never modified or deleted.
   */
  async saveCourseArrangement(
    dto: CourseScope & {
      subjectIds: string[];
      removeMissing?: boolean;
      semester?: string;
      weeklyPeriods?: number;
      maxMarks?: number;
      passingMark?: number;
    },
    actorUserId: string,
    actorCode: string = ActorCode.ACT_04,
  ) {
    const ordered = Array.from(new Set((Array.isArray(dto.subjectIds) ? dto.subjectIds : []).map((s) => String(s || '').trim()).filter(Boolean)));
    for (const id of ordered) if (!UUID.test(id)) throw Errors.validation('A selected subject id is not valid.');
    if (ordered.length > 60) throw Errors.validation('A grade can have at most 60 courses.');
    const { scope, rows } = await this.loadArrangement(dto);
    const registeredNow = new Set(rows.filter((r) => r.isActive).map((r) => r.subjectId));
    const subjects = ordered.length ? await this.assertSubjectsOfGrade(ordered, scope.grade, registeredNow) : new Map();

    const semester = normalizeCurriculumSemester(dto.semester);
    if (!['Semester 1', 'Semester 2', 'Both'].includes(semester)) throw Errors.validation("Semester must be 'Semester 1', 'Semester 2', or 'Both'.");
    const weeklyPeriods = dto.weeklyPeriods === undefined ? 3 : Number(dto.weeklyPeriods);
    if (!Number.isInteger(weeklyPeriods) || weeklyPeriods < 1 || weeklyPeriods > 10) throw Errors.validation('Weekly periods must be between 1 and 10.');
    const maxMarks = dto.maxMarks === undefined ? 100 : Number(dto.maxMarks);
    if (!Number.isFinite(maxMarks) || maxMarks <= 0 || maxMarks > 1000) throw Errors.validation('Maximum marks must be between 1 and 1000.');
    const passingMark = dto.passingMark === undefined ? 50 : Number(dto.passingMark);
    if (!Number.isFinite(passingMark) || passingMark < 0 || passingMark > maxMarks) throw Errors.validation('The pass mark must be between 0 and the maximum marks.');

    // Subjects present in a mixed semester split (e.g. Semester 1 only) keep their rows; we key by subject.
    const bySubject = new Map<string, typeof rows>();
    for (const r of rows) bySubject.set(r.subjectId, [...(bySubject.get(r.subjectId) ?? []), r]);

    const added: string[] = [];
    const reactivated: string[] = [];
    const reordered: string[] = [];
    const removedUnused: string[] = [];
    const deactivated: string[] = [];
    const protectedCourses: Array<{ subject: string; status: CourseAcademicStatus; studentsWithRecords: number }> = [];
    const syncTargets: Array<{ subjectId: string; semester: string; maxMarks: number; isActive: boolean }> = [];

    const [stats, scopeSections, gradeWide] = await Promise.all([
      this.courseStats(scope.year.id, [scope.grade.id]),
      scope.sectionId
        ? Promise.resolve([{ id: scope.sectionId }])
        : this.prisma.section.findMany({ where: { academicYearId: scope.year.id, gradeId: scope.grade.id }, select: { id: true } }),
      // A section's own courses never repeat a course the whole grade already takes.
      scope.sectionId && ordered.length
        ? this.prisma.curriculum.findMany({
            where: {
              academicYearId: scope.year.id,
              gradeId: scope.grade.id,
              sectionId: null,
              isActive: true,
              subjectId: { in: ordered },
              ...(scope.streamId ? { OR: [{ streamId: scope.streamId }, { streamId: null }] } : {}),
            },
            select: { subject: { select: { name: true } } },
          })
        : Promise.resolve([] as Array<{ subject: { name: string } }>),
    ]);
    const scopeSectionIds = scopeSections.map((x) => x.id);
    if (gradeWide.length) {
      throw Errors.conflict(
        `${gradeWide.map((g) => g.subject.name).join(', ')} ${gradeWide.length === 1 ? 'is' : 'are'} already a course of all of ${scope.grade.name}.`,
        'COURSE_ALREADY_GRADE_WIDE',
      );
    }

    await this.prisma.$transaction(
      async (tx) => {
        // One batched write per kind (create / reorder+reactivate / delete / deactivate): a grade has a few
        // dozen courses at most, and no query runs per course.
        const toCreate: Prisma.CurriculumCreateManyInput[] = [];
        const toUpdate: Array<{ id: string; displayOrder: number }> = [];
        for (const [index, subjectId] of ordered.entries()) {
          const displayOrder = index + 1;
          const existing = bySubject.get(subjectId) ?? [];
          if (existing.length === 0) {
            toCreate.push({
              academicYearId: scope.year.id,
              gradeId: scope.grade.id,
              streamId: scope.streamId,
              sectionId: scope.sectionId,
              subjectId,
              semester,
              weeklyPeriods,
              passingMark,
              maxMarks,
              isActive: true,
              displayOrder,
            });
            added.push(subjectId);
            syncTargets.push({ subjectId, semester, maxMarks, isActive: true });
            continue;
          }
          for (const row of existing) {
            if (row.displayOrder !== displayOrder || !row.isActive) toUpdate.push({ id: row.id, displayOrder });
            if (!row.isActive) {
              reactivated.push(subjectId);
              syncTargets.push({ subjectId, semester: row.semester, maxMarks: Number(row.maxMarks), isActive: true });
            } else if (row.displayOrder !== displayOrder) {
              reordered.push(subjectId);
            }
          }
        }
        if (toCreate.length) await tx.curriculum.createMany({ data: toCreate });
        if (toUpdate.length) {
          await tx.$executeRaw`
            UPDATE curriculum AS c
               SET display_order = v.display_order, is_active = TRUE
              FROM (VALUES ${Prisma.join(toUpdate.map((u) => Prisma.sql`(${u.id}::uuid, ${u.displayOrder}::int)`))}) AS v(id, display_order)
             WHERE c.id = v.id`;
        }

        if (dto.removeMissing) {
          const keep = new Set(ordered);
          const leaving = rows.filter((r) => r.isActive && !keep.has(r.subjectId));
          if (leaving.length) {
            const leavingSubjects = Array.from(new Set(leaving.map((r) => r.subjectId)));
            const [registrationCounts, teacherCounts] = await Promise.all([
              tx.studentCourseRegistration.groupBy({
                by: ['subjectId'],
                where: {
                  academicYearId: scope.year.id,
                  gradeId: scope.grade.id,
                  subjectId: { in: leavingSubjects },
                  ...(scope.sectionId ? { sectionId: scope.sectionId } : {}),
                },
                _count: { _all: true },
              }),
              tx.teacherAssignment.groupBy({
                by: ['subjectId'],
                where: { academicYearId: scope.year.id, subjectId: { in: leavingSubjects }, isActive: true, sectionId: { in: scopeSectionIds } },
                _count: { _all: true },
              }),
            ]);
            const registrations = new Map(registrationCounts.map((c) => [c.subjectId, c._count._all]));
            const teachers = new Map(teacherCounts.map((c) => [c.subjectId, c._count._all]));
            const deleteIds: string[] = [];
            const deactivateIds: string[] = [];
            for (const row of leaving) {
              const st = stats.get(`${scope.grade.id}|${row.subjectId}`);
              const status = this.statusOf(st);
              if (!registrations.get(row.subjectId) && !teachers.get(row.subjectId) && status === 'NewlyRegistered') {
                deleteIds.push(row.id);
                removedUnused.push(row.subjectId);
              } else {
                deactivateIds.push(row.id);
                deactivated.push(row.subjectId);
                syncTargets.push({ subjectId: row.subjectId, semester: row.semester, maxMarks: Number(row.maxMarks), isActive: false });
                if (status === 'Published' || status === 'MarksEntered') {
                  protectedCourses.push({
                    subject: row.subjectId,
                    status,
                    studentsWithRecords: status === 'Published' ? st!.published : st!.withMarks,
                  });
                }
              }
            }
            if (deleteIds.length) await tx.curriculum.deleteMany({ where: { id: { in: deleteIds } } });
            if (deactivateIds.length) await tx.curriculum.updateMany({ where: { id: { in: deactivateIds } }, data: { isActive: false } });
          }
        }

        await this.audit.log(
          {
            entityType: 'Curriculum',
            entityId: scope.year.id,
            action: 'COURSE_ARRANGEMENT_SAVED',
            actorCode,
            actorUserId,
            beforeState: { courses: rows.filter((r) => r.isActive).map((r) => r.subjectId) },
            afterState: {
              academicYear: scope.year.name,
              grade: scope.grade.name,
              streamId: scope.streamId,
              sectionId: scope.sectionId,
              order: ordered,
              added,
              reactivated,
              removedUnused,
              deactivated,
            },
          },
          tx,
        );
      },
      { timeout: 30000 },
    );

    // Student course registrations follow the arrangement (assessed and published registrations are protected
    // inside syncCourseRegistrationsForScope).
    let studentsRegistered = 0;
    let registrationsDropped = 0;
    for (const t of syncTargets) {
      const res = await syncCourseRegistrationsForScope(this.prisma, {
        academicYearId: scope.year.id,
        gradeId: scope.grade.id,
        streamId: scope.streamId,
        sectionId: scope.sectionId,
        subjectId: t.subjectId,
        semester: t.semester,
        maxMarks: t.maxMarks,
        isActive: t.isActive,
        actorUserId,
      });
      studentsRegistered += res.addedOrReactivated;
      registrationsDropped += res.droppedUnassessed;
    }

    bumpSyncEpoch('academics');
    bumpSyncEpoch('registrar');
    bumpSyncEpoch('students');
    for (const domain of ['academics', 'registrar', 'students'] as const) {
      this.realtime?.publish({ domain, action: 'CURRICULUM_MAPPED', actorCode });
    }

    const name = (id: string) => subjects.get(id)?.name ?? id;
    const nameOfRow = async (ids: string[]) => {
      if (ids.length === 0) return [] as string[];
      const found = await this.prisma.subject.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
      const m = new Map(found.map((s) => [s.id, s.name]));
      return ids.map((id) => m.get(id) ?? id);
    };
    const [deactivatedNames, removedNames, protectedNames] = await Promise.all([
      nameOfRow(deactivated),
      nameOfRow(removedUnused),
      nameOfRow(protectedCourses.map((p) => p.subject)),
    ]);
    return {
      academicYearId: scope.year.id,
      gradeId: scope.grade.id,
      streamId: scope.streamId,
      sectionId: scope.sectionId,
      added: added.map(name),
      reactivated: reactivated.map(name),
      reordered: reordered.length,
      removedUnused: removedNames,
      deactivated: deactivatedNames,
      protected: protectedCourses.map((p, i) => ({ ...p, subject: protectedNames[i] })),
      studentRegistrationsCreated: studentsRegistered,
      unassessedRegistrationsDropped: registrationsDropped,
    };
  }
}
