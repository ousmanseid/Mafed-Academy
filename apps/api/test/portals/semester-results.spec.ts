import { describe, it, expect, vi } from 'vitest';
import { StudentAcademicResultsService } from '../../src/portals/student-academic-results.service.js';

/**
 * Semester results: Test + Assignment + Final (/60) = Total per course, one overall semester rank within
 * the grade and academic year, from current (Registrar-published) results only. Students with an
 * incomplete semester are not ranked; equal averages share a rank.
 */
const YEAR = 'year-1';
const GRADE = 'grade-9';
const T1 = 'term-1';
const T2 = 'term-2';
const PUB_S1 = 'pub-s1';
const PUB_S2 = 'pub-s2';
const MATH = 'sub-math';
const ENG = 'sub-eng';

const snapshot = (test: number, assignment: number, final: number) => ({
  c1: { name: 'Test', rawScore: test, maxScore: 20, weight: 20, weightedScore: test },
  c2: { name: 'Assignment', rawScore: assignment, maxScore: 20, weight: 20, weightedScore: assignment },
  c3: { name: 'Final Examination', rawScore: final, maxScore: 60, weight: 60, weightedScore: final },
});

function row(enrollmentId: string, subjectId: string, t: number, a: number, f: number, pub = PUB_S1) {
  return {
    studentEnrollmentId: enrollmentId,
    subjectId,
    finalScore: t + a + f,
    componentSnapshotJson: snapshot(t, a, f),
    resultPublicationId: pub,
    publishedAt: new Date('2026-12-01T00:00:00Z'),
  };
}

function build(results: ReturnType<typeof row>[], registrations: Array<{ studentEnrollmentId: string; subjectId: string }>) {
  const enrollments = ['e-a', 'e-b', 'e-c', 'e-d'];
  const prisma: any = {
    student: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'stu-a',
        enrollments: [{ id: 'e-a', status: 'Active', academicYearId: YEAR, gradeId: GRADE, sectionId: 'sec-1' }],
      }),
    },
    academicYear: { findMany: vi.fn().mockResolvedValue([{ id: YEAR, code: '2026/27', name: '2026/2027', startDate: new Date() }]) },
    grade: { findMany: vi.fn().mockResolvedValue([{ id: GRADE, name: 'Grade 9' }]) },
    section: { findUnique: vi.fn().mockResolvedValue({ name: 'A' }) },
    term: {
      findMany: vi.fn().mockResolvedValue([
        { id: T1, name: 'Semester 1', sequenceNo: 1 },
        { id: T2, name: 'Semester 2', sequenceNo: 2 },
      ]),
    },
    resultPublication: {
      findMany: vi.fn().mockResolvedValue([
        { id: PUB_S1, examinationId: 'ex-1', examination: { termId: T1 } },
        { id: PUB_S2, examinationId: 'ex-2', examination: { termId: T2 } },
      ]),
    },
    studentEnrollment: { findMany: vi.fn().mockResolvedValue(enrollments.map((id) => ({ id }))) },
    publishedResult: {
      findMany: vi.fn(async ({ where, distinct }: any) => {
        // The student's own rows are read through the publication (current, same grade and year); the cohort's by id.
        const pubs: string[] = where.resultPublicationId?.in ?? (where.resultPublication?.isCurrent ? [PUB_S1, PUB_S2] : []);
        const ids: string[] = where.studentEnrollmentId?.in ?? [where.studentEnrollmentId];
        const rows = results.filter((r) => pubs.includes(r.resultPublicationId) && ids.includes(r.studentEnrollmentId));
        return distinct ? rows.map((r) => ({ resultPublicationId: r.resultPublicationId })) : rows;
      }),
    },
    studentCourseRegistration: {
      findMany: vi.fn(async ({ where }: any) => {
        const ids: string[] = where.studentEnrollmentId?.in ?? [where.studentEnrollmentId];
        if (where.semester && where.semester !== 'Semester 1') return [];
        return registrations.filter((r) => ids.includes(r.studentEnrollmentId)).map((r) => ({ ...r, semester: 'Semester 1' }));
      }),
    },
    subject: {
      findMany: vi.fn().mockResolvedValue([
        { id: MATH, code: 'MATH9', name: 'Mathematics' },
        { id: ENG, code: 'ENG9', name: 'English' },
      ]),
    },
  };
  return { service: new StudentAcademicResultsService(prisma), prisma };
}

const regs = (ids: string[]) => ids.flatMap((e) => [MATH, ENG].map((s) => ({ studentEnrollmentId: e, subjectId: s })));

describe('StudentAcademicResultsService.getSemesterResults', () => {
  it('lists Test, Assignment, Final (/60) and Total per course, with no letter grade or course rank', async () => {
    const { service } = build(
      [row('e-a', MATH, 18, 18, 52), row('e-a', ENG, 17, 17, 50), row('e-b', MATH, 10, 10, 40), row('e-b', ENG, 10, 10, 40)],
      regs(['e-a', 'e-b']),
    );
    const out = await service.getSemesterResults('stu-a', { semester: '1' });

    const math = out.courses.find((c) => c.subjectId === MATH)!;
    expect(math).toMatchObject({ test: 18, assignment: 18, finalExam: 52, finalExamMax: 60, total: 88, maxTotal: 100, published: true, componentsMatchTotal: true });
    expect(out.courses.map((c) => c.no)).toEqual([1, 2]);
    expect(out.courses[0]!.subjectName).toBe('English'); // ordered by name
    for (const c of out.courses) {
      expect(c).not.toHaveProperty('rank');
      expect(c).not.toHaveProperty('letterGrade');
    }
  });

  it('computes the summary and one overall rank within the grade, year and semester', async () => {
    const { service } = build(
      [
        row('e-a', MATH, 18, 18, 52), row('e-a', ENG, 17, 17, 50), // 88, 84 → 86
        row('e-b', MATH, 19, 19, 55), row('e-b', ENG, 18, 18, 54), // 93, 90 → 91.5
        row('e-c', MATH, 10, 10, 40), row('e-c', ENG, 10, 10, 40), // 60
      ],
      regs(['e-a', 'e-b', 'e-c']),
    );
    const out = await service.getSemesterResults('stu-a', { semester: '1' });

    expect(out.summary).toMatchObject({
      academicYear: '2026/2027',
      semester: 'Semester 1',
      totalSubjects: 2,
      totalMarksObtained: 172,
      maximumPossibleMarks: 200,
      semesterAverage: 86,
      overallRank: 2,
      rankedStudents: 3,
      rankingScope: 'Grade',
      publicationStatus: 'Published',
    });
    expect(out.selection).toMatchObject({ gradeName: 'Grade 9', sectionName: 'A' });
  });

  it('gives equal averages the same rank (1, 1, 3)', async () => {
    const { service } = build(
      [
        row('e-a', MATH, 20, 20, 50), row('e-a', ENG, 10, 10, 50), // 90, 70 → 80
        row('e-b', MATH, 10, 10, 50), row('e-b', ENG, 20, 20, 50), // 70, 90 → 80
        row('e-c', MATH, 10, 10, 40), row('e-c', ENG, 10, 10, 40), // 60
      ],
      regs(['e-a', 'e-b', 'e-c']),
    );
    const out = await service.getSemesterResults('stu-a', { semester: '1' });
    expect(out.summary?.overallRank).toBe(1);
    expect(out.summary?.rankedStudents).toBe(3);
  });

  it('does not rank a student whose semester is incomplete, and keeps other semesters out', async () => {
    const { service } = build(
      [
        row('e-a', MATH, 18, 18, 52), // English not yet published
        row('e-b', MATH, 10, 10, 40), row('e-b', ENG, 10, 10, 40),
        row('e-a', ENG, 20, 20, 60, PUB_S2), // a Semester 2 result must not fill the Semester 1 gap
      ],
      regs(['e-a', 'e-b']),
    );
    const out = await service.getSemesterResults('stu-a', { semester: '1' });

    expect(out.summary).toMatchObject({ semesterAverage: null, isComplete: false, overallRank: null, rankedStudents: 1, publishedSubjects: 1, publicationStatus: 'PartlyPublished' });
    const eng = out.courses.find((c) => c.subjectId === ENG)!;
    expect(eng).toMatchObject({ published: false, total: null, test: null, finalExam: null });
  });

  it('rejects an invalid semester', async () => {
    const { service } = build([], []);
    await expect(service.getSemesterResults('stu-a', { semester: '3' })).rejects.toThrow();
  });

  it('reads only current publications for the enrollment grade and year', async () => {
    const { service, prisma } = build([row('e-a', MATH, 18, 18, 52)], []);
    await service.getSemesterResults('stu-a', { semester: '1' });
    expect(prisma.resultPublication.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { isCurrent: true, gradeId: GRADE, examination: { academicYearId: YEAR } } }),
    );
  });

  it('includes Registrar TransferHistorical Semester 1 marks with PreviousSchool status, preserves original scale, and suppresses covered unassessed MAFED slots', async () => {
    const { service, prisma } = build([], regs(['e-a', 'e-b']));
    prisma.studentAcademicRecord = {
      findMany: vi.fn().mockResolvedValue([
        {
          academicYearId: YEAR,
          academicYear: '2026-2027',
          gradeId: GRADE,
          grade: 'Grade 9',
          semester: 'Semester 1',
          schoolName: 'Bole Academy',
          sourceType: 'TransferHistorical',
          subjectsJson: [
            { subjectId: MATH, subjectName: 'Mathematics', score: 45, maxMarks: 50 },
            { subjectId: ENG, subjectName: 'English', score: 80, maxMarks: 100 },
          ],
        },
      ]),
    };

    const out = await service.getSemesterResults('stu-a', { semester: '1' });
    expect(out.selection?.semesters[0]).toMatchObject({
      semester: 'Semester 1',
      hasPublishedResults: true,
      hasPreviousSchool: true,
    });
    expect(out.summary).toMatchObject({
      publicationStatus: 'PreviousSchool',
      schoolName: 'Bole Academy',
      overallRank: null,
      totalMarksObtained: 125,
      maximumPossibleMarks: 150,
      semesterAverage: 83.33,
      isComplete: true,
    });
    const math = out.courses.find((c) => c.subjectId === MATH)!;
    expect(math).toMatchObject({
      previousSchool: true,
      schoolName: 'Bole Academy',
      total: 45,
      maxTotal: 50,
      published: true,
    });
  });
});
