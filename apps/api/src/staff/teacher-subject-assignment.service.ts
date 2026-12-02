import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { Errors } from '@mafed/shared';
import { parseStringList } from './recruitment-helpers.js';

export interface AssignTeacherDto {
  academicYearId: string;
  sectionId: string;
  subjectId: string;
  employeeId: string;
  assignmentRole?: 'Primary' | 'CoTeacher';
}

const STOP_WORDS = new Set(['grade', 'general', 'level', 'course', 'studies', 'basic', 'advanced', 'and', 'for', 'the', 'in', 'of']);

function extractKeywords(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
}

function majorMatchesSubject(major: string, subjectName: string, subjectCode: string): boolean {
  const majorTokens = extractKeywords(major);
  if (majorTokens.length === 0) return true;
  const subjectTokens = extractKeywords(`${subjectName} ${subjectCode}`);
  if (subjectTokens.length === 0) return true;

  return majorTokens.some((mt) =>
    subjectTokens.some((st) => st.startsWith(mt.slice(0, 4)) || mt.startsWith(st.slice(0, 4))),
  );
}

/**
 * Enterprise Teacher-Subject-Section Assignment Service
 * Source Authority: MOD-06, BR-004, BR-017 (D-45)
 */
@Injectable()
export class TeacherSubjectAssignmentService {
  private readonly logger = new Logger(TeacherSubjectAssignmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Assign a teacher to a section and subject (BR-017) with qualification,
   * duplicate, department, and workload enforcement.
   */
  async assignTeacher(
    dto: AssignTeacherDto,
    actorUserId: string,
    options?: { departmentId?: string },
  ) {
    const role = dto.assignmentRole || 'Primary';

    const employee = await this.prisma.employee.findUnique({
      where: { id: dto.employeeId },
      include: { person: true },
    });

    if (!employee || employee.employmentStatus !== 'Active') {
      throw Errors.illegalState(
        'Teacher must be an active employee to receive teaching assignments.',
        'INACTIVE_EMPLOYEE',
      );
    }

    // Subject, department, and teacher qualification validation when subject lookup is available
    if (typeof (this.prisma as any).subject?.findUnique === 'function') {
      const subject = await this.prisma.subject.findUnique({
        where: { id: dto.subjectId },
        select: { id: true, name: true, code: true, departmentId: true, isActive: true },
      });
      if (!subject || !subject.isActive) {
        throw Errors.notFound(`Subject ${dto.subjectId} not found or inactive.`);
      }

      if (options?.departmentId && subject.departmentId !== options.departmentId) {
        throw Errors.forbidden(
          `Subject "${subject.name}" does not belong to your authorized department.`,
          'SUBJECT_DEPARTMENT_MISMATCH',
        );
      }

      if (employee.departmentId && subject.departmentId !== employee.departmentId) {
        throw Errors.conflict(
          `Teacher belongs to a different academic department and cannot be assigned to "${subject.name}".`,
          'TEACHER_DEPARTMENT_MISMATCH',
        );
      }

      const qualifiedIds = parseStringList((employee as any).qualifiedSubjectIdsJson);
      if (qualifiedIds.length > 0 && !qualifiedIds.includes(dto.subjectId)) {
        const teacherName = `${employee.person?.firstName || ''} ${employee.person?.lastName || ''}`.trim();
        throw Errors.conflict(
          `Teacher ${teacherName || employee.employeeCode} is not qualified for subject "${subject.name}" based on registered qualifications (major: ${(employee as any).teachingMajor || 'Unspecified'}).`,
          'TEACHER_SUBJECT_QUALIFICATION_MISMATCH',
        );
      }

      if (qualifiedIds.length === 0 && (employee as any).teachingMajor) {
        const major = String((employee as any).teachingMajor);
        if (!majorMatchesSubject(major, subject.name, subject.code)) {
          const teacherName = `${employee.person?.firstName || ''} ${employee.person?.lastName || ''}`.trim();
          throw Errors.conflict(
            `Teacher ${teacherName || employee.employeeCode} has teaching major "${major}" which does not qualify for "${subject.name}".`,
            'TEACHER_SUBJECT_QUALIFICATION_MISMATCH',
          );
        }
      }
    }

    // Duplicate assignment guard for the exact (academicYear, section, subject, employee)
    const duplicate = await this.prisma.teacherAssignment.findFirst({
      where: {
        academicYearId: dto.academicYearId,
        sectionId: dto.sectionId,
        subjectId: dto.subjectId,
        employeeId: dto.employeeId,
        isActive: true,
      },
    });
    if (duplicate && duplicate.employeeId === dto.employeeId) {
      throw Errors.conflict(
        'This teacher is already actively assigned to this subject and section for the selected academic year.',
        'DUPLICATE_TEACHER_ASSIGNMENT',
      );
    }

    // Workload ceiling validation using SystemConfig when available
    if (typeof (this.prisma as any).teacherAssignment?.count === 'function') {
      let maxLoad = 8;
      if (typeof (this.prisma as any).systemConfig?.findUnique === 'function') {
        const cfg = await this.prisma.systemConfig.findUnique({
          where: { key: 'hr.max_assignments_per_teacher' },
          select: { valueJson: true },
        });
        const configured = Number((cfg?.valueJson as any)?.max ?? cfg?.valueJson);
        if (!Number.isNaN(configured) && configured > 0) {
          maxLoad = configured;
        }
      }

      const currentLoad = await this.prisma.teacherAssignment.count({
        where: {
          employeeId: dto.employeeId,
          academicYearId: dto.academicYearId,
          isActive: true,
        },
      });
      if (currentLoad >= maxLoad) {
        throw Errors.conflict(
          `Teacher has reached the maximum configured workload of ${maxLoad} active teaching assignments for this academic year.`,
          'WORKLOAD_LIMIT_EXCEEDED',
        );
      }
    }

    // If Primary, ensure no other active Primary teacher is already assigned
    if (role === 'Primary') {
      const existingPrimary = await this.prisma.teacherAssignment.findFirst({
        where: {
          academicYearId: dto.academicYearId,
          sectionId: dto.sectionId,
          subjectId: dto.subjectId,
          assignmentRole: 'Primary',
          isActive: true,
        },
        include: { employee: { include: { person: true } } },
      });

      if (existingPrimary && existingPrimary.employeeId !== dto.employeeId) {
        throw Errors.conflict(
          `Section already has a primary teacher assigned for this subject (${existingPrimary.employee.person.firstName} ${existingPrimary.employee.person.lastName}).`,
          'PRIMARY_TEACHER_EXISTS',
        );
      }
    }

    const assignment = await this.prisma.teacherAssignment.create({
      data: {
        academicYearId: dto.academicYearId,
        sectionId: dto.sectionId,
        subjectId: dto.subjectId,
        employeeId: dto.employeeId,
        assignmentRole: role,
        isActive: true,
      },
    });

    await this.audit.log({
      entityType: 'TeacherAssignment',
      entityId: assignment.id,
      action: 'CREATE',
      actorUserId,
      afterState: {
        academicYearId: dto.academicYearId,
        sectionId: dto.sectionId,
        subjectId: dto.subjectId,
        employeeId: dto.employeeId,
        assignmentRole: role,
      },
    });

    this.logger.log(
      `Assigned ${employee.employeeCode} as ${role} teacher for section ${dto.sectionId}, subject ${dto.subjectId}`,
    );

    return assignment;
  }

  async deactivateAssignment(assignmentId: string, actorUserId: string) {
    const assignment = await this.prisma.teacherAssignment.findUnique({
      where: { id: assignmentId },
    });

    if (!assignment) {
      throw Errors.notFound(`Assignment ${assignmentId} not found.`);
    }

    const updated = await this.prisma.teacherAssignment.update({
      where: { id: assignmentId },
      data: { isActive: false },
    });

    await this.audit.log({
      entityType: 'TeacherAssignment',
      entityId: assignmentId,
      action: 'REVOKE',
      actorUserId,
      beforeState: { isActive: true },
      afterState: { isActive: false },
    });

    return updated;
  }

  async getTeacherAssignments(employeeId: string, academicYearId?: string) {
    return await this.prisma.teacherAssignment.findMany({
      where: {
        employeeId,
        academicYearId,
        isActive: true,
      },
    });
  }

  async isTeacherAssigned(
    employeeId: string,
    sectionId: string,
    subjectId: string,
    academicYearId: string,
  ): Promise<boolean> {
    const assignment = await this.prisma.teacherAssignment.findFirst({
      where: {
        employeeId,
        sectionId,
        subjectId,
        academicYearId,
        isActive: true,
      },
    });

    return !!assignment;
  }
}
