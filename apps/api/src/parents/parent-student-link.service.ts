import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import {
  ActorCode,
  Errors,
  OutboxEventType,
  type ParentLinkStatusChangedPayload,
} from '@mafed/shared';

export interface RequestLinkParams {
  guardianId: string;
  studentCode: string;
  relationshipType: 'Father' | 'Mother' | 'LegalGuardian' | 'Other' | 'Sponsor' | string;
  verificationDocumentFileId?: string;
  legalDocumentFileId?: string;
  isPrimary?: boolean;
  remarks?: string;
}

export interface VerifyLinkParams {
  linkId: string;
  decision: 'Verified' | 'Rejected' | 'MoreDocumentsRequested' | string;
  verifiedByUserId: string;
  academicAccess?: boolean;
  financialAccess?: boolean;
  notificationAccess?: boolean;
  isPrimary?: boolean;
  rejectionReason?: string;
  remarks?: string;
}

/**
 * Enterprise Parent-Student Linking & Access Delegation Service
 * Source Authority: WF-08, BR-013, BR-014, IC-04, TC-018
 *
 * Rules:
 * - IC-03: Unique guardian-student pair constraint
 * - IC-04: Student data access strictly forbidden unless link is 'Verified'
 * - Fine-grained access scopes: academicAccess, financialAccess, notificationAccess
 * - Status transition: Pending -> Verified | Rejected | Revoked
 * - Rejection requires mandatory documented institutional reason (UAT-01)
 * - Emits EV-04: parent_link.status_changed (DBR-04)
 * - Full audit trail recorded (SC-21)
 */
@Injectable()
export class ParentStudentLinkService {
  private readonly logger = new Logger(ParentStudentLinkService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly outbox: OutboxService,
  ) {}

  /** A caller may attach only files they uploaded themselves; anything else answers like a missing file. */
  async assertOwnUploads(fileIds: string[], userId: string): Promise<void> {
    const ids = [...new Set(fileIds)];
    const own = await this.prisma.documentFile.count({ where: { id: { in: ids }, uploadedByUserId: userId } });
    if (own !== ids.length) throw Errors.notFound('The uploaded document was not found. Please upload it again.');
  }

  /**
   * Request parent-student link (WF-08, IC-03)
   */
  async requestLink(params: RequestLinkParams) {
    const { guardianId, studentCode, relationshipType } = params;

    const guardian = await this.prisma.guardian.findUnique({
      where: { id: guardianId },
    });
    if (!guardian) {
      throw Errors.notFound(`Guardian ${guardianId} not found.`);
    }

    const student = await this.prisma.student.findUnique({
      where: { studentCode },
    });
    if (!student) {
      throw Errors.notFound(`Student with permanent ID '${studentCode}' not found.`);
    }

    // Check IC-03: unique link per guardian + student
    const existingLink = await this.prisma.parentStudentLink.findUnique({
      where: {
        ic_03_unique_guardian_student: {
          guardianId,
          studentId: student.id,
        },
      },
    });

    if (existingLink) {
      if (existingLink.verificationStatus === 'MoreDocumentsRequested' || existingLink.verificationStatus === 'Rejected') {
        const updated = await this.prisma.parentStudentLink.update({
          where: { id: existingLink.id },
          data: {
            relationshipType,
            verificationStatus: 'Pending',
            isActive: true,
            academicAccess: false,
            financialAccess: false,
            notificationAccess: false,
            legalDocumentFileId:
              params.legalDocumentFileId ||
              params.verificationDocumentFileId ||
              existingLink.legalDocumentFileId,
            remarks: params.remarks ?? existingLink.remarks,
            rejectionReason: null,
          },
        });
        return updated;
      }
      throw Errors.conflict(
        `A linking relationship already exists between this guardian and student (status: ${existingLink.verificationStatus}) (IC-03).`,
        'PARENT_LINK_ALREADY_EXISTS',
      );
    }

    // Create link with Pending status and no access granted yet (IC-04)
    const link = await this.prisma.parentStudentLink.create({
      data: {
        guardianId,
        studentId: student.id,
        relationshipType,
        verificationStatus: 'Pending',
        academicAccess: false,
        financialAccess: false,
        notificationAccess: false,
        isPrimary: Boolean(params.isPrimary),
        isActive: true,
        legalDocumentFileId: params.legalDocumentFileId || params.verificationDocumentFileId || null,
        remarks: params.remarks || null,
      },
    });

    // Write Audit Log
    await this.audit.log({
      entityType: 'ParentStudentLink',
      entityId: link.id,
      action: 'CREATE',
      actorCode: ActorCode.ACT_10, // Parent/Guardian
      afterState: {
        guardianId,
        studentId: student.id,
        relationshipType,
        status: 'Pending',
      },
    });

    this.logger.log(`Created link request ${link.id} for student ${studentCode}`);
    return link;
  }

  /**
   * Official verification or rejection of parent-student link (WF-08, BR-014, TC-018)
   */
  async verifyLink(params: VerifyLinkParams) {
    const {
      linkId,
      decision,
      verifiedByUserId,
      academicAccess,
      financialAccess,
      notificationAccess,
      rejectionReason,
    } = params;

    const link = await this.prisma.parentStudentLink.findUnique({
      where: { id: linkId },
    });

    if (!link) {
      throw Errors.notFound(`Parent-student link ${linkId} not found.`);
    }

    if (
      link.verificationStatus !== 'Pending' &&
      link.verificationStatus !== 'MoreDocumentsRequested' &&
      params.decision !== 'MoreDocumentsRequested'
    ) {
      throw Errors.illegalState(
        `Link cannot be verified: currently in '${link.verificationStatus}' status (WF-08).`,
        'INVALID_LINK_STATUS',
      );
    }

    if (decision === 'Rejected' || decision === 'MoreDocumentsRequested') {
      const reasonText = (rejectionReason || params.remarks || '').trim();
      if (reasonText.length < 10) {
        throw Errors.validation(
          'A documented institutional reason (minimum 10 characters) is required when rejecting or requesting additional documents (UAT-01).',
        );
      }
    }

    return await this.prisma.$transaction(async (tx) => {
      const isVerified = decision === 'Verified';
      const reasonText = (rejectionReason || params.remarks || '').trim() || undefined;

      const updated = await tx.parentStudentLink.update({
        where: { id: linkId },
        data: {
          verificationStatus: decision,
          academicAccess: isVerified ? academicAccess ?? true : false,
          financialAccess: isVerified ? financialAccess ?? true : false,
          notificationAccess: isVerified ? notificationAccess ?? true : false,
          verifiedByUserId,
          verifiedAt: new Date(),
          ...(params.isPrimary !== undefined ? { isPrimary: params.isPrimary } : {}),
          ...(params.remarks !== undefined ? { remarks: params.remarks } : {}),
          ...(decision === 'Rejected' || decision === 'MoreDocumentsRequested'
            ? { rejectionReason: reasonText }
            : { rejectionReason: null }),
        },
      });

      // Emit EV-04: parent_link.status_changed (DBR-04)
      const payload: ParentLinkStatusChangedPayload = {
        aggregateId: linkId,
        occurredAt: new Date().toISOString(),
        actorUserId: verifiedByUserId,
        linkId,
        guardianId: link.guardianId,
        studentId: link.studentId,
        previousStatus: link.verificationStatus,
        newStatus: decision as ParentLinkStatusChangedPayload['newStatus'],
        academicAccess: updated.academicAccess,
        financialAccess: updated.financialAccess,
        notificationAccess: updated.notificationAccess,
        verifiedByUserId,
      };

      await this.outbox.emit(
        OutboxEventType.EV_04_PARENT_LINK_STATUS_CHANGED,
        payload,
        tx,
      );

      // Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'ParentStudentLink',
          entityId: linkId,
          action: isVerified ? 'APPROVE' : 'REJECT',
          actorCode: ActorCode.ACT_03, // Registrar
          beforeState: { verificationStatus: link.verificationStatus },
          afterState: {
            verificationStatus: decision,
            academicAccess: updated.academicAccess,
            financialAccess: updated.financialAccess,
            notificationAccess: updated.notificationAccess,
            rejectionReason,
          },
        },
        tx,
      );

      this.logger.log(`Parent link ${linkId} transitioned to '${decision}'`);
      return updated;
    });
  }

  /**
   * Revoke existing parent-student link (WF-08, IC-04)
   */
  async revokeLink(linkId: string, revokedByUserId: string, reason: string) {
    if (!reason || reason.trim().length < 10) {
      throw Errors.validation('A reason (minimum 10 characters) is required to revoke a parent link.');
    }

    const link = await this.prisma.parentStudentLink.findUnique({
      where: { id: linkId },
    });

    if (!link) {
      throw Errors.notFound(`Parent-student link ${linkId} not found.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const updated = await tx.parentStudentLink.update({
        where: { id: linkId },
        data: {
          verificationStatus: 'Revoked',
          isActive: false,
          academicAccess: false,
          financialAccess: false,
          notificationAccess: false,
        },
      });

      // Emit EV-04 (DBR-04)
      const payload: ParentLinkStatusChangedPayload = {
        aggregateId: linkId,
        occurredAt: new Date().toISOString(),
        actorUserId: revokedByUserId,
        linkId,
        guardianId: link.guardianId,
        studentId: link.studentId,
        previousStatus: link.verificationStatus,
        newStatus: 'Revoked',
        academicAccess: false,
        financialAccess: false,
        notificationAccess: false,
        verifiedByUserId: revokedByUserId,
      };

      await this.outbox.emit(
        OutboxEventType.EV_04_PARENT_LINK_STATUS_CHANGED,
        payload,
        tx,
      );

      // Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'ParentStudentLink',
          entityId: linkId,
          action: 'REVOKE',
          actorCode: ActorCode.ACT_03,
          beforeState: { verificationStatus: link.verificationStatus },
          afterState: { verificationStatus: 'Revoked', reason },
        },
        tx,
      );

      this.logger.log(`Parent link ${linkId} revoked.`);
      return updated;
    });
  }
}
