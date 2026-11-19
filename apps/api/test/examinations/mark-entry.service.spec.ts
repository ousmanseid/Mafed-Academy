import { describe, it, expect, vi, beforeEach } from 'vitest';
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
        findUnique: vi.fn().mockResolvedValue({ id: examId, academicYearId: 'ay-1', status: 'Active' }),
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
        update: vi.fn().mockResolvedValue({ id: 'mark-1' }),
      },
      studentEnrollment: {
        findMany: vi.fn().mockResolvedValue([{ id: 'enr-1', status: 'Active' }]),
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
      expect(mockPrisma.studentMark.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: 'LockedInSubmission' },
        }),
      );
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
