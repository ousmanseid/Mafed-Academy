import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface CreateSubjectDto {
  code: string;
  name: string;
  departmentId: string;
  description?: string;
  prerequisiteSubjectId?: string;
}

export interface UpdateSubjectDto {
  name?: string;
  departmentId?: string;
  description?: string;
  prerequisiteSubjectId?: string | null;
  isActive?: boolean;
}

export interface MapCurriculumSubjectDto {
  academicYearId: string;
  gradeId: string;
  streamId?: string;
  sectionId?: string;
  subjectId: string;
  weeklyPeriods: number;
  passingMark?: number;
  maxMarks?: number;
  semester?: 'Semester 1' | 'Semester 2' | 'Both' | string;
}

export interface CreateGradeDto {
  gradeNumber: number;
  name: string;
  requiresStream?: boolean;
  isActive?: boolean;
}

export interface CreateSectionDto {
  academicYearId: string;
  gradeId: string;
  streamId?: string | null;
  name: string;
  capacity?: number;
}

@Injectable()
export class CurriculumService {
  private readonly logger = new Logger(CurriculumService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  async listGrades(includeInactive = false) {
    return await this.prisma.grade.findMany({
      where: includeInactive ? undefined : { isActive: true },
      include: {
        streamGrades: { include: { stream: true } },
        _count: { select: { sections: true, curricula: true } },
      },
      orderBy: { gradeNumber: 'asc' },
    });
  }

  async createGrade(dto: CreateGradeDto, actorUserId: string) {
    if (!Number.isInteger(dto.gradeNumber) || dto.gradeNumber < 1 || dto.gradeNumber > 12) {
      throw Errors.validation('Grade number must be an integer between 1 and 12.');
    }
    const existing = await this.prisma.grade.findFirst({
      where: { gradeNumber: dto.gradeNumber },
    });
    if (existing) {
      throw Errors.conflict(`Grade ${dto.gradeNumber} already exists.`);
    }

    const grade = await this.prisma.grade.create({
      data: {
        gradeNumber: dto.gradeNumber,
        name: dto.name?.trim() || `Grade ${dto.gradeNumber}`,
        requiresStream: dto.requiresStream ?? dto.gradeNumber >= 11,
        isActive: dto.isActive ?? true,
      },
    });

    if (grade.requiresStream) {
      const streams = await this.prisma.stream.findMany();
      for (const stream of streams) {
        await this.prisma.streamGrade.upsert({
          where: { streamId_gradeId: { streamId: stream.id, gradeId: grade.id } },
          update: {},
          create: { streamId: stream.id, gradeId: grade.id },
        });
      }
    }

    await this.audit.log({
      entityType: 'Grade',
      entityId: grade.id,
      action: 'CREATE',
      actorCode: ActorCode.ACT_04,
      actorUserId,
      afterState: {
        gradeNumber: grade.gradeNumber,
        name: grade.name,
        requiresStream: grade.requiresStream,
        isActive: grade.isActive,
      },
    });

    this.realtime?.publish({ domain: 'academics', action: 'GRADE_CREATED', actorCode: ActorCode.ACT_04 });
    return grade;
  }

  async updateGrade(
    id: string,
    dto: { name?: string; requiresStream?: boolean; isActive?: boolean },
    actorUserId: string,
  ) {
    const existing = await this.prisma.grade.findUnique({ where: { id } });
    if (!existing) {
      throw Errors.notFound(`Grade ${id} not found.`);
    }

    const updated = await this.prisma.grade.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.requiresStream !== undefined ? { requiresStream: dto.requiresStream } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    await this.audit.log({
      entityType: 'Grade',
      entityId: id,
      action: 'UPDATE',
      actorCode: ActorCode.ACT_04,
      actorUserId,
      beforeState: { name: existing.name, isActive: existing.isActive },
      afterState: { name: updated.name, isActive: updated.isActive },
    });

    this.realtime?.publish({ domain: 'academics', action: 'GRADE_UPDATED', actorCode: ActorCode.ACT_04 });
    return updated;
  }

  async listStreams() {
    return await this.prisma.stream.findMany({ orderBy: { code: 'asc' } });
  }

  async listSections(filters?: {
    academicYearId?: string;
    gradeId?: string;
    includeInactive?: boolean;
  }) {
    const [sections, enrollmentCounts] = await Promise.all([
      this.prisma.section.findMany({
        where: {
          ...(filters?.academicYearId ? { academicYearId: filters.academicYearId } : {}),
          ...(filters?.gradeId ? { gradeId: filters.gradeId } : {}),
          ...(filters?.includeInactive ? {} : { isActive: true }),
        },
        include: {
          academicYear: { select: { id: true, code: true, name: true, isCurrent: true } },
          grade: { select: { id: true, gradeNumber: true, name: true, requiresStream: true } },
          stream: { select: { id: true, code: true, name: true } },
        },
        orderBy: [{ grade: { gradeNumber: 'asc' } }, { name: 'asc' }],
      }),
      this.prisma.studentEnrollment.groupBy({
        by: ['sectionId'],
        where: { status: 'Active', sectionId: { not: null } },
        _count: { _all: true },
      }),
    ]);

    const countMap = new Map(
      enrollmentCounts.map((c) => [c.sectionId as string, c._count._all]),
    );

    return sections.map((sec) => ({
      ...sec,
      occupied: countMap.get(sec.id) ?? 0,
    }));
  }

  async createSection(dto: CreateSectionDto, actorUserId: string) {
    const capacity = Number(dto.capacity ?? 40);
    if (!Number.isFinite(capacity) || capacity < 5 || capacity > 150) {
      throw Errors.validation('Section capacity must be between 5 and 150 students.');
    }

    const grade = await this.prisma.grade.findUnique({ where: { id: dto.gradeId } });
    if (!grade) {
      throw Errors.notFound(`Grade ${dto.gradeId} not found.`);
    }

    if (grade.requiresStream && !dto.streamId) {
      throw Errors.validation(`Grade ${grade.name} requires a stream specialization when creating a section.`);
    }

    const duplicate = await this.prisma.section.findFirst({
      where: {
        academicYearId: dto.academicYearId,
        gradeId: dto.gradeId,
        name: { equals: dto.name.trim(), mode: 'insensitive' },
      },
    });
    if (duplicate) {
      throw Errors.conflict(`Section '${dto.name}' already exists for ${grade.name} in this academic year.`);
    }

    const section = await this.prisma.section.create({
      data: {
        academicYearId: dto.academicYearId,
        gradeId: dto.gradeId,
        streamId: grade.requiresStream ? dto.streamId || null : null,
        name: dto.name.trim(),
        capacity,
        isActive: true,
      },
      include: {
        academicYear: { select: { id: true, code: true, name: true } },
        grade: { select: { id: true, gradeNumber: true, name: true } },
        stream: { select: { id: true, code: true, name: true } },
      },
    });

    await this.audit.log({
      entityType: 'Section',
      entityId: section.id,
      action: 'CREATE',
      actorCode: ActorCode.ACT_04,
      actorUserId,
      afterState: {
        name: section.name,
        grade: grade.name,
        capacity: section.capacity,
      },
    });

    this.realtime?.publish({ domain: 'academics', action: 'SECTION_CREATED', actorCode: ActorCode.ACT_04 });
    return { ...section, occupied: 0 };
  }

  async updateSection(
    id: string,
    dto: { name?: string; capacity?: number; streamId?: string | null; isActive?: boolean },
    actorUserId: string,
  ) {
    const existing = await this.prisma.section.findUnique({ where: { id } });
    if (!existing) {
      throw Errors.notFound(`Section ${id} not found.`);
    }

    const occupiedCount = await this.prisma.studentEnrollment.count({
      where: { sectionId: id, status: 'Active' },
    });

    if (dto.capacity !== undefined) {
      if (dto.capacity < 5 || dto.capacity > 150) {
        throw Errors.validation('Section capacity must be between 5 and 150 students.');
      }
      if (dto.capacity < occupiedCount) {
        throw Errors.conflict(
          `Cannot reduce capacity to ${dto.capacity} below ${occupiedCount} currently enrolled students.`,
        );
      }
    }

    const updated = await this.prisma.section.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
        ...(dto.streamId !== undefined ? { streamId: dto.streamId } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
      include: {
        academicYear: { select: { id: true, code: true, name: true } },
        grade: { select: { id: true, gradeNumber: true, name: true } },
        stream: { select: { id: true, code: true, name: true } },
      },
    });

    await this.audit.log({
      entityType: 'Section',
      entityId: id,
      action: 'UPDATE',
      actorCode: ActorCode.ACT_04,
      actorUserId,
      beforeState: { name: existing.name, capacity: existing.capacity, isActive: existing.isActive },
      afterState: { name: updated.name, capacity: updated.capacity, isActive: updated.isActive },
    });

    this.realtime?.publish({ domain: 'academics', action: 'SECTION_UPDATED', actorCode: ActorCode.ACT_04 });
    return { ...updated, occupied: occupiedCount };
  }

  async listDepartments() {
    return await this.prisma.department.findMany({
      include: { _count: { select: { subjects: true } } },
      orderBy: { name: 'asc' },
    });
  }

  async createDepartment(dto: { code: string; name: string }, actorUserId: string) {
    const existing = await this.prisma.department.findUnique({
      where: { code: dto.code.trim().toUpperCase() },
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

    await this.audit.log({
      entityType: 'Department',
      entityId: dept.id,
      action: 'CREATE',
      actorCode: ActorCode.ACT_04,
      actorUserId,
      afterState: { code: dept.code, name: dept.name },
    });

    this.realtime?.publish({ domain: 'academics', action: 'DEPARTMENT_CREATED', actorCode: ActorCode.ACT_04 });
    return dept;
  }

  async listSubjects(filters?: { departmentId?: string; includeInactive?: boolean }) {
    return await this.prisma.subject.findMany({
      where: {
        ...(filters?.departmentId ? { departmentId: filters.departmentId } : {}),
        ...(filters?.includeInactive ? {} : { isActive: true }),
      },
      include: { department: true },
      orderBy: { name: 'asc' },
    });
  }

  async createSubject(dto: CreateSubjectDto, actorUserId: string) {
    const department = await this.prisma.department.findUnique({
      where: { id: dto.departmentId },
    });

    if (!department) {
      throw Errors.notFound(`Department ${dto.departmentId} not found.`);
    }

    const existingCode = await this.prisma.subject.findUnique({
      where: { code: dto.code.trim().toUpperCase() },
    });

    if (existingCode) {
      throw Errors.conflict(`Subject with code '${dto.code}' already exists.`);
    }

    const subject = await this.prisma.subject.create({
      data: {
        code: dto.code.trim().toUpperCase(),
        name: dto.name.trim(),
        departmentId: dto.departmentId,
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.prerequisiteSubjectId ? { prerequisiteSubjectId: dto.prerequisiteSubjectId } : {}),
        isActive: true,
      },
      include: { department: true },
    });

    await this.audit.log({
      entityType: 'Subject',
      entityId: subject.id,
      action: 'CREATE',
      actorCode: ActorCode.ACT_04,
      actorUserId,
      afterState: {
        code: subject.code,
        name: subject.name,
        departmentId: subject.departmentId,
        department: department.name,
      },
    });

    this.realtime?.publish({ domain: 'academics', action: 'SUBJECT_CREATED', actorCode: ActorCode.ACT_04 });
    return subject;
  }

  async updateSubject(id: string, dto: UpdateSubjectDto, actorUserId: string) {
    const existing = await this.prisma.subject.findUnique({ where: { id } });
    if (!existing) {
      throw Errors.notFound(`Subject ${id} not found.`);
    }

    const updated = await this.prisma.subject.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.departmentId ? { departmentId: dto.departmentId } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.prerequisiteSubjectId !== undefined ? { prerequisiteSubjectId: dto.prerequisiteSubjectId } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
      include: { department: true },
    });

    await this.audit.log({
      entityType: 'Subject',
      entityId: id,
      action: 'UPDATE',
      actorCode: ActorCode.ACT_04,
      actorUserId,
      beforeState: { name: existing.name, isActive: existing.isActive },
      afterState: { name: updated.name, isActive: updated.isActive },
    });

    this.realtime?.publish({ domain: 'academics', action: 'SUBJECT_UPDATED', actorCode: ActorCode.ACT_04 });
    return updated;
  }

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

    if (grade.requiresStream && !dto.streamId) {
      throw Errors.validation(
        `Grade ${grade.gradeNumber} requires a stream specialization (Natural Science or Social Science) for curriculum mapping (BR-004).`,
      );
    }

    if (!grade.requiresStream && dto.streamId) {
      throw Errors.validation(
        `Grade ${grade.gradeNumber} is a general curriculum grade and must not specify a stream specialization (BR-004).`,
      );
    }

    const maxMarks = Number(dto.maxMarks ?? 100);
    if (!Number.isFinite(maxMarks) || maxMarks <= 0 || maxMarks > 1000) {
      throw Errors.validation('Maximum marks for a curriculum subject must be between 1 and 1000.');
    }

    const semester = dto.semester || 'Both';

    const curriculum = await this.prisma.curriculum.create({
      data: {
        academicYearId: dto.academicYearId,
        gradeId: dto.gradeId,
        streamId: dto.streamId || null,
        ...(dto.sectionId ? { sectionId: dto.sectionId } : {}),
        subjectId: dto.subjectId,
        semester,
        weeklyPeriods: dto.weeklyPeriods,
        passingMark: dto.passingMark ?? 50,
        maxMarks,
      },
      include: {
        subject: { include: { department: true } },
        grade: true,
        stream: true,
      },
    });

    await this.audit.log({
      entityType: 'Curriculum',
      entityId: curriculum.id,
      action: 'CREATE',
      actorCode: ActorCode.ACT_04,
      actorUserId,
      afterState: {
        grade: grade.name,
        subject: curriculum.subject?.name ?? dto.subjectId,
        semester: curriculum.semester,
        weeklyPeriods: dto.weeklyPeriods,
        maxMarks,
      },
    });

    this.realtime?.publish({ domain: 'academics', action: 'CURRICULUM_MAPPED', actorCode: ActorCode.ACT_04 });
    return curriculum;
  }

  async getCurriculumForGrade(
    academicYearId?: string,
    gradeId?: string,
    streamId?: string,
    semester?: string,
  ) {
    return await this.prisma.curriculum.findMany({
      where: {
        ...(academicYearId ? { academicYearId } : {}),
        ...(gradeId ? { gradeId } : {}),
        ...(streamId !== undefined ? { streamId: streamId || null } : {}),
        ...(semester && semester !== 'All'
          ? { semester: { in: [semester, 'Both'] } }
          : {}),
      },
      include: {
        academicYear: { select: { id: true, code: true, name: true } },
        grade: { select: { id: true, gradeNumber: true, name: true } },
        stream: { select: { id: true, code: true, name: true } },
        subject: {
          include: { department: true },
        },
      },
      orderBy: [{ grade: { gradeNumber: 'asc' } }, { subject: { name: 'asc' } }],
    });
  }

  async removeCurriculumItem(id: string, actorUserId: string) {
    const existing = await this.prisma.curriculum.findUnique({ where: { id } });
    if (!existing) {
      throw Errors.notFound(`Curriculum item ${id} not found.`);
    }

    await this.prisma.curriculum.delete({ where: { id } });

    await this.audit.log({
      entityType: 'Curriculum',
      entityId: id,
      action: 'DELETE',
      actorCode: ActorCode.ACT_04,
      actorUserId,
      beforeState: {
        academicYearId: existing.academicYearId,
        gradeId: existing.gradeId,
        subjectId: existing.subjectId,
      },
    });

    this.realtime?.publish({ domain: 'academics', action: 'CURRICULUM_REMOVED', actorCode: ActorCode.ACT_04 });
    return { success: true, id };
  }
}
