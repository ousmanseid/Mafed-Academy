import { Prisma } from '@prisma/client';
import { Errors } from '@mafed/shared';

/**
 * Shared curriculum-driven course enrollment used by every Registrar registration path
 * (new applicant, direct registration, additional/returning year, returning case, reactivation).
 *
 * Rules:
 * - Courses come from the curriculum configured for the target academic year + grade (+ stream / section).
 * - Curriculum `semester` is honoured: 'Semester 1' | 'Semester 2' | 'Both'.
 * - Only active subjects are registered.
 * - Registration must never "succeed" with zero courses: callers run this inside their
 *   registration transaction so a failure rolls the whole registration back.
 * - Duplicates are prevented by the DB unique key (student_enrollment_id, subject_id, semester);
 *   inserts use skipDuplicates so concurrent/replayed requests are idempotent.
 */

export const ACADEMIC_SEMESTERS = ['Semester 1', 'Semester 2'] as const;
export type AcademicSemester = (typeof ACADEMIC_SEMESTERS)[number];

export interface PlannedCourse {
  subjectId: string;
  semester: AcademicSemester;
  maxMarks: Prisma.Decimal | number;
}

type CurriculumReader = {
  curriculum: { findMany: (args: any) => Promise<any[]> };
  subject: { findMany: (args: any) => Promise<any[]> };
};

type CourseWriter = {
  $executeRaw?: (query: any) => Promise<number>;
  studentCourseRegistration: {
    createMany: (args: any) => Promise<{ count: number }>;
    updateMany: (args: any) => Promise<{ count: number }>;
    count: (args: any) => Promise<number>;
  };
};

export function expandCurriculumSemester(raw: string | null | undefined): AcademicSemester[] {
  const value = String(raw || 'Both').trim().toLowerCase();
  if (value === 'both' || value === 'all' || value === 'annual' || value === '') {
    return [...ACADEMIC_SEMESTERS];
  }
  if (value.includes('2') || value.includes('ii')) return ['Semester 2'];
  if (value.includes('1') || value.includes('i')) return ['Semester 1'];
  return [...ACADEMIC_SEMESTERS];
}

/**
 * Resolves the course plan (subject × semester) for a student's academic-year enrollment.
 * Throws a validation error when nothing can be registered, so registration never silently
 * completes without courses.
 */
export async function planCurriculumCourses(
  db: CurriculumReader,
  params: {
    academicYearId: string;
    academicYearName?: string;
    gradeId: string;
    gradeName?: string;
    requiresStream: boolean;
    streamId?: string | null;
    sectionId?: string | null;
    requestedSubjectIds?: string[] | null;
    semesters?: AcademicSemester[] | null;
  },
): Promise<PlannedCourse[]> {
  // Grades 11 and 12 study the subjects of their stream: without one the courses cannot be chosen.
  if (params.requiresStream && !params.streamId) {
    throw Errors.validation(
      `${params.gradeName || 'This grade'} requires a stream (Natural Science or Social Science) before courses can be registered.`,
      undefined,
      'STREAM_REQUIRED',
    );
  }
  const streamFilter = params.requiresStream
    ? params.streamId
      ? { OR: [{ streamId: params.streamId }, { streamId: null }] }
      : { streamId: null }
    : { streamId: null };

  const rows = await db.curriculum.findMany({
    where: {
      academicYearId: params.academicYearId,
      gradeId: params.gradeId,
      ...streamFilter,
      AND: [{ OR: [{ sectionId: null }, ...(params.sectionId ? [{ sectionId: params.sectionId }] : [])] }],
      // Only the subjects the Registrar keeps active for this grade and year (grade course catalog).
      isActive: true,
      subject: { isActive: true },
    },
    select: { subjectId: true, semester: true, maxMarks: true },
  });

  const allowedSemesters =
    params.semesters && params.semesters.length > 0 ? new Set<AcademicSemester>(params.semesters) : null;
  const plan = new Map<string, PlannedCourse>();
  for (const row of rows) {
    for (const semester of expandCurriculumSemester(row.semester)) {
      if (allowedSemesters && !allowedSemesters.has(semester)) continue;
      const key = `${row.subjectId}:${semester}`;
      if (!plan.has(key)) {
        plan.set(key, { subjectId: row.subjectId, semester, maxMarks: row.maxMarks ?? 100 });
      }
    }
  }

  const requested = Array.from(
    new Set((params.requestedSubjectIds || []).map((id) => String(id || '').trim()).filter(Boolean)),
  );

  if (requested.length > 0 && plan.size > 0) {
    // Only subjects of the grade (and stream) catalog can be chosen; never a free subject.
    const curriculumSubjects = new Set(Array.from(plan.values()).map((p) => p.subjectId));
    const outside = requested.filter((id) => !curriculumSubjects.has(id));
    if (outside.length > 0) {
      throw Errors.validation(
        `Selected course(s) are not part of the ${params.gradeName || 'grade'} curriculum for this academic year: ${outside.join(', ')}.`,
        undefined,
        'COURSE_NOT_IN_CURRICULUM',
      );
    }
    const keep = new Set(requested);
    for (const [key, course] of plan) {
      if (!keep.has(course.subjectId)) plan.delete(key);
    }
  }

  if (plan.size === 0) {
    throw Errors.validation(
      `No courses are configured in the curriculum for ${params.gradeName || 'the selected grade'} in ${params.academicYearName ? `academic year ${params.academicYearName}` : 'the selected academic year'}. ` +
        'Configure the grade curriculum before completing registration.',
      undefined,
      'CURRICULUM_NOT_CONFIGURED',
    );
  }

  return Array.from(plan.values());
}

/**
 * Persists the planned course registrations for one enrollment. Idempotent: existing rows
 * (same enrollment + subject + semester) are kept, Dropped rows from the same plan are re-activated.
 * Verifies the final state so the caller's transaction fails if anything is missing.
 */
export async function registerEnrollmentCourses(
  tx: CourseWriter,
  params: {
    studentId: string;
    studentEnrollmentId: string;
    academicYearId: string;
    gradeId: string;
    sectionId?: string | null;
    registeredByUserId?: string | null;
    courses: PlannedCourse[];
  },
): Promise<number> {
  if (params.courses.length === 0) {
    throw Errors.validation('At least one course is required to complete academic enrollment.');
  }

  const created = await tx.studentCourseRegistration.createMany({
    data: params.courses.map((c) => ({
      studentId: params.studentId,
      studentEnrollmentId: params.studentEnrollmentId,
      academicYearId: params.academicYearId,
      gradeId: params.gradeId,
      sectionId: params.sectionId || null,
      subjectId: c.subjectId,
      semester: c.semester,
      maxMarks: c.maxMarks,
      status: 'Registered',
      registeredByUserId: params.registeredByUserId || null,
    })),
    skipDuplicates: true,
  });
  // Keep pre-existing rows of this enrollment aligned with the (possibly changed) section placement
  // and re-activate planned courses that had been dropped (none when every course was inserted just now).
  if (created?.count !== params.courses.length) {
    // Two requests for the same student change these rows one after the other; together they could block each other.
    await tx.$executeRaw?.(Prisma.sql`SELECT 1 FROM student_enrollment WHERE id = ${params.studentEnrollmentId}::uuid FOR NO KEY UPDATE`);
    await tx.studentCourseRegistration.updateMany({
      where: {
        studentEnrollmentId: params.studentEnrollmentId,
        OR: params.courses.map((c) => ({ subjectId: c.subjectId, semester: c.semester })),
      },
      data: {
        status: 'Registered',
        sectionId: params.sectionId || null,
        gradeId: params.gradeId,
      },
    });
  }

  const persisted = await tx.studentCourseRegistration.count({
    where: {
      studentEnrollmentId: params.studentEnrollmentId,
      status: 'Registered',
      OR: params.courses.map((c) => ({ subjectId: c.subjectId, semester: c.semester })),
    },
  });

  if (persisted !== params.courses.length) {
    throw Errors.conflict(
      `Course enrollment could not be completed (${persisted}/${params.courses.length} courses persisted).`,
      'COURSE_ENROLLMENT_INCOMPLETE',
    );
  }

  return persisted;
}

/**
 * Derives the label of the academic year preceding `code` (e.g. 2026-2027 → 2025-2026).
 * Used to file applicants' previous-school marks as history instead of the current MAFED year.
 */
export function previousAcademicYearLabel(code: string | null | undefined): string {
  const match = String(code || '').match(/(\d{4})\D+(\d{4})/);
  if (match) {
    return `${Number(match[1]) - 1}-${Number(match[2]) - 1}`;
  }
  return `Prior to ${code || 'enrollment'}`;
}

/**
 * Maps an examination term to the course semester it assesses. Academic years are created with
 * 'Semester 1' (sequence 1) and 'Semester 2' (sequence 2); custom term names are matched by name
 * first, then by sequence. Returns null when a term cannot be mapped (semester not enforced).
 */
export function semesterForTerm(
  term: { name?: string | null; sequenceNo?: number | null } | null | undefined,
): AcademicSemester | null {
  if (!term) return null;
  const name = String(term.name || '').toLowerCase();
  if (/semester\s*2|sem\s*2|second\s+semester|semester\s*ii\b/.test(name)) return 'Semester 2';
  if (/semester\s*1|sem\s*1|first\s+semester|semester\s*i\b/.test(name)) return 'Semester 1';
  if (term.sequenceNo === 1) return 'Semester 1';
  if (term.sequenceNo === 2) return 'Semester 2';
  return null;
}

/**
 * Synchronizes active/repeating StudentCourseRegistration rows when a Curriculum course
 * is created, activated, updated, or deactivated in a non-closed academic year.
 * Strictly protects historical records: enrollments with marks, submissions, or published
 * results for the subject NEVER have their registrations deleted or overwritten.
 */
export async function syncCourseRegistrationsForScope(
  db: any,
  params: {
    academicYearId: string;
    gradeId: string;
    streamId?: string | null;
    sectionId?: string | null;
    subjectId: string;
    semester?: string | null;
    maxMarks?: number;
    isActive: boolean;
    actorUserId?: string | null;
  },
): Promise<{ addedOrReactivated: number; updated: number; droppedUnassessed: number }> {
  return syncCourseRegistrationsForCourses(db, params, [params]);
}

/** The same for several courses of one scope: one enrollment scan and one insert for all of them. */
export async function syncCourseRegistrationsForCourses(
  db: any,
  scope: {
    academicYearId: string;
    gradeId: string;
    streamId?: string | null;
    sectionId?: string | null;
    actorUserId?: string | null;
  },
  courses: Array<{ subjectId: string; semester?: string | null; maxMarks?: number; isActive: boolean }>,
): Promise<{ addedOrReactivated: number; updated: number; droppedUnassessed: number }> {
  const totals = { addedOrReactivated: 0, updated: 0, droppedUnassessed: 0 };
  if (
    courses.length === 0 ||
    typeof db?.studentEnrollment?.findMany !== 'function' ||
    typeof db?.studentCourseRegistration?.createMany !== 'function'
  ) {
    return totals;
  }

  // A semester is dropped only when no other active entry still offers it: a subject can have one entry per
  // semester, or an entry of the whole grade next to one of a stream or section.
  const mayDrop = courses.some((c) => !c.isActive || expandCurriculumSemester(c.semester).length < ACADEMIC_SEMESTERS.length);
  const [enrollments, offered]: [
    Array<{ id: string; studentId: string; sectionId: string | null; streamId?: string | null }>,
    Array<{ subjectId: string; semester: string; streamId: string | null; sectionId: string | null }>,
  ] = await Promise.all([
    db.studentEnrollment.findMany({
      where: {
        academicYearId: scope.academicYearId,
        gradeId: scope.gradeId,
        status: { in: ['Active', 'Repeating'] },
        ...(scope.streamId ? { streamId: scope.streamId } : {}),
        ...(scope.sectionId ? { sectionId: scope.sectionId } : {}),
      },
      select: { id: true, studentId: true, sectionId: true, streamId: true },
      take: 2500,
    }),
    mayDrop && typeof db.curriculum?.findMany === 'function'
      ? db.curriculum.findMany({
          where: {
            academicYearId: scope.academicYearId,
            gradeId: scope.gradeId,
            subjectId: { in: [...new Set(courses.map((c) => c.subjectId))] },
            isActive: true,
            subject: { isActive: true },
          },
          select: { subjectId: true, semester: true, streamId: true, sectionId: true },
          take: 5000,
        })
      : [],
  ]);

  if (enrollments.length === 0) return totals;

  const enrollmentIds = enrollments.map((e) => e.id);
  /** The enrollments that lose these semesters of the subject, grouped by what exactly they lose. */
  const losing = (subjectId: string, semesters: AcademicSemester[]) => {
    const entries = (offered ?? []).filter((o) => o.subjectId === subjectId);
    const groups = new Map<string, { semesters: AcademicSemester[]; ids: string[] }>();
    for (const enr of enrollments) {
      const kept = new Set(
        entries
          .filter((o) => (!o.streamId || o.streamId === enr.streamId) && (!o.sectionId || o.sectionId === enr.sectionId))
          .flatMap((o) => expandCurriculumSemester(o.semester)),
      );
      const lost = semesters.filter((sem) => !kept.has(sem));
      if (lost.length === 0) continue;
      const group = groups.get(lost.join('|')) ?? { semesters: lost, ids: [] };
      group.ids.push(enr.id);
      groups.set(lost.join('|'), group);
    }
    return [...groups.values()];
  };
  // A subject given twice (one row per semester) is applied in the order given, after the batch.
  const batch = courses.filter((c, i) => courses.findIndex((o) => o.subjectId === c.subjectId) === i);
  const repeated = courses.filter((c) => !batch.includes(c));
  const items = batch.map((c) => ({
    subjectId: c.subjectId,
    isActive: c.isActive,
    semesters: expandCurriculumSemester(c.semester),
    maxMarks: Number(c.maxMarks ?? 100),
  }));

  const rows = items
    .filter((c) => c.isActive)
    .flatMap((c) =>
      enrollments.flatMap((enr) =>
        c.semesters.map((semester) => ({
          studentId: enr.studentId,
          studentEnrollmentId: enr.id,
          academicYearId: scope.academicYearId,
          gradeId: scope.gradeId,
          sectionId: enr.sectionId ?? scope.sectionId ?? null,
          subjectId: c.subjectId,
          semester,
          maxMarks: c.maxMarks,
          status: 'Registered',
          registeredByUserId: scope.actorUserId ?? null,
        })),
      ),
    );
  if (rows.length > 0) {
    const created = await db.studentCourseRegistration.createMany({ data: rows, skipDuplicates: true });
    totals.addedOrReactivated = Number(created?.count ?? 0);
  }
  // Every registration was inserted just now: there is no earlier row to reactivate or align.
  const hasEarlierRows = totals.addedOrReactivated !== rows.length;

  const canUpdate = typeof db.studentCourseRegistration.updateMany === 'function';
  const dropUnassessed = async (subjectId: string, semesters: AcademicSemester[]) => {
    if (!canUpdate) return;
    // At most three groups: Semester 1, Semester 2, or both.
    const drop = (group: { semesters: AcademicSemester[]; ids: string[] }) =>
      db.studentCourseRegistration.updateMany({
        where: {
          studentEnrollmentId: { in: group.ids },
          subjectId,
          semester: { in: group.semesters },
          status: 'Registered',
          enrollment: {
            studentMarks: { none: { assessmentComponent: { subjectId } } },
            publishedResults: { none: { subjectId } },
            markSubmissionLines: { none: { markSubmission: { subjectId } } },
            assignmentSubmissions: { none: { assignment: { teacherAssignment: { subjectId } } } },
          },
        },
        data: { status: 'Dropped' },
      });
    const results = await Promise.all(losing(subjectId, semesters).map(drop));
    totals.droppedUnassessed += results.reduce((sum, res) => sum + Number(res?.count ?? 0), 0);
  };

  const syncCourse = async (c: (typeof items)[number]) => {
    // Deactivated curriculum item: preserve all assessed/submitted/published rows; only drop unassessed open registrations.
    if (!c.isActive) return dropUnassessed(c.subjectId, c.semesters);
    if (hasEarlierRows && canUpdate) {
      // Reactivate previously dropped rows for the active semesters (never a row whose result is published), and
      // align the maximum marks only where no mark, submission or published result exists yet: registrations that
      // already carry academic records keep the scale they were assessed on.
      const updatedRes = await db.studentCourseRegistration.updateMany({
        where: {
          studentEnrollmentId: { in: enrollmentIds },
          subjectId: c.subjectId,
          semester: { in: c.semesters },
          status: 'Dropped',
          enrollment: {
            publishedResults: { none: { subjectId: c.subjectId } },
          },
        },
        data: { status: 'Registered' },
      });
      totals.updated += Number(updatedRes?.count ?? 0);
      await db.studentCourseRegistration.updateMany({
        where: {
          studentEnrollmentId: { in: enrollmentIds },
          subjectId: c.subjectId,
          semester: { in: c.semesters },
          NOT: { maxMarks: c.maxMarks },
          enrollment: {
            studentMarks: { none: { assessmentComponent: { subjectId: c.subjectId } } },
            publishedResults: { none: { subjectId: c.subjectId } },
            markSubmissionLines: { none: { markSubmission: { subjectId: c.subjectId } } },
          },
        },
        data: { maxMarks: c.maxMarks },
      });
    }

    // When narrowed to a single semester (e.g. 'Both' -> 'Semester 1'), drop the removed semester if unassessed.
    const removedSemesters = ACADEMIC_SEMESTERS.filter((s) => !c.semesters.includes(s));
    if (removedSemesters.length > 0) await dropUnassessed(c.subjectId, removedSemesters);
  };

  // Each course touches only its own registrations; a few at a time, so one save never takes the whole pool.
  const queue = [...items];
  const worker = async (): Promise<void> => {
    const next = queue.shift();
    if (!next) return;
    await syncCourse(next);
    return worker();
  };
  await Promise.all(Array.from({ length: Math.min(4, items.length) }, worker));
  if (repeated.length === 0) return totals;
  const first = repeated[0]!;
  const parts = [await syncCourseRegistrationsForCourses(db, scope, [first])];
  parts.push(await syncCourseRegistrationsForCourses(db, scope, repeated.slice(1)));
  return parts.reduce(
    (sum, r) => ({
      addedOrReactivated: sum.addedOrReactivated + r.addedOrReactivated,
      updated: sum.updated + r.updated,
      droppedUnassessed: sum.droppedUnassessed + r.droppedUnassessed,
    }),
    totals,
  );
}
/**
 * Batch course registration sync for multiple newly added curriculum entries in one academic year.
 * Executes a single enrollment scan + single createMany so applying the standard catalog causes zero N+1 overhead.
 */
export async function syncCourseRegistrationsForYearPlan(
  db: any,
  academicYearId: string,
  items: Array<{ gradeId: string; streamId: string | null; subjectId: string; semester: string; maxMarks: number }>,
  actorUserId?: string | null,
): Promise<number> {
  if (
    items.length === 0 ||
    typeof db?.studentEnrollment?.findMany !== 'function' ||
    typeof db?.studentCourseRegistration?.createMany !== 'function'
  ) {
    return 0;
  }

  const enrollments: Array<{ id: string; studentId: string; gradeId: string; streamId: string | null; sectionId: string | null }> =
    await db.studentEnrollment.findMany({
      where: {
        academicYearId,
        status: { in: ['Active', 'Repeating'] },
      },
      select: { id: true, studentId: true, gradeId: true, streamId: true, sectionId: true },
      take: 3000,
    });
  if (enrollments.length === 0) return 0;

  const data: any[] = [];
  for (const enr of enrollments) {
    for (const item of items) {
      if (item.gradeId !== enr.gradeId) continue;
      if (item.streamId && enr.streamId !== item.streamId) continue;
      for (const semester of expandCurriculumSemester(item.semester)) {
        data.push({
          studentId: enr.studentId,
          studentEnrollmentId: enr.id,
          academicYearId,
          gradeId: enr.gradeId,
          sectionId: enr.sectionId ?? null,
          subjectId: item.subjectId,
          semester,
          maxMarks: item.maxMarks,
          status: 'Registered',
          registeredByUserId: actorUserId ?? null,
        });
      }
    }
  }
  if (data.length === 0) return 0;
  const res = await db.studentCourseRegistration.createMany({ data, skipDuplicates: true });
  return Number(res?.count ?? 0);
}

/**
 * Ensures every active/repeating enrollment in an open academic year has registrations
 * for all active curriculum subjects matching their grade, stream, and section.
 * Additive and idempotent: never removes or alters existing courses, marks, or dropped rows.
 */
export async function syncAllActiveCurriculumForYear(
  db: any,
  academicYearId: string,
  actorUserId?: string | null,
): Promise<number> {
  if (
    typeof db?.curriculum?.findMany !== 'function' ||
    typeof db?.studentEnrollment?.findMany !== 'function' ||
    typeof db?.studentCourseRegistration?.createMany !== 'function'
  ) {
    return 0;
  }

  const activeItems: Array<{
    gradeId: string;
    streamId: string | null;
    sectionId: string | null;
    subjectId: string;
    semester: string;
    maxMarks: Prisma.Decimal | number;
  }> = await db.curriculum.findMany({
    where: {
      academicYearId,
      isActive: true,
      subject: { isActive: true },
    },
    select: {
      gradeId: true,
      streamId: true,
      sectionId: true,
      subjectId: true,
      semester: true,
      maxMarks: true,
    },
    take: 2000,
  });

  if (activeItems.length === 0) return 0;

  const generalItems = activeItems.filter((item) => !item.sectionId);
  let synced = await syncCourseRegistrationsForYearPlan(
    db,
    academicYearId,
    generalItems.map((i) => ({
      gradeId: i.gradeId,
      streamId: i.streamId,
      subjectId: i.subjectId,
      semester: i.semester,
      maxMarks: Number(i.maxMarks ?? 100),
    })),
    actorUserId,
  );

  const sectionItems = activeItems.filter((item) => Boolean(item.sectionId));
  if (sectionItems.length > 0) {
    const sectionEnrollments: Array<{ id: string; studentId: string; gradeId: string; streamId: string | null; sectionId: string | null }> =
      await db.studentEnrollment.findMany({
        where: {
          academicYearId,
          sectionId: { in: [...new Set(sectionItems.map((i) => i.sectionId!))] },
          status: { in: ['Active', 'Repeating'] },
        },
        select: { id: true, studentId: true, gradeId: true, streamId: true, sectionId: true },
        take: 3000,
      });
    const sectionData: any[] = [];
    for (const enr of sectionEnrollments) {
      for (const item of sectionItems) {
        if (item.sectionId !== enr.sectionId || item.gradeId !== enr.gradeId) continue;
        if (item.streamId && enr.streamId !== item.streamId) continue;
        for (const semester of expandCurriculumSemester(item.semester)) {
          sectionData.push({
            studentId: enr.studentId,
            studentEnrollmentId: enr.id,
            academicYearId,
            gradeId: enr.gradeId,
            sectionId: enr.sectionId,
            subjectId: item.subjectId,
            semester,
            maxMarks: Number(item.maxMarks ?? 100),
            status: 'Registered',
            registeredByUserId: actorUserId ?? null,
          });
        }
      }
    }
    if (sectionData.length > 0) {
      const res = await db.studentCourseRegistration.createMany({ data: sectionData, skipDuplicates: true });
      synced += Number(res?.count ?? 0);
    }
  }

  return synced;
}

/**
 * Registers any active grade/stream/section curriculum subjects that are missing
 * for a single enrollment (for example after assigning a previously enrolled student to a section).
 */
export async function syncMissingCurriculumForEnrollment(
  db: any,
  enrollment: {
    id: string;
    studentId: string;
    academicYearId: string;
    gradeId: string;
    streamId?: string | null;
    sectionId?: string | null;
  },
  actorUserId?: string | null,
): Promise<number> {
  if (
    typeof db?.curriculum?.findMany !== 'function' ||
    typeof db?.studentCourseRegistration?.createMany !== 'function'
  ) {
    return 0;
  }

  const streamFilter = enrollment.streamId
    ? { OR: [{ streamId: enrollment.streamId }, { streamId: null }] }
    : { streamId: null };

  const items: Array<{ subjectId: string; semester: string; maxMarks: Prisma.Decimal | number }> =
    await db.curriculum.findMany({
      where: {
        academicYearId: enrollment.academicYearId,
        gradeId: enrollment.gradeId,
        ...streamFilter,
        AND: [{ OR: [{ sectionId: null }, ...(enrollment.sectionId ? [{ sectionId: enrollment.sectionId }] : [])] }],
        isActive: true,
        subject: { isActive: true },
      },
      select: { subjectId: true, semester: true, maxMarks: true },
      take: 200,
    });

  if (items.length === 0) return 0;

  const data: any[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    for (const semester of expandCurriculumSemester(item.semester)) {
      const key = `${item.subjectId}:${semester}`;
      if (seen.has(key)) continue;
      seen.add(key);
      data.push({
        studentId: enrollment.studentId,
        studentEnrollmentId: enrollment.id,
        academicYearId: enrollment.academicYearId,
        gradeId: enrollment.gradeId,
        sectionId: enrollment.sectionId ?? null,
        subjectId: item.subjectId,
        semester,
        maxMarks: Number(item.maxMarks ?? 100),
        status: 'Registered',
        registeredByUserId: actorUserId ?? null,
      });
    }
  }

  if (data.length === 0) return 0;
  const res = await db.studentCourseRegistration.createMany({ data, skipDuplicates: true });
  return Number(res?.count ?? 0);
}
