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
  },
): Promise<PlannedCourse[]> {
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
      subject: { isActive: true },
    },
    select: { subjectId: true, semester: true, maxMarks: true },
  });

  const plan = new Map<string, PlannedCourse>();
  for (const row of rows) {
    for (const semester of expandCurriculumSemester(row.semester)) {
      const key = `${row.subjectId}:${semester}`;
      if (!plan.has(key)) {
        plan.set(key, { subjectId: row.subjectId, semester, maxMarks: row.maxMarks ?? 100 });
      }
    }
  }

  const requested = Array.from(
    new Set((params.requestedSubjectIds || []).map((id) => String(id || '').trim()).filter(Boolean)),
  );

  if (requested.length > 0) {
    if (plan.size > 0) {
      const curriculumSubjects = new Set(Array.from(plan.values()).map((p) => p.subjectId));
      const outside = requested.filter((id) => !curriculumSubjects.has(id));
      if (outside.length > 0) {
        throw Errors.validation(
          `Selected course(s) are not part of the ${params.gradeName || 'grade'} curriculum for this academic year: ${outside.join(', ')}.`,
        );
      }
      const keep = new Set(requested);
      for (const [key, course] of plan) {
        if (!keep.has(course.subjectId)) plan.delete(key);
      }
    } else {
      // No curriculum configured: accept explicitly selected, existing, active subjects for both semesters.
      const subjects = await db.subject.findMany({
        where: { id: { in: requested }, isActive: true },
        select: { id: true },
      });
      const found = new Set(subjects.map((s: { id: string }) => s.id));
      const missing = requested.filter((id) => !found.has(id));
      if (missing.length > 0) {
        throw Errors.validation(`Selected course(s) do not exist or are inactive: ${missing.join(', ')}.`);
      }
      for (const subjectId of requested) {
        for (const semester of ACADEMIC_SEMESTERS) {
          plan.set(`${subjectId}:${semester}`, { subjectId, semester, maxMarks: 100 });
        }
      }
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

  await tx.studentCourseRegistration.createMany({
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
  // and re-activate planned courses that had been dropped.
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
