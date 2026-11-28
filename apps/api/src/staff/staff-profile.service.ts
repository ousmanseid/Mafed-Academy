import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface CreateEmployeeDto {
  personId?: string;
  fullName?: string;
  gender?: string;
  email?: string;
  phone?: string;
  nationalIdOrKebele?: string;
  campusAllocation?: string;
  employeeCode?: string;
  departmentId?: string;
  jobTitle: string;
  hireDate: string | Date;
  employmentType?: 'Permanent' | 'FixedTerm' | 'Probation';
  salaryEtb?: number;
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
    if (dto.personId) {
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
        actorUserId,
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

    const fullName = dto.fullName?.trim() || '';
    const email = dto.email?.trim().toLowerCase() || '';
    const phone = dto.phone?.trim() || '';
    if (!fullName || !email.includes('@') || !phone || !dto.jobTitle?.trim()) {
      throw Errors.validation(
        'Full name, valid institutional email, phone, and job title are required to create an employee.',
      );
    }

    const parts = fullName.split(/\s+/);
    const firstName = parts[0] || fullName;
    const middleName = parts.length > 2 ? parts.slice(1, -1).join(' ') : '';
    const lastName = parts.length > 1 ? parts[parts.length - 1]! : 'Staff';

    const existingEmailPerson = await this.prisma.person.findFirst({
      where: { primaryEmail: { equals: email, mode: 'insensitive' } },
      include: { employee: true },
    });
    if (existingEmailPerson?.employee) {
      throw Errors.conflict(
        `An employee record already exists for '${email}' (${existingEmailPerson.employee.employeeCode}).`,
      );
    }

    const employee = await this.prisma.$transaction(async (tx) => {
      const person =
        existingEmailPerson ??
        (await tx.person.create({
          data: {
            firstName,
            middleName,
            lastName,
            gender: dto.gender?.trim() || 'UNSPECIFIED',
            primaryPhone: phone,
            primaryEmail: email,
            addressJson: {
              nationalIdOrKebele: dto.nationalIdOrKebele?.trim() || null,
              campusAllocation: dto.campusAllocation?.trim() || null,
            },
          },
        }));

      let employeeCode = dto.employeeCode?.trim().toUpperCase();
      if (!employeeCode) {
        const year = new Date().getFullYear();
        let seq = (await tx.employee.count()) + 1;
        while (true) {
          const candidate = `EMP-${year}-${String(seq).padStart(4, '0')}`;
          const clash = await tx.employee.findUnique({ where: { employeeCode: candidate } });
          if (!clash) {
            employeeCode = candidate;
            break;
          }
          seq++;
        }
      }

      const hireDate = dto.hireDate ? new Date(dto.hireDate) : new Date();
      const createdEmp = await tx.employee.create({
        data: {
          personId: person.id,
          employeeCode,
          departmentId: dto.departmentId || null,
          jobTitle: dto.jobTitle.trim(),
          hireDate,
          employmentStatus: 'Active',
        },
        include: { person: true },
      });

      if (dto.salaryEtb && Number(dto.salaryEtb) > 0) {
        const contractType = dto.employmentType || 'Permanent';
        const endDate =
          contractType === 'Permanent'
            ? null
            : new Date(hireDate.getTime() + 365 * 86400000);
        await tx.employmentContract.create({
          data: {
            employeeId: createdEmp.id,
            versionNo: 1,
            contractType,
            startDate: hireDate,
            endDate,
            salaryEtb: Number(dto.salaryEtb),
            status: 'Active',
          },
        });
      }

      await this.audit.log(
        {
          entityType: 'Employee',
          entityId: createdEmp.id,
          action: 'CREATE',
          actorUserId,
          afterState: {
            employeeCode: createdEmp.employeeCode,
            jobTitle: createdEmp.jobTitle,
            departmentId: createdEmp.departmentId,
            status: createdEmp.employmentStatus,
          },
        },
        tx,
      );

      return createdEmp;
    });

    this.logger.log(`Onboarded employee profile: ${employee.employeeCode} (${employee.id})`);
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
      actorUserId,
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
   * List employees with department, active contract, and credential summary
   */
  async listEmployees(filter?: {
    departmentId?: string;
    employmentStatus?: string;
    search?: string;
  }) {
    const search = filter?.search?.trim();
    const employees = await this.prisma.employee.findMany({
      where: {
        ...(filter?.departmentId && filter.departmentId !== 'ALL'
          ? { departmentId: filter.departmentId }
          : {}),
        ...(filter?.employmentStatus && filter.employmentStatus !== 'ALL'
          ? { employmentStatus: filter.employmentStatus }
          : {}),
        ...(search
          ? {
              OR: [
                { employeeCode: { contains: search, mode: 'insensitive' } },
                { jobTitle: { contains: search, mode: 'insensitive' } },
                { person: { firstName: { contains: search, mode: 'insensitive' } } },
                { person: { lastName: { contains: search, mode: 'insensitive' } } },
                { person: { primaryEmail: { contains: search, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      include: {
        person: true,
        employmentContracts: {
          where: { status: 'Active' },
          orderBy: { versionNo: 'desc' },
          take: 1,
        },
        credentials: {
          select: { id: true, status: true, moeEquivalenceCertified: true },
        },
      },
      orderBy: { employeeCode: 'asc' },
    });

    const depts = this.prisma.department?.findMany
      ? await this.prisma.department.findMany({ select: { id: true, name: true, code: true } })
      : [];
    const deptNameMap = new Map(depts.map((d) => [d.id, d.name]));

    return employees.map((emp: any) => {
      const address = (emp.person?.addressJson as Record<string, unknown> | null) || {};
      const activeContract = emp.employmentContracts?.[0] ?? null;
      const verifiedCreds = (emp.credentials ?? []).filter((c: any) => c.status === 'Verified');
      const fullName =
        `${emp.person?.firstName ?? ''} ${emp.person?.middleName ?? ''} ${emp.person?.lastName ?? ''}`
          .replace(/\s+/g, ' ')
          .trim() || emp.employeeCode;
      const tenureYears = emp.hireDate
        ? Math.max(
            0,
            Math.floor((Date.now() - new Date(emp.hireDate).getTime()) / (365.25 * 86400000)),
          )
        : 0;

      return {
        ...emp,
        fullName,
        departmentName: emp.departmentId
          ? deptNameMap.get(emp.departmentId) || 'Academic Department'
          : 'Unassigned Department',
        tenureYears,
        nationalIdOrKebele:
          typeof address.nationalIdOrKebele === 'string' ? address.nationalIdOrKebele : '',
        campusAllocation:
          typeof address.campusAllocation === 'string'
            ? address.campusAllocation
            : 'MAFED Academy Campus',
        activeContract: activeContract
          ? {
              ...activeContract,
              salaryEtb: Number(activeContract.salaryEtb),
            }
          : null,
        credentialStatus:
          (emp.credentials?.length ?? 0) === 0
            ? 'Pending Document'
            : verifiedCreds.length === emp.credentials.length
              ? 'Verified'
              : 'Pending Document',
      };
    });
  }

  async listDepartments() {
    return await this.prisma.department.findMany({
      orderBy: { name: 'asc' },
    });
  }

  async getMyProfile(userId: string, personId: string) {
    const [user, employee, departments] = await Promise.all([
      this.prisma.userAccount.findUnique({
        where: { id: userId },
        include: {
          person: true,
          userRoles: {
            where: { revokedAt: null },
            include: { role: true },
          },
        },
      }),
      this.prisma.employee.findUnique({
        where: { personId },
        include: {
          appointments: { where: { status: 'Active' } },
          employmentContracts: { orderBy: { versionNo: 'desc' }, take: 1 },
          teacherAssignments: {
            where: { isActive: true },
          },
        },
      }),
      this.prisma.department.findMany({ select: { id: true, name: true } }),
    ]);

    if (!user) {
      throw Errors.notFound('User account not found.');
    }

    const deptMap = new Map(departments.map((d) => [d.id, d.name]));
    const address = (user.person?.addressJson as Record<string, unknown> | null) || {};
    const fullName =
      `${user.person?.firstName ?? ''} ${user.person?.middleName ?? ''} ${user.person?.lastName ?? ''}`
        .replace(/\s+/g, ' ')
        .trim() || user.username;

    return {
      id: user.id,
      personId: user.personId,
      username: user.username,
      fullName,
      email: user.email || user.person?.primaryEmail || '',
      phone: user.phone || user.person?.primaryPhone || '',
      department:
        (employee?.departmentId ? deptMap.get(employee.departmentId) : null) ||
        user.department ||
        'Institutional Staff',
      roleTitle: employee?.jobTitle || user.userRoles?.[0]?.role?.name || 'Institutional Staff',
      actorCode: user.userRoles?.[0]?.role?.code || '',
      staffId: employee?.employeeCode || '',
      employeeId: employee?.id || null,
      hireDate: employee?.hireDate || null,
      employmentStatus: employee?.employmentStatus || user.status,
      officeLocation:
        typeof address.officeLocation === 'string'
          ? address.officeLocation
          : 'Main Administration Wing',
      campusAllocation:
        typeof address.campusAllocation === 'string'
          ? address.campusAllocation
          : 'MAFED Academy Campus',
      appointments: employee?.appointments ?? [],
      teacherAssignments: employee?.teacherAssignments ?? [],
    };
  }

  async updateMyContact(
    userId: string,
    personId: string,
    dto: { phone?: string; officeLocation?: string; executiveStatement?: string },
    actorCode?: string,
  ) {
    const person = await this.prisma.person.findUnique({ where: { id: personId } });
    if (!person) {
      throw Errors.notFound('Person record not found.');
    }

    const existingAddress = (person.addressJson as Record<string, unknown> | null) || {};
    const nextAddress = {
      ...existingAddress,
      ...(dto.officeLocation !== undefined ? { officeLocation: dto.officeLocation.trim() } : {}),
      ...(dto.executiveStatement !== undefined
        ? { executiveStatement: dto.executiveStatement.trim() }
        : {}),
    };

    const nextPhone = dto.phone !== undefined ? dto.phone.trim() : person.primaryPhone;

    await this.prisma.$transaction(async (tx) => {
      await tx.person.update({
        where: { id: personId },
        data: {
          primaryPhone: nextPhone,
          addressJson: nextAddress as any,
        },
      });
      if (dto.phone !== undefined) {
        await tx.userAccount.update({
          where: { id: userId },
          data: { phone: nextPhone || null },
        });
      }
      await this.audit.log(
        {
          entityType: 'Person',
          entityId: personId,
          action: 'UPDATE',
          actorUserId: userId,
          actorCode,
          afterState: { phone: nextPhone, officeLocation: nextAddress.officeLocation },
        },
        tx,
      );
    });

    return await this.getMyProfile(userId, personId);
  }
}
