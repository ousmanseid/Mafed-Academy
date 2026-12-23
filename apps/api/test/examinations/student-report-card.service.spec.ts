import { describe, it, expect, vi, beforeEach } from 'vitest';
import { StudentReportCardService } from '../../src/examinations/student-report-card.service.js';
import { GradeScaleService } from '../../src/examinations/grade-scale.service.js';
import type { AttendanceAbsenceThresholdService } from '../../src/attendance/attendance-absence-threshold.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { SmisDomainError } from '@mafed/shared';
import { Prisma } from '@prisma/client';

describe('StudentReportCardService (MOD-08, UC-33, TC-036, FR-014)', () => {
  let service: StudentReportCardService;
  let mockPrisma: any;
  let mockThresholdService: any;
  let gradeScale: GradeScaleService;

  const enrId = 'enr-100';
  const examId = 'exam-200';
  let peerScores: Record<string, number[]>;
  const secId = 'sec-300';

  beforeEach(() => {
    peerScores = { [enrId]: [88, 82], 'enr-peer-2': [75, 80] };
    gradeScale = new GradeScaleService();

    mockThresholdService = {
      evaluateStudentAbsences: vi.fn().mockResolvedValue({
        totalSessions: 20,
        presentCount: 19,
        absentUnexcusedCount: 1,
        absentExcusedCount: 0,
        lateCount: 0,
      }),
    };

    mockPrisma = {
      studentEnrollment: {
        findUnique: vi.fn().mockResolvedValue({
          id: enrId,
          sectionId: secId,
          student: {
            id: 'stu-1',
            studentCode: 'MAFED/2026/0010',
            person: {
              firstName: 'Yohannes',
              fatherName: 'Haile',
              grandfatherName: 'Kassa',
              gender: 'Male',
            },
          },
          section: {
            id: secId,
            name: 'Section 9A',
            grade: { name: 'Grade 9' },
            academicYear: { name: '2026/2027 Academic Year' },
          },
        }),
        findMany: vi.fn().mockResolvedValue([
          { id: enrId },
          { id: 'enr-peer-2' },
        ]),
      },
      examination: {
        findUnique: vi.fn().mockResolvedValue({
          id: examId,
          name: 'Semester 1 Final Examination',
        }),
      },
      publishedResult: {
        findMany: vi.fn().mockImplementation((args) => {
          if (args.where.studentEnrollmentId === enrId) {
            return Promise.resolve([
              {
                id: 'res-1',
                subjectId: 'sub-1',
                finalScore: new Prisma.Decimal(88),
                subject: { name: 'Mathematics', code: 'MATH-09' },
              },
              {
                id: 'res-2',
                subjectId: 'sub-2',
                finalScore: new Prisma.Decimal(82),
                subject: { name: 'English', code: 'ENG-09' },
              },
            ]);
          }
          // Section ranking: one batched query for every classmate's current published results
          const ids: string[] = args.where.studentEnrollmentId?.in ?? [];
          return Promise.resolve(
            ids.flatMap((id) =>
              (peerScores[id] ?? []).map((score, i) => ({
                studentEnrollmentId: id,
                subjectId: `sub-${i + 1}`,
                finalScore: new Prisma.Decimal(score),
              })),
            ),
          );
        }),
      },
    };

    service = new StudentReportCardService(
      mockPrisma as unknown as PrismaService,
      gradeScale,
      mockThresholdService as unknown as AttendanceAbsenceThresholdService,
    );
  });

  it('should generate complete official numerical report card with average, rank, and attendance summary (TC-036)', async () => {
    const card = await service.generateReportCard(enrId, examId);

    expect(card.student.fullName).toBe('Yohannes Haile Kassa');
    expect(card.student.studentCode).toBe('MAFED/2026/0010');
    expect(card.academic.sectionName).toBe('Section 9A');
    expect(card.subjects).toHaveLength(2);
    expect(card.subjects[0].finalScore).toBe(88);
    expect(card.subjects[0].performanceLabel).toBe('Very Good');
    expect(card.subjects[1].finalScore).toBe(82);
    expect(card.subjects[1].performanceLabel).toBe('Very Good');
    expect(card.summary.totalSubjects).toBe(2);
    expect(card.summary.passedSubjects).toBe(2);
    expect(card.summary.totalScore).toBe(170);
    expect(card.summary.maxTotalScore).toBe(200);
    expect(card.summary.averagePercentage).toBe(85);
    expect(card.summary.averageScore).toBe(85); // (88 + 82) / 2
    expect(card.summary.sectionRank).toBe(1); // Higher than peer (avg 77.5)
    expect(card.summary.totalStudentsInSection).toBe(2);
    expect(card.summary.isPromotedEligible).toBe(true);
    expect(card.attendance.totalSessions).toBe(20);
    expect(card.attendance.presentCount).toBe(19);
  });

  it('leaves a student with an incomplete semester unranked, like every other dashboard', async () => {
    mockPrisma.examination.findUnique.mockResolvedValue({ id: examId, name: 'Semester 1 Final Examination', termId: 'term-1' });
    mockPrisma.term = { findUnique: vi.fn().mockResolvedValue({ id: 'term-1', name: 'Semester 1', sequenceNo: 1 }) };
    // Both students registered for three courses; the student has two published totals, the peer all three.
    mockPrisma.studentCourseRegistration = {
      findMany: vi.fn().mockResolvedValue(
        [enrId, 'enr-peer-2'].flatMap((id) => ['sub-1', 'sub-2', 'sub-3'].map((subjectId) => ({ studentEnrollmentId: id, subjectId }))),
      ),
    };
    peerScores['enr-peer-2'] = [60, 61, 62];
    const card = await service.generateReportCard(enrId, examId);
    expect(card.summary.sectionRank).toBeNull();
    expect(card.summary.totalStudentsInSection).toBe(1); // only the complete peer is ranked
    expect(mockPrisma.studentCourseRegistration.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ semester: 'Semester 1' }) }),
    );
  });

  it('ranks below a classmate with a higher average using a single batched peer query', async () => {
    peerScores['enr-peer-2'] = [95, 90];

    const card = await service.generateReportCard(enrId, examId);

    expect(card.summary.sectionRank).toBe(2);
    expect(card.summary.totalStudentsInSection).toBe(2);
    const peerQueries = mockPrisma.publishedResult.findMany.mock.calls.filter(
      ([args]: any[]) => typeof args.where.studentEnrollmentId === 'object',
    );
    expect(peerQueries).toHaveLength(1);
    expect(peerQueries[0][0].where.studentEnrollmentId.in).toEqual([enrId, 'enr-peer-2']);
  });

  it('should throw notFound if no published results exist for the student (P-8, TC-036)', async () => {
    mockPrisma.publishedResult.findMany.mockResolvedValue([]);

    await expect(service.generateReportCard(enrId, examId)).rejects.toThrow(SmisDomainError);
  });

  it('should throw notFound if enrollment does not exist', async () => {
    mockPrisma.studentEnrollment.findUnique.mockResolvedValue(null);

    await expect(service.generateReportCard('unknown', examId)).rejects.toThrow(SmisDomainError);
  });
});
