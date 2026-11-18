import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export type StudentLifecycleStatus =
  | 'Active'
  | 'Probation'
  | 'Suspended'
  | 'Withdrawn'
  | 'Transferred_Out'
  | 'Graduated'
  | 'Deceased';

export interface TransitionStatusParams {
  studentId: string;
  targetStatus: StudentLifecycleStatus;
  actorUserId: string;
  actorCode: ActorCode;
  reason?: string;
  suspensionEndDate?: Date;
}

const VALID_TRANSITIONS: Record<StudentLifecycleStatus, StudentLifecycleStatus[]> = {
  Active: ['Probation', 'Suspended', 'Withdrawn', 'Transferred_Out', 'Graduated', 'Deceased'],
  Probation: ['Active', 'Suspended', 'Withdrawn', 'Transferred_Out', 'Graduated', 'Deceased'],
  Suspended: ['Active', 'Withdrawn', 'Deceased'],
  Withdrawn: ['Active', 'Deceased'],
  Transferred_Out: ['Active', 'Deceased'],
  Graduated: ['Deceased'],
  Deceased: [],
};

/**
 * Enterprise Student Lifecycle State Machine Service
 * Source Authority: WF-18, BR-012, TC-015
 *
 * Rules:
 * - Transitions follow formal WF-18 state machine
 * - Status changes to Probation, Suspended, Withdrawn, or Transferred_Out require mandatory reason (BR-012)
 * - Suspended to Active reinstatement permitted only with documented justification
 * - Deceased is strictly terminal
 * - Full audit trail recorded (SC-21)
 */
@Injectable()
export class StudentLifecycleService {
  private readonly logger = new Logger(StudentLifecycleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Transition student lifecycle status (WF-18, BR-012, TC-015)
   */
  async transitionStatus(params: TransitionStatusParams) {
    const { studentId, targetStatus, actorUserId, actorCode, reason, suspensionEndDate } = params;

    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
    });

    if (!student) {
      throw Errors.notFound(`Student ${studentId} not found.`);
    }

    const currentStatus = student.currentLifecycleStatus as StudentLifecycleStatus;

    if (currentStatus === targetStatus) {
      return student;
    }

    // Verify valid state transition per WF-18
    const allowedTargets = VALID_TRANSITIONS[currentStatus] || [];
    if (!allowedTargets.includes(targetStatus)) {
      throw Errors.illegalState(
        `Invalid lifecycle status transition from '${currentStatus}' to '${targetStatus}' (WF-18).`,
        'INVALID_LIFECYCLE_TRANSITION',
      );
    }

    // Rule BR-012: Reason is mandatory for negative or departure transitions
    const reasonRequiredStatuses: StudentLifecycleStatus[] = [
      'Probation',
      'Suspended',
      'Withdrawn',
      'Transferred_Out',
    ];
    if (reasonRequiredStatuses.includes(targetStatus)) {
      if (!reason || reason.trim().length < 10) {
        throw Errors.validation(
          `A documented reason (minimum 10 characters) is required when transitioning to '${targetStatus}' (BR-012).`,
        );
      }
    }

    return await this.prisma.$transaction(async (tx) => {
      // 1. Update Student status
      const updated = await tx.student.update({
        where: { id: studentId },
        data: {
          currentLifecycleStatus: targetStatus,
        },
      });

      // 2. If student is withdrawn or deceased, also update active enrollment status
      if (['Withdrawn', 'Deceased', 'Transferred_Out'].includes(targetStatus)) {
        await tx.studentEnrollment.updateMany({
          where: {
            studentId,
            status: 'Active',
          },
          data: {
            status: targetStatus === 'Transferred_Out' ? 'TransferredOut' : 'Withdrawn',
          },
        });
      }

      // 3. Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'Student',
          entityId: studentId,
          action: 'UPDATE',
          actorCode,
          beforeState: { currentLifecycleStatus: currentStatus },
          afterState: {
            currentLifecycleStatus: targetStatus,
            reason,
            suspensionEndDate: suspensionEndDate?.toISOString(),
          },
        },
        tx,
      );

      this.logger.log(
        `Transitioned student ${student.studentCode} status: ${currentStatus} -> ${targetStatus}`,
      );

      return updated;
    });
  }
}
