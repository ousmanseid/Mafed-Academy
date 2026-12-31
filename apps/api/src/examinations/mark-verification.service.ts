import { Injectable, Logger, Optional } from '@nestjs/common';
import type { MarkSubmission } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { LeadershipAppointmentService } from '../staff/leadership-appointment.service.js';
import { MarksWorkflowNotifierService } from './marks-workflow-notifier.service.js';
import { Errors } from '@mafed/shared';
import { directorReviewStages } from './director-review.js';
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
 * - When that leaves nobody for a step (the head entered the marks, or one person is both heads), the Director
 *   decides that step instead; a Director's return goes straight to the teacher.
 * - Status transitions are compare-and-set, so two concurrent reviewers cannot both act.
 * - Only a return to the teacher unlocks the student marks for editing.
 */
/**
 * What a server-side caller has just read and checked itself, so it is not read again: the sheet, and the reviewer's
 * active appointment that covers it. The status is still compared and set inside the transaction.
 */
export interface CheckedReview {
  submission: MarkSubmission;
  appointmentId: string;
}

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
    // The reviewer, the scope of the sheet and the reviewer's active appointments are read together.
    const today = addisTodayDateOnly();
    const [user, subject, section, appointments] = await Promise.all([
      this.prisma.userAccount.findUnique({ where: { id: approverUserId }, select: { personId: true } }),
      stage === 'DepartmentHead'
        ? this.prisma.subject.findUnique({ where: { id: submission.subjectId }, select: { departmentId: true } })
        : null,
      stage === 'HeadOfGrade'
        ? this.prisma.section.findUnique({ where: { id: submission.sectionId }, select: { gradeId: true } })
        : null,
      this.prisma.appointment.findMany({
        where: {
          ...(requestedAppointmentId ? { id: requestedAppointmentId } : {}),
          appointmentType: stage,
          status: 'Active',
          startDate: { lte: today },
          endDate: { gte: today },
          employee: { person: { userAccount: { id: approverUserId } } },
        },
        select: { id: true, departmentId: true, gradeId: true },
        take: 100,
      }),
    ]);
    if (!user) throw Errors.forbidden('Reviewer account not found.');
    if (stage === 'DepartmentHead' && !subject) throw Errors.notFound('Subject for this submission was not found.');
    if (stage === 'HeadOfGrade' && !section) throw Errors.notFound('Section for this submission was not found.');
    const appointment = appointments.find((a) =>
      stage === 'DepartmentHead' ? a.departmentId === subject!.departmentId : a.gradeId === section!.gradeId,
    );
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
    await tx.studentMark.updateMany({
      where: {
        assessmentComponent: { examinationId: submission.examinationId, subjectId: submission.subjectId },
        studentEnrollment: { sectionId: submission.sectionId },
        status: 'LockedInSubmission',
      },
      data: { status: 'Draft' },
    });
  }

  /** Compare-and-set on the status; returns the row as it now stands (a review changes nothing but the status). */
  private async transition<T extends { id: string }>(
    tx: any,
    submission: T,
    fromStatuses: string[],
    toStatus: string,
  ): Promise<T & { status: string }> {
    const res = await tx.markSubmission.updateMany({
      where: { id: submission.id, status: { in: fromStatuses } },
      data: { status: toStatus },
    });
    if (res.count !== 1) {
      throw Errors.conflict('This mark submission was already reviewed by someone else. Refresh and try again.');
    }
    return { ...submission, status: toStatus };
  }

  /**
   * Tier 1: Department Head Review of Subject Marks (BR-018, IC-05, TC-037)
   */
  async reviewDepartmentSubjectMarks(dto: ReviewSubjectMarksDto, approverUserId: string, checked?: CheckedReview) {
    assertSubmissionId(dto.markSubmissionId);
    const submission =
      checked?.submission ??
      (await this.prisma.markSubmission.findUnique({
        where: { id: dto.markSubmissionId },
      }));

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
        'Separation of duties violation: Department Head cannot approve their own submitted marks (IC-05, SC-06). The Director approves them.',
      );
    }

    if (dto.decision === 'Returned' && (!dto.comments || dto.comments.trim().length === 0)) {
      throw Errors.validation('Mandatory comments/feedback must be provided when returning marks to teacher.');
    }

    const appointmentId =
      checked?.appointmentId ??
      (await this.resolveScopedAppointment('DepartmentHead', approverUserId, submission, dto.appointmentId));

    const result = await this.prisma.$transaction(async (tx) => {
      const newStatus = dto.decision === 'Approved' ? 'SubjectApproved' : 'ReturnedToTeacher';
      const updatedSubmission = await this.transition(tx, submission, reviewable, newStatus);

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
    // Best effort (the notifier logs its own failures): the reviewer does not wait for the notices.
    void this.notifier?.notifyStep(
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
  async reviewHeadOfGradeMarks(dto: ReviewGradeMarksDto, approverUserId: string, checked?: CheckedReview) {
    assertSubmissionId(dto.markSubmissionId);
    // With `checked`, the caller has already ruled out that this reviewer approved the sheet as Department Head.
    const [submission, priorStageApproval] = checked ? [checked.submission, null] : await Promise.all([
      this.prisma.markSubmission.findUnique({ where: { id: dto.markSubmissionId } }),
      dto.decision === 'Approved' && typeof (this.prisma as any).markApproval?.findFirst === 'function'
        ? this.prisma.markApproval.findFirst({
            where: {
              markSubmissionId: dto.markSubmissionId,
              approvalStage: 'DepartmentHead',
              decision: 'Approved',
              approverUserId,
            },
            select: { id: true },
          })
        : null,
    ]);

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
        'Separation of duties violation: Head of Grade cannot approve their own submitted marks (IC-05, SC-06). The Director approves them.',
      );
    }

    // Also block dual-appointment self-review: the user who approved Stage 1 (DepartmentHead) cannot also approve Stage 2 (HeadOfGrade).
    if (priorStageApproval) {
      throw Errors.forbidden(
        'Separation of duties violation: the Department Head who approved Stage 1 cannot also approve Stage 2 as Head of Grade on the same submission (IC-05). The Director approves it.',
      );
    }

    if (dto.decision === 'Returned' && (!dto.comments || dto.comments.trim().length === 0)) {
      throw Errors.validation('Mandatory comments must be provided when returning marks.');
    }

    const appointmentId =
      checked?.appointmentId ??
      (await this.resolveScopedAppointment('HeadOfGrade', approverUserId, submission, dto.appointmentId));

    const result = await this.prisma.$transaction(async (tx) => {
      const newStatus = dto.decision === 'Approved' ? 'GradeApproved' : 'ReturnedToDeptHead';
      const updatedSubmission = await this.transition(tx, submission, ['SubjectApproved'], newStatus);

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
    void this.notifier?.notifyStep(
      dto.markSubmissionId,
      dto.decision === 'Approved' ? 'GradeApproved' : 'GradeReturned',
      dto.comments,
    );
    bumpSyncEpoch('academics');
    bumpSyncEpoch('results');
    return result;
  }

  /**
   * The Director decides a step whose own reviewer may not (IC-05): the Department Head's or the Head of Grade's.
   * An approval moves the sheet on exactly as that reviewer's would; a return goes to the teacher who entered it.
   */
  async reviewAsDirector(dto: { markSubmissionId: string; decision: 'Approved' | 'Returned'; comments?: string }, directorUserId: string) {
    assertSubmissionId(dto.markSubmissionId);
    if (dto.decision !== 'Approved' && dto.decision !== 'Returned') throw Errors.validation('Choose to approve or return the marks.');
    const comments = typeof dto.comments === 'string' ? dto.comments.trim() : '';
    if (dto.decision === 'Returned' && !comments) throw Errors.validation('Write what the teacher must correct.');
    const [submission, stages] = await Promise.all([
      this.prisma.markSubmission.findUnique({ where: { id: dto.markSubmissionId } }),
      directorReviewStages(this.prisma, [dto.markSubmissionId]),
    ]);
    if (!submission) throw Errors.notFound('This mark sheet was not found.');
    if (submission.submittedByUserId === directorUserId) {
      throw Errors.forbidden('You entered these marks yourself, so you cannot approve them (IC-05, SC-06).');
    }
    const stage = stages.get(submission.id);
    if (!stage) {
      throw Errors.conflict('These marks are not waiting for the Director. Refresh and try again.', 'NOT_WAITING_FOR_DIRECTOR');
    }

    const forDepartment = stage === 'DepartmentHead';
    const newStatus = dto.decision === 'Returned' ? 'ReturnedToTeacher' : forDepartment ? 'SubjectApproved' : 'GradeApproved';
    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await this.transition(tx, submission, [submission.status], newStatus);
      const approval = await tx.markApproval.create({
        data: {
          markSubmissionId: submission.id,
          // Its own stage, so the Director is never shown or printed as the Department Head or Head of Grade.
          approvalStage: forDepartment ? 'DirectorForDepartment' : 'DirectorForGrade',
          approverUserId: directorUserId,
          decision: dto.decision,
          comments: comments || null,
        },
      });
      if (dto.decision === 'Returned') await this.unlockMarksForTeacher(tx, submission);
      await this.audit.log(
        {
          actorUserId: directorUserId,
          action: `DIRECTOR_MARKS_${dto.decision.toUpperCase()}`,
          entityType: 'MarkSubmission',
          entityId: submission.id,
          details: { previousStatus: submission.status, newStatus, decision: dto.decision, comments: comments || null, insteadOf: stage },
        },
        tx,
      );
      return { submission: updated, approval };
    });
    this.logger.log(`Director ${directorUserId} ${dto.decision} submission ${submission.id} instead of the ${stage}`);
    void this.notifier?.notifyStep(
      submission.id,
      dto.decision === 'Returned' ? 'DirectorReturned' : forDepartment ? 'DirectorApprovedDept' : 'DirectorApprovedGrade',
      comments || null,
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
      const updated = await this.transition(tx, submission, ['GradeApproved'], 'ReturnedToDeptHead');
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
    void this.notifier?.notifyStep(markSubmissionId, 'RegistrarReturned', comments);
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
