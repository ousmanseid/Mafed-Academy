import { emitStudentNewsTx } from '../events/student-news-event.js';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { GradeScaleService } from './grade-scale.service.js';
import { AcademicProgressionService } from './academic-progression.service.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { Errors, OutboxEventType } from '@mafed/shared';
import { Prisma } from '@prisma/client';

export interface CreateCorrectionRequestDto {
  resultPublicationId: string;
  studentEnrollmentId: string;
  subjectId: string;
  proposedScore: number;
  reason: string; // Mandatory institutional justification (BR-020)
}

export interface ReviewCorrectionRequestDto {
  requestId: string;
  decision: 'Approved' | 'Rejected';
  reviewReason?: string;
}

/**
 * Enterprise Post-Publication Mark Correction & Audit Adjustment Service
 * Source Authority: MOD-08, WF-16, BR-020, PR-05, IC-06, TC-035, TC-038
 *
 * Rules:
 * - IC-06: Published results can NEVER be updated or deleted directly
 * - BR-020: Post-publication corrections require formal request, reason, and multi-actor review
 * - PR-05: Approved corrections mint ResultPublication version N+1 preserving complete audit history
 * - EV-06: Publishes updated results event
 */
@Injectable()
export class MarksAuditAdjustmentService {
  private readonly logger = new Logger(MarksAuditAdjustmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly outbox: OutboxService,
    private readonly gradeScale: GradeScaleService,
    @Optional() private readonly progression?: AcademicProgressionService,
  ) { }

  /**
   * Submit a post-publication correction petition (WF-16, BR-020)
   */
  async requestCorrection(dto: CreateCorrectionRequestDto, requestedByUserId: string) {
    if (!dto.reason || dto.reason.trim().length < 10) {
      throw Errors.validation(
        'Mandatory institutional justification must be provided for mark correction request (minimum 10 characters).',
      );
    }

    if (dto.proposedScore < 0 || dto.proposedScore > 100) {
      throw Errors.validation('Proposed score must be between 0.00 and 100.00.');
    }

    const [publication, existingResult] = await Promise.all([
      this.prisma.resultPublication.findUnique({ where: { id: dto.resultPublicationId } }),
      this.prisma.publishedResult.findFirst({
        where: {
          resultPublicationId: dto.resultPublicationId,
          studentEnrollmentId: dto.studentEnrollmentId,
          subjectId: dto.subjectId,
        },
      }),
    ]);

    if (!publication) {
      throw Errors.notFound(`Result publication ${dto.resultPublicationId} not found.`);
    }

    if (!publication.isCurrent) {
      throw Errors.conflict('Cannot request correction on a superseded non-current publication.');
    }

    // Verify existing published result exists for this student and subject
    if (!existingResult) {
      throw Errors.notFound('Published result not found for specified student and subject in this publication.');
    }

    return await this.prisma.$transaction(async (tx) => {
      const request = await tx.correctionRequest.create({
        data: {
          resultPublicationId: dto.resultPublicationId,
          studentEnrollmentId: dto.studentEnrollmentId,
          subjectId: dto.subjectId,
          proposedScore: new Prisma.Decimal(dto.proposedScore),
          reason: dto.reason.trim(),
          requestedByUserId,
          status: 'CorrectionRequested',
        },
      });

      await this.audit.log(
        {
          actorUserId: requestedByUserId,
          action: 'MARK_CORRECTION_REQUESTED',
          entityType: 'CorrectionRequest',
          entityId: request.id,
          details: {
            resultPublicationId: dto.resultPublicationId,
            studentEnrollmentId: dto.studentEnrollmentId,
            subjectId: dto.subjectId,
            currentScore: Number(existingResult.finalScore),
            proposedScore: dto.proposedScore,
            reason: dto.reason.trim(),
          },
        },
        tx,
      );

      this.logger.log(`Mark correction petition ${request.id} created by user ${requestedByUserId}`);
      return request;
    });
  }

  /**
   * Review correction request (Approve/Reject) by Academic VP or Director (WF-16)
   */
  async reviewCorrectionRequest(dto: ReviewCorrectionRequestDto, approverUserId: string) {
    const request = await this.prisma.correctionRequest.findUnique({
      where: { id: dto.requestId },
      include: {
        resultPublication: true,
      },
    });

    if (!request) {
      throw Errors.notFound(`Correction request ${dto.requestId} not found.`);
    }

    if (request.status !== 'CorrectionRequested') {
      throw Errors.conflict(`Correction request is already in status '${request.status}'.`);
    }

    // Separation of Duties: Submitter cannot approve their own correction request
    if (request.requestedByUserId === approverUserId) {
      throw Errors.forbidden('Separation of duties violation: Submitter cannot approve own correction request.');
    }

    return await this.prisma.$transaction(async (tx) => {
      const updatedRequest = await tx.correctionRequest.update({
        where: { id: dto.requestId },
        data: {
          status: dto.decision === 'Approved' ? 'Approved' : 'Rejected',
          approvedByUserId: approverUserId,
        },
      });

      await this.audit.log(
        {
          actorUserId: approverUserId,
          action: `MARK_CORRECTION_${dto.decision.toUpperCase()}`,
          entityType: 'CorrectionRequest',
          entityId: dto.requestId,
          details: {
            decision: dto.decision,
            reviewReason: dto.reviewReason,
          },
        },
        tx,
      );

      return updatedRequest;
    });
  }

  /**
   * Apply approved correction by minting ResultPublication version N+1 (PR-05, IC-06, EV-06)
   */
  async publishCorrectionRevision(requestId: string, publisherUserId: string) {
    const request = await this.prisma.correctionRequest.findUnique({
      where: { id: requestId },
      include: {
        resultPublication: {
          include: {
            publishedResults: true,
            examination: { select: { academicYearId: true, name: true } },
          },
        },
      },
    });

    if (!request) {
      throw Errors.notFound(`Correction request ${requestId} not found.`);
    }

    if (request.status !== 'Approved') {
      throw Errors.conflict(`Cannot publish revision for request in status '${request.status}'. Expected 'Approved'.`);
    }

    const currentPub = request.resultPublication;
    const nextVersionNo = currentPub.versionNo + 1;

    const outcome = await this.prisma.$transaction(async (tx) => {
      // 1. Mark previous publication as non-current
      await tx.resultPublication.update({
        where: { id: currentPub.id },
        data: { isCurrent: false },
      });

      // 2. Mint new version publication
      const newPublication = await tx.resultPublication.create({
        data: {
          examinationId: currentPub.examinationId,
          gradeId: currentPub.gradeId,
          sectionId: currentPub.sectionId,
          versionNo: nextVersionNo,
          isCurrent: true,
          publishedByUserId: publisherUserId,
          correctionRequestId: requestId,
        },
      });

      // 3. Clone all rows, applying the corrected score for the target row
      const clonedRows = currentPub.publishedResults.map((res) => {
        const isTarget =
          res.studentEnrollmentId === request.studentEnrollmentId &&
          res.subjectId === request.subjectId;

        const finalScore = isTarget
          ? Number(request.proposedScore)
          : Number(res.finalScore);

        this.gradeScale.evaluateScore(finalScore);

        return {
          resultPublicationId: newPublication.id,
          studentEnrollmentId: res.studentEnrollmentId,
          subjectId: res.subjectId,
          finalScore: new Prisma.Decimal(finalScore),
          letterGrade: null,
          componentSnapshotJson: res.componentSnapshotJson as any,
        };
      });

      if (clonedRows.length > 0) {
        if (typeof (tx.publishedResult as any).createMany === 'function') {
          await (tx.publishedResult as any).createMany({ data: clonedRows });
        } else {
          await Promise.all(clonedRows.map((data) => tx.publishedResult.create({ data })));
        }
      }
      const newPublishedResults = clonedRows;

      // 4. Update request status to Published
      await tx.correctionRequest.update({
        where: { id: requestId },
        data: { status: 'Published' },
      });

      // 5. Emit EV-06
      await this.outbox.emit(
        {
          eventType: OutboxEventType.EV_06_RESULTS_PUBLISHED,
          aggregateType: 'result_publication',
          aggregateId: newPublication.id,
          payload: {
            resultPublicationId: newPublication.id,
            examinationId: currentPub.examinationId,
            versionNo: nextVersionNo,
            correctionRequestId: requestId,
            publishedByUserId: publisherUserId,
          },
        },
        tx,
      );

      await emitStudentNewsTx(tx, [
        {
          news: 'ResultsCorrected',
          studentEnrollmentId: request.studentEnrollmentId,
          correctionRequestId: requestId,
          examinationName: currentPub.examination?.name ?? 'examination',
        },
      ]);

      // 6. Audit log
      await this.audit.log(
        {
          actorUserId: publisherUserId,
          action: 'CORRECTION_REVISION_PUBLISHED',
          entityType: 'ResultPublication',
          entityId: newPublication.id,
          details: {
            previousPublicationId: currentPub.id,
            previousVersionNo: currentPub.versionNo,
            newVersionNo: nextVersionNo,
            correctionRequestId: requestId,
          },
        },
        tx,
      );

      this.logger.log(`Published revised results v${nextVersionNo} for correction ${requestId}`);

      return {
        publication: newPublication,
        totalResultsCloned: newPublishedResults.length,
      };
    });

    const examYearId = (currentPub as any).examination?.academicYearId;
    if (examYearId) {
      await this.progression
        ?.evaluateAcademicYearGrade(examYearId, currentPub.gradeId, publisherUserId)
        .catch((err: any) => {
          this.logger.warn(`Post-correction annual decision evaluation skipped: ${err?.message || err}`);
        });
    }
    bumpSyncEpoch('results');
    bumpSyncEpoch('academics');
    bumpSyncEpoch('registrar');
    bumpSyncEpoch('students');
    bumpSyncEpoch('parents');

    return outcome;
  }
}
