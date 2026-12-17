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
    it('creates a Test component; its weight equals its marks', async () => {
      mockPrisma.assessmentComponent.create.mockImplementation(async ({ data }: any) => ({ id: 'comp-1', ...data }));

      const result = await service.createComponent(
        { examinationId: examId, subjectId, name: 'test', maxScore: 20 } as any,
        userId,
      );

      expect(result.id).toBe('comp-1');
      const data = mockPrisma.assessmentComponent.create.mock.calls[0][0].data;
      expect(data.name).toBe('Test');
      expect(Number(data.maxScore)).toBe(20);
      expect(Number(data.weightPercent)).toBe(20);
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('rejects a component that is not Test, Assignment or Final Examination (e.g. a midterm)', async () => {
      await expect(
        service.createComponent({ examinationId: examId, subjectId, name: 'Midterm Exam', maxScore: 30 } as any, userId),
      ).rejects.toThrow(SmisDomainError);
      expect(mockPrisma.assessmentComponent.create).not.toHaveBeenCalled();
    });

    it('requires the Final Examination to be out of 60', async () => {
      await expect(
        service.createComponent({ examinationId: examId, subjectId, name: 'Final Exam', maxScore: 50 } as any, userId),
      ).rejects.toThrow(SmisDomainError);
      mockPrisma.assessmentComponent.create.mockImplementation(async ({ data }: any) => ({ id: 'comp-f', ...data }));
      const ok = await service.createComponent(
        { examinationId: examId, subjectId, name: 'Final Exam', maxScore: 60 } as any,
        userId,
      );
      expect(ok.name).toBe('Final Examination');
    });

    it('should reject component if maxScore is <= 0', async () => {
      await expect(
        service.createComponent({ examinationId: examId, subjectId, name: 'Assignment', maxScore: 0 } as any, userId),
      ).rejects.toThrow(SmisDomainError);
    });

    it('rejects a second component of the same kind', async () => {
      mockPrisma.assessmentComponent.findMany.mockResolvedValue([
        { id: 'c1', name: 'Assignment', maxScore: new Prisma.Decimal(20), weightPercent: new Prisma.Decimal(20) },
      ]);
      await expect(
        service.createComponent({ examinationId: examId, subjectId, name: 'Assignment', maxScore: 10 } as any, userId),
      ).rejects.toThrow(SmisDomainError);
    });

    it('rejects a component that would take the course past 100 marks', async () => {
      mockPrisma.assessmentComponent.findMany.mockResolvedValue([
        { id: 'c1', name: 'Final Examination', maxScore: new Prisma.Decimal(60), weightPercent: new Prisma.Decimal(60) },
        { id: 'c2', name: 'Test', maxScore: new Prisma.Decimal(25), weightPercent: new Prisma.Decimal(25) },
      ]);
      await expect(
        service.createComponent({ examinationId: examId, subjectId, name: 'Assignment', maxScore: 20 } as any, userId),
      ).rejects.toThrow(SmisDomainError);
    });
  });

  describe('validateSubjectWeighting', () => {
    it('should return isValid: true for Test + Assignment + Final Examination (60) = 100', async () => {
      mockPrisma.assessmentComponent.findMany.mockResolvedValue([
        { id: 'c1', name: 'Test', maxScore: new Prisma.Decimal(20), weightPercent: new Prisma.Decimal(20) },
        { id: 'c2', name: 'Assignment', maxScore: new Prisma.Decimal(20), weightPercent: new Prisma.Decimal(20) },
        { id: 'c3', name: 'Final Examination', maxScore: new Prisma.Decimal(60), weightPercent: new Prisma.Decimal(60) },
      ]);

      const result = await service.validateSubjectWeighting(examId, subjectId);

      expect(result.isValid).toBe(true);
      expect(result.totalWeight).toBe(100);
      expect(result.componentCount).toBe(3);
    });

    it('should return isValid: false for a legacy Midterm + Final structure even when it sums to 100%', async () => {
      mockPrisma.assessmentComponent.findMany.mockResolvedValue([
        { id: 'c1', name: 'Midterm', maxScore: new Prisma.Decimal(40), weightPercent: new Prisma.Decimal(40) },
        { id: 'c2', name: 'Final Exam', maxScore: new Prisma.Decimal(60), weightPercent: new Prisma.Decimal(60) },
      ]);

      const result = await service.validateSubjectWeighting(examId, subjectId);

      expect(result.isValid).toBe(false);
      expect(result.totalWeight).toBe(100);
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
