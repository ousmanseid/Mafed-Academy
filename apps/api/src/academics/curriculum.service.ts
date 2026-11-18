import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface CreateSubjectDto {
  code: string;
  name: string;
  departmentId: string;
}

export interface MapCurriculumSubjectDto {
  academicYearId: string;
  gradeId: string;
  streamId?: string;
  subjectId: string;
  weeklyPeriods: number;
  passingMark?: number;
}

/**
 * Enterprise Curriculum & Subject Offerings Management Service
 * Source Authority: MOD-04, BR-004
 *
 * Rules:
 * - Grade 9 & 10 are general curriculum (streamId must be null)
 * - Grade 11 & 12 require stream specialization (streamId mandatory)
 * - Weekly periods per subject must be between 1 and 10
 * - Passing mark defaults to 50 if unconfigured
 * - Unique subject mapping per (academicYear, grade, stream, subject)
 * - Full audit trail recorded (SC-21)
 */
@Injectable()
export class CurriculumService {
  private readonly logger = new Logger(CurriculumService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Create department (e.g. Mathematics, Natural Science)
   */
  async createDepartment(dto: { code: string; name: string }, actorUserId: string) {
    const existing = await this.prisma.department.findUnique({
      where: { code: dto.code },
    });

    if (existing) {
      throw Errors.conflict(`Department with code '${dto.code}' already exists.`);
    }

    const dept = await this.prisma.department.create({
      data: {
        code: dto.code.trim().toUpperCase(),
        name: dto.name.trim(),
      },
    });

    this.logger.log(`Created department '${dept.name}' (${dept.code})`);
    return dept;
  }

  /**
   * Create institutional master subject
   */
  async createSubject(dto: CreateSubjectDto, actorUserId: string) {
    const department = await this.prisma.department.findUnique({
      where: { id: dto.departmentId },
    });

    if (!department) {
      throw Errors.notFound(`Department ${dto.departmentId} not found.`);
    }

    const existingCode = await this.prisma.subject.findUnique({
      where: { code: dto.code },
    });

    if (existingCode) {
      throw Errors.conflict(`Subject with code '${dto.code}' already exists.`);
    }

    const subject = await this.prisma.subject.create({
      data: {
        code: dto.code.trim().toUpperCase(),
        name: dto.name.trim(),
        departmentId: dto.departmentId,
      },
    });

    await this.audit.log({
      entityType: 'Subject',
      entityId: subject.id,
      action: 'CREATE',
      actorCode: ActorCode.ACT_02,
      afterState: { code: subject.code, name: subject.name, departmentId: subject.departmentId },
    });

    this.logger.log(`Created subject '${subject.name}' (${subject.code})`);
    return subject;
  }

  /**
   * Map subject into an academic year grade/stream curriculum (MOD-04, BR-004)
   */
  async mapCurriculumSubject(dto: MapCurriculumSubjectDto, actorUserId: string) {
    if (dto.weeklyPeriods < 1 || dto.weeklyPeriods > 10) {
      throw Errors.validation('Weekly periods must be between 1 and 10 periods per week.');
    }

    const grade = await this.prisma.grade.findUnique({
      where: { id: dto.gradeId },
    });

    if (!grade) {
      throw Errors.notFound(`Grade ${dto.gradeId} not found.`);
    }

    // Rule BR-004: Grade streaming validation
    if (grade.requiresStream) {
      if (!dto.streamId) {
        throw Errors.validation(
          `Grade '${grade.name}' requires stream specialization (streamId is mandatory for Grade 11/12).`,
        );
      }
    } else {
      if (dto.streamId) {
        throw Errors.validation(
          `Grade '${grade.name}' is general education and does not support streaming (streamId must be omitted).`,
        );
      }
    }

    const subject = await this.prisma.subject.findUnique({
      where: { id: dto.subjectId },
    });

    if (!subject) {
      throw Errors.notFound(`Subject ${dto.subjectId} not found.`);
    }

    const mapping = await this.prisma.curriculum.create({
      data: {
        academicYearId: dto.academicYearId,
        gradeId: dto.gradeId,
        streamId: dto.streamId || null,
        subjectId: dto.subjectId,
        weeklyPeriods: dto.weeklyPeriods,
        passingMark: dto.passingMark ?? 50,
      },
      include: {
        subject: true,
        grade: true,
        stream: true,
      },
    });

    await this.audit.log({
      entityType: 'Curriculum',
      entityId: mapping.id,
      action: 'CREATE',
      actorCode: ActorCode.ACT_02,
      afterState: {
        academicYearId: dto.academicYearId,
        gradeId: dto.gradeId,
        streamId: dto.streamId,
        subjectCode: subject.code,
        weeklyPeriods: dto.weeklyPeriods,
      },
    });

    this.logger.log(
      `Mapped ${subject.code} into ${grade.name} curriculum (${dto.weeklyPeriods} periods/week)`,
    );
    return mapping;
  }

  /**
   * Retrieve curriculum subject offerings for a specific grade & stream
   */
  async getCurriculumForGrade(academicYearId: string, gradeId: string, streamId?: string) {
    return await this.prisma.curriculum.findMany({
      where: {
        academicYearId,
        gradeId,
        streamId: streamId || null,
      },
      include: {
        subject: {
          include: { department: true },
        },
      },
      orderBy: { subject: { name: 'asc' } },
    });
  }
}
