import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import {
  ActorCode,
  ENROLLMENT_GRADE_POLICY_MESSAGE,
  Errors,
  MAX_ENROLLMENT_GRADE,
  MIN_ENROLLMENT_GRADE,
  isEnrollmentGradeNumber,
} from '@mafed/shared';
import {
  expandCurriculumSemester,
  syncAllActiveCurriculumForYear,
  syncCourseRegistrationsForScope,
  syncCourseRegistrationsForYearPlan,
} from './course-enrollment.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';

/**
 * The school's standard course catalog (subject codes per grade and stream). The same list is seeded by
 * migration 20261210000035_grade_course_catalog; the Registrar applies it to a new academic year.
 */
/** The school's official Grade 9–12 catalog. A third `false` marks an offering present but inactive by default. */
export const STANDARD_COURSE_CATALOG: Array<{ gradeNumber: number; streamCode: string | null; subjects: Array<[code: string, weeklyPeriods: number, activeByDefault?: boolean]> }> = [
  ...[9, 10].map((gradeNumber) => ({
    gradeNumber,
    streamCode: null,
    subjects: [
      ['ENG', 5], ['MTL', 3], ['MATH', 5], ['PHYS', 3], ['CHEM', 3], ['BIO', 3],
      ['GEOG', 3], ['HIST', 3], ['ECON', 2], ['CITZ', 2], ['IT', 2], ['HPE', 2],
    ] as Array<[string, number]>,
  })),
  ...[11, 12].flatMap((gradeNumber) => [
    {
      gradeNumber,
      streamCode: 'NATURAL_SCIENCE',
      subjects: [['ENG', 5], ['MATH', 5], ['BIO', 4], ['CHEM', 4], ['PHYS', 4], ['IT', 2], ['AGRI', 3]] as Array<[string, number]>,
    },
    {
      gradeNumber,
      streamCode: 'SOCIAL_SCIENCE',
      // Agriculture is offered to Social Science "in select schools": mapped, inactive until the Registrar enables it.
      subjects: [['ENG', 5], ['MATH', 5], ['GEOG', 4], ['HIST', 4], ['ECON', 4], ['IT', 2], ['AGRI', 2, false]] as Array<[string, number, boolean?]>,
    },
  ]),
];

export interface CreateSubjectDto {
  code: string;
  name: string;
  departmentId: string;
  /** The grade(s) the subject is taught in (Grade 9–12). At least one is required. */
  gradeIds?: string[];
  /** Single-grade shorthand for gradeIds. */
  gradeId?: string;
  description?: string;
  prerequisiteSubjectId?: string;
}

export interface UpdateSubjectDto {
  name?: string;
  departmentId?: string;
  description?: string;
  prerequisiteSubjectId?: string | null;
  isActive?: boolean;
  /** Replaces the subject's grades. A grade still offering the subject in an open year cannot be removed. */
  gradeIds?: string[];
}

const SUBJECT_INCLUDE = {
  department: true,
  gradeLinks: { select: { grade: { select: { id: true, gradeNumber: true, name: true } } } },
} as const;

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

/** 'Full Year', 'Annual' and blank all mean both semesters; anything else is kept for validation. */
export function normalizeCurriculumSemester(raw: string | null | undefined): string {
  const v = String(raw ?? '').trim();
  if (!v || /^(full\s*year|annual|both|all)$/i.test(v)) return 'Both';
  if (/^semester\s*1$/i.test(v)) return 'Semester 1';
  if (/^semester\s*2$/i.test(v)) return 'Semester 2';
  return v;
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
      // Only Grades 9–12 are enrollment grades. Older grade rows kept for history are inactive and are
      // listed only when inactive grades are requested.
      where: includeInactive
        ? undefined
        : { isActive: true, gradeNumber: { gte: MIN_ENROLLMENT_GRADE, lte: MAX_ENROLLMENT_GRADE } },
      include: {
        streamGrades: { include: { stream: true } },
        _count: { select: { sections: true, curricula: true } },
      },
      orderBy: { gradeNumber: 'asc' },
    });
  }

  async createGrade(dto: CreateGradeDto, actorUserId: string) {
    if (!isEnrollmentGradeNumber(dto.gradeNumber)) {
      throw Errors.validation(`${ENROLLMENT_GRADE_POLICY_MESSAGE} Grade number must be 9, 10, 11 or 12.`);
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
      await this.prisma.streamGrade.createMany({
        data: streams.map((stream) => ({ streamId: stream.id, gradeId: grade.id })),
        skipDuplicates: true,
      });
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
    if (dto.isActive === true && !isEnrollmentGradeNumber(existing.gradeNumber)) {
      throw Errors.validation(`${existing.name} cannot be activated. ${ENROLLMENT_GRADE_POLICY_MESSAGE}`);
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

    const name = String(dto.name ?? '').trim();
    const [grade, duplicate] = await Promise.all([
      this.prisma.grade.findUnique({ where: { id: dto.gradeId } }),
      name
        ? this.prisma.section.findFirst({
            where: {
              academicYearId: dto.academicYearId,
              gradeId: dto.gradeId,
              name: { equals: name, mode: 'insensitive' },
            },
          })
        : null,
    ]);
    if (!grade) {
      throw Errors.notFound(`Grade ${dto.gradeId} not found.`);
    }
    if (!grade.isActive || !isEnrollmentGradeNumber(grade.gradeNumber)) {
      throw Errors.validation(`Sections can be created only for active Grades 9–12. ${ENROLLMENT_GRADE_POLICY_MESSAGE}`);
    }

    if (grade.requiresStream && !dto.streamId) {
      throw Errors.validation(`Grade ${grade.name} requires a stream specialization when creating a section.`);
    }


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
    const [existing, occupiedCount] = await Promise.all([
      this.prisma.section.findUnique({ where: { id } }),
      this.prisma.studentEnrollment.count({
        where: { sectionId: id, status: 'Active' },
      }),
    ]);
    if (!existing) {
      throw Errors.notFound(`Section ${id} not found.`);
    }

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

  /**
   * Enforce Department Head department scope when ACT-09 creates subjects or maps department courses
   * via the shared /academics endpoints.
   */
  async assertDepartmentHeadAuthorized(userId: string, opts: { departmentId?: string; subjectId?: string }) {
    if (typeof (this.prisma as any).appointment?.findFirst !== 'function') return;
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
      throw Errors.forbidden('An active Department Head appointment is required for this action.');
    }
    let deptId = opts.departmentId;
    if (!deptId && opts.subjectId && typeof (this.prisma as any).subject?.findUnique === 'function') {
      const sub = await this.prisma.subject.findUnique({ where: { id: opts.subjectId }, select: { departmentId: true } });
      deptId = sub?.departmentId;
    }
    if (deptId && deptId !== appt.departmentId) {
      throw Errors.forbidden('Department Heads can only manage courses within their appointed academic department.', 'DEPARTMENT_SCOPE_MISMATCH');
    }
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

  async listSubjects(filters?: { departmentId?: string; includeInactive?: boolean; gradeId?: string }) {
    const rows = await this.prisma.subject.findMany({
      where: {
        ...(filters?.departmentId ? { departmentId: filters.departmentId } : {}),
        ...(filters?.includeInactive ? {} : { isActive: true }),
        ...(filters?.gradeId ? { gradeLinks: { some: { gradeId: filters.gradeId } } } : {}),
      },
      include: SUBJECT_INCLUDE,
      orderBy: { name: 'asc' },
      take: 500,
    });
    return rows.map((r: any) => this.withGrades(r));
  }

  /** Flattens the subject's grade links to `grades: [{ id, gradeNumber, name }]` (sorted). */
  private withGrades<T extends { gradeLinks?: Array<{ grade: { id: string; gradeNumber: number; name: string } }> }>(row: T) {
    const { gradeLinks, ...rest } = row as any;
    const grades = Array.isArray(gradeLinks)
      ? gradeLinks.map((l: any) => l.grade).filter(Boolean).sort((a: any, b: any) => a.gradeNumber - b.gradeNumber)
      : [];
    return { ...rest, grades, gradeIds: grades.map((g: any) => g.id) } as Omit<T, 'gradeLinks'> & {
      grades: Array<{ id: string; gradeNumber: number; name: string }>;
      gradeIds: string[];
    };
  }

  /** Validates a Registrar's grade choice for a subject: existing, active Grade 9–12 grades, at least one. */
  private async resolveSubjectGrades(raw: unknown, required: boolean): Promise<Array<{ id: string; gradeNumber: number; name: string }>> {
    const ids = Array.from(new Set((Array.isArray(raw) ? raw : raw ? [raw] : []).map((v) => String(v || '').trim()).filter(Boolean)));
    if (ids.length === 0) {
      if (required) {
        throw Errors.validation('Choose the grade(s) the subject is taught in (Grade 9, 10, 11 or 12).', undefined, 'SUBJECT_GRADE_REQUIRED');
      }
      return [];
    }
    const grades = await this.prisma.grade.findMany({
      where: { id: { in: ids } },
      select: { id: true, gradeNumber: true, name: true, isActive: true },
    });
    if (grades.length !== ids.length) throw Errors.validation('One of the selected grades does not exist.', undefined, 'GRADE_NOT_FOUND');
    const invalid = grades.filter((g) => !isEnrollmentGradeNumber(Number(g.gradeNumber)) || g.isActive === false);
    if (invalid.length) {
      throw Errors.validation(`${invalid.map((g) => g.name).join(', ')} is not an active Grade 9–12 grade.`, undefined, 'GRADE_NOT_ENROLLABLE');
    }
    return grades.map((g) => ({ id: g.id, gradeNumber: Number(g.gradeNumber), name: g.name }));
  }

  /**
   * A grade offers only the subjects linked to it. Subjects without any grade link (created before grades were
   * chosen) are linked on first use, so existing data keeps working; a subject linked to other grades only is refused.
   */
  async assertSubjectInGrade(
    subjectId: string,
    grade: { id: string; name: string },
    subjectName: string,
    gradeLinks?: Array<{ gradeId: string }>,
  ) {
    const links = (this.prisma as any).subjectGrade;
    if (typeof links?.findMany !== 'function') return;
    const rows: Array<{ gradeId: string }> =
      gradeLinks ?? (await links.findMany({ where: { subjectId }, select: { gradeId: true } }));
    if (rows.some((r) => r.gradeId === grade.id)) return;
    if (rows.length === 0) {
      await links.createMany({ data: [{ subjectId, gradeId: grade.id }], skipDuplicates: true });
      return;
    }
    throw Errors.validation(
      `${subjectName} is not a ${grade.name} subject. Add ${grade.name} to the subject's grades first.`,
      undefined,
      'SUBJECT_NOT_IN_GRADE',
    );
  }

  async createSubject(dto: CreateSubjectDto, actorUserId: string) {
    const code = String(dto.code ?? '').trim().toUpperCase();
    // The grades are checked last (below), so their error waits for the ones before it.
    const checkedGrades = this.resolveSubjectGrades(dto.gradeIds ?? dto.gradeId, true);
    checkedGrades.catch(() => undefined);
    const [department, existingCode] = await Promise.all([
      this.prisma.department.findUnique({
        where: { id: dto.departmentId },
      }),
      code ? this.prisma.subject.findUnique({ where: { code } }) : null,
    ]);

    if (!department) {
      throw Errors.notFound(`Department ${dto.departmentId} not found.`);
    }

    if (existingCode) {
      throw Errors.conflict(`Subject with code '${dto.code}' already exists.`);
    }
    if (!String(dto.name ?? '').trim() || !String(dto.code ?? '').trim()) {
      throw Errors.validation('The subject name and code are required.');
    }
    // A subject always belongs to at least one grade, so it can be registered as a course for that grade.
    const grades = await checkedGrades;

    const subject = this.withGrades(
      await this.prisma.subject.create({
        data: {
          code: dto.code.trim().toUpperCase(),
          name: dto.name.trim(),
          departmentId: dto.departmentId,
          ...(dto.description !== undefined ? { description: String(dto.description).trim() || null } : {}),
          ...(dto.prerequisiteSubjectId ? { prerequisiteSubjectId: dto.prerequisiteSubjectId } : {}),
          isActive: true,
          gradeLinks: { create: grades.map((g) => ({ gradeId: g.id })) },
        },
        include: SUBJECT_INCLUDE,
      }),
    );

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
        grades: grades.map((g) => g.name),
      },
    });

    bumpSyncEpoch('academics');
    bumpSyncEpoch('registrar');
    this.realtime?.publish({ domain: 'academics', action: 'SUBJECT_CREATED', actorCode: ActorCode.ACT_04 });
    this.realtime?.publish({ domain: 'registrar', action: 'SUBJECT_CREATED', actorCode: ActorCode.ACT_04 });
    return subject;
  }

  async updateSubject(id: string, dto: UpdateSubjectDto, actorUserId: string) {
    const changesGrades = dto.gradeIds !== undefined && typeof (this.prisma as any).subjectGrade?.findMany === 'function';
    // Judged in this order below: the subject, its department, its grades.
    const checkedGrades = changesGrades ? this.resolveSubjectGrades(dto.gradeIds, true) : Promise.resolve([]);
    checkedGrades.catch(() => undefined);
    const [existing, dept, current] = await Promise.all([
      this.prisma.subject.findUnique({ where: { id } }),
      dto.departmentId ? this.prisma.department.findUnique({ where: { id: dto.departmentId }, select: { id: true } }) : null,
      changesGrades
        ? this.prisma.subjectGrade.findMany({ where: { subjectId: id }, select: { gradeId: true } })
        : ([] as Array<{ gradeId: string }>),
    ]);
    if (!existing) {
      throw Errors.notFound(`Subject ${id} not found.`);
    }
    if (dto.departmentId && !dept) throw Errors.notFound(`Department ${dto.departmentId} not found.`);
    let gradeChange: { add: string[]; remove: string[] } | null = null;
    if (changesGrades) {
      const grades = await checkedGrades;
      const want = new Set(grades.map((g) => g.id));
      const have = new Set(current.map((c) => c.gradeId));
      const remove = [...have].filter((g) => !want.has(g));
      if (remove.length) {
        // A grade still studying the subject in an open year keeps it (deactivate the course there first).
        const inUse = await this.prisma.curriculum.findMany({
          where: { subjectId: id, gradeId: { in: remove }, isActive: true, academicYear: { status: { not: 'Closed' } } },
          select: { grade: { select: { name: true } } },
          take: 10,
        });
        if (inUse.length) {
          throw Errors.conflict(
            `${existing.name} is a registered course of ${[...new Set(inUse.map((r) => r.grade.name))].join(', ')} this year. Remove it from that grade's courses before removing the grade.`,
            'SUBJECT_GRADE_IN_USE',
          );
        }
      }
      gradeChange = { add: [...want].filter((g) => !have.has(g)), remove };
    }

    const updated = this.withGrades(
      await this.prisma.$transaction(async (tx) => {
        if (gradeChange?.remove.length) {
          await tx.subjectGrade.deleteMany({ where: { subjectId: id, gradeId: { in: gradeChange.remove } } });
        }
        if (gradeChange?.add.length) {
          await tx.subjectGrade.createMany({ data: gradeChange.add.map((gradeId) => ({ subjectId: id, gradeId })), skipDuplicates: true });
        }
        return tx.subject.update({
          where: { id },
          data: {
            ...(dto.name ? { name: dto.name.trim() } : {}),
            ...(dto.departmentId ? { departmentId: dto.departmentId } : {}),
            ...(dto.description !== undefined ? { description: dto.description } : {}),
            ...(dto.prerequisiteSubjectId !== undefined ? { prerequisiteSubjectId: dto.prerequisiteSubjectId } : {}),
            ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          },
          include: SUBJECT_INCLUDE,
        });
      }),
    );

    // Deactivating drops unassessed registrations of open years; re-activating registers the students of the
    // subject's active grade offerings again (closed years and assessed registrations are never touched).
    if (
      dto.isActive !== undefined &&
      dto.isActive !== existing.isActive &&
      typeof (this.prisma as any).curriculum?.findMany === 'function'
    ) {
      const openMappings = await this.prisma.curriculum.findMany({
        where: { subjectId: id, isActive: true, academicYear: { status: { not: 'Closed' } } },
        select: { academicYearId: true, gradeId: true, streamId: true, sectionId: true, semester: true, maxMarks: true },
        take: 200,
      });
      await Promise.all(
        openMappings.map((m) =>
          syncCourseRegistrationsForScope(this.prisma, {
            academicYearId: m.academicYearId,
            gradeId: m.gradeId,
            streamId: m.streamId,
            sectionId: m.sectionId,
            subjectId: id,
            semester: m.semester,
            maxMarks: Number(m.maxMarks ?? 100),
            isActive: dto.isActive === true,
            actorUserId,
          }),
        ),
      );
    }

    await this.audit.log({
      entityType: 'Subject',
      entityId: id,
      action: 'UPDATE',
      actorCode: ActorCode.ACT_04,
      actorUserId,
      beforeState: { name: existing.name, isActive: existing.isActive, departmentId: existing.departmentId },
      afterState: { name: updated.name, isActive: updated.isActive, departmentId: updated.departmentId },
    });

    bumpSyncEpoch('academics');
    bumpSyncEpoch('registrar');
    this.realtime?.publish({ domain: 'academics', action: 'SUBJECT_UPDATED', actorCode: ActorCode.ACT_04 });
    this.realtime?.publish({ domain: 'registrar', action: 'SUBJECT_UPDATED', actorCode: ActorCode.ACT_04 });
    return updated;
  }

  async deleteSubject(id: string, actorUserId: string) {
    const existing = await this.prisma.subject.findUnique({ where: { id } });
    if (!existing) throw Errors.notFound(`Subject ${id} not found.`);

    const [curriculumCount, registrationCount, assignmentCount, timetableCount, markCount, publishedCount] =
      await Promise.all([
        typeof (this.prisma as any).curriculum?.count === 'function'
          ? this.prisma.curriculum.count({ where: { subjectId: id } })
          : Promise.resolve(0),
        typeof (this.prisma as any).studentCourseRegistration?.count === 'function'
          ? this.prisma.studentCourseRegistration.count({ where: { subjectId: id } })
          : Promise.resolve(0),
        typeof (this.prisma as any).teacherAssignment?.count === 'function'
          ? this.prisma.teacherAssignment.count({ where: { subjectId: id } })
          : Promise.resolve(0),
        typeof (this.prisma as any).timetableSlot?.count === 'function'
          ? this.prisma.timetableSlot.count({ where: { subjectId: id } })
          : Promise.resolve(0),
        typeof (this.prisma as any).markSubmission?.count === 'function'
          ? this.prisma.markSubmission.count({ where: { subjectId: id } })
          : Promise.resolve(0),
        typeof (this.prisma as any).publishedResult?.count === 'function'
          ? this.prisma.publishedResult.count({ where: { subjectId: id } })
          : Promise.resolve(0),
      ]);

    if (
      curriculumCount > 0 ||
      registrationCount > 0 ||
      assignmentCount > 0 ||
      timetableCount > 0 ||
      markCount > 0 ||
      publishedCount > 0
    ) {
      throw Errors.conflict(
        `Cannot delete subject "${existing.name}" because it has academic records (curriculum mappings: ${curriculumCount}, course registrations: ${registrationCount}, teacher assignments: ${assignmentCount}, published/submitted marks: ${markCount + publishedCount}). Deactivate the subject or its grade curriculum entries instead so historical student records stay intact.`,
        'SUBJECT_HAS_ACADEMIC_HISTORY',
      );
    }

    await this.prisma.subject.delete({ where: { id } });
    await this.audit.log({
      entityType: 'Subject',
      entityId: id,
      action: 'DELETE',
      actorCode: ActorCode.ACT_04,
      actorUserId,
      beforeState: { code: existing.code, name: existing.name },
    });

    bumpSyncEpoch('academics');
    bumpSyncEpoch('registrar');
    this.realtime?.publish({ domain: 'academics', action: 'SUBJECT_DELETED', actorCode: ActorCode.ACT_04 });
    this.realtime?.publish({ domain: 'registrar', action: 'SUBJECT_DELETED', actorCode: ActorCode.ACT_04 });
    return { success: true, deleted: true, id };
  }

  async mapCurriculumSubject(dto: MapCurriculumSubjectDto, actorUserId: string) {
    if (dto.weeklyPeriods < 1 || dto.weeklyPeriods > 10) {
      throw Errors.validation('Weekly periods must be between 1 and 10 periods per week.');
    }

    const semester = normalizeCurriculumSemester(dto.semester);
    const scope = {
      academicYearId: dto.academicYearId,
      gradeId: dto.gradeId,
      streamId: dto.streamId || null,
      sectionId: dto.sectionId || null,
    };
    // Everything the checks below need is read together; they are applied in order.
    const [grade, year, subject, streamLink, existing, lastOrder] = await Promise.all([
      this.prisma.grade.findUnique({
        where: { id: dto.gradeId },
      }),
      this.prisma.academicYear.findUnique({ where: { id: dto.academicYearId }, select: { id: true, status: true } }),
      this.prisma.subject.findUnique({
        where: { id: dto.subjectId },
        select: { id: true, name: true, isActive: true, gradeLinks: { select: { gradeId: true } } },
      }),
      dto.streamId
        ? this.prisma.streamGrade.findUnique({ where: { streamId_gradeId: { streamId: dto.streamId, gradeId: dto.gradeId } } })
        : Promise.resolve(null),
      // One mapping of a subject per year, grade and stream: an existing one is reported (or switched back on),
      // never duplicated.
      this.prisma.curriculum.findFirst({
        where: {
          ...scope,
          subjectId: dto.subjectId,
          ...(semester === 'Both' ? {} : { semester: { in: [semester, 'Both'] } }),
        },
        include: { subject: { include: { department: true } }, grade: true, stream: true },
      }),
      typeof (this.prisma as any).curriculum?.aggregate === 'function'
        ? this.prisma.curriculum.aggregate({ where: scope, _max: { displayOrder: true } })
        : null,
    ]);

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


    if (!year) throw Errors.notFound('Academic year not found.');
    if (year.status === 'Closed') throw Errors.illegalState('The academic year is closed: its curriculum is kept as history.', 'ACADEMIC_YEAR_CLOSED');
    if (!subject) throw Errors.notFound('Subject not found.');
    if (subject.isActive === false) throw Errors.validation(`${subject.name} is inactive. Activate the subject before assigning it to a grade.`);
    if (dto.streamId && !streamLink) throw Errors.validation(`The selected stream is not offered in Grade ${grade.gradeNumber}.`);
    await this.assertSubjectInGrade(subject.id, grade, subject.name, subject.gradeLinks);


    if (existing) {
      if (existing.isActive) {
        throw Errors.conflict(`${subject.name} is already assigned to ${grade.name} for this academic year and stream.`, 'CURRICULUM_DUPLICATE');
      }
      const reactivated = await this.prisma.curriculum.update({
        where: { id: existing.id },
        data: {
          isActive: true,
          semester,
          weeklyPeriods: dto.weeklyPeriods,
          passingMark: dto.passingMark ?? existing.passingMark ?? 50,
          maxMarks,
        },
        include: { subject: { include: { department: true } }, grade: true, stream: true },
      });
      await Promise.all([
        syncCourseRegistrationsForScope(this.prisma, {
          academicYearId: dto.academicYearId,
          gradeId: dto.gradeId,
          streamId: dto.streamId || null,
          sectionId: dto.sectionId || null,
          subjectId: dto.subjectId,
          semester,
          maxMarks,
          isActive: true,
          actorUserId,
        }),
        this.audit.log({
          entityType: 'Curriculum',
          entityId: existing.id,
          action: 'CURRICULUM_ACTIVATED',
          actorCode: ActorCode.ACT_04,
          actorUserId,
          afterState: { grade: grade.name, subject: subject.name, semester, isActive: true },
        }),
      ]);
      bumpSyncEpoch('academics');
      bumpSyncEpoch('registrar');
      bumpSyncEpoch('students');
      this.realtime?.publish({ domain: 'academics', action: 'CURRICULUM_MAPPED', actorCode: ActorCode.ACT_04 });
      this.realtime?.publish({ domain: 'registrar', action: 'CURRICULUM_MAPPED', actorCode: ActorCode.ACT_04 });
      return reactivated;
    }


    const curriculum = await this.prisma.curriculum.create({
      data: {
        displayOrder: Number(lastOrder?._max?.displayOrder ?? 0) + 1,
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

    await Promise.all([
      syncCourseRegistrationsForScope(this.prisma, {
        academicYearId: dto.academicYearId,
        gradeId: dto.gradeId,
        streamId: dto.streamId || null,
        sectionId: dto.sectionId || null,
        subjectId: dto.subjectId,
        semester,
        maxMarks,
        isActive: true,
        actorUserId,
      }),
      this.audit.log({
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
      }),
    ]);

    bumpSyncEpoch('academics');
    bumpSyncEpoch('registrar');
    bumpSyncEpoch('students');
    this.realtime?.publish({ domain: 'academics', action: 'CURRICULUM_MAPPED', actorCode: ActorCode.ACT_04 });
    this.realtime?.publish({ domain: 'registrar', action: 'CURRICULUM_MAPPED', actorCode: ActorCode.ACT_04 });
    return curriculum;
  }

  async getCurriculumForGrade(
    academicYearId?: string,
    gradeId?: string,
    streamId?: string,
    semester?: string,
    includeInactive = false,
  ) {
    const rows = await this.prisma.curriculum.findMany({
      where: {
        ...(includeInactive ? {} : { isActive: true }),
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
      orderBy: [{ grade: { gradeNumber: 'asc' } }, { displayOrder: 'asc' }, { subject: { name: 'asc' } }],
      take: 1500,
    });
    // An entry can belong to one section only: its name tells it apart from the whole grade's entry.
    const sectionIds = [...new Set(rows.flatMap((r) => (r.sectionId ? [r.sectionId] : [])))];
    const sections = sectionIds.length
      ? await this.prisma.section.findMany({ where: { id: { in: sectionIds } }, select: { id: true, name: true }, take: sectionIds.length })
      : [];
    const sectionNames = new Map(sections.map((s) => [s.id, s.name]));
    return rows.map((r) => ({ ...r, sectionName: r.sectionId ? (sectionNames.get(r.sectionId) ?? null) : null }));
  }

  /**
   * Read-only curriculum coverage audit for an academic year (default: the current year).
   * For every active grade (and each linked stream for stream grades) reports the active
   * subjects offered per semester ('Both' counts for Semester 1 and 2), curriculum rows that
   * point at inactive subjects (never registered), and active enrollments still missing course
   * registrations. Registration fails with CURRICULUM_NOT_CONFIGURED for any 'NotConfigured' row.
   */
  async getCurriculumCoverage(academicYearId?: string) {
    const findYear = academicYearId
      ? this.prisma.academicYear.findUnique({ where: { id: academicYearId } })
      : this.prisma.academicYear.findFirst({ where: { isCurrent: true } });
    // A named year is read with its curriculum; the current one must be known first to count its enrollments.
    const yearId = academicYearId || (await findYear)?.id;
    if (!yearId) throw Errors.notFound('No current academic year is configured.');

    const [year, grades, rows, enrollmentsWithoutCourses] = await Promise.all([
      findYear,
      this.prisma.grade.findMany({
        where: { isActive: true },
        include: { streamGrades: { include: { stream: { select: { id: true, code: true, name: true } } } } },
        orderBy: { gradeNumber: 'asc' },
      }),
      this.prisma.curriculum.findMany({
        where: { academicYearId: yearId, isActive: true },
        select: {
          gradeId: true,
          streamId: true,
          sectionId: true,
          semester: true,
          subject: { select: { id: true, code: true, name: true, isActive: true } },
        },
      }),
      this.prisma.studentEnrollment.groupBy({
        by: ['gradeId'],
        where: {
          academicYearId: yearId,
          status: { in: ['Active', 'Repeating'] },
          courseRegistrations: { none: { status: 'Registered' } },
        },
        _count: { _all: true },
      }),
    ]);

    if (!year) throw Errors.notFound(`Academic year ${academicYearId} not found.`);

    const missingByGrade = new Map(enrollmentsWithoutCourses.map((g) => [g.gradeId, g._count._all]));

    const coverageFor = (gradeId: string, streamId: string | null) => {
      const applicable = rows.filter(
        (r) => r.gradeId === gradeId && (r.streamId === null || r.streamId === streamId),
      );
      const bySemester: Record<string, Set<string>> = { 'Semester 1': new Set(), 'Semester 2': new Set() };
      const inactive = new Map<string, { id: string; code: string; name: string }>();
      let sectionSpecificRows = 0;
      for (const row of applicable) {
        if (!row.subject.isActive) {
          inactive.set(row.subject.id, { id: row.subject.id, code: row.subject.code, name: row.subject.name });
          continue;
        }
        if (row.sectionId) sectionSpecificRows++;
        for (const semester of expandCurriculumSemester(row.semester)) bySemester[semester]!.add(row.subject.id);
      }
      const s1 = bySemester['Semester 1']!.size;
      const s2 = bySemester['Semester 2']!.size;
      const status =
        s1 === 0 && s2 === 0
          ? 'NotConfigured'
          : s1 === 0
            ? 'MissingSemester1'
            : s2 === 0
              ? 'MissingSemester2'
              : 'Complete';
      return {
        status,
        semester1SubjectCount: s1,
        semester2SubjectCount: s2,
        sectionSpecificRows,
        inactiveSubjects: Array.from(inactive.values()),
      };
    };

    type CoverageEntry = ReturnType<typeof coverageFor> & {
      gradeId: string;
      gradeName: string;
      gradeNumber: number;
      stream: { id: string; code: string; name: string } | null;
      activeEnrollmentsWithoutCourses: number;
    };
    const entries = grades.flatMap((grade): CoverageEntry[] => {
      const base = { gradeId: grade.id, gradeName: grade.name, gradeNumber: grade.gradeNumber };
      const missing = missingByGrade.get(grade.id) ?? 0;
      if (grade.requiresStream && grade.streamGrades.length > 0) {
        return grade.streamGrades.map((sg) => ({
          ...base,
          stream: sg.stream,
          ...coverageFor(grade.id, sg.stream.id),
          activeEnrollmentsWithoutCourses: missing,
        }));
      }
      return [{ ...base, stream: null, ...coverageFor(grade.id, null), activeEnrollmentsWithoutCourses: missing }];
    });

    return {
      academicYear: { id: year.id, code: year.code, name: year.name, isCurrent: year.isCurrent },
      summary: {
        gradesAudited: grades.length,
        complete: entries.filter((e) => e.status === 'Complete').length,
        incomplete: entries.filter((e) => e.status !== 'Complete').length,
        inactiveSubjectRows: entries.reduce((n, e) => n + e.inactiveSubjects.length, 0),
        activeEnrollmentsWithoutCourses: Array.from(missingByGrade.values()).reduce((a, b) => a + b, 0),
      },
      grades: entries,
    };
  }

  async removeCurriculumItem(id: string, actorUserId: string) {
    const existing = await this.prisma.curriculum.findUnique({
      where: { id },
      include: { academicYear: { select: { status: true } } },
    });
    if (!existing) {
      throw Errors.notFound(`Curriculum item ${id} not found.`);
    }
    if (existing.academicYear?.status === 'Closed') {
      throw Errors.illegalState(
        'The academic year is closed: its curriculum is kept as history and cannot be removed or deactivated.',
        'ACADEMIC_YEAR_CLOSED',
      );
    }

    // Deactivated, never deleted: students already registered with marks or results keep their courses and records.
    await this.prisma.curriculum.update({ where: { id }, data: { isActive: false } });
    await Promise.all([
      syncCourseRegistrationsForScope(this.prisma, {
        academicYearId: existing.academicYearId,
        gradeId: existing.gradeId,
        streamId: existing.streamId,
        sectionId: existing.sectionId,
        subjectId: existing.subjectId,
        semester: existing.semester,
        isActive: false,
        actorUserId,
      }),
      this.audit.log({
        entityType: 'Curriculum',
        entityId: id,
        action: 'CURRICULUM_DEACTIVATED',
        actorCode: ActorCode.ACT_04,
        actorUserId,
        beforeState: {
          academicYearId: existing.academicYearId,
          gradeId: existing.gradeId,
          subjectId: existing.subjectId,
        },
      }),
    ]);

    bumpSyncEpoch('academics');
    bumpSyncEpoch('registrar');
    bumpSyncEpoch('students');
    this.realtime?.publish({ domain: 'academics', action: 'CURRICULUM_REMOVED', actorCode: ActorCode.ACT_04 });
    this.realtime?.publish({ domain: 'registrar', action: 'CURRICULUM_REMOVED', actorCode: ActorCode.ACT_04 });
    return { success: true, id, isActive: false };
  }

  /** Registrar edits a grade's subject: active or not, semester, weekly periods, pass mark, maximum marks. */
  async updateCurriculumItem(
    id: string,
    body: { isActive?: boolean; semester?: string; weeklyPeriods?: number; passingMark?: number; maxMarks?: number },
    actorUserId: string,
  ) {
    const existing = await this.prisma.curriculum.findUnique({
      where: { id },
      include: { academicYear: { select: { status: true } }, subject: { select: { name: true, isActive: true } } },
    });
    if (!existing) throw Errors.notFound(`Curriculum item ${id} not found.`);
    if (existing.academicYear.status === 'Closed') {
      throw Errors.illegalState('The academic year is closed: its curriculum is kept as history.', 'ACADEMIC_YEAR_CLOSED');
    }
    const data: Record<string, unknown> = {};
    if (body.isActive !== undefined) {
      if (body.isActive && !existing.subject.isActive) {
        throw Errors.validation(`${existing.subject.name} is inactive. Activate the subject first.`);
      }
      data.isActive = Boolean(body.isActive);
    }
    if (body.semester !== undefined) {
      body.semester = normalizeCurriculumSemester(body.semester);
      if (!['Semester 1', 'Semester 2', 'Both'].includes(body.semester)) {
        throw Errors.validation("Semester must be 'Semester 1', 'Semester 2', or 'Both'.");
      }
      data.semester = body.semester;
    }
    if (body.weeklyPeriods !== undefined) {
      const n = Number(body.weeklyPeriods);
      if (!Number.isInteger(n) || n < 1 || n > 10) throw Errors.validation('Weekly periods must be between 1 and 10 periods per week.');
      data.weeklyPeriods = n;
    }
    if (body.passingMark !== undefined) {
      const n = Number(body.passingMark);
      if (!Number.isFinite(n) || n < 0 || n > 100) throw Errors.validation('The pass mark must be between 0 and 100.');
      data.passingMark = n;
    }
    if (body.maxMarks !== undefined) {
      const n = Number(body.maxMarks);
      if (!Number.isFinite(n) || n <= 0 || n > 1000) throw Errors.validation('Maximum marks must be between 1 and 1000.');
      data.maxMarks = n;
    }
    if (Object.keys(data).length === 0) throw Errors.validation('Nothing to change.');
    // A section's own course never repeats a course the whole grade already takes.
    if (data.isActive === true && !existing.isActive && existing.sectionId) {
      const semester = normalizeCurriculumSemester(body.semester ?? existing.semester);
      const gradeWide = await this.prisma.curriculum.findFirst({
        where: {
          academicYearId: existing.academicYearId,
          gradeId: existing.gradeId,
          subjectId: existing.subjectId,
          sectionId: null,
          isActive: true,
          ...(existing.streamId ? { OR: [{ streamId: existing.streamId }, { streamId: null }] } : {}),
          ...(semester === 'Both' ? {} : { semester: { in: [semester, 'Both'] } }),
        },
        select: { id: true },
      });
      if (gradeWide) {
        throw Errors.conflict(
          `${existing.subject.name} is already a course of the whole grade, so it cannot be activated again for one section.`,
          'COURSE_ALREADY_GRADE_WIDE',
        );
      }
    }
    const affectsPublishedScale =
      data.maxMarks !== undefined ||
      data.passingMark !== undefined ||
      data.semester !== undefined ||
      data.isActive === false;
    if (affectsPublishedScale && typeof (this.prisma as any).publishedResult?.count === 'function') {
      const publishedCount = await (this.prisma as any).publishedResult.count({
        where: {
          subjectId: existing.subjectId,
          studentEnrollment: {
            academicYearId: existing.academicYearId,
            gradeId: existing.gradeId,
            ...(existing.streamId ? { streamId: existing.streamId } : {}),
            ...(existing.sectionId ? { sectionId: existing.sectionId } : {}),
          },
        },
      });
      if (publishedCount > 0) {
        throw Errors.illegalState(
          'Published results already exist for this course. Marking scale, passing mark, semester, and active status are locked to protect historical grades.',
          'PUBLISHED_RESULTS_LOCKED',
        );
      }
    }
    const updated = await this.prisma.curriculum.update({
      where: { id },
      data,
      include: { subject: { include: { department: true } }, grade: true, stream: true },
    });
    await Promise.all([
      syncCourseRegistrationsForScope(this.prisma, {
        academicYearId: existing.academicYearId,
        gradeId: existing.gradeId,
        streamId: existing.streamId,
        sectionId: existing.sectionId,
        subjectId: existing.subjectId,
        semester: updated.semester,
        maxMarks: Number(updated.maxMarks),
        isActive: updated.isActive,
        actorUserId,
      }),
      this.audit.log({
        entityType: 'Curriculum',
        entityId: id,
        action: 'CURRICULUM_UPDATED',
        actorCode: ActorCode.ACT_04,
        actorUserId,
        beforeState: { isActive: existing.isActive, semester: existing.semester, weeklyPeriods: existing.weeklyPeriods, maxMarks: Number(existing.maxMarks) },
        afterState: data,
      }),
    ]);
    bumpSyncEpoch('academics');
    bumpSyncEpoch('registrar');
    bumpSyncEpoch('students');
    this.realtime?.publish({ domain: 'academics', action: 'CURRICULUM_MAPPED', actorCode: ActorCode.ACT_04 });
    this.realtime?.publish({ domain: 'registrar', action: 'CURRICULUM_MAPPED', actorCode: ActorCode.ACT_04 });
    return updated;
  }

  /**
   * Applies the school's standard course catalog to an academic year (e.g. a new year): every catalog subject is
   * mapped to its grade and stream once. Idempotent: existing mappings are kept as they are (an inactive one stays
   * inactive), nothing is duplicated.
   */
  async applyStandardCatalog(academicYearId: string, actorUserId: string) {
    const year = await this.prisma.academicYear.findUnique({ where: { id: academicYearId }, select: { id: true, name: true, status: true } });
    if (!year) throw Errors.notFound('Academic year not found.');
    if (year.status === 'Closed') throw Errors.illegalState('The academic year is closed: its curriculum is kept as history.', 'ACADEMIC_YEAR_CLOSED');
    const codes = [...new Set(STANDARD_COURSE_CATALOG.flatMap((c) => c.subjects.map(([code]) => code)))];
    const [grades, streams, subjects, existing] = await Promise.all([
      this.prisma.grade.findMany({ where: { gradeNumber: { in: [9, 10, 11, 12] }, isActive: true }, select: { id: true, gradeNumber: true }, take: 20 }),
      this.prisma.stream.findMany({ select: { id: true, code: true }, take: 20 }),
      this.prisma.subject.findMany({ where: { code: { in: codes } }, select: { id: true, code: true, isActive: true }, take: 50 }),
      this.prisma.curriculum.findMany({
        where: { academicYearId, sectionId: null },
        select: { gradeId: true, streamId: true, subjectId: true },
        take: 2000,
      }),
    ]);
    const missingSubjects = codes.filter((c) => !subjects.some((s) => s.code === c));
    if (missingSubjects.length) {
      throw Errors.illegalState(`Catalog subjects are missing: ${missingSubjects.join(', ')}. Run the database migrations.`, 'CATALOG_SUBJECTS_MISSING');
    }
    const have = new Set(existing.map((e) => `${e.gradeId}|${e.streamId ?? ''}|${e.subjectId}`));
    const rows: Array<{ academicYearId: string; gradeId: string; streamId: string | null; subjectId: string; semester: string; weeklyPeriods: number; passingMark: number; maxMarks: number; isActive: boolean; displayOrder: number }> = [];
    for (const entry of STANDARD_COURSE_CATALOG) {
      const grade = grades.find((g) => g.gradeNumber === entry.gradeNumber);
      const stream = entry.streamCode ? streams.find((s) => s.code === entry.streamCode) : null;
      if (!grade || (entry.streamCode && !stream)) continue;
      for (const [position, [code, weeklyPeriods, activeByDefault = true]] of entry.subjects.entries()) {
        const subject = subjects.find((s) => s.code === code)!;
        const key = `${grade.id}|${stream?.id ?? ''}|${subject.id}`;
        if (have.has(key)) continue;
        have.add(key);
        rows.push({ academicYearId, gradeId: grade.id, streamId: stream?.id ?? null, subjectId: subject.id, semester: 'Both', weeklyPeriods, passingMark: 50, maxMarks: 100, isActive: activeByDefault, displayOrder: position + 1 });
      }
    }
    if (rows.length) {
      await this.prisma.curriculum.createMany({ data: rows, skipDuplicates: true });
    }
    // Catalog subjects belong to the grades the catalog maps them to.
    const links = new Map<string, { subjectId: string; gradeId: string }>();
    for (const entry of STANDARD_COURSE_CATALOG) {
      const grade = grades.find((g) => g.gradeNumber === entry.gradeNumber);
      if (!grade) continue;
      for (const [code] of entry.subjects) {
        const subject = subjects.find((s) => s.code === code)!;
        links.set(`${subject.id}|${grade.id}`, { subjectId: subject.id, gradeId: grade.id });
      }
    }
    if (links.size && typeof (this.prisma as any).subjectGrade?.createMany === 'function') {
      await this.prisma.subjectGrade.createMany({ data: [...links.values()], skipDuplicates: true });
    }
    // Always sync missing active course registrations for existing enrollments (e.g., when catalog rows already exist from migrations).
    const registrationsSynced = await syncAllActiveCurriculumForYear(this.prisma, academicYearId, actorUserId);
    await this.audit.log({
      entityType: 'Curriculum',
      entityId: academicYearId,
      action: 'CURRICULUM_CATALOG_APPLIED',
      actorCode: ActorCode.ACT_04,
      actorUserId,
      afterState: { academicYear: year.name, added: rows.length, registrationsSynced },
    });
    bumpSyncEpoch('academics');
    bumpSyncEpoch('registrar');
    bumpSyncEpoch('students');
    if (rows.length || registrationsSynced > 0) {
      this.realtime?.publish({ domain: 'academics', action: 'CURRICULUM_MAPPED', actorCode: ActorCode.ACT_04 });
      this.realtime?.publish({ domain: 'registrar', action: 'CURRICULUM_MAPPED', actorCode: ActorCode.ACT_04 });
      this.realtime?.publish({ domain: 'students', action: 'CURRICULUM_MAPPED', actorCode: ActorCode.ACT_04 });
    }
    return { success: true, academicYearId, added: rows.length, registrationsSynced };
  }
}
