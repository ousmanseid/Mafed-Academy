import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface AssignTeacherDto {
  academicYearId: string;
  sectionId: string;
  subjectId: string;
  employeeId: string;
  assignmentRole?: 'Primary' | 'CoTeacher';
}

/**
 * Enterprise Teacher-Subject-Section Assignment Service
 * Source Authority: MOD-06, BR-004, BR-017 (D-45)
 *
 * Rules:
 * - Assigns teaching staff to specific subjects and sections
 * - BR-017: Scoped teaching authority: teachers can only record marks/attendance for assigned classes
 * - Exactly one active 'Primary' teacher per (section, subject, academicYear)
 * - Supports Co-Teacher designation (D-45)
 * - Full audit trail recorded (SC-21)
 */
@Injectable()
export class TeacherSubjectAssignmentService {
  private readonly logger = new Logger(TeacherSubjectAssignmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Assign a teacher to a section and subject (BR-017)
   */
  async assignTeacher(dto: AssignTeacherDto, actorUserId: string) {
    const role = dto.assignmentRole || 'Primary';

    // Verify employee exists and is active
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
      actorCode: ActorCode.ACT_02,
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

  /**
   * Deactivate a teaching assignment
   */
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
      actorCode: ActorCode.ACT_02,
      beforeState: { isActive: true },
      afterState: { isActive: false },
    });

    return updated;
  }

  /**
   * Get all active teaching assignments for a teacher
   */
  async getTeacherAssignments(employeeId: string, academicYearId?: string) {
    return await this.prisma.teacherAssignment.findMany({
      where: {
        employeeId,
        academicYearId,
        isActive: true,
      },
    });
  }

  /**
   * Check whether a teacher is authorized to teach a given section & subject (BR-017)
   */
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
