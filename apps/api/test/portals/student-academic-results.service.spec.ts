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
  it('joins registrations to current approved results only and derives yearly averages and ranks', async () => {
    const enrollment = { id: 'e1', academicYearId: 'y1', gradeId: 'g9', sectionId: 's1', status: 'Active', pathway: 'New' };
    const regs = [
      { id: 'r1', studentEnrollmentId: 'e1', subjectId: 'math', semester: 'Semester 1', sectionId: 's1', maxMarks: 100, status: 'Registered', subject: { id: 'math', code: 'MATH', name: 'Mathematics' } },
      { id: 'r2', studentEnrollmentId: 'e1', subjectId: 'math', semester: 'Semester 2', sectionId: 's1', maxMarks: 100, status: 'Registered', subject: { id: 'math', code: 'MATH', name: 'Mathematics' } },
    ];
    const peerRegs = [...regs, ...regs.map((r) => ({ ...r, id: `p-${r.id}`, studentEnrollmentId: 'e2' }))];
    const pr = (enr: string, exam: string, score: number, at = '2027-01-01') => ({
      studentEnrollmentId: enr, subjectId: 'math', finalScore: score, publishedAt: new Date(at), resultPublicationId: `pub-${exam}`,
    });
    const prisma: any = {
      student: { findUnique: vi.fn().mockResolvedValue({ id: 'stu', studentCode: 'X', enrollments: [enrollment] }) },
      studentEnrollment: {
        findMany: vi.fn(async () => [{ id: 'e1' }, { id: 'e2' }]),
      },
      academicYear: { findMany: vi.fn().mockResolvedValue([{ id: 'y1', code: '2026-2027', name: '2026/2027' }]) },
      grade: { findMany: vi.fn().mockResolvedValue([{ id: 'g9', name: 'Grade 9', gradeNumber: 9 }]) },
      section: { findMany: vi.fn().mockResolvedValue([{ id: 's1', name: '9A' }]) },
      systemConfig: { findMany: vi.fn().mockResolvedValue([]) },
      studentCourseRegistration: {
        findMany: vi.fn(async ({ where }: any) => (where.enrollment ? peerRegs : regs)),
      },
      publishedResult: {
        findMany: vi.fn(async ({ where }: any) => {
          // Only current publications are requested.
          expect(where.resultPublication).toEqual({ isCurrent: true });
          return [pr('e1', 'x1', 70, '2027-01-01'), pr('e1', 'x1', 80, '2027-01-05'), pr('e1', 'x2', 90), pr('e2', 'x1', 95), pr('e2', 'x2', 95)];
        }),
      },
      resultPublication: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'pub-x1', examinationId: 'x1', examination: { termId: 't1' } },
          { id: 'pub-x2', examinationId: 'x2', examination: { termId: 't2' } },
        ]),
      },
      term: { findMany: vi.fn().mockResolvedValue([{ id: 't1', name: 'Semester 1', sequenceNo: 1 }, { id: 't2', name: 'Semester 2', sequenceNo: 2 }]) },
      teacherAssignment: { findMany: vi.fn().mockResolvedValue([]) },
      curriculum: { findMany: vi.fn().mockResolvedValue([{ subjectId: 'math', passingMark: 50, sectionId: null }]) },
    };
    const service = new StudentAcademicResultsService(prisma);
    const out = await service.getRegisteredCourses('stu');
    const math = out.courses[0]!;
    // The re-published (corrected) 80 supersedes the earlier 70 for the same exam.
    expect([math.semester1, math.semester2, math.yearlyAverage, math.status]).toEqual([80, 90, 85, 'Passed']);
    // No subject ranks: only one overall rank per semester (and the yearly one), within the grade.
    expect(math).not.toHaveProperty('subjectRank');
    expect(math).not.toHaveProperty('semester1Rank');
    expect(out.summary!.yearly).toEqual({ value: 85, rank: 2, cohortSize: 2 });
  });
});
