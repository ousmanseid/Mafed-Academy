import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { LeadershipAppointmentService } from '../staff/leadership-appointment.service.js';
import { Errors } from '@mafed/shared';

export interface ReviewSubjectMarksDto {
  markSubmissionId: string;
  decision: 'Approved' | 'Returned';
  comments?: string;
  appointmentId?: string;
}

export interface ReviewGradeMarksDto {
  markSubmissionId: string;
  decision: 'Approved' | 'Returned';
  comments?: string;
  appointmentId?: string;
}

/**
 * Enterprise Mark Verification & Sequential Tier Approval Service
 * Source Authority: MOD-08, WF-07, BR-018, IC-05, SC-06, TC-033, TC-037, UAT-04
 *
 * Enforces institutional review workflow:
 * - Tier 1: Department Head Review (SubjectApproved or ReturnedToTeacher)
 * - Tier 2: Head of Grade Review (GradeApproved or ReturnedToTeacher)
 * - Separation of Duties (IC-05, SC-06): Approver CANNOT approve their own submitted marks
 * - Returned marks require mandatory feedback and unlock marks for teacher editing
 */
@Injectable()
export class MarkVerificationService {
  private readonly logger = new Logger(MarkVerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly appointmentService: LeadershipAppointmentService,
  ) {}

  /**
   * Tier 1: Department Head Review of Subject Marks (BR-018, IC-05, TC-037)
   */
  async reviewDepartmentSubjectMarks(dto: ReviewSubjectMarksDto, approverUserId: string) {
    const submission = await this.prisma.markSubmission.findUnique({
      where: { id: dto.markSubmissionId },
    });

    if (!submission) {
      throw Errors.notFound(`Mark submission ${dto.markSubmissionId} not found.`);
    }

    if (submission.status !== 'Submitted') {
      throw Errors.conflict(
        `Mark submission cannot be reviewed in status '${submission.status}'. Expected 'Submitted'.`,
      );
    }

    // Separation of Duties IC-05 & SC-06: Approver cannot approve own marks (TC-037, UAT-04)
    if (submission.submittedByUserId === approverUserId) {
      throw Errors.forbidden(
        'Separation of duties violation: Department Head cannot approve their own submitted marks (IC-05, SC-06).',
      );
    }

    // Returned decision requires mandatory comments/feedback
    if (dto.decision === 'Returned' && (!dto.comments || dto.comments.trim().length === 0)) {
      throw Errors.validation('Mandatory comments/feedback must be provided when returning marks to teacher.');
    }

    return await this.prisma.$transaction(async (tx) => {
      const newStatus = dto.decision === 'Approved' ? 'SubjectApproved' : 'ReturnedToTeacher';

      const updatedSubmission = await tx.markSubmission.update({
        where: { id: dto.markSubmissionId },
        data: {
          status: newStatus,
        },
      });

      // Record MarkApproval audit row
      const approval = await tx.markApproval.create({
        data: {
          markSubmissionId: dto.markSubmissionId,
          approvalStage: 'DepartmentHead',
          approverUserId,
          appointmentId: dto.appointmentId || null,
          decision: dto.decision,
          comments: dto.comments?.trim() || null,
        },
      });

      // If returned to teacher, unlock student marks back to Draft (strictly scoped to submitted section)
      if (dto.decision === 'Returned') {
        const components = await tx.assessmentComponent.findMany({
          where: {
            examinationId: submission.examinationId,
            subjectId: submission.subjectId,
          },
        });
        const compIds = components.map((c) => c.id);

        await tx.studentMark.updateMany({
          where: {
            assessmentComponentId: { in: compIds },
            ...(submission.sectionId ? { studentEnrollment: { sectionId: submission.sectionId } } : {}),
            status: 'LockedInSubmission',
          },
          data: {
            status: 'Draft',
          },
        });
      }

      await this.audit.log(
        {
          actorUserId: approverUserId,
          action: `DEPT_HEAD_MARKS_${dto.decision.toUpperCase()}`,
          entityType: 'MarkSubmission',
          entityId: dto.markSubmissionId,
          details: {
            previousStatus: submission.status,
            newStatus,
            decision: dto.decision,
            comments: dto.comments,
          },
        },
        tx,
      );

      this.logger.log(`Department Head ${approverUserId} ${dto.decision} submission ${dto.markSubmissionId}`);

      return {
        submission: updatedSubmission,
        approval,
      };
    });
  }

  /**
   * Tier 2: Head of Grade Review of Grade Results (BR-018, IC-05, TC-033)
   */
  async reviewHeadOfGradeMarks(dto: ReviewGradeMarksDto, approverUserId: string) {
    const submission = await this.prisma.markSubmission.findUnique({
      where: { id: dto.markSubmissionId },
    });

    if (!submission) {
      throw Errors.notFound(`Mark submission ${dto.markSubmissionId} not found.`);
    }

    if (submission.status !== 'SubjectApproved') {
      throw Errors.conflict(
        `Mark submission cannot be reviewed by Head of Grade in status '${submission.status}'. Expected 'SubjectApproved'.`,
      );
    }

    // Separation of Duties IC-05 & SC-06
    if (submission.submittedByUserId === approverUserId) {
      throw Errors.forbidden(
        'Separation of duties violation: Head of Grade cannot approve their own submitted marks (IC-05, SC-06).',
      );
    }

    if (dto.decision === 'Returned' && (!dto.comments || dto.comments.trim().length === 0)) {
      throw Errors.validation('Mandatory comments must be provided when returning marks.');
    }

    return await this.prisma.$transaction(async (tx) => {
      const newStatus = dto.decision === 'Approved' ? 'GradeApproved' : 'ReturnedToTeacher';

      const updatedSubmission = await tx.markSubmission.update({
        where: { id: dto.markSubmissionId },
        data: {
          status: newStatus,
        },
      });

      const approval = await tx.markApproval.create({
        data: {
          markSubmissionId: dto.markSubmissionId,
          approvalStage: 'HeadOfGrade',
          approverUserId,
          appointmentId: dto.appointmentId || null,
          decision: dto.decision,
          comments: dto.comments?.trim() || null,
        },
      });

      if (dto.decision === 'Returned') {
        const components = await tx.assessmentComponent.findMany({
          where: {
            examinationId: submission.examinationId,
            subjectId: submission.subjectId,
          },
        });
        const compIds = components.map((c) => c.id);

        await tx.studentMark.updateMany({
          where: {
            assessmentComponentId: { in: compIds },
            ...(submission.sectionId ? { studentEnrollment: { sectionId: submission.sectionId } } : {}),
            status: 'LockedInSubmission',
          },
          data: {
            status: 'Draft',
          },
        });
      }

      await this.audit.log(
        {
          actorUserId: approverUserId,
          action: `HEAD_OF_GRADE_MARKS_${dto.decision.toUpperCase()}`,
          entityType: 'MarkSubmission',
          entityId: dto.markSubmissionId,
          details: {
            previousStatus: submission.status,
            newStatus,
            decision: dto.decision,
            comments: dto.comments,
          },
        },
        tx,
      );

      this.logger.log(`Head of Grade ${approverUserId} ${dto.decision} submission ${dto.markSubmissionId}`);

      return {
        submission: updatedSubmission,
        approval,
      };
    });
  }

  /**
   * Get approval history for a mark submission
   */
  async getSubmissionApprovals(markSubmissionId: string) {
    const submission = await this.prisma.markSubmission.findUnique({
      where: { id: markSubmissionId },
      include: {
        markApprovals: {
          orderBy: { createdAt: 'asc' },
        },
        markSubmissionLines: true,
      },
    });

    if (!submission) {
      throw Errors.notFound(`Mark submission ${markSubmissionId} not found.`);
    }

    return submission;
  }
}
