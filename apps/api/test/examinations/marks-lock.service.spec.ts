import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MarksLockService } from '../../src/examinations/marks-lock.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { GradeScaleService } from '../../src/examinations/grade-scale.service.js';
import { SmisDomainError } from '@mafed/shared';
import { Prisma } from '@prisma/client';

describe('MarksLockService (MOD-08, BR-019, PR-05, IC-06, WF-07, EV-06, TC-036, TC-039)', () => {
  let service: MarksLockService;
  let mockPrisma: any;
  let mockAudit: any;
  let mockOutbox: any;
  let gradeScale: GradeScaleService;

  const examId = 'exam-1';
  const gradeId = 'grade-9';
  const publisherUserId = 'registrar-user-1';

  beforeEach(() => {
    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    };

    mockOutbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    };

    gradeScale = new GradeScaleService();

    mockPrisma = {
      examination: {
        findUnique: vi.fn().mockResolvedValue({ id: examId, status: 'Active' }),
      },
      markSubmission: {
        findMany: vi.fn(),
        update: vi.fn(),
      },
      resultPublication: {
        findFirst: vi.fn().mockResolvedValue(null),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        create: vi.fn().mockImplementation((args) => ({
          id: 'pub-1',
          ...args.data,
        })),
      },
      publishedResult: {
        create: vi.fn().mockImplementation((args) => ({
          id: 'pub-res-1',
          ...args.data,
        })),
        findMany: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
    };

    service = new MarksLockService(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditLogService,
      mockOutbox as unknown as OutboxService,
      gradeScale,
    );
  });

  describe('publishExaminationResults', () => {
    it('should create immutable published results, version header, and emit results.published event (EV-06)', async () => {
      mockPrisma.markSubmission.findMany.mockResolvedValue([
        {
          id: 'sub-1',
          subjectId: 'math-1',
          status: 'GradeApproved',
          markSubmissionLines: [
            {
              studentEnrollmentId: 'enr-1',
              totalWeightedScore: new Prisma.Decimal(88),
              componentBreakdown: { midterm: 40, final: 48 },
            },
          ],
        },
      ]);

      const result = await service.publishExaminationResults(
        {
          examinationId: examId,
          gradeId,
        },
        publisherUserId,
      );

      expect(result.publishedCount).toBe(1);
      expect(result.publication.versionNo).toBe(1);
      expect(result.publication.isCurrent).toBe(true);
      expect(mockPrisma.publishedResult.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            studentEnrollmentId: 'enr-1',
            letterGrade: null,
          }),
        }),
      );
      expect(mockOutbox.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'results.published',
          aggregateType: 'result_publication',
        }),
        expect.anything(),
      );
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('should block publication when any submission is incomplete (APPROVALS_INCOMPLETE, TC-039)', async () => {
      mockPrisma.markSubmission.findMany.mockResolvedValue([
        {
          id: 'sub-1',
          status: 'GradeApproved',
          markSubmissionLines: [],
        },
        {
          id: 'sub-2',
          status: 'SubjectApproved', // Not yet GradeApproved!
          markSubmissionLines: [],
        },
      ]);

      await expect(
        service.publishExaminationResults(
          {
            examinationId: examId,
            gradeId,
          },
          publisherUserId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });

    it('should increment versionNo when previous publication exists (PR-05)', async () => {
      mockPrisma.resultPublication.findFirst.mockResolvedValue({
        id: 'pub-prev',
        versionNo: 2,
      });

      mockPrisma.markSubmission.findMany.mockResolvedValue([
        {
          id: 'sub-1',
          subjectId: 'math-1',
          status: 'GradeApproved',
          markSubmissionLines: [
            {
              studentEnrollmentId: 'enr-1',
              totalWeightedScore: new Prisma.Decimal(92),
              componentBreakdown: {},
            },
          ],
        },
      ]);

      const result = await service.publishExaminationResults(
        {
          examinationId: examId,
          gradeId,
        },
        publisherUserId,
      );

      expect(result.publication.versionNo).toBe(3);
      expect(mockPrisma.resultPublication.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { isCurrent: false },
        }),
      );
    });
  });

  describe('getStudentPublishedResults', () => {
    it('should query only isCurrent: true publications for student enrollment', async () => {
      mockPrisma.publishedResult.findMany.mockResolvedValue([
        { id: 'res-1', letterGrade: 'A', finalScore: new Prisma.Decimal(90) },
      ]);

      const results = await service.getStudentPublishedResults('enr-1');

      expect(results).toHaveLength(1);
      expect(mockPrisma.publishedResult.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            studentEnrollmentId: 'enr-1',
            resultPublication: { isCurrent: true },
          }),
        }),
      );
    });
  });
});
