import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { LeadershipAppointmentService } from '../staff/leadership-appointment.service.js';
import { MarksWorkflowNotifierService } from './marks-workflow-notifier.service.js';
import { Errors } from '@mafed/shared';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { addisTodayDateOnly } from '../common/date-only.js';

function assertSubmissionId(id: unknown): asserts id is string {
  if (typeof id !== 'string' || !id.trim()) {
    throw Errors.validation('markSubmissionId is required.');
  }
}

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
 * Source Authority: MOD-08, WF-06/WF-07, BR-018, IC-05, IC-11, SC-06, TC-033, TC-037, UAT-04
 *
 * Chain (docs/WORKFLOWS.md WF-06):
 *   Draft -> Submitted (teacher)
 *   Submitted | ReturnedToDeptHead -> SubjectApproved | ReturnedToTeacher (Department Head)
 *   SubjectApproved -> GradeApproved | ReturnedToDeptHead (Head of Grade)
 *   GradeApproved -> Published (Registrar, MarksLockService) | ReturnedToDeptHead (Registrar return)
 *
 * - Every reviewer must hold an ACTIVE appointment whose scope covers the submission
 *   (Department Head: subject's department; Head of Grade: section's grade) — enforced here, so
 *   no route can bypass it (IC-11).
 * - Separation of duties: a reviewer can never approve marks they submitted (IC-05, SC-06).
 * - Status transitions are compare-and-set, so two concurrent reviewers cannot both act.
 * - Only a return to the teacher unlocks the student marks for editing.
 */
@Injectable()
export class MarkVerificationService {
  private readonly logger = new Logger(MarkVerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly appointmentService: LeadershipAppointmentService,
    @Optional() private readonly notifier?: MarksWorkflowNotifierService,
  ) {}

  /**
   * Resolves the reviewer's active appointment that covers this submission, or throws.
   */
  private async resolveScopedAppointment(
    stage: 'DepartmentHead' | 'HeadOfGrade',
    approverUserId: string,
    submission: { subjectId: string; sectionId: string },
    requestedAppointmentId?: string,
  ): Promise<string> {
    const user = await this.prisma.userAccount.findUnique({
      where: { id: approverUserId },
      select: { personId: true },
    });
    if (!user) throw Errors.forbidden('Reviewer account not found.');

    let scope: { departmentId?: string; gradeId?: string } = {};
    if (stage === 'DepartmentHead') {
      const subject = await this.prisma.subject.findUnique({
        where: { id: submission.subjectId },
        select: { departmentId: true },
      });
      if (!subject) throw Errors.notFound('Subject for this submission was not found.');
      scope = { departmentId: subject.departmentId };
    } else {
      const section = await this.prisma.section.findUnique({
        where: { id: submission.sectionId },
        select: { gradeId: true },
      });
      if (!section) throw Errors.notFound('Section for this submission was not found.');
      scope = { gradeId: section.gradeId };
    }

    const today = addisTodayDateOnly();
    const appointment = await this.prisma.appointment.findFirst({
      where: {
        ...(requestedAppointmentId ? { id: requestedAppointmentId } : {}),
        appointmentType: stage,
        status: 'Active',
        startDate: { lte: today },
        endDate: { gte: today },
        employee: { personId: user.personId },
        ...scope,
      },
      select: { id: true },
    });
    if (!appointment) {
      throw Errors.forbidden(
        stage === 'DepartmentHead'
          ? 'Department Head may only review submissions within their appointed department.'
          : 'Head of Grade may only review submissions belonging to their appointed grade.',
        stage === 'DepartmentHead' ? 'DEPARTMENT_SCOPE_MISMATCH' : 'GRADE_SCOPE_MISMATCH',
      );
    }
    return appointment.id;
  }

  private async unlockMarksForTeacher(
    tx: any,
    submission: { examinationId: string; subjectId: string; sectionId: string },
  ) {
    const components = await tx.assessmentComponent.findMany({
      where: { examinationId: submission.examinationId, subjectId: submission.subjectId },
      select: { id: true },
    });
    await tx.studentMark.updateMany({
      where: {
        assessmentComponentId: { in: components.map((c: { id: string }) => c.id) },
        studentEnrollment: { sectionId: submission.sectionId },
        status: 'LockedInSubmission',
      },
      data: { status: 'Draft' },
    });
  }

  private async transition(
    tx: any,
    id: string,
    fromStatuses: string[],
    toStatus: string,
  ) {
    const res = await tx.markSubmission.updateMany({
      where: { id, status: { in: fromStatuses } },
      data: { status: toStatus },
    });
    if (res.count !== 1) {
      throw Errors.conflict('This mark submission was already reviewed by someone else. Refresh and try again.');
    }
    return tx.markSubmission.findUnique({ where: { id } });
  }

  /**
   * Tier 1: Department Head Review of Subject Marks (BR-018, IC-05, TC-037)
   */
  async reviewDepartmentSubjectMarks(dto: ReviewSubjectMarksDto, approverUserId: string) {
    assertSubmissionId(dto.markSubmissionId);
    const submission = await this.prisma.markSubmission.findUnique({
      where: { id: dto.markSubmissionId },
    });

    if (!submission) {
      throw Errors.notFound(`Mark submission ${dto.markSubmissionId} not found.`);
    }

    const reviewable = ['Submitted', 'ReturnedToDeptHead'];
    if (!reviewable.includes(submission.status)) {
      throw Errors.conflict(
        `Mark submission cannot be reviewed in status '${submission.status}'. Expected 'Submitted' or 'ReturnedToDeptHead'.`,
      );
    }

    // Separation of Duties IC-05 & SC-06: Approver cannot approve own marks (TC-037, UAT-04)
    if (submission.submittedByUserId === approverUserId) {
      throw Errors.forbidden(
        'Separation of duties violation: Department Head cannot approve their own submitted marks (IC-05, SC-06).',
      );
    }

    if (dto.decision === 'Returned' && (!dto.comments || dto.comments.trim().length === 0)) {
      throw Errors.validation('Mandatory comments/feedback must be provided when returning marks to teacher.');
    }

    const appointmentId = await this.resolveScopedAppointment(
      'DepartmentHead',
      approverUserId,
      submission,
      dto.appointmentId,
    );

    const result = await this.prisma.$transaction(async (tx) => {
      const newStatus = dto.decision === 'Approved' ? 'SubjectApproved' : 'ReturnedToTeacher';
      const updatedSubmission = await this.transition(tx, submission.id, reviewable, newStatus);

      const approval = await tx.markApproval.create({
        data: {
          markSubmissionId: dto.markSubmissionId,
          approvalStage: 'DepartmentHead',
          approverUserId,
          appointmentId,
          decision: dto.decision,
          comments: dto.comments?.trim() || null,
        },
      });

      if (dto.decision === 'Returned') {
        await this.unlockMarksForTeacher(tx, submission);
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
            appointmentId,
          },
        },
        tx,
      );

      return { submission: updatedSubmission, approval };
    });

    this.logger.log(`Department Head ${approverUserId} ${dto.decision} submission ${dto.markSubmissionId}`);
    await this.notifier?.notifyStep(
      dto.markSubmissionId,
      dto.decision === 'Approved' ? 'DeptApproved' : 'DeptReturned',
      dto.comments,
    );
    bumpSyncEpoch('academics');
    bumpSyncEpoch('results');
    return result;
  }

  /**
   * Tier 2: Head of Grade Review of Grade Results (BR-018, IC-05, TC-033).
   * A return goes back to the Department Head (WF-06), who either re-approves or returns to the teacher.
   */
  async reviewHeadOfGradeMarks(dto: ReviewGradeMarksDto, approverUserId: string) {
    assertSubmissionId(dto.markSubmissionId);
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

    if (submission.submittedByUserId === approverUserId) {
      throw Errors.forbidden(
        'Separation of duties violation: Head of Grade cannot approve their own submitted marks (IC-05, SC-06).',
      );
    }

    // Also block dual-appointment self-review: the user who approved Stage 1 (DepartmentHead) cannot also approve Stage 2 (HeadOfGrade).
    if (dto.decision === 'Approved' && typeof (this.prisma as any).markApproval?.findFirst === 'function') {
      const priorStageApproval = await this.prisma.markApproval.findFirst({
        where: {
          markSubmissionId: dto.markSubmissionId,
          approvalStage: 'DepartmentHead',
          decision: 'Approved',
          approverUserId,
        },
        select: { id: true },
      });
      if (priorStageApproval) {
        throw Errors.forbidden(
          'Separation of duties violation: the Department Head who approved Stage 1 cannot also approve Stage 2 as Head of Grade on the same submission (IC-05).',
        );
      }
    }

    if (dto.decision === 'Returned' && (!dto.comments || dto.comments.trim().length === 0)) {
      throw Errors.validation('Mandatory comments must be provided when returning marks.');
    }

    const appointmentId = await this.resolveScopedAppointment(
      'HeadOfGrade',
      approverUserId,
      submission,
      dto.appointmentId,
    );

    const result = await this.prisma.$transaction(async (tx) => {
      const newStatus = dto.decision === 'Approved' ? 'GradeApproved' : 'ReturnedToDeptHead';
      const updatedSubmission = await this.transition(tx, submission.id, ['SubjectApproved'], newStatus);

      const approval = await tx.markApproval.create({
        data: {
          markSubmissionId: dto.markSubmissionId,
          approvalStage: 'HeadOfGrade',
          approverUserId,
          appointmentId,
          decision: dto.decision,
          comments: dto.comments?.trim() || null,
        },
      });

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
            appointmentId,
          },
        },
        tx,
      );

      return { submission: updatedSubmission, approval };
    });

    this.logger.log(`Head of Grade ${approverUserId} ${dto.decision} submission ${dto.markSubmissionId}`);
    await this.notifier?.notifyStep(
      dto.markSubmissionId,
      dto.decision === 'Approved' ? 'GradeApproved' : 'GradeReturned',
      dto.comments,
    );
    bumpSyncEpoch('academics');
    bumpSyncEpoch('results');
    return result;
  }

  /**
   * Registrar final-approval stage: return a GradeApproved package that is incorrect.
   * It goes back to the Department Head (who can re-approve or return to the teacher).
   * The Registrar's approval itself is the publication (MarksLockService.publishExaminationResults).
   */
  async registrarReturn(markSubmissionId: string, registrarUserId: string, comments: string) {
    assertSubmissionId(markSubmissionId);
    if (!comments || comments.trim().length < 5) {
      throw Errors.validation('A reason (at least 5 characters) is required to return results.');
    }
    const submission = await this.prisma.markSubmission.findUnique({ where: { id: markSubmissionId } });
    if (!submission) throw Errors.notFound(`Mark submission ${markSubmissionId} not found.`);
    if (submission.status !== 'GradeApproved') {
      throw Errors.conflict(
        `Only Head-of-Grade-approved results can be returned by the Registrar (current status '${submission.status}').`,
      );
    }
    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await this.transition(tx, markSubmissionId, ['GradeApproved'], 'ReturnedToDeptHead');
      const approval = await tx.markApproval.create({
        data: {
          markSubmissionId,
          approvalStage: 'Registrar',
          approverUserId: registrarUserId,
          decision: 'Returned',
          comments: comments.trim(),
        },
      });
      await this.audit.log(
        {
          actorUserId: registrarUserId,
          action: 'REGISTRAR_RESULTS_RETURNED',
          entityType: 'MarkSubmission',
          entityId: markSubmissionId,
          details: { previousStatus: 'GradeApproved', newStatus: 'ReturnedToDeptHead', comments },
        },
        tx,
      );
      return { submission: updated, approval };
    });
    await this.notifier?.notifyStep(markSubmissionId, 'RegistrarReturned', comments);
    bumpSyncEpoch('academics');
    bumpSyncEpoch('results');
    return result;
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
