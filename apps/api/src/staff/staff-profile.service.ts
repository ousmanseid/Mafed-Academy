import { Injectable, Logger, Optional } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import { normalizePhoneOnWrite } from '../common/phone-input.js';
import { PrismaService } from '../database/prisma.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { AccountService } from '../auth/account.service.js';
import { PasswordService } from '../auth/password.service.js';
import { SessionService } from '../auth/session.service.js';
import { filterRecipientsByPreference } from '../notification-preferences/notification-preference.policy.js';
import {
  buildEmailDeliverySummary,
  generateTemporaryPassword,
  getTemporaryPasswordTtlHours,
  parseStringList,
} from './recruitment-helpers.js';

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
  teachingMajor?: string;
  qualifiedSubjectIds?: string[];
}

export interface RegisterExistingTeacherDto {
  firstName: string;
  middleName?: string;
  lastName: string;
  gender?: string;
  email: string;
  phone: string;
  nationalIdOrKebele?: string;
  campusAllocation?: string;
  departmentId: string;
  jobTitle?: string;
  hireDate: string;
  employmentType?: 'Permanent' | 'FixedTerm' | 'Probation';
  salaryEtb?: number;
  qualificationName: string;
  institutionName?: string;
  graduationYear?: number;
  moeEquivalenceCertified?: boolean;
  teachingMajor: string;
  qualifiedSubjectIds?: string[];
  requestedResponsibilities?: Array<'ACT-08' | 'ACT-09' | 'ACT-10'>;
  appointmentDepartmentId?: string;
  appointmentGradeId?: string;
}

export interface UpdateEmployeeDto {
  departmentId?: string;
  jobTitle?: string;
  employmentStatus?: 'Active' | 'OnLeave' | 'Suspended' | 'Exited';
  teachingMajor?: string;
  qualifiedSubjectIds?: string[];
  firstName?: string;
  lastName?: string;
  phone?: string;
  email?: string;
  campusAllocation?: string;
  nationalIdOrKebele?: string;
}

/**
 * Enterprise Staff & Employee Profile Management Service
 * Source Authority: MOD-06, BR-016
 */
@Injectable()
export class StaffProfileService {
  private readonly logger = new Logger(StaffProfileService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly mailer?: IamMailerService,
    @Optional() private readonly accountService?: AccountService,
    @Optional() private readonly sessionService?: SessionService,
    @Optional() private readonly passwordService?: PasswordService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  private async hashTemporaryPassword(password: string): Promise<string> {
    if (this.passwordService) {
      return this.passwordService.hash(password);
    }
    return new PasswordService().hash(password);
  }

  private generateActivationToken(validityHours = 72) {
    if (this.accountService) {
      return this.accountService.generateSecureToken(validityHours);
    }
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    return {
      rawToken,
      tokenHash,
      expiresAt: new Date(Date.now() + validityHours * 3600000),
    };
  }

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

      let employeeCode = dto.employeeCode?.trim().toUpperCase();
      if (!employeeCode) {
        const year = new Date().getFullYear();
        const count = await this.prisma.employee.count();
        employeeCode = `EMP-${year}-${String(count + 1).padStart(4, '0')}`;
      }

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
          registrationSource: 'DirectHR',
          teachingMajor: dto.teachingMajor?.trim() || null,
          qualifiedSubjectIdsJson: dto.qualifiedSubjectIds || [],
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

      this.logger.log(`Onboarded employee profile: ${employee.employeeCode} (${employee.id})`);
      return employee;
    }

    const fullName = dto.fullName?.trim();
    const email = dto.email?.trim().toLowerCase() || null;
    if (!fullName || !dto.jobTitle?.trim()) {
      throw Errors.validation('Employee full name and job title are required.');
    }
    const normalizedPhone = normalizePhoneOnWrite(dto.phone);

    const parts = fullName.split(/\s+/);
    const firstName = parts[0] || fullName;
    const lastName = parts.slice(1).join(' ') || 'Staff';

    const employee = await this.prisma.$transaction(async (tx) => {
      const existingByEmail = email
        ? await tx.person.findFirst({ where: { primaryEmail: email } })
        : null;

      if (existingByEmail) {
        const existingEmp = await tx.employee.findUnique({
          where: { personId: existingByEmail.id },
        });
        if (existingEmp) {
          throw Errors.conflict(
            `Employee record already exists for ${email} (${existingEmp.employeeCode}).`,
          );
        }
      }

      const person =
        existingByEmail ||
        (await tx.person.create({
          data: {
            firstName,
            middleName: '',
            lastName,
            gender: dto.gender?.trim() || 'UNSPECIFIED',
            primaryPhone: normalizedPhone,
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
          registrationSource: 'DirectHR',
          teachingMajor: dto.teachingMajor?.trim() || null,
          qualifiedSubjectIdsJson: dto.qualifiedSubjectIds || [],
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
   * Prompt 1 §F: Dedicated Existing Teacher Registration Workflow
   * Creates 1 Person, 1 Employee, 1 UserAccount (PendingActivation), ActivationToken,
   * initial EmploymentContract + EmployeeCredential, and ACT-08 Teacher role.
   * Respects BR-021 Director authority: ACT-09 / ACT-10 responsibilities create Draft
   * Appointments for Director confirmation + return explicit policyConflictFlags.
   */
  async registerExistingTeacher(
    dto: RegisterExistingTeacherDto,
    actorUserId: string,
    actorCode: string,
  ) {
    const firstName = dto.firstName?.trim() || '';
    const lastName = dto.lastName?.trim() || '';
    const email = dto.email?.trim().toLowerCase() || '';
    const phone = normalizePhoneOnWrite(dto.phone, { required: true });
    const teachingMajor = dto.teachingMajor?.trim() || '';
    const qualificationName = dto.qualificationName?.trim() || '';

    if (firstName.length < 2 || lastName.length < 2) {
      throw Errors.validation('Teacher first and last name are required.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw Errors.validation('A valid institutional or personal email address is required.');
    }
    if (!dto.departmentId?.trim() || !teachingMajor || !qualificationName) {
      throw Errors.validation(
        'Department, teaching major, and academic qualification are required for existing teacher registration.',
      );
    }

    const hireDate = new Date(dto.hireDate);
    if (isNaN(hireDate.getTime())) {
      throw Errors.validation('Valid employment hire date is required.');
    }

    const [department, teacherRole, existingUserEmail, existingPersonEmail] = await Promise.all([
      this.prisma.department.findUnique({ where: { id: dto.departmentId } }),
      this.prisma.role.findUnique({ where: { code: ActorCode.ACT_08 } }),
      this.prisma.userAccount.findFirst({ where: { email }, select: { id: true, username: true } }),
      this.prisma.person.findFirst({
        where: { primaryEmail: email },
        include: { employee: true, userAccount: true },
      }),
    ]);

    if (!department) {
      throw Errors.notFound(`Academic department ${dto.departmentId} not found.`);
    }
    if (!teacherRole) {
      throw Errors.notFound('System role ACT-08 (Teacher) is not configured.');
    }
    if (existingUserEmail || existingPersonEmail?.userAccount || existingPersonEmail?.employee) {
      throw Errors.conflict(
        `An employee profile or user account already exists for ${email}. Duplicate teacher accounts are forbidden.`,
        'DUPLICATE_EMPLOYEE_ACCOUNT',
      );
    }

    const requestedRoles = Array.isArray(dto.requestedResponsibilities)
      ? dto.requestedResponsibilities
      : ['ACT-08'];
    const policyConflictFlags: Array<{
      code: string;
      roleCode: string;
      message: string;
    }> = [];

    if (requestedRoles.includes('ACT-09')) {
      policyConflictFlags.push({
        code: 'DIRECTOR_APPROVAL_REQUIRED_FOR_LEADERSHIP',
        roleCode: 'ACT-09',
        message:
          'School governance rules assign formal Department Head appointments to the School Director. HR created a Draft DepartmentHead appointment pending Director activation; Teacher access was granted.',
      });
    }
    if (requestedRoles.includes('ACT-10')) {
      policyConflictFlags.push({
        code: 'DIRECTOR_APPROVAL_REQUIRED_FOR_LEADERSHIP',
        roleCode: 'ACT-10',
        message:
          'School governance rules assign formal Head of Grade appointments to the School Director. HR created a Draft HeadOfGrade appointment pending Director activation; Teacher access was granted.',
      });
    }

    const ttlHours = getTemporaryPasswordTtlHours();
    const { rawToken, tokenHash, expiresAt } = this.generateActivationToken(ttlHours);
    const temporaryPassword = generateTemporaryPassword();
    const temporaryPasswordHash = await this.hashTemporaryPassword(temporaryPassword);
    const directors =
      policyConflictFlags.length > 0
        ? await this.prisma.userRole.findMany({
            where: { revokedAt: null, role: { code: ActorCode.ACT_03 }, user: { status: 'Active' } },
            select: { userId: true },
          })
        : [];

    const qualifiedSubjectIds = parseStringList(dto.qualifiedSubjectIds);
    const notified: string[] = [];
    const created = await this.prisma.$transaction(async (tx) => {
      const person =
        existingPersonEmail ||
        (await tx.person.create({
          data: {
            firstName,
            middleName: dto.middleName?.trim() || '',
            lastName,
            gender: dto.gender?.trim() || 'UNSPECIFIED',
            primaryPhone: phone,
            primaryEmail: email,
            addressJson: {
              nationalIdOrKebele: dto.nationalIdOrKebele?.trim() || null,
              campusAllocation: dto.campusAllocation?.trim() || 'MAFED Academy Campus',
            },
          },
        }));

      const year = new Date().getFullYear();
      let seq = (await tx.employee.count()) + 1;
      let employeeCode = '';
      while (true) {
        const candidateCode = `EMP-${year}-${String(seq).padStart(4, '0')}`;
        const clash = await tx.employee.findUnique({ where: { employeeCode: candidateCode } });
        if (!clash) {
          employeeCode = candidateCode;
          break;
        }
        seq++;
      }

      const usernameSlug =
        `${firstName}.${lastName}`
          .toLowerCase()
          .replace(/[^a-z0-9.]/g, '')
          .slice(0, 40) || 'teacher';
      let username = usernameSlug;
      let suffix = 1;
      while (await tx.userAccount.findUnique({ where: { username } })) {
        username = `${usernameSlug}.${suffix++}`;
      }

      const employee = await tx.employee.create({
        data: {
          personId: person.id,
          employeeCode,
          departmentId: department.id,
          jobTitle: dto.jobTitle?.trim() || `Teacher (${teachingMajor})`,
          employmentStatus: 'Active',
          registrationSource: 'ExistingTeacher',
          teachingMajor,
          qualifiedSubjectIdsJson: qualifiedSubjectIds,
          hireDate,
        },
        include: { person: true },
      });

      const contractType = dto.employmentType || 'Permanent';
      if (dto.salaryEtb && Number(dto.salaryEtb) > 0) {
        await tx.employmentContract.create({
          data: {
            employeeId: employee.id,
            versionNo: 1,
            contractType,
            startDate: hireDate,
            endDate:
              contractType === 'Permanent' ? null : new Date(hireDate.getTime() + 365 * 86400000),
            salaryEtb: Number(dto.salaryEtb),
            status: 'Active',
          },
        });
      }

      await tx.employeeCredential.create({
        data: {
          employeeId: employee.id,
          qualificationName,
          institutionName: dto.institutionName?.trim() || 'Recorded by HR',
          graduationYear: Number(dto.graduationYear || year - 2),
          moeEquivalenceCertified: Boolean(dto.moeEquivalenceCertified),
          status: dto.moeEquivalenceCertified ? 'Verified' : 'PendingVerification',
          ...(dto.moeEquivalenceCertified
            ? { verifiedByUserId: actorUserId, verifiedAt: new Date() }
            : {}),
        },
      });

      const userAccount = await tx.userAccount.create({
        data: {
          personId: person.id,
          username,
          email,
          phone,
          passwordHash: temporaryPasswordHash,
          status: 'Active',
          mustChangePassword: true,
          activatedAt: null,
          department: department.name,
          createdByUserId: actorUserId,
        },
      });

      await tx.userRole.create({
        data: {
          userId: userAccount.id,
          roleId: teacherRole.id,
          assignedByUserId: actorUserId,
        },
      });

      await tx.activationToken.create({
        data: {
          userId: userAccount.id,
          purpose: 'Activation',
          channel: 'Email',
          tokenHash,
          expiresAt,
        },
      });

      const draftAppointments: any[] = [];
      const startAppt = new Date();
      const endAppt = new Date(startAppt.getTime() + 365 * 86400000);

      if (requestedRoles.includes('ACT-09')) {
        const appt = await tx.appointment.create({
          data: {
            employeeId: employee.id,
            appointmentType: 'DepartmentHead',
            departmentId: dto.appointmentDepartmentId || department.id,
            status: 'Draft',
            startDate: startAppt,
            endDate: endAppt,
          },
        });
        draftAppointments.push(appt);
      }

      if (requestedRoles.includes('ACT-10')) {
        const appt = await tx.appointment.create({
          data: {
            employeeId: employee.id,
            appointmentType: 'HeadOfGrade',
            gradeId: dto.appointmentGradeId || null,
            status: 'Draft',
            startDate: startAppt,
            endDate: endAppt,
          },
        });
        draftAppointments.push(appt);
      }

      const fullName = `${firstName} ${lastName}`.trim();
      const notifiedDirectors = new Set(
        await filterRecipientsByPreference(this.prisma, directors.map((d) => d.userId), 'Academic'),
      );
      for (const dir of directors) {
        if (!notifiedDirectors.has(dir.userId)) continue;
        notified.push(dir.userId);
        await tx.notification.create({
          data: {
            recipientUserId: dir.userId,
            category: 'Academic',
            title: 'Director Approval Required: Leadership Appointment Draft',
            body: `HR registered existing teacher ${fullName} (${employeeCode}) and drafted ${draftAppointments.map((a) => a.appointmentType).join(' & ')} responsibility awaiting Director authorization.`,
          },
        });
      }

      await this.audit.log(
        {
          entityType: 'Employee',
          entityId: employee.id,
          eventCategory: 'HR',
          action: 'EXISTING_TEACHER_REGISTERED',
          actorUserId,
          actorCode,
          afterState: {
            employeeCode,
            userAccountId: userAccount.id,
            username,
            departmentId: department.id,
            teachingMajor,
            qualifiedSubjectIds,
            requestedResponsibilities: requestedRoles,
            policyConflictFlags: policyConflictFlags.map((f) => f.roleCode),
          },
        },
        tx,
      );

      return { employee, userAccount, draftAppointments };
    }, { maxWait: 10000, timeout: 30000 });

    const recipientName = `${firstName} ${lastName}`.trim();
    const rawEmail = this.mailer
      ? await this.mailer.sendActivationInvite({
          toEmail: email,
          fullName: recipientName,
          username: created.userAccount.username,
          roleTitle: 'Teacher',
          activationToken: rawToken,
          temporaryPassword,
          expiresAt,
          purpose: 'Activation',
        })
      : undefined;

    const emailDelivery = buildEmailDeliverySummary(
      rawEmail,
      this.mailer?.isConfigured() ?? false,
    );

    const notif = await this.prisma.notification.create({
      data: {
        recipientUserId: created.userAccount.id,
        category: 'Security',
        title: 'Teacher Account Activation Invitation',
        body: `Your MAFED Academy teacher account (${created.userAccount.username}) has been created.`,
      },
    });
    this.realtime?.pushNotifications(notified); // after commit
    if (typeof (this.prisma as any).notificationDelivery?.create === 'function') {
      await (this.prisma as any).notificationDelivery.create({
        data: {
          notificationId: notif.id,
          channel: 'Email',
          providerMessageId: emailDelivery.messageId || null,
          status: emailDelivery.sent ? 'Delivered' : 'Failed',
        },
      });
    }

    return {
      employee: created.employee,
      userAccountId: created.userAccount.id,
      username: created.userAccount.username,
      email,
      accountStatus: created.userAccount.status,
      mustChangePassword: true,
      draftAppointments: created.draftAppointments,
      policyConflictFlags,
      emailDelivery,
    };
  }

  /**
   * Resend account activation invitation link for PendingActivation / Invited staff accounts
   */
  async resendActivationInvite(employeeId: string, actorUserId: string, actorCode: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      include: {
        person: {
          include: {
            userAccount: {
              include: {
                userRoles: { where: { revokedAt: null }, include: { role: true } },
              },
            },
          },
        },
      },
    });
    if (!employee) throw Errors.notFound(`Employee ${employeeId} not found.`);

    const account = employee.person?.userAccount;
    if (!account) {
      throw Errors.conflict('This employee does not have a provisioned UserAccount.');
    }
    const canResendCredentials =
      ['PendingActivation', 'Invited'].includes(account.status) ||
      (account.status === 'Active' && account.mustChangePassword && !account.activatedAt);
    if (!canResendCredentials) {
      throw Errors.conflict(
        `Account '${account.username}' is already ${account.status} and has completed initial activation.`,
      );
    }
    const email = account.email || employee.person.primaryEmail;
    if (!email) {
      throw Errors.validation('No email address is registered for this employee.');
    }

    const ttlHours = getTemporaryPasswordTtlHours();
    const { rawToken, tokenHash, expiresAt } = this.generateActivationToken(ttlHours);
    const temporaryPassword = generateTemporaryPassword();
    const temporaryPasswordHash = await this.hashTemporaryPassword(temporaryPassword);

    await this.prisma.$transaction(async (tx) => {
      await tx.userAccount.update({
        where: { id: account.id },
        data: {
          passwordHash: temporaryPasswordHash,
          status: 'Active',
          mustChangePassword: true,
          activatedAt: null,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      await tx.activationToken.updateMany({
        where: { userId: account.id, consumedAt: null },
        data: { expiresAt: new Date() },
      });
      await tx.activationToken.create({
        data: {
          userId: account.id,
          purpose: 'Activation',
          channel: 'Email',
          tokenHash,
          expiresAt,
        },
      });
      await this.audit.log(
        {
          entityType: 'UserAccount',
          entityId: account.id,
          eventCategory: 'HR',
          action: 'EMPLOYEE_ACTIVATION_RESENT',
          actorUserId,
          actorCode,
          afterState: { employeeId, username: account.username, mustChangePassword: true },
        },
        tx,
      );
    });

    const recipientName = `${employee.person.firstName} ${employee.person.lastName}`.trim();
    const roleLabel = account.userRoles?.[0]?.role?.name || 'Staff Member';
    const rawEmail = this.mailer
      ? await this.mailer.sendActivationInvite({
          toEmail: email,
          fullName: recipientName,
          username: account.username,
          roleTitle: roleLabel,
          activationToken: rawToken,
          temporaryPassword,
          expiresAt,
          purpose: 'Activation',
        })
      : undefined;

    const emailDelivery = buildEmailDeliverySummary(
      rawEmail,
      this.mailer?.isConfigured() ?? false,
    );

    return {
      employeeId,
      userAccountId: account.id,
      username: account.username,
      email,
      emailDelivery,
    };
  }

  /**
   * Update employee profile and authorized teaching/contact metadata
   */
  async updateEmployee(employeeId: string, dto: UpdateEmployeeDto, actorUserId: string) {
    const existing = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      include: { person: { include: { userAccount: true } } },
    });

    if (!existing) {
      throw Errors.notFound(`Employee ${employeeId} not found.`);
    }

    const existingAddress = (existing.person?.addressJson as Record<string, unknown> | null) || {};
    const nextAddress = {
      ...existingAddress,
      ...(dto.campusAllocation !== undefined ? { campusAllocation: dto.campusAllocation.trim() || null } : {}),
      ...(dto.nationalIdOrKebele !== undefined ? { nationalIdOrKebele: dto.nationalIdOrKebele.trim() || null } : {}),
    };

    const nextEmail =
      dto.email !== undefined ? dto.email.trim().toLowerCase() : existing.person?.primaryEmail || null;
    const nextPhone =
      dto.phone !== undefined ? normalizePhoneOnWrite(dto.phone) : existing.person?.primaryPhone || '';

    const runUpdate = async (tx: any) => {
      if (
        existing.personId &&
        (dto.firstName !== undefined ||
          dto.lastName !== undefined ||
          dto.phone !== undefined ||
          dto.email !== undefined ||
          dto.campusAllocation !== undefined ||
          dto.nationalIdOrKebele !== undefined)
      ) {
        await tx.person.update({
          where: { id: existing.personId },
          data: {
            ...(dto.firstName?.trim() ? { firstName: dto.firstName.trim() } : {}),
            ...(dto.lastName?.trim() ? { lastName: dto.lastName.trim() } : {}),
            primaryPhone: nextPhone,
            primaryEmail: nextEmail,
            addressJson: nextAddress as any,
          },
        });
        if (existing.person?.userAccount && (dto.phone !== undefined || dto.email !== undefined)) {
          await tx.userAccount.update({
            where: { id: existing.person.userAccount.id },
            data: {
              ...(dto.phone !== undefined ? { phone: nextPhone || null } : {}),
              ...(dto.email !== undefined ? { email: nextEmail || null } : {}),
            },
          });
        }
      }

      const nextEmployee = await tx.employee.update({
        where: { id: employeeId },
        data: {
          departmentId: dto.departmentId !== undefined ? dto.departmentId : existing.departmentId,
          jobTitle: dto.jobTitle?.trim() || existing.jobTitle,
          employmentStatus: dto.employmentStatus || existing.employmentStatus,
          teachingMajor:
            dto.teachingMajor !== undefined ? dto.teachingMajor?.trim() || null : existing.teachingMajor,
          qualifiedSubjectIdsJson:
            dto.qualifiedSubjectIds !== undefined
              ? dto.qualifiedSubjectIds
              : (existing.qualifiedSubjectIdsJson as any),
        },
        include: {
          person: true,
        },
      });

      if (
        (dto.employmentStatus === 'Suspended' || dto.employmentStatus === 'Exited') &&
        existing.person?.userAccount?.id
      ) {
        await tx.userAccount.update({
          where: { id: existing.person.userAccount.id },
          data: { status: dto.employmentStatus === 'Exited' ? 'Archived' : 'Suspended' },
        });
      }

      const auditPayload = {
        entityType: 'Employee',
        entityId: employeeId,
        action: 'UPDATE',
        actorUserId,
        beforeState: {
          jobTitle: existing.jobTitle,
          employmentStatus: existing.employmentStatus,
          teachingMajor: existing.teachingMajor,
        },
        afterState: {
          jobTitle: nextEmployee.jobTitle,
          employmentStatus: nextEmployee.employmentStatus,
          teachingMajor: nextEmployee.teachingMajor,
        },
      };
      if (tx === this.prisma) {
        await this.audit.log(auditPayload);
      } else {
        await this.audit.log(auditPayload, tx);
      }

      return nextEmployee;
    };

    const updated =
      typeof (this.prisma as any).$transaction === 'function'
        ? await this.prisma.$transaction(runUpdate)
        : await runUpdate(this.prisma);

    return updated;
  }

  /**
   * Retrieve complete employee dossier: status, contracts, credentials, appointments,
   * leaves, teaching assignments, roles, and account status.
   */
  async getEmployee(employeeId: string) {
    const [employee, departments, subjects] = await Promise.all([
      this.prisma.employee.findUnique({
        where: { id: employeeId },
        include: {
          person: {
            include: {
              userAccount: {
                include: {
                  userRoles: {
                    where: { revokedAt: null },
                    include: { role: true },
                  },
                },
              },
            },
          },
          appointments: { orderBy: { createdAt: 'desc' } },
          employmentContracts: { orderBy: { versionNo: 'desc' } },
          credentials: { orderBy: { createdAt: 'desc' } },
          leaveRequests: { orderBy: { createdAt: 'desc' } },
          teacherAssignments: {
            where: { isActive: true },
            orderBy: { createdAt: 'desc' },
          },
        },
      }),
      this.prisma.department.findMany({ select: { id: true, name: true, code: true } }),
      typeof (this.prisma as any).subject?.findMany === 'function'
        ? this.prisma.subject.findMany({ select: { id: true, name: true, code: true } })
        : Promise.resolve([]),
    ]);

    if (!employee) {
      throw Errors.notFound(`Employee ${employeeId} not found.`);
    }

    const deptMap = new Map(departments.map((d) => [d.id, d.name]));
    const subjectMap = new Map(subjects.map((s) => [s.id, s]));
    const address = (employee.person?.addressJson as Record<string, unknown> | null) || {};
    const qualifiedIds = parseStringList(employee.qualifiedSubjectIdsJson);
    const account = (employee.person as any)?.userAccount || null;

    return {
      ...employee,
      fullName:
        `${employee.person.firstName} ${employee.person.middleName} ${employee.person.lastName}`
          .replace(/\s+/g, ' ')
          .trim(),
      departmentName: employee.departmentId
        ? deptMap.get(employee.departmentId) || 'Academic Department'
        : 'Unassigned Department',
      nationalIdOrKebele:
        typeof address.nationalIdOrKebele === 'string' ? address.nationalIdOrKebele : '',
      campusAllocation:
        typeof address.campusAllocation === 'string'
          ? address.campusAllocation
          : 'MAFED Academy Campus',
      qualifiedSubjectIds: qualifiedIds,
      qualifiedSubjects: qualifiedIds
        .map((id) => subjectMap.get(id))
        .filter((s): s is { id: string; name: string; code: string } => Boolean(s)),
      employmentContracts: (employee.employmentContracts || []).map((c) => ({
        ...c,
        salaryEtb: Number(c.salaryEtb),
      })),
      teacherAssignments: (employee.teacherAssignments || []).map((ta) => ({
        ...ta,
        subjectName: subjectMap.get(ta.subjectId)?.name || ta.subjectId,
      })),
      userAccount: account
        ? {
            id: account.id,
            username: account.username,
            email: account.email,
            status: account.status,
            mustChangePassword: Boolean(account.mustChangePassword),
            activatedAt: account.activatedAt,
            lastLoginAt: account.lastLoginAt,
            roles: (account.userRoles || []).map((ur: any) => ({
              code: ur.role.code,
              name: ur.role.name,
            })),
          }
        : null,
    };
  }

  /**
   * List employees with department, active contract, credentials, and account status
   */
  async listEmployees(filter?: {
    departmentId?: string;
    employmentStatus?: string;
    search?: string;
  }) {
    const search = filter?.search?.trim();
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const deptFilter =
        filter?.departmentId && filter.departmentId !== 'ALL' ? filter.departmentId : null;
      const statusFilter =
        filter?.employmentStatus && filter.employmentStatus !== 'ALL'
          ? filter.employmentStatus
          : null;
      const searchPattern = search ? `%${search}%` : null;

      const rows = await this.prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT
          e.id, e.person_id AS "personId", e.employee_code AS "employeeCode",
          e.department_id AS "departmentId", e.job_title AS "jobTitle",
          e.employment_status AS "employmentStatus", e.registration_source AS "registrationSource",
          e.teaching_major AS "teachingMajor", e.qualified_subject_ids_json AS "qualifiedSubjectIdsJson",
          e.hire_date AS "hireDate", e.created_at AS "createdAt", e.updated_at AS "updatedAt",
          d.name AS "departmentName",
          p.first_name AS "firstName", p.middle_name AS "middleName", p.last_name AS "lastName",
          p.primary_email AS "primaryEmail", p.primary_phone AS "primaryPhone",
          p.gender, p.address_json AS "addressJson",
          ua.id AS "accountId", ua.username AS "accountUsername",
          ua.status AS "accountStatus", ua.activated_at AS "accountActivatedAt",
          COALESCE(ua.must_change_password, false) AS "accountMustChangePassword",
          ua.email AS "accountEmail",
          COALESCE(
            (
              SELECT json_agg(json_build_object('code', r.code, 'name', r.name) ORDER BY ur.assigned_at ASC)
                FROM user_role ur
                JOIN role r ON r.id = ur.role_id
               WHERE ur.user_id = ua.id AND ur.revoked_at IS NULL
            ),
            '[]'::json
          ) AS roles,
          (
            SELECT json_build_object(
              'id', ec.id, 'versionNo', ec.version_no, 'contractType', ec.contract_type,
              'startDate', ec.start_date, 'endDate', ec.end_date,
              'salaryEtb', ec.salary_etb::double precision, 'status', ec.status
            )
            FROM employment_contract ec
            WHERE ec.employee_id = e.id AND ec.status = 'Active'
            ORDER BY ec.version_no DESC
            LIMIT 1
          ) AS "activeContract",
          COALESCE(
            (
              SELECT json_agg(json_build_object('id', cr.id, 'status', cr.status, 'moeEquivalenceCertified', cr.moe_equivalence_certified, 'qualificationName', cr.qualification_name))
                FROM employee_credential cr
               WHERE cr.employee_id = e.id
            ),
            '[]'::json
          ) AS credentials,
          COALESCE(
            (
              SELECT json_agg(json_build_object('id', a.id, 'appointmentType', a.appointment_type, 'status', a.status))
                FROM appointment a
               WHERE a.employee_id = e.id
            ),
            '[]'::json
          ) AS appointments,
          COALESCE(
            (
              SELECT json_agg(json_build_object(
                       'id', ta.id, 'gradeName', g.name, 'sectionName', s.name,
                       'subjectName', sub.name, 'academicYearName', ay.name,
                       'academicYearId', ta.academic_year_id
                     ) ORDER BY g.grade_number, s.name)
                FROM teacher_assignment ta
                JOIN section s ON s.id = ta.section_id
                JOIN grade g ON g.id = s.grade_id
                JOIN subject sub ON sub.id = ta.subject_id
                JOIN academic_year ay ON ay.id = ta.academic_year_id
               WHERE ta.employee_id = e.id AND ta.is_active = true
            ),
            '[]'::json
          ) AS "activeAssignments",
          (
            SELECT json_build_object(
              'applicationCode', ra.application_code, 'status', ra.status,
              'acceptedVersion', ra.offer_accepted_version, 'respondedAt', ra.offer_responded_at
            )
            FROM recruitment_application ra
            WHERE ra.hired_employee_id = e.id
            ORDER BY ra.updated_at DESC
            LIMIT 1
          ) AS "recruitment"
        FROM employee e
        JOIN person p ON p.id = e.person_id
        LEFT JOIN department d ON d.id = e.department_id
        LEFT JOIN user_account ua ON ua.person_id = p.id
        WHERE 1 = 1
          ${deptFilter ? Prisma.sql`AND e.department_id = ${deptFilter}::uuid` : Prisma.empty}
          ${statusFilter ? Prisma.sql`AND e.employment_status = ${statusFilter}` : Prisma.empty}
          ${searchPattern ? Prisma.sql`AND (e.employee_code ILIKE ${searchPattern} OR e.job_title ILIKE ${searchPattern} OR COALESCE(e.teaching_major,'') ILIKE ${searchPattern} OR p.first_name ILIKE ${searchPattern} OR p.last_name ILIKE ${searchPattern} OR COALESCE(p.primary_email,'') ILIKE ${searchPattern})` : Prisma.empty}
        ORDER BY e.employee_code ASC`;

      return rows.map((emp) => {
        const address = (emp.addressJson as Record<string, unknown> | null) || {};
        const creds = Array.isArray(emp.credentials) ? emp.credentials : [];
        const verifiedCreds = creds.filter((c: any) => c.status === 'Verified');
        const fullName =
          `${emp.firstName ?? ''} ${emp.middleName ?? ''} ${emp.lastName ?? ''}`
            .replace(/\s+/g, ' ')
            .trim() || emp.employeeCode;
        const tenureYears = emp.hireDate
          ? Math.max(0, Math.floor((Date.now() - new Date(emp.hireDate).getTime()) / (365.25 * 86400000)))
          : 0;
        const activeContract = emp.activeContract || null;
        const activeAssignments = Array.isArray(emp.activeAssignments) ? emp.activeAssignments : [];
        const recruitment = emp.recruitment || null;
        const contractStatus = recruitment
          ? recruitment.acceptedVersion != null
            ? 'CONTRACT_ACCEPTED'
            : 'CONTRACT_PENDING'
          : activeContract
            ? 'CONTRACT_ACTIVE'
            : 'NO_CONTRACT';
        const accountStatusLabel = !emp.accountId
          ? 'No Account'
          : emp.accountStatus === 'Active'
            ? emp.accountMustChangePassword
              ? 'Temporary Password Issued'
              : 'Account Active'
            : emp.accountStatus === 'PendingActivation'
              ? 'Account Pending'
              : String(emp.accountStatus);

        return {
          id: emp.id,
          personId: emp.personId,
          employeeCode: emp.employeeCode,
          departmentId: emp.departmentId,
          jobTitle: emp.jobTitle,
          employmentStatus: emp.employmentStatus,
          registrationSource: emp.registrationSource || 'DirectHR',
          teachingMajor: emp.teachingMajor || null,
          qualifiedSubjectIds: parseStringList(emp.qualifiedSubjectIdsJson),
          qualifiedSubjectIdsJson: emp.qualifiedSubjectIdsJson,
          hireDate: emp.hireDate,
          createdAt: emp.createdAt,
          updatedAt: emp.updatedAt,
          person: {
            id: emp.personId,
            firstName: emp.firstName,
            middleName: emp.middleName,
            lastName: emp.lastName,
            primaryEmail: emp.primaryEmail,
            primaryPhone: emp.primaryPhone,
            gender: emp.gender,
            addressJson: emp.addressJson,
            userAccount: emp.accountId
              ? {
                  id: emp.accountId,
                  username: emp.accountUsername,
                  email: emp.accountEmail,
                  status: emp.accountStatus,
                  mustChangePassword: Boolean(emp.accountMustChangePassword),
                  activatedAt: emp.accountActivatedAt,
                }
              : null,
          },
          employmentContracts: activeContract ? [activeContract] : [],
          credentials: creds,
          appointments: Array.isArray(emp.appointments) ? emp.appointments : [],
          fullName,
          departmentName: emp.departmentId
            ? emp.departmentName || 'Academic Department'
            : 'Unassigned Department',
          tenureYears,
          nationalIdOrKebele:
            typeof address.nationalIdOrKebele === 'string' ? address.nationalIdOrKebele : '',
          campusAllocation:
            typeof address.campusAllocation === 'string'
              ? address.campusAllocation
              : 'MAFED Academy Campus',
          accountStatus: emp.accountStatus || null,
          accountMustChangePassword: Boolean(emp.accountMustChangePassword),
          accountStatusLabel,
          contractStatus,
          recruitment,
          assignmentStatus:
            emp.employmentStatus !== 'Active'
              ? 'INACTIVE'
              : activeAssignments.length > 0
                ? 'ASSIGNED'
                : 'AWAITING_ASSIGNMENT',
          activeAssignments,
          username: emp.accountUsername || null,
          roles: Array.isArray(emp.roles) ? emp.roles : [],
          activeContract: activeContract
            ? { ...activeContract, salaryEtb: Number(activeContract.salaryEtb) }
            : null,
          credentialStatus:
            creds.length === 0
              ? 'Pending Document'
              : verifiedCreds.length === creds.length
                ? 'Verified'
                : 'Pending Document',
        };
      });
    }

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
                { teachingMajor: { contains: search, mode: 'insensitive' } },
                { person: { firstName: { contains: search, mode: 'insensitive' } } },
                { person: { lastName: { contains: search, mode: 'insensitive' } } },
                { person: { primaryEmail: { contains: search, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      include: {
        person: {
          include: {
            userAccount: {
              select: {
                id: true,
                username: true,
                status: true,
                mustChangePassword: true,
                activatedAt: true,
                userRoles: {
                  where: { revokedAt: null },
                  include: { role: { select: { code: true, name: true } } },
                },
              },
            },
          },
        },
        employmentContracts: {
          where: { status: 'Active' },
          orderBy: { versionNo: 'desc' },
          take: 1,
        },
        credentials: {
          select: { id: true, status: true, moeEquivalenceCertified: true, qualificationName: true },
        },
        appointments: {
          select: { id: true, appointmentType: true, status: true },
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
      const account = emp.person?.userAccount || null;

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
        teachingMajor: emp.teachingMajor || null,
        qualifiedSubjectIds: parseStringList(emp.qualifiedSubjectIdsJson),
        registrationSource: emp.registrationSource || 'DirectHR',
        accountStatus: account?.status || null,
        accountMustChangePassword: Boolean(account?.mustChangePassword),
        username: account?.username || null,
        roles: (account?.userRoles || []).map((ur: any) => ({
          code: ur.role.code,
          name: ur.role.name,
        })),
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
    const [user, employee] = await Promise.all([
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
    ]);

    if (!user) {
      throw Errors.notFound('User account not found.');
    }

    const dept = employee?.departmentId
      ? await this.prisma.department.findUnique({ where: { id: employee.departmentId }, select: { name: true } })
      : null;
    const isStaff = Boolean(employee);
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
      department: dept?.name || user.department || (isStaff ? 'Institutional Staff' : ''),
      roleTitle: employee?.jobTitle || user.userRoles?.[0]?.role?.name || 'Member',
      actorCode: user.userRoles?.[0]?.role?.code || '',
      staffId: employee?.employeeCode || '',
      employeeId: employee?.id || null,
      hireDate: employee?.hireDate || null,
      employmentStatus: employee?.employmentStatus || user.status,
      teachingMajor: employee?.teachingMajor || null,
      officeLocation:
        typeof address.officeLocation === 'string'
          ? address.officeLocation
          : isStaff
            ? 'Main Administration Wing'
            : '',
      campusAllocation:
        typeof address.campusAllocation === 'string'
          ? address.campusAllocation
          : 'Bole Bulbula Campus',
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
