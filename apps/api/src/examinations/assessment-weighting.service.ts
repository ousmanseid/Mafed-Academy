import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { Errors } from '@mafed/shared';
import { Prisma } from '@prisma/client';

export interface CreateAssessmentComponentDto {
  examinationId: string;
  subjectId: string;
  name: string; // Midterm, FinalExam, Quiz, Project, Continuous Assessment
  maxScore: number;
  weightPercent: number;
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
@Injectable()
export class AssessmentWeightingService {
  private readonly logger = new Logger(AssessmentWeightingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Create an assessment component for an examination subject
   */
  async createComponent(dto: CreateAssessmentComponentDto, userId: string) {
    if (dto.maxScore <= 0) {
      throw Errors.validation('Assessment component maxScore must be greater than zero.');
    }

    if (dto.weightPercent <= 0 || dto.weightPercent > 100) {
      throw Errors.validation('Assessment component weightPercent must be between 0.01 and 100.00.');
    }

    const exam = await this.prisma.examination.findUnique({
      where: { id: dto.examinationId },
    });

    if (!exam) {
      throw Errors.notFound(`Examination ${dto.examinationId} not found.`);
    }

    if (exam.status === 'Closed' || exam.status === 'Completed') {
      throw Errors.conflict(`Cannot configure assessment components for ${exam.status} examination.`);
    }

    const subject = await this.prisma.subject.findUnique({
      where: { id: dto.subjectId },
    });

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
    const activeSubmissions = await this.prisma.markSubmission.count({
      where: {
        examinationId: dto.examinationId,
        subjectId: dto.subjectId,
        status: { notIn: ['Draft', 'ReturnedToTeacher'] },
      },
    });

    if (activeSubmissions > 0) {
      throw Errors.conflict('Cannot alter assessment structure while mark submissions are under active review or approved.');
    }

    // Calculate current total weight
    const existingComponents = await this.prisma.assessmentComponent.findMany({
      where: {
        examinationId: dto.examinationId,
        subjectId: dto.subjectId,
      },
    });

    const currentWeight = existingComponents.reduce(
      (sum, c) => sum + Number(c.weightPercent),
      0,
    );

    if (currentWeight + dto.weightPercent > 100.0) {
      throw Errors.validation(
        `Total weight percent exceeds 100%. Current total: ${currentWeight}%, attempted addition: ${dto.weightPercent}%.`,
      );
    }

    return await this.prisma.$transaction(async (tx) => {
      const component = await tx.assessmentComponent.create({
        data: {
          examinationId: dto.examinationId,
          subjectId: dto.subjectId,
          name: dto.name.trim(),
          maxScore: new Prisma.Decimal(dto.maxScore),
          weightPercent: new Prisma.Decimal(dto.weightPercent),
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
            maxScore: dto.maxScore,
            weightPercent: dto.weightPercent,
          },
        },
        tx,
      );

      return component;
    });
  }

  /**
   * Validate that all components for a subject in an exam strictly sum to 100.00%
   */
  async validateSubjectWeighting(examinationId: string, subjectId: string) {
    const components = await this.prisma.assessmentComponent.findMany({
      where: {
        examinationId,
        subjectId,
      },
      orderBy: { name: 'asc' },
    });

    const totalWeight = components.reduce(
      (sum, c) => sum + Number(c.weightPercent),
      0,
    );

    const isComplete = Math.abs(totalWeight - 100.0) < 0.001;

    return {
      examinationId,
      subjectId,
      componentCount: components.length,
      totalWeight: Math.round(totalWeight * 100) / 100,
      isValid: isComplete,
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
        _count: {
          select: { studentMarks: true },
        },
      },
    });

    if (!component) {
      throw Errors.notFound(`Assessment component ${componentId} not found.`);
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
    });
  }
}
