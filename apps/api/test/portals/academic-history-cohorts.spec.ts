import { describe, expect, it, vi } from 'vitest';
import { AcademicRecordsService } from '../../src/portals/academic-records.service.js';

/**
 * Student/guardian academic history: one cohort-size count per distinct (year, grade, semester),
 * issued concurrently instead of sequentially, with unchanged cohort sizes in the payload.
 */
describe('AcademicRecordsService.getStudentAcademicHistory cohort sizes', () => {
  const record = (id: string, academicYear: string, grade: string, semester: string) => ({
    id,
    studentId: 'stu-1',
    academicYear,
    grade,
    semester,
    sectionName: 'A',
    schoolName: 'MAFED Academy',
    sourceType: 'MAFED',
    subjectsJson: [],
    totalMarks: 500,
    maxTotalMarks: 600,
    averageMarks: 83.3,
    semesterRank: '2 / 40',
    promotionStatus: 'Promoted',
    createdAt: new Date('2026-01-01'),
  });

  it('counts each distinct cohort once, concurrently, and reports the sizes', async () => {
    const cohortSizes: Record<string, number> = {
      '2025/26|Grade 9|Semester 1': 40,
      '2025/26|Grade 9|Semester 2': 38,
      '2026/27|Grade 10|Semester 1': 41,
    };
    const pending: Array<() => void> = [];
    const prisma: any = {
      student: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'stu-1',
          person: { userAccount: { id: 'u-1', username: 's' } },
          enrollments: [],
        }),
      },
      studentAcademicRecord: {
        findMany: vi.fn().mockResolvedValue([
          record('r1', '2026/27', 'Grade 10', 'Semester 1'),
          record('r2', '2025/26', 'Grade 9', 'Semester 1'),
          record('r3', '2025/26', 'Grade 9', 'Semester 2'),
        ]),
        count: vi.fn(
          ({ where }: any) =>
            new Promise((resolve) =>
              pending.push(() => resolve(cohortSizes[`${where.academicYear}|${where.grade}|${where.semester}`])),
            ),
        ),
      },
      academicYear: { findMany: vi.fn().mockResolvedValue([]) },
      grade: { findMany: vi.fn().mockResolvedValue([]) },
      section: { findMany: vi.fn().mockResolvedValue([]) },
      stream: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const service = new AcademicRecordsService(prisma, {} as any, {} as any);

    const result = service.getStudentAcademicHistory('stu-1');
    for (let i = 0; i < 10 && pending.length < 3; i++) await new Promise((r) => setTimeout(r, 0));
    // All three distinct cohorts were counted before any count completed.
    expect(pending).toHaveLength(3);
    pending.forEach((resolve) => resolve());

    const history: any = await result;
    expect(prisma.studentAcademicRecord.count).toHaveBeenCalledTimes(3);
    const sizes = history.groupedYears.flatMap((y: any) =>
      [y.semester1, y.semester2].filter(Boolean).map((s: any) => [y.academicYear, s.termName, s.cohortSize]),
    );
    expect(sizes).toEqual(
      expect.arrayContaining([
        ['2026/27', 'Semester 1', 41],
        ['2025/26', 'Semester 1', 40],
        ['2025/26', 'Semester 2', 38],
      ]),
    );
  });
});
