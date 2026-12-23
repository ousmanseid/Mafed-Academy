import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { Errors } from '@mafed/shared';
import { Prisma } from '@prisma/client';
import {
  ASSESSMENT_COMPONENTS,
  COURSE_TOTAL_MAX,
  FINAL_EXAM_MAX,
  assessmentShares,
  canonicalComponentName,
  componentCategory,
  examAssessments,
  followsMarkingPolicy,
  type AssessmentCategory,
} from './assessment-structure.js';

export interface CreateAssessmentComponentDto {
  examinationId: string;
  subjectId: string;
  name: string; // Test, Assignment or Final Examination (aliases such as "FinalExam" are normalised)
  maxScore: number;
  /** Ignored: a component's weight always equals its maximum mark (face-value marking). */
  weightPercent?: number;
}

export interface UpdateAssessmentComponentDto {
  name?: string;
  maxScore?: number;
  weightPercent?: number;
}

/**
 * Enterprise Assessment Component & Weighting Management Service
 * Source Authority: MOD-08, BR-004, TC-030
 *
 * Rules:
 * - maxScore must be > 0
 * - weightPercent must be between 0.01 and 100.00
 * - Total assessment component weights for any subject in an examination must strictly equal 100.00%
 * - Once mark submissions exist in non-Draft status, assessment components cannot be altered
 */
/**
 * What is missing from a subject's assessment set-up (Test + Assignment + Final Examination = 100), e.g.
 * "Test is not set up. Assignment 10 + Final Examination 60 = 70 of 100 marks."
 */
export function describeStructureProblem(
  components: Array<{ name: string; maxScore: unknown }>,
  active: ReadonlyArray<AssessmentCategory> = ASSESSMENT_COMPONENTS.map((c) => c.category),
): string {
  const present = components.map((c) => ({ category: componentCategory(c.name), name: canonicalComponentName(c.name) ?? c.name, max: Number(c.maxScore) }));
  const required = ASSESSMENT_COMPONENTS.filter((p) => active.includes(p.category));
  const missing = required.filter((p) => !present.some((c) => c.category === p.category)).map((p) => p.name);
  const total = Math.round(present.reduce((s, c) => s + c.max, 0) * 100) / 100;
  const parts = present.map((c) => `${c.name} ${c.max}`).join(' + ');
  const who = 'The Registrar or the Department Head sets up the assessments.';
  if (components.length === 0) return `No assessments are set up for this subject in this examination yet. ${who}`;
  const missingText = missing.length ? `${missing.join(' and ')} ${missing.length === 1 ? 'is' : 'are'} not set up. ` : '';
  const { sharedMax } = assessmentShares(active);
  const others = required.filter((p) => p.category !== 'final').map((p) => p.name);
  const rule =
    active.includes('final') && others.length > 0
      ? `${others.join(' and ')} must total ${sharedMax}.`
      : `The assessments must total ${COURSE_TOTAL_MAX}.`;
  return `${missingText}${parts} = ${total} of ${COURSE_TOTAL_MAX} marks; ${rule} ${who}`;
}

@Injectable()
export class AssessmentWeightingService {
  private readonly logger = new Logger(AssessmentWeightingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  async assertDepartmentHeadComponentScope(userId: string, subjectId?: string) {
    if (!subjectId || typeof (this.prisma as any).appointment?.findFirst !== 'function') return undefined;
    const now = new Date();
    const [appt, subject] = await Promise.all([
      this.prisma.appointment.findFirst({
        where: {
          appointmentType: 'DepartmentHead',
          status: 'Active',
          startDate: { lte: now },
          endDate: { gte: now },
          employee: { person: { userAccount: { id: userId } } },
        },
        select: { departmentId: true },
      }),
      this.prisma.subject.findUnique({ where: { id: subjectId }, select: { departmentId: true } }),
    ]);
    if (!appt?.departmentId) {
      throw Errors.forbidden('An active Department Head appointment is required to configure department assessment components.');
    }
    if (subject && subject.departmentId !== appt.departmentId) {
      throw Errors.forbidden('Department Heads can only configure assessments for subjects in their own department.', 'DEPARTMENT_SCOPE_MISMATCH');
    }
    return appt.departmentId;
  }

  async resolveDepartmentHeadDepartmentId(userId: string): Promise<string> {
    const now = new Date();
    const appt = await this.prisma.appointment.findFirst({
      where: {
        appointmentType: 'DepartmentHead',
        status: 'Active',
        startDate: { lte: now },
        endDate: { gte: now },
        employee: { person: { userAccount: { id: userId } } },
      },
      select: { departmentId: true },
    });
    if (!appt?.departmentId) {
      throw Errors.forbidden('An active Department Head appointment is required.');
    }
    return appt.departmentId;
  }

  /**
   * Create an assessment component for an examination subject
   */
  async createComponent(dto: CreateAssessmentComponentDto, userId: string) {
    const maxScore = Number(dto.maxScore);
    if (!Number.isFinite(maxScore) || maxScore <= 0) {
      throw Errors.validation('Assessment component maxScore must be greater than zero.');
    }

    // MAFED marking policy: only Test, Assignment and Final Examination (out of 60), counted at face value.
    const name = canonicalComponentName(dto.name);
    if (!name) {
      throw Errors.validation(
        'Assessment components are Test, Assignment and Final Examination only.',
        undefined,
        'ASSESSMENT_COMPONENT_NOT_ALLOWED',
      );
    }
    const category = componentCategory(name)!;
    // Weight equals the maximum mark, so the course total is exactly the sum of the assessments.
    dto = { ...dto, name, maxScore, weightPercent: maxScore };

    const [exam, subject, activeSubmissions, existingComponents] = await Promise.all([
      this.prisma.examination.findUnique({
        where: { id: dto.examinationId },
      }),
      this.prisma.subject.findUnique({
        where: { id: dto.subjectId },
      }),
      this.prisma.markSubmission.count({
        where: {
          examinationId: dto.examinationId,
          subjectId: dto.subjectId,
          status: { notIn: ['Draft', 'ReturnedToTeacher'] },
        },
      }),
      this.prisma.assessmentComponent.findMany({
        where: {
          examinationId: dto.examinationId,
          subjectId: dto.subjectId,
        },
      }),
    ]);

    if (!exam) {
      throw Errors.notFound(`Examination ${dto.examinationId} not found.`);
    }

    if (exam.status === 'Closed' || exam.status === 'Completed') {
      throw Errors.conflict(`Cannot configure assessment components for ${exam.status} examination.`);
    }

    // The examination decides which assessments exist and their shares (established default: Test +
    // Assignment + Final Examination out of 60 = 100).
    const active = examAssessments((exam as { requiredAssessments?: string | null }).requiredAssessments);
    if (!active.includes(category)) {
      throw Errors.validation(`${name} is not used in this examination.`, undefined, 'ASSESSMENT_NOT_REQUIRED');
    }
    const { finalMax, sharedMax: shared } = assessmentShares(active);
    if (category === 'final' && maxScore !== finalMax) {
      throw Errors.validation(`The Final Examination is out of ${finalMax} marks.`, undefined, 'FINAL_EXAM_MAX');
    }
    if (category !== 'final' && maxScore > shared) {
      throw Errors.validation(
        active.includes('final')
          ? `${name} cannot exceed ${shared} marks: Test and Assignment share the ${shared} marks outside the Final Examination.`
          : `${name} cannot exceed ${shared} marks.`,
      );
    }

    if (!subject) {
      throw Errors.notFound(`Subject ${dto.subjectId} not found.`);
    }

    // Marks are recorded only for courses students are registered in: the subject must be in the grade's course
    // catalog for the examination's academic year (when the curriculum can be read).
    const examScope = exam as unknown as { academicYearId?: string | null; gradeId?: string | null };
    const curriculumReader = (this.prisma as any).curriculum;
    if (examScope.academicYearId && examScope.gradeId && typeof curriculumReader?.count === 'function') {
      const inCatalog = await curriculumReader.count({
        where: { academicYearId: examScope.academicYearId, gradeId: examScope.gradeId, subjectId: dto.subjectId, isActive: true },
      });
      if (inCatalog === 0) {
        throw Errors.validation(
          `${subject.name} is not in this grade's course catalog for the examination's academic year.`,
          undefined,
          'SUBJECT_NOT_IN_CURRICULUM',
        );
      }
    }

    // Check if marks are already locked/submitted


    if (activeSubmissions > 0) {
      throw Errors.conflict('Cannot alter assessment structure while mark submissions are under active review or approved.');
    }

    // Calculate current total weight


    if (existingComponents.some((c) => componentCategory(c.name) === category)) {
      throw Errors.conflict(`${subject.name} already has a ${name} component for this examination.`);
    }

    const currentWeight = existingComponents.reduce(
      (sum, c) => sum + Number(c.weightPercent),
      0,
    );

    // With a Final Examination, Test and Assignment together may use at most its complement: otherwise the Final
    // could no longer be added and the course could never total 100.
    if (category !== 'final') {
      const otherNonFinal = existingComponents
        .filter((c) => componentCategory(c.name) !== 'final')
        .reduce((sum, c) => sum + Number(c.maxScore), 0);
      if (otherNonFinal + maxScore > shared) {
        throw Errors.validation(
          `Test and Assignment share ${shared} marks: ${otherNonFinal} already set up, so ${name} can be at most ${Math.max(0, shared - otherNonFinal)}.`,
          undefined,
          'ASSESSMENT_SHARE_EXCEEDED',
        );
      }
      // The second of Test / Assignment completes the shared marks, or the course could never total 100.
      // The last of the non-final assessments completes the shared marks (a lone one takes all of them).
      const otherExists =
        existingComponents.some((c) => {
          const cat = componentCategory(c.name);
          return cat !== 'final' && cat !== category;
        }) || active.filter((c) => c !== 'final').length === 1;
      if (otherExists && otherNonFinal + maxScore !== shared) {
        throw Errors.validation(
          `Test and Assignment must total ${shared} marks: ${otherNonFinal} is already set up, so ${name} must be ${shared - otherNonFinal}.`,
          undefined,
          'ASSESSMENT_SHARE_INCOMPLETE',
        );
      }
    }

    if (currentWeight + maxScore > 100.0) {
      throw Errors.validation(
        `The course total would exceed ${COURSE_TOTAL_MAX} marks: ${currentWeight} already configured, ${maxScore} more requested.`,
      );
    }

    return await this.prisma.$transaction(async (tx) => {
      const component = await tx.assessmentComponent.create({
        data: {
          examinationId: dto.examinationId,
          subjectId: dto.subjectId,
          name: dto.name.trim(),
          maxScore: new Prisma.Decimal(maxScore),
          weightPercent: new Prisma.Decimal(maxScore),
        },
      });

      await this.audit.log(
        {
          actorUserId: userId,
          action: 'ASSESSMENT_COMPONENT_CREATED',
          entityType: 'AssessmentComponent',
          entityId: component.id,
          details: {
            examinationId: dto.examinationId,
            subjectId: dto.subjectId,
            name: dto.name,
            maxScore: maxScore,
            weightPercent: maxScore,
          },
        },
        tx,
      );

      return component;
    }).then((component) => {
      bumpSyncEpoch('academics');
      bumpSyncEpoch('results');
      this.realtime?.publish({ domain: 'academics', action: 'ASSESSMENT_COMPONENT_CREATED' });
      this.realtime?.publish({ domain: 'results', action: 'ASSESSMENT_COMPONENT_CREATED' });
      return component;
    });
  }

  /**
   * Validate that all components for a subject in an exam strictly sum to 100.00%
   */
  async validateSubjectWeighting(examinationId: string, subjectId: string) {
    const [components, exam] = await Promise.all([
      this.prisma.assessmentComponent.findMany({
        where: {
          examinationId,
          subjectId,
        },
        orderBy: { name: 'asc' },
        take: 50,
      }),
      this.prisma.examination.findUnique({ where: { id: examinationId }, select: { requiredAssessments: true } }),
    ]);
    const active = examAssessments(exam?.requiredAssessments);

    const totalWeight = components.reduce(
      (sum, c) => sum + Number(c.weightPercent),
      0,
    );

    // Test + Assignment + Final Examination (60) = 100: one of each, not just any components summing to 100.
    const isComplete = Math.abs(totalWeight - 100.0) < 0.001 && followsMarkingPolicy(components, active);

    return {
      examinationId,
      subjectId,
      componentCount: components.length,
      totalWeight: Math.round(totalWeight * 100) / 100,
      isValid: isComplete,
      /** Why the marks cannot be submitted yet, in words the teacher can act on (null when complete). */
      problem: isComplete ? null : describeStructureProblem(components, active),
      components,
    };
  }

  /**
   * Delete an assessment component (only if no marks exist)
   */
  async deleteComponent(componentId: string, userId: string) {
    const component = await this.prisma.assessmentComponent.findUnique({
      where: { id: componentId },
      include: {
        examination: { select: { status: true } },
        _count: {
          select: { studentMarks: true },
        },
      },
    });

    if (!component) {
      throw Errors.notFound(`Assessment component ${componentId} not found.`);
    }

    if (component.examination && ['Closed', 'Completed'].includes(component.examination.status)) {
      throw Errors.illegalState(
        `Cannot delete assessment component from a ${component.examination.status.toLowerCase()} examination.`,
        'EXAMINATION_CLOSED',
      );
    }

    if (component._count.studentMarks > 0) {
      throw Errors.conflict('Cannot delete assessment component that already has recorded student marks.');
    }

    return await this.prisma.$transaction(async (tx) => {
      await tx.assessmentComponent.delete({
        where: { id: componentId },
      });

      await this.audit.log(
        {
          actorUserId: userId,
          action: 'ASSESSMENT_COMPONENT_DELETED',
          entityType: 'AssessmentComponent',
          entityId: componentId,
          details: {
            examinationId: component.examinationId,
            subjectId: component.subjectId,
            name: component.name,
          },
        },
        tx,
      );

      return { deleted: true, id: componentId };
    }).then((res) => {
      bumpSyncEpoch('academics');
      bumpSyncEpoch('results');
      this.realtime?.publish({ domain: 'academics', action: 'ASSESSMENT_COMPONENT_DELETED' });
      return res;
    });
  }
}
