import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AssessmentWeightingService } from '../../src/examinations/assessment-weighting.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';
import { Prisma } from '@prisma/client';

describe('AssessmentWeightingService (MOD-08, BR-004, TC-030)', () => {
  let service: AssessmentWeightingService;
  let mockPrisma: any;
  let mockAudit: any;

  const examId = 'exam-1111';
  const subjectId = 'sub-2222';
  const userId = 'user-3333';

  beforeEach(() => {
    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    };

    mockPrisma = {
      examination: {
        findUnique: vi.fn().mockResolvedValue({ id: examId, status: 'Draft' }),
      },
      subject: {
        findUnique: vi.fn().mockResolvedValue({ id: subjectId, name: 'Physics' }),
      },
      markSubmission: {
        count: vi.fn().mockResolvedValue(0),
      },
      assessmentComponent: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn(),
        create: vi.fn(),
        delete: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
    };

    service = new AssessmentWeightingService(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditLogService,
    );
  });

  describe('createComponent', () => {
    it('should create an assessment component when weight total <= 100%', async () => {
      mockPrisma.assessmentComponent.create.mockResolvedValue({
        id: 'comp-1',
        examinationId: examId,
        subjectId,
        name: 'Midterm Exam',
        maxScore: new Prisma.Decimal(50),
        weightPercent: new Prisma.Decimal(40),
      });

      const result = await service.createComponent(
        {
          examinationId: examId,
          subjectId,
          name: 'Midterm Exam',
          maxScore: 50,
          weightPercent: 40,
        },
        userId,
      );

      expect(result.id).toBe('comp-1');
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('should reject component if maxScore is <= 0', async () => {
      await expect(
        service.createComponent(
          {
            examinationId: examId,
            subjectId,
            name: 'Midterm Exam',
            maxScore: 0,
            weightPercent: 40,
          },
          userId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });

    it('should reject component if total weight exceeds 100%', async () => {
      mockPrisma.assessmentComponent.findMany.mockResolvedValue([
        {
          id: 'c1',
          weightPercent: new Prisma.Decimal(60),
        },
      ]);

      await expect(
        service.createComponent(
          {
            examinationId: examId,
            subjectId,
            name: 'Final Exam',
            maxScore: 100,
            weightPercent: 50, // 60 + 50 = 110%
          },
          userId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });
  });

  describe('validateSubjectWeighting', () => {
    it('should return isValid: true when component weights strictly sum to 100%', async () => {
      mockPrisma.assessmentComponent.findMany.mockResolvedValue([
        { id: 'c1', name: 'Midterm', weightPercent: new Prisma.Decimal(40) },
        { id: 'c2', name: 'Final Exam', weightPercent: new Prisma.Decimal(60) },
      ]);

      const result = await service.validateSubjectWeighting(examId, subjectId);

      expect(result.isValid).toBe(true);
      expect(result.totalWeight).toBe(100);
      expect(result.componentCount).toBe(2);
    });

    it('should return isValid: false when component weights sum to less than 100%', async () => {
      mockPrisma.assessmentComponent.findMany.mockResolvedValue([
        { id: 'c1', name: 'Midterm', weightPercent: new Prisma.Decimal(40) },
      ]);

      const result = await service.validateSubjectWeighting(examId, subjectId);

      expect(result.isValid).toBe(false);
      expect(result.totalWeight).toBe(40);
    });
  });

  describe('deleteComponent', () => {
    it('should delete component when no student marks exist', async () => {
      mockPrisma.assessmentComponent.findUnique.mockResolvedValue({
        id: 'comp-1',
        examinationId: examId,
        subjectId,
        name: 'Pop Quiz',
        _count: { studentMarks: 0 },
      });

      const result = await service.deleteComponent('comp-1', userId);
      expect(result.deleted).toBe(true);
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('should reject delete when student marks already exist', async () => {
      mockPrisma.assessmentComponent.findUnique.mockResolvedValue({
        id: 'comp-1',
        _count: { studentMarks: 15 },
      });

      await expect(service.deleteComponent('comp-1', userId)).rejects.toThrow(SmisDomainError);
    });
  });
});
