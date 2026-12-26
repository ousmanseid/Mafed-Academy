import { describe, expect, it, vi } from 'vitest';
import { ActorCode, SmisDomainError } from '@mafed/shared';
import {
  StudentAcademicResultsService,
  competitionRanks,
} from '../../src/portals/student-academic-results.service.js';

const session = (actorCode: string, userId = 'user-1') => ({ actorCode, userId, personId: 'person-1' }) as any;

describe('competitionRanks', () => {
  it('gives equal values the same rank and skips the following places', () => {
    const ranks = competitionRanks(new Map([['a', 90], ['b', 75], ['c', 90], ['d', 60]]));
    expect([ranks.get('a'), ranks.get('c'), ranks.get('b'), ranks.get('d')]).toEqual([1, 1, 3, 4]);
  });
});

describe('StudentAcademicResultsService.resolveStudentForSession', () => {
  const prisma: any = {
    student: { findFirst: vi.fn() },
    parentStudentLink: { findMany: vi.fn() },
  };
  const service = new StudentAcademicResultsService(prisma);

  it('students always resolve to their own record and cannot request another', async () => {
    prisma.student.findFirst.mockResolvedValue({ id: 'stu-own', studentCode: 'MAFED/1' });
    await expect(service.resolveStudentForSession(session(ActorCode.ACT_11))).resolves.toBe('stu-own');
    await expect(service.resolveStudentForSession(session(ActorCode.ACT_11), 'MAFED/1')).resolves.toBe('stu-own');
    await expect(service.resolveStudentForSession(session(ActorCode.ACT_11), 'stu-other')).rejects.toBeInstanceOf(SmisDomainError);
  });

  it('parents need a verified, active link with academic access', async () => {
    prisma.parentStudentLink.findMany.mockResolvedValue([{ studentId: 'child-1', isPrimary: true, student: { studentCode: 'MAFED/7' } }]);
    await expect(service.resolveStudentForSession(session(ActorCode.ACT_12), 'child-1')).resolves.toBe('child-1');
    await expect(service.resolveStudentForSession(session(ActorCode.ACT_12), 'other-child')).rejects.toBeInstanceOf(SmisDomainError);
    const where = prisma.parentStudentLink.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ verificationStatus: 'Verified', isActive: true, academicAccess: true });
  });

  it('teachers cannot use the student results view', async () => {
    await expect(service.resolveStudentForSession(session(ActorCode.ACT_08), 'stu-1')).rejects.toBeInstanceOf(SmisDomainError);
  });

  it('registrar staff must name a student; non-UUID ids are looked up by student code only', async () => {
    await expect(service.resolveStudentForSession(session(ActorCode.ACT_04))).rejects.toBeInstanceOf(SmisDomainError);
    prisma.student.findFirst.mockResolvedValue({ id: 'stu-9' });
    await expect(service.resolveStudentForSession(session(ActorCode.ACT_04), 'MAFED/2026/0009')).resolves.toBe('stu-9');
    expect(prisma.student.findFirst.mock.calls.at(-1)[0].where).toEqual({ studentCode: 'MAFED/2026/0009' });
  });
});

describe('StudentAcademicResultsService.getRegisteredCourses', () => {
  const enrollment = { id: 'e1', academicYearId: 'y1', gradeId: 'g9', sectionId: 's1', status: 'Active', pathway: 'New' };
  const reg = (semester: string) => ({
    id: `r-${semester}`, studentEnrollmentId: 'e1', subjectId: 'math', semester, sectionId: 's1', maxMarks: 100, status: 'Registered',
    subject: { id: 'math', code: 'MATH', name: 'Mathematics' },
  });
  const prismaWith = (semesters: string[]): any => ({
    student: { findUnique: vi.fn().mockResolvedValue({ id: 'stu', studentCode: 'X', enrollments: [enrollment] }) },
    academicYear: { findMany: vi.fn().mockResolvedValue([{ id: 'y1', code: '2026-2027', name: '2026/2027' }]) },
    grade: { findMany: vi.fn().mockResolvedValue([{ id: 'g9', name: 'Grade 9', gradeNumber: 9 }]) },
    section: { findMany: vi.fn().mockResolvedValue([{ id: 's1', name: '9A' }]) },
    systemConfig: { findMany: vi.fn().mockResolvedValue([]) },
    studentCourseRegistration: { findMany: vi.fn().mockResolvedValue(semesters.map(reg)) },
    teacherAssignment: { findMany: vi.fn().mockResolvedValue([]) },
    curriculum: { findMany: vi.fn().mockResolvedValue([{ subjectId: 'math', passingMark: 50, sectionId: null }]) },
  });
  const summary = (average: number, rank: number | null, extra = {}) => ({ average, rawTotal: average, rawMaxTotal: 100, gradeRank: rank, rankedGradeCount: 2, ...extra });
  const yearResultsWith = (row: any): any => ({
    forEnrollment: vi.fn().mockResolvedValue({ table: { subjects: [{ subjectId: 'math', code: 'MATH', name: 'Mathematics' }] }, row }),
  });

  it('takes marks, averages and ranks from the one year-results calculation', async () => {
    const yearResults = yearResultsWith({
      subjects: [{ subjectId: 'math', s1: { value: 80, state: 'published', origin: 'mafed' }, s2: { value: 90, state: 'published', origin: 'mafed' }, average: 85 }],
      semester1: summary(80, 2),
      semester2: summary(90, 2),
      yearly: { total: 85, average: 85, gradeRank: 2, rankedGradeCount: 2, averageBasis: 'both' },
    });
    const out = await new StudentAcademicResultsService(prismaWith(['Semester 1', 'Semester 2']), yearResults).getRegisteredCourses('stu');
    expect(yearResults.forEnrollment).toHaveBeenCalledWith(expect.objectContaining({ id: 'e1' }));
    expect(out.courses).toHaveLength(1);
    const math = out.courses[0]!;
    expect([math.semester1, math.semester2, math.yearlyAverage, math.status]).toEqual([80, 90, 85, 'Passed']);
    // No subject ranks: only one overall rank per semester (and the yearly one), within the grade.
    expect(math).not.toHaveProperty('subjectRank');
    expect(math).not.toHaveProperty('semester1Rank');
    expect(out.summary!.yearly).toMatchObject({ value: 85, rank: 2, cohortSize: 2 });
  });

  it('shows a transferred student the previous school\'s Semester 1 and rank as reported, and averages both semesters', async () => {
    const source = { score: 75, maxMarks: 100, schoolName: 'Bole Prep', readOnly: true };
    const previousSchool = { schoolName: 'Bole Prep', total: 75, maxTotal: 100, average: 75, rank: '4' };
    const out = await new StudentAcademicResultsService(
      prismaWith(['Semester 2']),
      yearResultsWith({
        subjects: [{ subjectId: 'math', s1: { value: 75, state: 'previous_school', origin: 'previous_school', source }, s2: { value: 80, state: 'published', origin: 'mafed' }, average: 77.5 }],
        semester1: summary(75, null, { previousSchool }),
        semester2: summary(80, 1),
        yearly: { total: 77.5, average: 77.5, gradeRank: 1, rankedGradeCount: 2, averageBasis: 'with_previous_school' },
      }),
    ).getRegisteredCourses('stu');
    expect(out.courses[0]).toMatchObject({ semester1Previous: source, semester2: 80, yearlyAverage: 77.5 });
    expect(out.summary!.semester1.previousSchool).toEqual(previousSchool);
    expect(out.summary!.yearly).toMatchObject({ value: 77.5, averageBasis: 'with_previous_school' });
  });
});
