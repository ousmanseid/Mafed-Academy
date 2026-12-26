import { describe, expect, it, vi } from 'vitest';
import {
  expandCurriculumSemester,
  planCurriculumCourses,
  previousAcademicYearLabel,
  registerEnrollmentCourses,
} from '../../src/academics/course-enrollment.js';

function reader(rows: any[], subjects: any[] = []) {
  return {
    curriculum: { findMany: vi.fn().mockResolvedValue(rows) },
    subject: { findMany: vi.fn().mockResolvedValue(subjects) },
  };
}

describe('curriculum course enrollment planning', () => {
  it('expands curriculum semester values', () => {
    expect(expandCurriculumSemester('Both')).toEqual(['Semester 1', 'Semester 2']);
    expect(expandCurriculumSemester(null)).toEqual(['Semester 1', 'Semester 2']);
    expect(expandCurriculumSemester('Semester 1')).toEqual(['Semester 1']);
    expect(expandCurriculumSemester('Semester 2')).toEqual(['Semester 2']);
  });

  it('plans one registration per subject and semester, de-duplicating overlapping rows', async () => {
    const db = reader([
      { subjectId: 'math', semester: 'Both', maxMarks: 100 },
      { subjectId: 'math', semester: 'Semester 1', maxMarks: 100 },
      { subjectId: 'ict', semester: 'Semester 2', maxMarks: 50 },
    ]);
    const plan = await planCurriculumCourses(db, {
      academicYearId: 'ay',
      gradeId: 'g9',
      requiresStream: false,
      sectionId: 'sec-a',
    });
    expect(plan.map((p) => `${p.subjectId}:${p.semester}`).sort()).toEqual([
      'ict:Semester 2',
      'math:Semester 1',
      'math:Semester 2',
    ]);
  });

  it('filters by year, grade, active subjects, section-specific rows and stream (with common subjects)', async () => {
    const db = reader([{ subjectId: 'bio', semester: 'Both', maxMarks: 100 }]);
    await planCurriculumCourses(db, {
      academicYearId: 'ay',
      gradeId: 'g11',
      requiresStream: true,
      streamId: 'natural',
      sectionId: 'sec-b',
    });
    const where = db.curriculum.findMany.mock.calls[0]![0].where;
    expect(where.academicYearId).toBe('ay');
    expect(where.gradeId).toBe('g11');
    expect(where.subject).toEqual({ isActive: true });
    expect(where.OR).toEqual([{ streamId: 'natural' }, { streamId: null }]);
    expect(where.AND).toEqual([{ OR: [{ sectionId: null }, { sectionId: 'sec-b' }] }]);
  });

  it('throws when the grade has no curriculum courses (registration must not silently succeed)', async () => {
    await expect(
      planCurriculumCourses(reader([]), { academicYearId: 'ay', gradeId: 'g9', gradeName: 'Grade 9', requiresStream: false }),
    ).rejects.toThrow(/No courses are configured in the curriculum for Grade 9/);
  });

  it('restricts to requested subjects that belong to the curriculum', async () => {
    const db = reader([
      { subjectId: 'math', semester: 'Both', maxMarks: 100 },
      { subjectId: 'art', semester: 'Both', maxMarks: 100 },
    ]);
    const plan = await planCurriculumCourses(db, {
      academicYearId: 'ay',
      gradeId: 'g9',
      requiresStream: false,
      requestedSubjectIds: ['math'],
    });
    expect(new Set(plan.map((p) => p.subjectId))).toEqual(new Set(['math']));
    await expect(
      planCurriculumCourses(db, {
        academicYearId: 'ay',
        gradeId: 'g9',
        requiresStream: false,
        requestedSubjectIds: ['physics'],
      }),
    ).rejects.toThrow(/not part of the/);
  });

  it('derives the preceding academic year label', () => {
    expect(previousAcademicYearLabel('2026-2027')).toBe('2025-2026');
    expect(previousAcademicYearLabel('2026/2027')).toBe('2025-2026');
    expect(previousAcademicYearLabel('weird')).toBe('Prior to weird');
  });
});

describe('registerEnrollmentCourses', () => {
  const courses = [
    { subjectId: 'math', semester: 'Semester 1' as const, maxMarks: 100 },
    { subjectId: 'math', semester: 'Semester 2' as const, maxMarks: 100 },
  ];

  function writer(persisted: number) {
    return {
      studentCourseRegistration: {
        createMany: vi.fn().mockResolvedValue({ count: persisted }),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        count: vi.fn().mockResolvedValue(persisted),
      },
    };
  }

  it('inserts idempotently (skipDuplicates) and verifies every planned course persisted', async () => {
    const tx = writer(2);
    const count = await registerEnrollmentCourses(tx, {
      studentId: 's',
      studentEnrollmentId: 'e',
      academicYearId: 'ay',
      gradeId: 'g9',
      sectionId: 'sec',
      registeredByUserId: 'u',
      courses,
    });
    expect(count).toBe(2);
    expect(tx.studentCourseRegistration.createMany.mock.calls[0]![0].skipDuplicates).toBe(true);
  });

  it('throws (so the caller transaction rolls back) when persistence is incomplete', async () => {
    await expect(
      registerEnrollmentCourses(writer(1), {
        studentId: 's',
        studentEnrollmentId: 'e',
        academicYearId: 'ay',
        gradeId: 'g9',
        courses,
      }),
    ).rejects.toThrow(/Course enrollment could not be completed/);
  });

  it('rejects an empty course plan', async () => {
    await expect(
      registerEnrollmentCourses(writer(0), {
        studentId: 's',
        studentEnrollmentId: 'e',
        academicYearId: 'ay',
        gradeId: 'g9',
        courses: [],
      }),
    ).rejects.toThrow(/At least one course/);
  });
});

describe('semesterForTerm', () => {
  it('maps default and custom semester terms', async () => {
    const { semesterForTerm } = await import('../../src/academics/course-enrollment.js');
    expect(semesterForTerm({ name: 'Semester 1', sequenceNo: 1 })).toBe('Semester 1');
    expect(semesterForTerm({ name: 'Semester 2', sequenceNo: 2 })).toBe('Semester 2');
    expect(semesterForTerm({ name: 'Second Semester', sequenceNo: 5 })).toBe('Semester 2');
    expect(semesterForTerm({ name: 'Term A', sequenceNo: 1 })).toBe('Semester 1');
    expect(semesterForTerm({ name: 'Summer', sequenceNo: 3 })).toBeNull();
    expect(semesterForTerm(null)).toBeNull();
  });
});

describe('syncCourseRegistrationsForScope: a semester is dropped only when nothing offers it any more', () => {
  const entry = (semester: string, extra: Record<string, unknown> = {}) => ({ subjectId: 'math', semester, streamId: null, sectionId: null, ...extra });

  /** Two students registered in Mathematics for both semesters; returns what is still registered after the sync. */
  async function syncWith(curriculum: any[], change: { semester: string; isActive: boolean }, scope: Record<string, unknown> = {}) {
    const { syncCourseRegistrationsForScope } = await import('../../src/academics/course-enrollment.js');
    const enrollments = [
      { id: 'e1', studentId: 's1', sectionId: 'A', streamId: 'natural' },
      { id: 'e2', studentId: 's2', sectionId: 'B', streamId: 'social' },
    ];
    const regs = enrollments.flatMap((e) => ['Semester 1', 'Semester 2'].map((semester) => ({ enrollment: e.id, semester, status: 'Registered' })));
    const db = {
      curriculum: { findMany: vi.fn().mockResolvedValue(curriculum) },
      studentEnrollment: {
        findMany: vi.fn(async ({ where }: any) => enrollments.filter((e) => !where.sectionId || e.sectionId === where.sectionId)),
      },
      studentCourseRegistration: {
        createMany: vi.fn().mockResolvedValue({ count: 0 }),
        updateMany: vi.fn(async ({ where, data }: any) => {
          if (!data.status) return { count: 0 };
          const hit = regs.filter((r) => where.studentEnrollmentId.in.includes(r.enrollment) && where.semester.in.includes(r.semester) && r.status === where.status);
          for (const r of hit) r.status = data.status;
          return { count: hit.length };
        }),
      },
    };
    await syncCourseRegistrationsForScope(db, { academicYearId: 'y', gradeId: 'g', subjectId: 'math', ...scope, ...change });
    return regs.filter((r) => r.status === 'Registered').map((r) => `${r.enrollment} ${r.semester}`);
  }
  const ALL = ['e1 Semester 1', 'e1 Semester 2', 'e2 Semester 1', 'e2 Semester 2'];

  it('keeps Semester 1 when the separate Semester 2 entry is saved, and the other way round', async () => {
    const both = [entry('Semester 1'), entry('Semester 2')];
    expect(await syncWith(both, { semester: 'Semester 2', isActive: true })).toEqual(ALL);
    expect(await syncWith(both, { semester: 'Semester 1', isActive: true })).toEqual(ALL);
  });

  it('still drops a semester that is really removed', async () => {
    const onlyFirst = ['e1 Semester 1', 'e2 Semester 1'];
    expect(await syncWith([entry('Semester 1')], { semester: 'Semester 1', isActive: true })).toEqual(onlyFirst);
    expect(await syncWith([entry('Semester 1')], { semester: 'Semester 2', isActive: false })).toEqual(onlyFirst);
    expect(await syncWith([], { semester: 'Both', isActive: false })).toEqual([]);
  });

  it('keeps a course the whole grade takes when a section\'s own entry is removed', async () => {
    expect(await syncWith([entry('Both')], { semester: 'Both', isActive: false }, { sectionId: 'A' })).toEqual(ALL);
  });

  it('keeps it only for the students another entry covers', async () => {
    expect(await syncWith([entry('Both', { streamId: 'natural' })], { semester: 'Both', isActive: false })).toEqual(['e1 Semester 1', 'e1 Semester 2']);
  });
});
