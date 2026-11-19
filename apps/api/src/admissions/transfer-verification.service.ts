import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface CreateTransferRecordDto {
  applicationId: string;
  previousSchoolName: string;
  lastGradeCompleted: number;
  transcriptFileId: string;
}

/**
 * Enterprise Transfer Student Clearance & Verification Service
 * Source Authority: BR-010, WF-02, TC-008
 *
 * Rules:
 * - BR-010: Transfer applicants must submit official transcript and prior school clearance
 * - Admissions Officer verifies prior clearance before committee decision
 */
@Injectable()
export class TransferVerificationService {
  private readonly logger = new Logger(TransferVerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Registers transfer background details for an application (WF-02)
   */
  async recordTransferDetails(dto: CreateTransferRecordDto): Promise<{ id: string }> {
    if (!dto.previousSchoolName || dto.previousSchoolName.trim().length < 3) {
      throw Errors.validation('Valid previous school name is required for transfer applicants.');
    }

    if (dto.lastGradeCompleted < 8 || dto.lastGradeCompleted > 11) {
      throw Errors.validation('Last grade completed must be between Grade 8 and Grade 11.');
    }

    const application = await this.prisma.application.findUnique({
      where: { id: dto.applicationId },
    });

    if (!application) {
      throw Errors.notFound('Application not found.');
    }

    if (application.pathway !== 'Transfer') {
      throw Errors.illegalState(
        'Cannot register transfer details for non-transfer application pathway.',
        'INVALID_PATHWAY',
      );
    }

    const record = await this.prisma.transferRecord.create({
      data: {
        applicationId: dto.applicationId,
        previousSchoolName: dto.previousSchoolName.trim(),
        lastGradeCompleted: dto.lastGradeCompleted,
        transcriptFileId: dto.transcriptFileId,
        verificationStatus: 'Pending',
      },
    });

    this.logger.log(`Transfer record registered: ${record.id} for application ${dto.applicationId}`);
    return { id: record.id };
  }

  /**
   * Verifies or rejects prior institution clearance (BR-010, TC-008)
   */
  async verifyClearance(params: {
    transferRecordId: string;
    officerUserId: string;
    isApproved: boolean;
    rejectionReason?: string;
  }): Promise<void> {
    const record = await this.prisma.transferRecord.findUnique({
      where: { id: params.transferRecordId },
      include: { application: true },
    });

    if (!record) {
      throw Errors.notFound('Transfer record not found.');
    }

    if (!params.isApproved && (!params.rejectionReason || params.rejectionReason.trim().length < 5)) {
      throw Errors.validation(
        'Rejection reason is mandatory when rejecting transfer clearance (BR-010, UAT-01).',
      );
    }

    const targetStatus = params.isApproved ? 'Verified' : 'Rejected';

    await this.prisma.transferRecord.update({
      where: { id: params.transferRecordId },
      data: {
        verificationStatus: targetStatus,
        verifiedByUserId: params.officerUserId,
      },
    });

    await this.audit.log({
      entityType: 'TransferRecord',
      entityId: params.transferRecordId,
      action: params.isApproved ? 'APPROVE' : 'REJECT',
      actorCode: ActorCode.ACT_04,
      beforeState: { verificationStatus: record.verificationStatus },
      afterState: { verificationStatus: targetStatus, reason: params.rejectionReason },
    });

    this.logger.log(`Transfer record ${params.transferRecordId} status updated to ${targetStatus}`);
  }

  /**
   * Checks whether transfer clearance has been officially verified (BR-010 gating)
   */
  async isTransferCleared(applicationId: string): Promise<boolean> {
    const record = await this.prisma.transferRecord.findFirst({
      where: {
        applicationId,
        verificationStatus: 'Verified',
      },
    });

    return !!record;
  }
}
