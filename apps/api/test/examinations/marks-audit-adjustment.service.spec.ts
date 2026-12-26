import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MarksAuditAdjustmentService } from '../../src/examinations/marks-audit-adjustment.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { GradeScaleService } from '../../src/examinations/grade-scale.service.js';
import { SmisDomainError } from '@mafed/shared';
import { Prisma } from '@prisma/client';

describe('MarksAuditAdjustmentService (MOD-08, WF-16, BR-020, PR-05, IC-06, TC-035, TC-038)', () => {
  let service: MarksAuditAdjustmentService;
  let mockPrisma: any;
  let mockAudit: any;
  let mockOutbox: any;
  let gradeScale: GradeScaleService;

  const pubId = 'pub-100';
  const enrId = 'enr-200';
  const subId = 'sub-300';
  const reqUser = 'teacher-1';
  const approverUser = 'director-1';

  beforeEach(() => {
    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    };

    mockOutbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    };

    gradeScale = new GradeScaleService();

    mockPrisma = {
      resultPublication: {
        findUnique: vi.fn().mockResolvedValue({ id: pubId, isCurrent: true, versionNo: 1 }),
        update: vi.fn(),
        create: vi.fn().mockImplementation((args) => ({ id: 'pub-101', ...args.data })),
      },
      publishedResult: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'res-1',
          finalScore: new Prisma.Decimal(70),
          letterGrade: 'C+',
        }),
        create: vi.fn().mockImplementation((args) => ({ id: 'res-new', ...args.data })),
      },
      outboxEvent: { createMany: vi.fn() },
      correctionRequest: {
        findUnique: vi.fn(),
        create: vi.fn().mockImplementation((args) => ({ id: 'req-1', ...args.data })),
        update: vi.fn().mockImplementation((args) => ({ id: args.where.id, ...args.data })),
      },
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
    };

    service = new MarksAuditAdjustmentService(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditLogService,
      mockOutbox as unknown as OutboxService,
      gradeScale,
    );
  });

  describe('requestCorrection (WF-16, BR-020)', () => {
    it('should submit mark correction petition with mandatory justification', async () => {
      const result = await service.requestCorrection(
        {
          resultPublicationId: pubId,
          studentEnrollmentId: enrId,
          subjectId: subId,
          proposedScore: 85,
          reason: 'Re-evaluation of final project component due to misrecorded rubric',
        },
        reqUser,
      );

      expect(result.id).toBe('req-1');
      expect(result.status).toBe('CorrectionRequested');
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('should reject request when reason is too short', async () => {
      await expect(
        service.requestCorrection(
          {
            resultPublicationId: pubId,
            studentEnrollmentId: enrId,
            subjectId: subId,
            proposedScore: 85,
            reason: 'Mistake', // < 10 characters
          },
          reqUser,
        ),
      ).rejects.toThrow(SmisDomainError);
    });
  });

  describe('reviewCorrectionRequest', () => {
    it('should approve correction request when evaluated by independent approver', async () => {
      mockPrisma.correctionRequest.findUnique.mockResolvedValue({
        id: 'req-1',
        requestedByUserId: reqUser,
        status: 'CorrectionRequested',
      });

      const result = await service.reviewCorrectionRequest(
        {
          requestId: 'req-1',
          decision: 'Approved',
        },
        approverUser,
      );

      expect(result.status).toBe('Approved');
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('should reject self-approval when submitter attempts to approve own request (IC-05, SC-06)', async () => {
      mockPrisma.correctionRequest.findUnique.mockResolvedValue({
        id: 'req-1',
        requestedByUserId: reqUser, // Same as approver!
        status: 'CorrectionRequested',
      });

      await expect(
        service.reviewCorrectionRequest(
          {
            requestId: 'req-1',
            decision: 'Approved',
          },
          reqUser,
        ),
      ).rejects.toThrow(SmisDomainError);
    });
  });

  describe('publishCorrectionRevision (PR-05, IC-06, EV-06)', () => {
    it('should mint publication version 2 and apply corrected grade', async () => {
      mockPrisma.correctionRequest.findUnique.mockResolvedValue({
        id: 'req-1',
        studentEnrollmentId: enrId,
        subjectId: subId,
        proposedScore: new Prisma.Decimal(92),
        status: 'Approved',
        resultPublication: {
          id: pubId,
          examinationId: 'exam-1',
          gradeId: 'grade-9',
          sectionId: null,
          versionNo: 1,
          publishedResults: [
            {
              studentEnrollmentId: enrId,
              subjectId: subId,
              finalScore: new Prisma.Decimal(70),
              componentSnapshotJson: {},
            },
          ],
        },
      });

      const result = await service.publishCorrectionRevision('req-1', approverUser);

      expect(result.publication.versionNo).toBe(2);
      expect(result.publication.isCurrent).toBe(true);
      expect(mockPrisma.resultPublication.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { isCurrent: false },
        }),
      );
      expect(mockPrisma.publishedResult.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            finalScore: expect.any(Prisma.Decimal),
            letterGrade: null, // Strictly numerical policy — no letter grades
          }),
        }),
      );
      expect(mockOutbox.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'results.published',
        }),
        expect.anything(),
      );
    });
  });
});
