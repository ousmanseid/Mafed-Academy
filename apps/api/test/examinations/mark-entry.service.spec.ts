import { describe, it, expect, vi, beforeEach } from 'vitest';
import { openEntryWindowsFor } from '../helpers/open-entry-windows.js';

// The Registrar has opened every mark-entry period for these happy-path tests.
vi.mock('../../src/examinations/assessment-entry-windows.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/examinations/assessment-entry-windows.js')>()),
  loadEntryWindows: async (_db: unknown, ids: string[]) => openEntryWindowsFor(ids),
}));
import { MarkEntryService } from '../../src/examinations/mark-entry.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { TeacherSubjectAssignmentService } from '../../src/staff/teacher-subject-assignment.service.js';
import { AssessmentWeightingService } from '../../src/examinations/assessment-weighting.service.js';
import { SmisDomainError } from '@mafed/shared';
import { Prisma } from '@prisma/client';

describe('MarkEntryService (MOD-08, WF-07, IC-06, TC-032, TC-034)', () => {
  let service: MarkEntryService;
  let mockPrisma: any;
  let mockAudit: any;
  let mockOutbox: any;
  let mockTeacherAssignment: any;
  let mockAssessmentWeighting: any;

  const examId = 'exam-1';
  const sectionId = 'sec-1';
  const subjectId = 'sub-1';
  const compId = 'comp-1';
  const employeeId = 'emp-1';
  const userId = 'user-1';

  beforeEach(() => {
    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    };

    mockOutbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    };

    mockTeacherAssignment = {
      isTeacherAssigned: vi.fn().mockResolvedValue(true),
    };

    mockAssessmentWeighting = {
      validateSubjectWeighting: vi.fn().mockResolvedValue({ isValid: true, totalWeight: 100 }),
    };

    mockPrisma = {
      examination: {
        findUnique: vi.fn().mockResolvedValue({
          id: examId,
          academicYearId: 'ay-1',
          gradeId: 'grade-9',
          termId: 'term-1',
          status: 'Active',
        }),
      },
      section: {
        findUnique: vi.fn().mockResolvedValue({ id: sectionId, academicYearId: 'ay-1', gradeId: 'grade-9' }),
      },
      term: {
        findUnique: vi.fn().mockResolvedValue({ name: 'Semester 1', sequenceNo: 1, academicYearId: 'ay-1' }),
      },
      assessmentComponent: {
        findUnique: vi.fn().mockResolvedValue({
          id: compId,
          examinationId: examId,
          subjectId,
          name: 'Midterm',
          maxScore: new Prisma.Decimal(50),
          weightPercent: new Prisma.Decimal(40),
        }),
        findMany: vi.fn().mockResolvedValue([
          {
            id: compId,
            examinationId: examId,
            subjectId,
            name: 'Midterm',
            maxScore: new Prisma.Decimal(50),
            weightPercent: new Prisma.Decimal(100),
          },
        ]),
      },
      markSubmission: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
        update: vi.fn(),
      },
      studentMark: {
        upsert: vi.fn().mockResolvedValue({ id: 'mark-1' }),
        findUnique: vi.fn().mockResolvedValue({
          id: 'mark-1',
          rawScore: new Prisma.Decimal(45),
        }),
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'mark-1',
            studentEnrollmentId: 'enr-1',
            assessmentComponentId: compId,
            rawScore: new Prisma.Decimal(45),
          },
        ]),
        update: vi.fn().mockResolvedValue({ id: 'mark-1' }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      studentEnrollment: {
        // Only 'enr-1' is registered in this course (Semester 1) for the section/year.
        findMany: vi.fn(async ({ where }: any) => {
          const ids: string[] = where.id?.in ?? ['enr-1'];
          return ids.filter((id) => id === 'enr-1').map((id) => ({ id }));
        }),
      },
      markSubmissionLine: {
        create: vi.fn().mockResolvedValue({ id: 'line-1' }),
      },
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
    };

    service = new MarkEntryService(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditLogService,
      mockOutbox as unknown as OutboxService,
      mockTeacherAssignment as unknown as TeacherSubjectAssignmentService,
      mockAssessmentWeighting as unknown as AssessmentWeightingService,
    );
  });

  describe('saveDraftMarks (TC-032, TC-034)', () => {
    it('should save draft marks when scores are valid and teacher is assigned', async () => {
      const result = await service.saveDraftMarks(
        {
          examinationId: examId,
          sectionId,
          subjectId,
          assessmentComponentId: compId,
          employeeId,
          scores: [{ studentEnrollmentId: 'enr-1', rawScore: 45 }],
        },
        userId,
      );

      expect(result.count).toBe(1);
      expect(mockPrisma.studentMark.upsert).toHaveBeenCalled();
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('verifies course enrollment against the exam year, section and subject before saving', async () => {
      await service.saveDraftMarks(
        {
          examinationId: examId,
          sectionId,
          subjectId,
          assessmentComponentId: compId,
          employeeId,
          scores: [{ studentEnrollmentId: 'enr-1', rawScore: 45 }],
        },
        userId,
      );

      const where = mockPrisma.studentEnrollment.findMany.mock.calls[0][0].where;
      expect(where).toMatchObject({
        id: { in: ['enr-1'] },
        academicYearId: 'ay-1',
        sectionId,
        status: { in: ['Active', 'Repeating'] },
        courseRegistrations: { some: { subjectId, status: 'Registered', semester: 'Semester 1' } },
      });
    });

    it('maps a Semester 2 examination term to Semester 2 course registrations', async () => {
      mockPrisma.term.findUnique.mockResolvedValue({ name: 'Semester 2', sequenceNo: 2, academicYearId: 'ay-1' });
      await service.saveDraftMarks(
        {
          examinationId: examId,
          sectionId,
          subjectId,
          assessmentComponentId: compId,
          employeeId,
          scores: [{ studentEnrollmentId: 'enr-1', rawScore: 45 }],
        },
        userId,
      );
      const where = mockPrisma.studentEnrollment.findMany.mock.calls[0][0].where;
      expect(where.courseRegistrations.some.semester).toBe('Semester 2');
    });

    it('rejects a section from a different academic year than the examination', async () => {
      mockPrisma.section.findUnique.mockResolvedValue({ id: sectionId, academicYearId: 'ay-old', gradeId: 'grade-9' });
      await expect(
        service.saveDraftMarks(
          {
            examinationId: examId,
            sectionId,
            subjectId,
            assessmentComponentId: compId,
            employeeId,
            scores: [{ studentEnrollmentId: 'enr-1', rawScore: 45 }],
          },
          userId,
        ),
      ).rejects.toThrow(/academic year/);
      expect(mockPrisma.studentMark.upsert).not.toHaveBeenCalled();
    });

    it('rejects a section from a different grade than the examination', async () => {
      mockPrisma.section.findUnique.mockResolvedValue({ id: sectionId, academicYearId: 'ay-1', gradeId: 'grade-10' });
      await expect(
        service.saveDraftMarks(
          {
            examinationId: examId,
            sectionId,
            subjectId,
            assessmentComponentId: compId,
            employeeId,
            scores: [{ studentEnrollmentId: 'enr-1', rawScore: 45 }],
          },
          userId,
        ),
      ).rejects.toThrow(/grade/);
    });

    it('forbids marks for a student who is not enrolled in the teacher course (backend enforcement)', async () => {
      await expect(
        service.saveDraftMarks(
          {
            examinationId: examId,
            sectionId,
            subjectId,
            assessmentComponentId: compId,
            employeeId,
            scores: [
              { studentEnrollmentId: 'enr-1', rawScore: 40 },
              { studentEnrollmentId: 'enr-other-section', rawScore: 49 },
            ],
          },
          userId,
        ),
      ).rejects.toThrow(/not registered in this course/);
      expect(mockPrisma.studentMark.upsert).not.toHaveBeenCalled();
    });

    it('rejects duplicate student rows in one mark entry request', async () => {
      await expect(
        service.saveDraftMarks(
          {
            examinationId: examId,
            sectionId,
            subjectId,
            assessmentComponentId: compId,
            employeeId,
            scores: [
              { studentEnrollmentId: 'enr-1', rawScore: 40 },
              { studentEnrollmentId: 'enr-1', rawScore: 10 },
            ],
          },
          userId,
        ),
      ).rejects.toThrow(/only once/);
      expect(mockPrisma.studentMark.upsert).not.toHaveBeenCalled();
    });

    it('should reject mark saving if rawScore exceeds maxScore (TC-034)', async () => {
      await expect(
        service.saveDraftMarks(
          {
            examinationId: examId,
            sectionId,
            subjectId,
            assessmentComponentId: compId,
            employeeId,
            scores: [{ studentEnrollmentId: 'enr-1', rawScore: 55 }], // max is 50
          },
          userId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });

    it('should reject if teacher is not assigned to subject and section (BR-017)', async () => {
      mockTeacherAssignment.isTeacherAssigned.mockResolvedValue(false);

      await expect(
        service.saveDraftMarks(
          {
            examinationId: examId,
            sectionId,
            subjectId,
            assessmentComponentId: compId,
            employeeId,
            scores: [{ studentEnrollmentId: 'enr-1', rawScore: 40 }],
          },
          userId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });
  });

  describe('submitMarksForReview (WF-07, EV-05)', () => {
    it('should calculate weighted total and emit marks.submitted event', async () => {
      mockPrisma.markSubmission.create.mockResolvedValue({
        id: 'sub-123',
        status: 'Submitted',
      });

      const result = await service.submitMarksForReview(
        {
          examinationId: examId,
          sectionId,
          subjectId,
          employeeId,
        },
        userId,
      );

      expect(result.totalLines).toBe(1);
      expect(mockOutbox.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'marks.submitted',
          aggregateType: 'mark_submission',
          aggregateId: 'sub-123',
        }),
        expect.anything(),
      );
      expect(mockPrisma.studentMark.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['mark-1'] } },
        data: { status: 'LockedInSubmission' },
      });
      // Only course-registered students for the exam year/semester become submission lines.
      const where = mockPrisma.studentEnrollment.findMany.mock.calls[0][0].where;
      expect(where).toMatchObject({
        academicYearId: 'ay-1',
        sectionId,
        courseRegistrations: { some: { subjectId, status: 'Registered', semester: 'Semester 1' } },
      });
      // Marks are batch-loaded (no per-student × component lookups).
      expect(mockPrisma.studentMark.findMany).toHaveBeenCalledTimes(1);
    });

    it('excludes S2-admitted students on Semester 1 rosters while keeping them on Semester 2', async () => {
      mockPrisma.markSubmission.create.mockResolvedValue({ id: 'sub-s1', status: 'Submitted' });
      await service.submitMarksForReview({ examinationId: examId, sectionId, subjectId, employeeId }, userId);
      const s1Where = mockPrisma.studentEnrollment.findMany.mock.calls[0]![0].where;
      expect(s1Where.OR).toEqual([{ admissionSemester: null }, { admissionSemester: { lt: 2 } }]);

      mockPrisma.term.findUnique.mockResolvedValueOnce({ name: 'Semester 2', sequenceNo: 2, academicYearId: 'ay-1' });
      mockPrisma.markSubmission.findFirst.mockResolvedValueOnce(null);
      await service.submitMarksForReview({ examinationId: examId, sectionId, subjectId, employeeId }, userId);
      const s2Where = mockPrisma.studentEnrollment.findMany.mock.calls[1]![0].where;
      expect(s2Where.OR).toBeUndefined();
      expect(s2Where.courseRegistrations.some.semester).toBe('Semester 2');
    });

    it('should reject submission if assessment components do not equal 100% weight', async () => {
      mockAssessmentWeighting.validateSubjectWeighting.mockResolvedValue({
        isValid: false,
        totalWeight: 80,
      });

      await expect(
        service.submitMarksForReview(
          {
            examinationId: examId,
            sectionId,
            subjectId,
            employeeId,
          },
          userId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });
  });
});
