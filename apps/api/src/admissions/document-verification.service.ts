import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { ActorCode, Errors } from '@mafed/shared';

/**
 * Enterprise Admissions Document Verification Service
 * Source Authority: UC-06, BR-008, UAT-01, WF-01
 *
 * Rules:
 * - BR-008: Human officer reviews authenticity of each uploaded document
 * - UAT-01: Rejection requires a mandatory, non-empty reason string
 * - Propagates application status to UnderReview or DocumentsRejected (WF-01)
 */
@Injectable()
export class DocumentVerificationService {
  private readonly logger = new Logger(DocumentVerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Verifies an uploaded application document (UC-06, BR-008)
   */
  async verifyDocument(params: {
    documentId: string;
    reviewerUserId: string;
    notes?: string;
    flagDismissalReason?: string;
  }): Promise<void> {
    const doc = await this.prisma.applicationDocument.findUnique({
      where: { id: params.documentId },
      include: { application: true },
    });

    if (!doc) {
      throw Errors.notFound('Application document not found.');
    }

    await this.prisma.$transaction(async (tx) => {
      // 1. Record DocumentVerification history
      await tx.documentVerification.create({
        data: {
          applicationDocumentId: params.documentId,
          reviewerUserId: params.reviewerUserId,
          decision: 'Verified',
          notes: params.notes,
          flagDismissalReason: params.flagDismissalReason,
        },
      });

      // 2. Update ApplicationDocument status
      await tx.applicationDocument.update({
        where: { id: params.documentId },
        data: { verificationStatus: 'Verified' },
      });

      // 3. Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'ApplicationDocument',
          entityId: params.documentId,
          action: 'APPROVE',
          actorCode: ActorCode.ACT_04, // Admissions Officer
          beforeState: { verificationStatus: doc.verificationStatus },
          afterState: { verificationStatus: 'Verified' },
        },
        tx,
      );
    });

    await this.recalculateApplicationStatus(doc.applicationId);
    this.logger.log(`Document verified: ${params.documentId} on application ${doc.applicationId}`);
  }

  /**
   * Rejects an uploaded document with mandatory reason (UAT-01)
   */
  async rejectDocument(params: {
    documentId: string;
    reviewerUserId: string;
    reason: string;
  }): Promise<void> {
    // Enforce UAT-01: mandatory non-empty rejection reason
    if (!params.reason || params.reason.trim().length < 5) {
      throw Errors.validation(
        'Rejection reason is mandatory when rejecting application documents (UAT-01).',
        [{ field: 'reason', message: 'Rejection reason must be at least 5 characters long.' }],
      );
    }

    const doc = await this.prisma.applicationDocument.findUnique({
      where: { id: params.documentId },
      include: { application: true },
    });

    if (!doc) {
      throw Errors.notFound('Application document not found.');
    }

    await this.prisma.$transaction(async (tx) => {
      // 1. Record DocumentVerification decision with mandatory reason
      await tx.documentVerification.create({
        data: {
          applicationDocumentId: params.documentId,
          reviewerUserId: params.reviewerUserId,
          decision: 'Rejected',
          notes: params.reason.trim(),
        },
      });

      // 2. Update ApplicationDocument status
      await tx.applicationDocument.update({
        where: { id: params.documentId },
        data: { verificationStatus: 'Rejected' },
      });

      // 3. Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'ApplicationDocument',
          entityId: params.documentId,
          action: 'REJECT',
          actorCode: ActorCode.ACT_04,
          beforeState: { verificationStatus: doc.verificationStatus },
          afterState: { verificationStatus: 'Rejected', reason: params.reason },
        },
        tx,
      );
    });

    await this.recalculateApplicationStatus(doc.applicationId);
    this.logger.log(`Document rejected: ${params.documentId} on application ${doc.applicationId}`);
  }

  /**
   * Recalculates and updates Application overall workflow status (WF-01)
   */
  private async recalculateApplicationStatus(applicationId: string): Promise<void> {
    const docs = await this.prisma.applicationDocument.findMany({
      where: { applicationId },
    });

    if (docs.length === 0) return;

    const hasRejected = docs.some((d) => d.verificationStatus === 'Rejected');
    const allVerified = docs.every((d) => d.verificationStatus === 'Verified');

    let targetStatus: string | null = null;
    if (hasRejected) {
      targetStatus = 'DocumentsRejected';
    } else if (allVerified) {
      targetStatus = 'UnderReview';
    }

    if (targetStatus) {
      await this.prisma.application.update({
        where: { id: applicationId },
        data: { status: targetStatus },
      });
    }
  }
}
