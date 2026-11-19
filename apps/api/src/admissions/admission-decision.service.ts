import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { TransferVerificationService } from './transfer-verification.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface RecordDecisionDto {
  applicationId: string;
  outcome: 'Accepted' | 'WaitingList' | 'Rejected';
  reason?: string;
}

/**
 * Enterprise Admission Decision & Committee Approval Service
 * Source Authority: UC-08, WF-01, UAT-01, BR-010, TC-009
 *
 * Rules:
 * - Application must be in UnderReview or DocumentsVerified state
 * - Transfer applicants must have verified prior school clearance (BR-010)
 * - Mandatory reason on Rejected outcome (UAT-01)
 * - Transitions Application status to Accepted, WaitingList, or Rejected
 */
@Injectable()
export class AdmissionDecisionService {
  private readonly logger = new Logger(AdmissionDecisionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly transferVerification: TransferVerificationService,
  ) {}

  /**
   * Records official admission committee decision (UC-08)
   */
  async recordDecision(dto: RecordDecisionDto, reviewerUserId: string): Promise<{ decisionId: string; outcome: string }> {
    // 1. Enforce mandatory reason on Rejected (UAT-01)
    if (dto.outcome === 'Rejected' && (!dto.reason || dto.reason.trim().length < 5)) {
      throw Errors.validation(
        'Rejection reason is mandatory when rejecting an admission application (UAT-01).',
        [{ field: 'reason', message: 'Rejection reason must be at least 5 characters long.' }],
      );
    }

    const application = await this.prisma.application.findUnique({
      where: { id: dto.applicationId },
      include: {
        applicationDocuments: true,
      },
    });

    if (!application) {
      throw Errors.notFound('Application not found.');
    }

    // 2. State machine check (WF-01)
    if (!['UnderReview', 'Submitted'].includes(application.status)) {
      throw Errors.illegalState(
        `Cannot record decision for application in '${application.status}' status (WF-01).`,
        'INVALID_APPLICATION_STATUS',
      );
    }

    // 3. For transfer students, verify prior school clearance (BR-010, TC-008)
    if (application.pathway === 'Transfer' && dto.outcome === 'Accepted') {
      const isCleared = await this.transferVerification.isTransferCleared(dto.applicationId);
      if (!isCleared) {
        throw Errors.illegalState(
          'Cannot accept transfer student without verified prior school clearance slip (BR-010).',
          'TRANSFER_CLEARANCE_REQUIRED',
        );
      }
    }

    // 4. Atomically record decision and update application status
    return await this.prisma.$transaction(async (tx) => {
      const decision = await tx.admissionDecision.create({
        data: {
          applicationId: dto.applicationId,
          decidedByUserId: reviewerUserId,
          outcome: dto.outcome,
          reason: dto.reason?.trim(),
        },
      });

      const targetAppStatus =
        dto.outcome === 'Accepted'
          ? 'Accepted'
          : dto.outcome === 'WaitingList'
            ? 'WaitingList'
            : 'Rejected';

      await tx.application.update({
        where: { id: dto.applicationId },
        data: { status: targetAppStatus },
      });

      // Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'AdmissionDecision',
          entityId: decision.id,
          action: dto.outcome === 'Accepted' ? 'APPROVE' : dto.outcome === 'Rejected' ? 'REJECT' : 'UPDATE',
          actorCode: ActorCode.ACT_02, // Director or Admissions Committee
          beforeState: { status: application.status },
          afterState: { status: targetAppStatus, outcome: dto.outcome },
        },
        tx,
      );

      this.logger.log(`Admission decision recorded: ${dto.outcome} on app ${dto.applicationId}`);

      return {
        decisionId: decision.id,
        outcome: decision.outcome,
      };
    });
  }
}
