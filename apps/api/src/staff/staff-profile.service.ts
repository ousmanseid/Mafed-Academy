import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface CreateEmployeeDto {
  personId: string;
  employeeCode?: string;
  departmentId?: string;
  jobTitle: string;
  hireDate: string | Date;
}

export interface UpdateEmployeeDto {
  departmentId?: string;
  jobTitle?: string;
  employmentStatus?: 'Active' | 'OnLeave' | 'Suspended' | 'Exited';
}

/**
 * Enterprise Staff & Employee Profile Management Service
 * Source Authority: MOD-06, BR-016
 *
 * Rules:
 * - 1:1 mapping between Person and Employee
 * - Generates unique institutional employee code if not provided
 * - Tracks employment status and department affiliation
 * - Full audit trail recorded (SC-21)
 */
@Injectable()
export class StaffProfileService {
  private readonly logger = new Logger(StaffProfileService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Create employee record linked to Person (MOD-06)
   */
  async createEmployee(dto: CreateEmployeeDto, actorUserId: string) {
    const person = await this.prisma.person.findUnique({
      where: { id: dto.personId },
    });

    if (!person) {
      throw Errors.notFound(`Person ${dto.personId} not found.`);
    }

    const existingEmployee = await this.prisma.employee.findUnique({
      where: { personId: dto.personId },
    });

    if (existingEmployee) {
      throw Errors.conflict(
        `Employee record already exists for this person (${existingEmployee.employeeCode}).`,
      );
    }

    // Auto-generate employeeCode if not explicitly supplied
    let employeeCode = dto.employeeCode?.trim().toUpperCase();
    if (!employeeCode) {
      const year = new Date().getFullYear();
      const count = await this.prisma.employee.count();
      employeeCode = `EMP-${year}-${String(count + 1).padStart(4, '0')}`;
    }

    // Verify code uniqueness
    const codeConflict = await this.prisma.employee.findUnique({
      where: { employeeCode },
    });
    if (codeConflict) {
      throw Errors.conflict(`Employee code '${employeeCode}' is already in use.`);
    }

    const employee = await this.prisma.employee.create({
      data: {
        personId: dto.personId,
        employeeCode,
        departmentId: dto.departmentId || null,
        jobTitle: dto.jobTitle.trim(),
        hireDate: new Date(dto.hireDate),
        employmentStatus: 'Active',
      },
      include: {
        person: true,
      },
    });

    await this.audit.log({
      entityType: 'Employee',
      entityId: employee.id,
      action: 'CREATE',
      actorCode: ActorCode.ACT_02, // Director / HR
      afterState: {
        employeeCode: employee.employeeCode,
        jobTitle: employee.jobTitle,
        departmentId: employee.departmentId,
        status: employee.employmentStatus,
      },
    });

    this.logger.log(`Created employee profile: ${employee.employeeCode} (${employee.id})`);
    return employee;
  }

  /**
   * Update employee profile
   */
  async updateEmployee(employeeId: string, dto: UpdateEmployeeDto, actorUserId: string) {
    const existing = await this.prisma.employee.findUnique({
      where: { id: employeeId },
    });

    if (!existing) {
      throw Errors.notFound(`Employee ${employeeId} not found.`);
    }

    const updated = await this.prisma.employee.update({
      where: { id: employeeId },
      data: {
        departmentId: dto.departmentId !== undefined ? dto.departmentId : existing.departmentId,
        jobTitle: dto.jobTitle || existing.jobTitle,
        employmentStatus: dto.employmentStatus || existing.employmentStatus,
      },
      include: {
        person: true,
      },
    });

    await this.audit.log({
      entityType: 'Employee',
      entityId: employeeId,
      action: 'UPDATE',
      actorCode: ActorCode.ACT_02,
      beforeState: {
        jobTitle: existing.jobTitle,
        employmentStatus: existing.employmentStatus,
      },
      afterState: {
        jobTitle: updated.jobTitle,
        employmentStatus: updated.employmentStatus,
      },
    });

    return updated;
  }

  /**
   * Retrieve employee profile by ID
   */
  async getEmployee(employeeId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      include: {
        person: true,
        appointments: { where: { status: 'Active' } },
        employmentContracts: { orderBy: { versionNo: 'desc' }, take: 1 },
      },
    });

    if (!employee) {
      throw Errors.notFound(`Employee ${employeeId} not found.`);
    }

    return employee;
  }

  /**
   * List employees
   */
  async listEmployees(filter?: { departmentId?: string; employmentStatus?: string }) {
    return await this.prisma.employee.findMany({
      where: {
        departmentId: filter?.departmentId,
        employmentStatus: filter?.employmentStatus,
      },
      include: { person: true },
      orderBy: { employeeCode: 'asc' },
    });
  }
}
