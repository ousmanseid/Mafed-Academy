import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { TeacherSubjectAssignmentService } from '../staff/teacher-subject-assignment.service.js';
import { AssessmentWeightingService } from './assessment-weighting.service.js';
import { Errors, OutboxEventType } from '@mafed/shared';
import { Prisma } from '@prisma/client';

export interface StudentScoreEntry {
  studentEnrollmentId: string;
  rawScore: number;
}

export interface SaveDraftMarksDto {
  examinationId: string;
  sectionId: string;
  subjectId: string;
  assessmentComponentId: string;
  employeeId: string;
  scores: StudentScoreEntry[];
}

export interface SubmitMarksForReviewDto {
  examinationId: string;
  sectionId: string;
  subjectId: string;
  employeeId: string;
}

/**
 * Enterprise Teacher Mark Entry & Draft Management Service
 * Source Authority: MOD-08, WF-07, IC-06, TC-032, TC-034, P-8, BR-017
 *
 * Rules:
 * - BR-017: Teachers can only enter marks for their assigned classes/subjects
 * - rawScore must be within [0, maxScore] (TC-034)
 * - P-8: Draft marks are never visible on student/parent portals
 * - Submitting marks locks student marks and transitions MarkSubmission to Submitted (EV-05)
 */
@Injectable()
export class MarkEntryService {
  private readonly logger = new Logger(MarkEntryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly outbox: OutboxService,
    private readonly teacherAssignment: TeacherSubjectAssignmentService,
    private readonly assessmentWeighting: AssessmentWeightingService,
  ) {}

  /**
   * Save draft marks for a component (TC-032, TC-034)
   */
  async saveDraftMarks(dto: SaveDraftMarksDto, userId: string) {
    const exam = await this.prisma.examination.findUnique({
      where: { id: dto.examinationId },
    });

    if (!exam) {
      throw Errors.notFound(`Examination ${dto.examinationId} not found.`);
    }

    if (exam.status === 'Closed' || exam.status === 'Completed') {
      throw Errors.conflict(`Cannot enter marks for ${exam.status} examination.`);
    }

    // Verify teacher assignment (BR-017)
    const isAssigned = await this.teacherAssignment.isTeacherAssigned(
      dto.employeeId,
      dto.sectionId,
      dto.subjectId,
      exam.academicYearId,
    );

    if (!isAssigned) {
      throw Errors.forbidden(
        `Teacher ${dto.employeeId} is not assigned to teach subject ${dto.subjectId} in section ${dto.sectionId}.`,
      );
    }

    const component = await this.prisma.assessmentComponent.findUnique({
      where: { id: dto.assessmentComponentId },
    });

    if (!component) {
      throw Errors.notFound(`Assessment component ${dto.assessmentComponentId} not found.`);
    }

    if (
      component.examinationId !== dto.examinationId ||
      component.subjectId !== dto.subjectId
    ) {
      throw Errors.validation('Assessment component does not match specified examination or subject.');
    }

    const maxScore = Number(component.maxScore);

    // Validate raw scores against maxScore (TC-034)
    for (const scoreEntry of dto.scores) {
      if (scoreEntry.rawScore < 0 || scoreEntry.rawScore > maxScore) {
        throw Errors.validation(
          `Raw score ${scoreEntry.rawScore} for enrollment ${scoreEntry.studentEnrollmentId} is out of range. Must be between 0 and ${maxScore}.`,
        );
      }
    }

    // Check if there is an active locked submission
    const existingSubmission = await this.prisma.markSubmission.findFirst({
      where: {
        examinationId: dto.examinationId,
        sectionId: dto.sectionId,
        subjectId: dto.subjectId,
      },
    });

    if (
      existingSubmission &&
      ['Submitted', 'SubjectApproved', 'GradeApproved', 'Published'].includes(existingSubmission.status)
    ) {
      throw Errors.conflict(
        `Marks for this examination subject are already in ${existingSubmission.status} state and cannot be modified.`,
      );
    }

    return await this.prisma.$transaction(async (tx) => {
      const savedMarks = [];

      for (const entry of dto.scores) {
        const mark = await tx.studentMark.upsert({
          where: {
            assessmentComponentId_studentEnrollmentId: {
              assessmentComponentId: dto.assessmentComponentId,
              studentEnrollmentId: entry.studentEnrollmentId,
            },
          },
          update: {
            rawScore: new Prisma.Decimal(entry.rawScore),
            enteredByUserId: userId,
            status: 'Draft',
          },
          create: {
            assessmentComponentId: dto.assessmentComponentId,
            studentEnrollmentId: entry.studentEnrollmentId,
            rawScore: new Prisma.Decimal(entry.rawScore),
            enteredByUserId: userId,
            status: 'Draft',
          },
        });
        savedMarks.push(mark);
      }

      await this.audit.log(
        {
          actorUserId: userId,
          action: 'DRAFT_MARKS_SAVED',
          entityType: 'AssessmentComponent',
          entityId: dto.assessmentComponentId,
          details: {
            examinationId: dto.examinationId,
            sectionId: dto.sectionId,
            subjectId: dto.subjectId,
            studentCount: savedMarks.length,
          },
        },
        tx,
      );

      return {
        count: savedMarks.length,
        componentId: dto.assessmentComponentId,
        marks: savedMarks,
      };
    });
  }

  /**
   * Submit marks for Department Head review (WF-07, EV-05)
   */
  async submitMarksForReview(dto: SubmitMarksForReviewDto, userId: string) {
    const exam = await this.prisma.examination.findUnique({
      where: { id: dto.examinationId },
    });

    if (!exam) {
      throw Errors.notFound(`Examination ${dto.examinationId} not found.`);
    }

    // Validate 100% component weighting before submission (BR-004)
    const weightingCheck = await this.assessmentWeighting.validateSubjectWeighting(
      dto.examinationId,
      dto.subjectId,
    );

    if (!weightingCheck.isValid) {
      throw Errors.validation(
        `Cannot submit marks: Total assessment component weight is ${weightingCheck.totalWeight}%, must equal exactly 100.00%.`,
      );
    }

    // Verify teacher assignment (BR-017)
    const isAssigned = await this.teacherAssignment.isTeacherAssigned(
      dto.employeeId,
      dto.sectionId,
      dto.subjectId,
      exam.academicYearId,
    );

    if (!isAssigned) {
      throw Errors.forbidden('Only the assigned subject teacher can submit marks for review.');
    }

    // Fetch enrolled active students in section
    const enrollments = await this.prisma.studentEnrollment.findMany({
      where: { sectionId: dto.sectionId, status: 'Active' },
    });

    if (enrollments.length === 0) {
      throw Errors.validation('No active students found in section.');
    }

    // Fetch all components for this exam/subject
    const components = await this.prisma.assessmentComponent.findMany({
      where: { examinationId: dto.examinationId, subjectId: dto.subjectId },
    });

    if (components.length === 0) {
      throw Errors.validation('No assessment components are configured for this subject and examination.');
    }

    return await this.prisma.$transaction(async (tx) => {
      // Find latest MarkSubmission (ordered newest first to preserve version history across returns)
      const latestSubmission = await tx.markSubmission.findFirst({
        where: {
          examinationId: dto.examinationId,
          sectionId: dto.sectionId,
          subjectId: dto.subjectId,
        },
        orderBy: { createdAt: 'desc' },
      });

      if (latestSubmission && !['Draft', 'ReturnedToTeacher'].includes(latestSubmission.status)) {
        throw Errors.conflict(`Marks already submitted with status: ${latestSubmission.status}`);
      }

      let submission: any;
      if (!latestSubmission || latestSubmission.status === 'ReturnedToTeacher') {
        // Preserve returned submission snapshot & approvals immutably by creating a new version
        submission = await tx.markSubmission.create({
          data: {
            examinationId: dto.examinationId,
            sectionId: dto.sectionId,
            subjectId: dto.subjectId,
            submittedByUserId: userId,
            status: 'Submitted',
            submittedAt: new Date(),
          },
        });
      } else {
        if (typeof (tx as any).markSubmissionLine?.deleteMany === 'function') {
          await (tx as any).markSubmissionLine.deleteMany({
            where: { markSubmissionId: latestSubmission.id },
          });
        }
        submission = await tx.markSubmission.update({
          where: { id: latestSubmission.id },
          data: {
            status: 'Submitted',
            submittedByUserId: userId,
            submittedAt: new Date(),
          },
        });
      }

      // Calculate weighted score per student and generate lines
      const submissionLines = [];
      for (const enrollment of enrollments) {
        let studentWeightedTotal = 0;
        const breakdown: Record<string, any> = {};
        const missingComponents: string[] = [];

        for (const comp of components) {
          const mark = await tx.studentMark.findUnique({
            where: {
              assessmentComponentId_studentEnrollmentId: {
                assessmentComponentId: comp.id,
                studentEnrollmentId: enrollment.id,
              },
            },
          });

          if (!mark) {
            missingComponents.push(comp.name);
          }
          const rawScore = mark ? Number(mark.rawScore) : 0;
          const maxScore = Number(comp.maxScore);
          const weight = Number(comp.weightPercent);
          const componentWeighted = (rawScore / maxScore) * weight;

          studentWeightedTotal += componentWeighted;
          breakdown[comp.id] = {
            name: comp.name,
            rawScore,
            maxScore,
            weight,
            weightedScore: Math.round(componentWeighted * 100) / 100,
          };

          // Lock individual student mark
          if (mark) {
            await tx.studentMark.update({
              where: { id: mark.id },
              data: { status: 'LockedInSubmission' },
            });
          }
        }

        if (missingComponents.length > 0) {
          throw Errors.validation(
            `Missing marks for ${enrollment.id}: ${missingComponents.join(', ')}.`,
          );
        }

        const totalScore = Math.round(studentWeightedTotal * 100) / 100;

        // Upsert MarkSubmissionLine
        const line = await tx.markSubmissionLine.create({
          data: {
            markSubmissionId: submission.id,
            studentEnrollmentId: enrollment.id,
            totalWeightedScore: new Prisma.Decimal(totalScore),
            componentBreakdown: breakdown,
          },
        });
        submissionLines.push(line);
      }

      // Emit Outbox Event EV-05: marks.submitted
      await this.outbox.emit(
        {
          eventType: OutboxEventType.EV_05A_MARKS_SUBMITTED,
          aggregateType: 'mark_submission',
          aggregateId: submission.id,
          payload: {
            markSubmissionId: submission.id,
            examinationId: dto.examinationId,
            sectionId: dto.sectionId,
            subjectId: dto.subjectId,
            studentCount: submissionLines.length,
            submittedByUserId: userId,
          },
        },
        tx,
      );

      await this.audit.log(
        {
          actorUserId: userId,
          action: 'MARKS_SUBMITTED_FOR_REVIEW',
          entityType: 'MarkSubmission',
          entityId: submission.id,
          details: {
            studentCount: submissionLines.length,
          },
        },
        tx,
      );

      this.logger.log(`Marks submitted for review: submission ${submission.id} (${submissionLines.length} students)`);

      return {
        submission,
        totalLines: submissionLines.length,
      };
    });
  }
}
