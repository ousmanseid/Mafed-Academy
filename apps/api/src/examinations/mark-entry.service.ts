import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { TeacherSubjectAssignmentService } from '../staff/teacher-subject-assignment.service.js';
import { AssessmentWeightingService } from './assessment-weighting.service.js';
import { MarksWorkflowNotifierService } from './marks-workflow-notifier.service.js';
import { Errors, OutboxEventType } from '@mafed/shared';
import { Prisma } from '@prisma/client';
import { semesterForTerm, type AcademicSemester } from '../academics/course-enrollment.js';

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
    @Optional() private readonly notifier?: MarksWorkflowNotifierService,
  ) {}

  /**
   * Validates that the section belongs to the examination's academic year and grade, and resolves
   * the course semester assessed by the examination's term (null when the term is unmappable).
   */
  private async resolveExamCourseContext(
    exam: { id: string; academicYearId: string; gradeId?: string | null; termId?: string | null },
    sectionId: string,
  ): Promise<{ semester: AcademicSemester | null }> {
    const [section, term] = await Promise.all([
      this.prisma.section.findUnique({
        where: { id: sectionId },
        select: { id: true, academicYearId: true, gradeId: true },
      }),
      exam.termId
        ? this.prisma.term.findUnique({
            where: { id: exam.termId },
            select: { name: true, sequenceNo: true, academicYearId: true },
          })
        : Promise.resolve(null),
    ]);
    if (!section) {
      throw Errors.notFound(`Section ${sectionId} not found.`);
    }
    if (section.academicYearId !== exam.academicYearId) {
      throw Errors.validation('The section does not belong to the examination academic year.');
    }
    if (exam.gradeId && section.gradeId !== exam.gradeId) {
      throw Errors.validation('The section does not belong to the examination grade.');
    }
    if (term && term.academicYearId !== exam.academicYearId) {
      throw Errors.validation('The examination term does not belong to the examination academic year.');
    }
    return { semester: semesterForTerm(term) };
  }

  /** Enrollments eligible for marks: active in the exam year/section and registered in the course (+semester). */
  private courseEligibilityWhere(
    exam: { academicYearId: string },
    sectionId: string,
    subjectId: string,
    semester: AcademicSemester | null,
  ) {
    return {
      academicYearId: exam.academicYearId,
      sectionId,
      status: { in: ['Active', 'Repeating'] },
      courseRegistrations: {
        some: { subjectId, status: 'Registered', ...(semester ? { semester } : {}) },
      },
    };
  }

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

    // Integrity: the section must belong to the exam's year/grade, and marks may only be recorded
    // for students actively enrolled in this section for that year AND registered in this course
    // for the semester the examination term assesses (BR-017 / course enrollment).
    const { semester } = await this.resolveExamCourseContext(exam, dto.sectionId);
    const enrollmentIds = Array.from(new Set(dto.scores.map((s) => s.studentEnrollmentId)));
    if (enrollmentIds.length !== dto.scores.length) {
      throw Errors.validation('Each student may appear only once per mark entry submission.');
    }
    if (enrollmentIds.length > 0) {
      const eligible = await this.prisma.studentEnrollment.findMany({
        where: {
          id: { in: enrollmentIds },
          ...this.courseEligibilityWhere(exam, dto.sectionId, dto.subjectId, semester),
        },
        select: { id: true },
      });
      const eligibleSet = new Set(eligible.map((e) => e.id));
      const rejected = enrollmentIds.filter((id) => !eligibleSet.has(id));
      if (rejected.length > 0) {
        throw Errors.forbidden(
          `${rejected.length} student enrollment(s) are not registered in this course${semester ? ` for ${semester}` : ''} for the assigned section and academic year.`,
          'STUDENT_NOT_ENROLLED_IN_COURSE',
        );
      }
    }

    // Check if there is an active locked submission
    // Newest version wins: an old ReturnedToTeacher row must not mask a newer locked submission.
    const existingSubmission = await this.prisma.markSubmission.findFirst({
      where: {
        examinationId: dto.examinationId,
        sectionId: dto.sectionId,
        subjectId: dto.subjectId,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existingSubmission && !['Draft', 'ReturnedToTeacher'].includes(existingSubmission.status)) {
      throw Errors.conflict(
        `Marks for this examination subject are already in ${existingSubmission.status} state and cannot be modified.`,
      );
    }

    return await this.prisma.$transaction(async (tx) => {
      let savedMarks: any[] = [];

      if (dto.scores.length > 0 && typeof (tx as any).$queryRaw === 'function') {
        const enrIds = dto.scores.map((s) => s.studentEnrollmentId);
        const rawScores = dto.scores.map((s) => Number(s.rawScore));
        savedMarks = await (tx as any).$queryRaw`
          INSERT INTO student_mark (id, assessment_component_id, student_enrollment_id, raw_score, entered_by_user_id, status, updated_at)
          SELECT
            gen_random_uuid(),
            ${dto.assessmentComponentId}::uuid,
            u.enr_id::uuid,
            u.raw_score::numeric(6,2),
            ${userId}::uuid,
            'Draft',
            NOW()
          FROM UNNEST(${enrIds}::text[], ${rawScores}::double precision[]) AS u(enr_id, raw_score)
          ON CONFLICT (assessment_component_id, student_enrollment_id)
          DO UPDATE SET
            raw_score = EXCLUDED.raw_score,
            entered_by_user_id = EXCLUDED.entered_by_user_id,
            status = 'Draft',
            updated_at = NOW()
          RETURNING
            id,
            assessment_component_id AS "assessmentComponentId",
            student_enrollment_id AS "studentEnrollmentId",
            raw_score AS "rawScore",
            entered_by_user_id AS "enteredByUserId",
            status,
            updated_at AS "updatedAt"`;
      } else {
        savedMarks = await Promise.all(
          dto.scores.map((entry) =>
            tx.studentMark.upsert({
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
            }),
          ),
        );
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

    if (exam.status === 'Closed' || exam.status === 'Completed') {
      throw Errors.conflict(`Cannot submit marks for ${exam.status} examination.`);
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

    // Students registered in this course (and semester) for the exam year in this section
    const { semester } = await this.resolveExamCourseContext(exam, dto.sectionId);
    const enrollments = await this.prisma.studentEnrollment.findMany({
      where: this.courseEligibilityWhere(exam, dto.sectionId, dto.subjectId, semester),
      select: { id: true },
    });

    if (enrollments.length === 0) {
      throw Errors.validation('No active students are registered in this course for the section.');
    }

    // Fetch all components for this exam/subject
    const components = await this.prisma.assessmentComponent.findMany({
      where: { examinationId: dto.examinationId, subjectId: dto.subjectId },
    });

    if (components.length === 0) {
      throw Errors.validation('No assessment components are configured for this subject and examination.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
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

      // One query for every mark of this exam/subject/section (was one query per student × component)
      const allMarks = await tx.studentMark.findMany({
        where: {
          assessmentComponentId: { in: components.map((c) => c.id) },
          studentEnrollmentId: { in: enrollments.map((e) => e.id) },
        },
      });
      const markByKey = new Map(
        allMarks.map((m) => [`${m.studentEnrollmentId}:${m.assessmentComponentId}`, m]),
      );

      // Calculate weighted score per student and generate lines
      const lineInputs: Array<{
        markSubmissionId: string;
        studentEnrollmentId: string;
        totalWeightedScore: Prisma.Decimal;
        componentBreakdown: Record<string, any>;
      }> = [];
      const lockedMarkIds: string[] = [];
      for (const enrollment of enrollments) {
        let studentWeightedTotal = 0;
        const breakdown: Record<string, any> = {};
        const missingComponents: string[] = [];

        for (const comp of components) {
          const mark = markByKey.get(`${enrollment.id}:${comp.id}`);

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

          if (mark) {
            lockedMarkIds.push(mark.id);
          }
        }

        if (missingComponents.length > 0) {
          throw Errors.validation(
            `Missing marks for ${enrollment.id}: ${missingComponents.join(', ')}.`,
          );
        }

        const totalScore = Math.round(studentWeightedTotal * 100) / 100;
        lineInputs.push({
          markSubmissionId: submission.id,
          studentEnrollmentId: enrollment.id,
          totalWeightedScore: new Prisma.Decimal(totalScore),
          componentBreakdown: breakdown,
        });
      }

      let submissionLines: any[] = [];
      if (lineInputs.length > 0) {
        if (typeof (tx.markSubmissionLine as any).createMany === 'function') {
          await (tx.markSubmissionLine as any).createMany({ data: lineInputs });
          submissionLines = lineInputs;
        } else {
          submissionLines = await Promise.all(
            lineInputs.map((data) => tx.markSubmissionLine.create({ data })),
          );
        }
      }

      // Lock all submitted student marks in one statement
      if (lockedMarkIds.length > 0) {
        await tx.studentMark.updateMany({
          where: { id: { in: lockedMarkIds } },
          data: { status: 'LockedInSubmission' },
        });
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
    await this.notifier?.notifyStep(result.submission.id, 'Submitted');
    return result;
  }
}
