import { Injectable, Logger, Optional } from '@nestjs/common';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Prisma } from '@prisma/client';
import { ActorCode, CreateStaffActorSchema, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { SessionService } from '../auth/session.service.js';
import { AccountService, AccountStatus } from '../auth/account.service.js';
import { RateLimiterService } from '../common/guards/rate-limiter.service.js';
import { IamMailerService } from './iam-mailer.service.js';
import { LlmAdapterService } from '../keleme/llm-adapter.service.js';

const execFileAsync = promisify(execFile);

const STAFF_EMPLOYEE_ROLES = new Set<string>([
  ActorCode.ACT_02,
  ActorCode.ACT_03,
  ActorCode.ACT_04,
  ActorCode.ACT_05,
  ActorCode.ACT_06,
  ActorCode.ACT_07,
  ActorCode.ACT_08,
  ActorCode.ACT_09,
  ActorCode.ACT_10,
  ActorCode.ACT_14,
  ActorCode.ACT_16,
]);

const SUPER_ADMIN_BLOCKED_PERMISSIONS = new Set<string>([
  'exams.marks.submit',
  'exams.marks.approve_subject',
  'exams.marks.approve_grade',
  'exams.results.publish',
  'exams.results.correct',
  'finance.fees.propose',
  'finance.fees.approve',
  'finance.payments.verify',
  'finance.payments.allocate',
  'mark:approve',
  'marks:publish',
  'fee_version:approve',
]);

@Injectable()
export class IamService {
  private readonly logger = new Logger(IamService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly sessionService: SessionService,
    private readonly accountService: AccountService,
    private readonly rateLimiter: RateLimiterService,
    private readonly mailer: IamMailerService,
    @Optional() private readonly kelemeLlm?: LlmAdapterService,
  ) { }

  private sanitizeUsernameBase(fullName: string): string {
    const cleaned = fullName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .join('.');
    return cleaned.length >= 3 ? cleaned : `user.${randomBytes(3).toString('hex')}`;
  }

  private async ensureUniqueUsername(preferred: string): Promise<string> {
    const base = preferred.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '.');
    let candidate = base.slice(0, 50);
    let suffix = 1;
    while (await this.prisma.userAccount.findUnique({ where: { username: candidate } })) {
      candidate = `${base.slice(0, 42)}.${suffix++}`;
    }
    return candidate;
  }

  private async generateNextEmployeeCode(): Promise<string> {
    const year = new Date().getFullYear();
    const count = await this.prisma.employee.count();
    let seq = count + 1;
    while (true) {
      const code = `EMP-${year}-${String(seq).padStart(4, '0')}`;
      const exists = await this.prisma.employee.findUnique({ where: { employeeCode: code } });
      if (!exists) return code;
      seq++;
    }
  }

  async listActors(filters?: { search?: string; roleCode?: string; status?: string }) {
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const search = filters?.search?.trim() || null;
      const roleCode = filters?.roleCode && filters.roleCode !== 'ALL' ? filters.roleCode : null;
      const status = filters?.status && filters.status !== 'ALL' ? filters.status : null;
      const pattern = search ? `%${search}%` : null;

      const [users, summaryRows] = await Promise.all([
        this.prisma.$queryRaw<Array<Record<string, any>>>`
          SELECT
            u.id, u.person_id AS "personId", u.username, u.email, u.phone,
            u.status, u.department, u.is_protected AS "isProtected",
            u.must_change_password AS "mustChangePassword",
            u.failed_login_count AS "failedLoginCount",
            u.locked_until AS "lockedUntil",
            u.activated_at AS "activatedAt",
            u.last_login_at AS "lastLoginAt", u.created_at AS "createdAt",
            p.first_name AS "firstName", p.middle_name AS "middleName", p.last_name AS "lastName",
            p.primary_email AS "primaryEmail", p.primary_phone AS "primaryPhone",
            ar.code AS "roleCode",
            ar.name AS "roleTitle",
            pt.purpose AS "pendingTokenPurpose",
            e.employee_code AS "employeeCode",
            s.student_code AS "studentCode"
          FROM user_account u
          LEFT JOIN person p ON p.id = u.person_id
          LEFT JOIN employee e ON e.person_id = u.person_id
          LEFT JOIN student s ON s.person_id = u.person_id
          LEFT JOIN LATERAL (
            SELECT r.code, r.name
            FROM user_role ur
            JOIN role r ON r.id = ur.role_id
            WHERE ur.user_id = u.id AND ur.revoked_at IS NULL
            ORDER BY ur.assigned_at ASC
            LIMIT 1
          ) ar ON true
          LEFT JOIN LATERAL (
            SELECT at.purpose
            FROM activation_token at
            WHERE at.user_id = u.id AND at.consumed_at IS NULL AND at.expires_at > NOW()
            ORDER BY at.created_at DESC
            LIMIT 1
          ) pt ON true
          WHERE 1 = 1
            ${status ? Prisma.sql`AND u.status = ${status}` : Prisma.empty}
            ${roleCode ? Prisma.sql`AND EXISTS (SELECT 1 FROM user_role ur JOIN role r ON r.id = ur.role_id WHERE ur.user_id = u.id AND ur.revoked_at IS NULL AND r.code = ${roleCode})` : Prisma.empty}
            ${pattern ? Prisma.sql`AND (u.username ILIKE ${pattern} OR COALESCE(u.email,'') ILIKE ${pattern} OR COALESCE(u.department,'') ILIKE ${pattern} OR COALESCE(p.first_name,'') ILIKE ${pattern} OR COALESCE(p.last_name,'') ILIKE ${pattern} OR COALESCE(p.primary_email,'') ILIKE ${pattern})` : Prisma.empty}
          ORDER BY u.created_at DESC`,
        this.prisma.$queryRaw<Array<Record<string, any>>>`
          SELECT
            COUNT(*)::int AS "totalActors",
            COUNT(*) FILTER (WHERE status = 'Active')::int AS "activeActors",
            COUNT(*) FILTER (WHERE status IN ('PendingActivation', 'Invited'))::int AS "pendingActivation",
            COUNT(*) FILTER (WHERE status = 'Suspended')::int AS "suspendedActors",
            COUNT(*) FILTER (WHERE status = 'Locked')::int AS "lockedActors",
            COUNT(*) FILTER (WHERE status = 'Archived')::int AS "archivedActors",
            (SELECT COUNT(*)::int FROM session WHERE revoked_at IS NULL AND expires_at > NOW()) AS "activeSessions",
            (SELECT COUNT(*)::int FROM login_history WHERE outcome IN ('FailedCredentials', 'Locked') AND created_at >= NOW() - INTERVAL '24 hours') AS "failedLogins24h"
          FROM user_account`,
      ]);

      const actors = users.map((u) => {
        const fullName =
          `${u.firstName ?? ''} ${u.middleName ?? ''} ${u.lastName ?? ''}`
            .replace(/\s+/g, ' ')
            .trim() || u.username;
        return {
          id: u.id,
          personId: u.personId,
          username: u.username,
          fullName,
          email: u.email || u.primaryEmail || '',
          phone: u.phone || u.primaryPhone || '',
          department: u.department || '',
          roleCode: u.roleCode ?? null,
          roleTitle: u.roleTitle ?? 'Unassigned',
          employeeCode: u.employeeCode ?? null,
          studentCode: u.studentCode ?? null,
          status: u.status,
          isProtected: Boolean(u.isProtected),
          mustChangePassword: Boolean(u.mustChangePassword),
          failedLoginCount: Number(u.failedLoginCount ?? 0),
          lockedUntil: u.lockedUntil ?? null,
          activatedAt: u.activatedAt ?? null,
          lastLoginAt: u.lastLoginAt ?? null,
          createdAt: u.createdAt,
          hasPendingToken: Boolean(u.pendingTokenPurpose),
          pendingTokenPurpose: u.pendingTokenPurpose ?? null,
        };
      });

      const summaryRow = summaryRows[0] ?? {};
      return {
        actors,
        mailerConfigured: this.mailer.isConfigured(),
        summary: {
          totalActors: Number(summaryRow.totalActors ?? 0),
          activeActors: Number(summaryRow.activeActors ?? 0),
          pendingActivation: Number(summaryRow.pendingActivation ?? 0),
          suspendedActors: Number(summaryRow.suspendedActors ?? 0),
          lockedActors: Number(summaryRow.lockedActors ?? 0),
          archivedActors: Number(summaryRow.archivedActors ?? 0),
          activeSessions: Number(summaryRow.activeSessions ?? 0),
          failedLogins24h: Number(summaryRow.failedLogins24h ?? 0),
        },
      };
    }

    const where: any = {};
    if (filters?.status && filters.status !== 'ALL') {
      where.status = filters.status;
    }
    if (filters?.roleCode && filters.roleCode !== 'ALL') {
      where.userRoles = {
        some: {
          revokedAt: null,
          role: { code: filters.roleCode },
        },
      };
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { username: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { department: { contains: q, mode: 'insensitive' } },
        { person: { firstName: { contains: q, mode: 'insensitive' } } },
        { person: { lastName: { contains: q, mode: 'insensitive' } } },
        { person: { primaryEmail: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [users, allCounts, activeSessions, recentFailures] = await Promise.all([
      this.prisma.userAccount.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          person: {
            include: {
              employee: { select: { employeeCode: true, jobTitle: true, employmentStatus: true } },
              student: { select: { studentCode: true, currentLifecycleStatus: true } },
            },
          },
          userRoles: {
            where: { revokedAt: null },
            include: { role: { select: { code: true, name: true } } },
          },
          activationTokens: {
            where: { consumedAt: null, expiresAt: { gt: new Date() } },
            select: { purpose: true, expiresAt: true },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      }),
      this.prisma.userAccount.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.session.count({
        where: { revokedAt: null, expiresAt: { gt: new Date() } },
      }),
      this.prisma.loginHistory.count({
        where: {
          outcome: { in: ['FailedCredentials', 'Locked'] },
          createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      }),
    ]);

    const statusCounts: Record<string, number> = {};
    let total = 0;
    for (const row of allCounts) {
      statusCounts[row.status] = row._count._all;
      total += row._count._all;
    }

    const actors = users.map((u) => {
      const fullName =
        `${u.person?.firstName ?? ''} ${u.person?.middleName ?? ''} ${u.person?.lastName ?? ''}`
          .replace(/\s+/g, ' ')
          .trim() || u.username;
      const activeRole = u.userRoles[0]?.role;
      return {
        id: u.id,
        personId: u.personId,
        username: u.username,
        fullName,
        email: u.email || u.person?.primaryEmail || '',
        phone: u.phone || u.person?.primaryPhone || '',
        department: u.department || '',
        roleCode: activeRole?.code ?? null,
        roleTitle: activeRole?.name ?? 'Unassigned',
        employeeCode: u.person?.employee?.employeeCode ?? null,
        studentCode: u.person?.student?.studentCode ?? null,
        status: u.status,
        isProtected: u.isProtected,
        mustChangePassword: u.mustChangePassword,
        failedLoginCount: u.failedLoginCount,
        lockedUntil: u.lockedUntil,
        activatedAt: u.activatedAt,
        lastLoginAt: u.lastLoginAt,
        createdAt: u.createdAt,
        hasPendingToken: u.activationTokens.length > 0,
        pendingTokenPurpose: u.activationTokens[0]?.purpose ?? null,
      };
    });

    return {
      actors,
      mailerConfigured: this.mailer.isConfigured(),
      summary: {
        totalActors: total,
        activeActors: statusCounts['Active'] ?? 0,
        pendingActivation:
          (statusCounts['PendingActivation'] ?? 0) + (statusCounts['Invited'] ?? 0),
        suspendedActors: statusCounts['Suspended'] ?? 0,
        lockedActors: statusCounts['Locked'] ?? 0,
        archivedActors: statusCounts['Archived'] ?? 0,
        activeSessions,
        failedLogins24h: recentFailures,
      },
    };
  }

  async createActor(
    rawInput: unknown,
    caller: { userId: string; actorCode: string; ipAddress?: string; userAgent?: string },
  ) {
    const parsed = CreateStaffActorSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw Errors.validation(parsed.error.issues[0]?.message || 'Invalid actor creation payload.');
    }

    const { fullName, email, phone, roleCode, department, title, sendInviteEmail } = parsed.data;
    if (roleCode === ActorCode.ACT_01) {
      throw Errors.forbidden(
        'Additional Super Administrator (ACT-01) accounts cannot be provisioned via this endpoint. Only one primary Super Administrator exists.',
        'UNIQUE_SUPER_ADMIN_ENFORCED',
      );
    }

    const cleanEmail = email.trim().toLowerCase();
    const existingEmail = await this.prisma.userAccount.findFirst({
      where: {
        OR: [
          { email: { equals: cleanEmail, mode: 'insensitive' } },
          { person: { primaryEmail: { equals: cleanEmail, mode: 'insensitive' } } },
        ],
      },
    });
    if (existingEmail) {
      throw Errors.conflict(
        `An account with email '${cleanEmail}' already exists.`,
        'DUPLICATE_EMAIL',
      );
    }

    const requestedUsername = parsed.data.username
      ? await this.ensureUniqueUsername(parsed.data.username)
      : await this.ensureUniqueUsername(this.sanitizeUsernameBase(fullName));

    const role = await this.prisma.role.findUnique({ where: { code: roleCode } });
    if (!role) {
      throw Errors.notFound(`Institutional role '${roleCode}' is not configured.`);
    }

    const nameParts = fullName.trim().split(/\s+/);
    const firstName = nameParts[0] || requestedUsername;
    const lastName = nameParts.slice(1).join(' ') || 'Staff';

    const { rawToken, tokenHash, expiresAt } = this.accountService.generateSecureToken(48);
    // Unusable non-Argon2 hash sentinel ensures PendingActivation accounts cannot log in before activation
    const unactivatedSentinel = `$pending_activation$${randomBytes(24).toString('hex')}`;
    const shouldCreateEmployee = STAFF_EMPLOYEE_ROLES.has(roleCode);
    const employeeCode = shouldCreateEmployee ? await this.generateNextEmployeeCode() : null;

    const created = await this.prisma.$transaction(async (tx) => {
      const person = await tx.person.create({
        data: {
          firstName,
          middleName: '',
          lastName,
          gender: 'UNSPECIFIED',
          primaryPhone: phone?.trim() || '',
          primaryEmail: cleanEmail,
        },
      });

      if (shouldCreateEmployee && employeeCode) {
        await tx.employee.create({
          data: {
            personId: person.id,
            employeeCode,
            jobTitle: title?.trim() || role.name,
            employmentStatus: 'Active',
            hireDate: new Date(),
          },
        });
      }

      const user = await tx.userAccount.create({
        data: {
          personId: person.id,
          username: requestedUsername,
          email: cleanEmail,
          phone: phone?.trim() || null,
          passwordHash: unactivatedSentinel,
          status: 'PendingActivation',
          mustChangePassword: true,
          isProtected: false,
          department: department?.trim() || null,
          createdByUserId: caller.userId,
        },
      });

      await tx.userRole.create({
        data: {
          userId: user.id,
          roleId: role.id,
          assignedByUserId: caller.userId,
        },
      });

      await tx.activationToken.create({
        data: {
          userId: user.id,
          purpose: 'Activation',
          tokenHash,
          channel: 'Email',
          expiresAt,
        },
      });

      await this.audit.log(
        {
          entityType: 'UserAccount',
          entityId: user.id,
          eventCategory: 'IAM',
          action: 'ACTOR_CREATED',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          ipAddress: caller.ipAddress,
          userAgent: caller.userAgent,
          afterState: {
            username: requestedUsername,
            email: cleanEmail,
            roleCode,
            department: department?.trim() || null,
            status: 'PendingActivation',
          },
        },
        tx,
      );

      return { user, person };
    });

    const emailResult = sendInviteEmail
      ? await this.mailer.sendActivationInvite({
        toEmail: cleanEmail,
        fullName: fullName.trim(),
        username: requestedUsername,
        roleTitle: role.name,
        activationToken: rawToken,
        expiresAt,
        purpose: 'Activation',
      })
      : { sent: false, status: 'SMTP_NOT_CONFIGURED' as const, error: 'Invite email disabled by caller' };

    return {
      success: true,
      actor: {
        id: created.user.id,
        username: created.user.username,
        fullName: fullName.trim(),
        email: cleanEmail,
        phone: created.user.phone ?? '',
        department: created.user.department ?? '',
        roleCode: role.code,
        roleTitle: role.name,
        employeeCode,
        status: created.user.status,
      },
      inviteSent: emailResult.sent,
      emailStatus: emailResult.status,
      emailError: emailResult.error,
    };
  }

  async updateActor(
    userId: string,
    body: {
      fullName?: string;
      email?: string;
      phone?: string;
      department?: string;
      roleCode?: string;
      status?: string;
      reason?: string;
    },
    caller: { userId: string; actorCode: string; ipAddress?: string; userAgent?: string },
  ) {
    const existing = await this.prisma.userAccount.findUnique({
      where: { id: userId },
      include: {
        person: true,
        userRoles: { where: { revokedAt: null }, include: { role: true } },
      },
    });
    if (!existing) {
      throw Errors.notFound('Actor account not found.');
    }

    const currentRoleCode = existing.userRoles[0]?.role?.code;
    if (existing.isProtected || currentRoleCode === ActorCode.ACT_01) {
      if (body.status && body.status !== 'Active') {
        throw Errors.forbidden(
          'Primary Super Administrator account is protected and cannot be suspended, deactivated, or archived.',
          'PROTECTED_SUPER_ADMIN',
        );
      }
      if (body.roleCode && body.roleCode !== ActorCode.ACT_01) {
        throw Errors.forbidden(
          'Primary Super Administrator role cannot be downgraded or reassigned.',
          'PROTECTED_SUPER_ADMIN',
        );
      }
    }

    if (body.roleCode === ActorCode.ACT_01 && currentRoleCode !== ActorCode.ACT_01) {
      throw Errors.forbidden(
        'Cannot elevate an existing account to Super Administrator (ACT-01).',
        'UNIQUE_SUPER_ADMIN_ENFORCED',
      );
    }

    if (body.status && body.status !== existing.status) {
      if (existing.status === 'PendingActivation' && body.status === 'Active') {
        throw Errors.illegalState(
          'Pending activation accounts must complete activation using their email setup link before becoming Active.',
          'ACTIVATION_LINK_REQUIRED',
        );
      }
      if (['Suspended', 'Archived', 'Active'].includes(body.status)) {
        this.accountService.assertCanTransition(
          existing.status as AccountStatus,
          body.status as AccountStatus,
        );
      }
    }

    const cleanEmail = body.email ? body.email.trim().toLowerCase() : existing.email;
    if (cleanEmail && cleanEmail !== existing.email) {
      const collision = await this.prisma.userAccount.findFirst({
        where: { id: { not: userId }, email: { equals: cleanEmail, mode: 'insensitive' } },
      });
      if (collision) {
        throw Errors.conflict(`Email '${cleanEmail}' is already assigned to another account.`);
      }
    }

    let nextRoleRecord: { id: string; code: string; name: string } | null = null;
    if (body.roleCode && body.roleCode !== currentRoleCode) {
      const foundRole = await this.prisma.role.findUnique({ where: { code: body.roleCode } });
      if (!foundRole) {
        throw Errors.notFound(`Target role '${body.roleCode}' not found.`);
      }
      nextRoleRecord = foundRole;
    }

    await this.prisma.$transaction(async (tx) => {
      if (body.fullName?.trim() || cleanEmail || body.phone !== undefined) {
        const parts = body.fullName?.trim() ? body.fullName.trim().split(/\s+/) : null;
        await tx.person.update({
          where: { id: existing.personId },
          data: {
            ...(parts
              ? {
                firstName: parts[0] || existing.person.firstName,
                lastName: parts.slice(1).join(' ') || existing.person.lastName,
              }
              : {}),
            ...(cleanEmail ? { primaryEmail: cleanEmail } : {}),
            ...(body.phone !== undefined ? { primaryPhone: body.phone.trim() } : {}),
          },
        });
      }

      await tx.userAccount.update({
        where: { id: userId },
        data: {
          ...(cleanEmail ? { email: cleanEmail } : {}),
          ...(body.phone !== undefined ? { phone: body.phone.trim() || null } : {}),
          ...(body.department !== undefined ? { department: body.department.trim() || null } : {}),
          ...(body.status ? { status: body.status } : {}),
          ...(body.status === 'Active' ? { failedLoginCount: 0, lockedUntil: null } : {}),
        },
      });

      if (nextRoleRecord) {
        await tx.userRole.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.userRole.create({
          data: {
            userId,
            roleId: nextRoleRecord.id,
            assignedByUserId: caller.userId,
          },
        });
      }

      const actionName =
        body.status && body.status !== existing.status
          ? body.status === 'Suspended'
            ? 'ACTOR_SUSPENDED'
            : body.status === 'Active'
              ? 'ACTOR_REACTIVATED'
              : 'ACTOR_ARCHIVED'
          : nextRoleRecord
            ? 'ACTOR_ROLE_CHANGED'
            : 'ACTOR_UPDATED';

      await this.audit.log(
        {
          entityType: 'UserAccount',
          entityId: userId,
          eventCategory: 'IAM',
          action: actionName,
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          reason: body.reason,
          ipAddress: caller.ipAddress,
          userAgent: caller.userAgent,
          beforeState: {
            status: existing.status,
            roleCode: currentRoleCode ?? null,
            department: existing.department,
          },
          afterState: {
            status: body.status ?? existing.status,
            roleCode: nextRoleRecord?.code ?? currentRoleCode ?? null,
            department: body.department ?? existing.department,
          },
        },
        tx,
      );
    });

    if (body.status === 'Suspended' || body.status === 'Archived' || nextRoleRecord) {
      await this.sessionService.revokeAllUserSessions(
        userId,
        body.status ? `Account${body.status}` : 'RoleChanged',
      );
    }

    if (body.status === 'Active') {
      this.rateLimiter.resetFailedLogins(existing.username);
      if (existing.email) this.rateLimiter.resetFailedLogins(existing.email);
    }

    return { success: true };
  }

  async deleteOrArchiveActor(
    userId: string,
    hardDelete: boolean,
    caller: { userId: string; actorCode: string; reason?: string; ipAddress?: string },
  ) {
    const existing = await this.prisma.userAccount.findUnique({
      where: { id: userId },
      include: {
        userRoles: { where: { revokedAt: null }, include: { role: true } },
        person: { include: { student: true, employee: true } },
      },
    });
    if (!existing) throw Errors.notFound('Actor account not found.');

    const roleCode = existing.userRoles[0]?.role?.code;
    if (existing.isProtected || roleCode === ActorCode.ACT_01 || userId === caller.userId) {
      throw Errors.forbidden(
        'Protected primary Super Administrator account cannot be deleted or archived.',
        'PROTECTED_SUPER_ADMIN',
      );
    }

    const canHardDelete =
      hardDelete &&
      existing.status === 'PendingActivation' &&
      !existing.activatedAt &&
      !existing.person?.student &&
      !existing.person?.employee;

    if (canHardDelete) {
      await this.prisma.$transaction(async (tx) => {
        await tx.activationToken.deleteMany({ where: { userId } });
        await tx.userRole.deleteMany({ where: { userId } });
        await tx.userAccount.delete({ where: { id: userId } });
        await this.audit.log(
          {
            entityType: 'UserAccount',
            entityId: userId,
            eventCategory: 'IAM',
            action: 'ACTOR_DELETED',
            actorUserId: caller.userId,
            actorCode: caller.actorCode,
            reason: caller.reason || 'Unactivated draft account deleted',
            ipAddress: caller.ipAddress,
            beforeState: { username: existing.username, roleCode },
          },
          tx,
        );
      });
      return { success: true, mode: 'Deleted' };
    }

    return this.updateActor(
      userId,
      { status: 'Archived', reason: caller.reason || 'Archived by Super Administrator' },
      caller,
    );
  }

  async issuePasswordReset(
    userId: string,
    caller: { userId: string; actorCode: string; ipAddress?: string; userAgent?: string },
  ) {
    const user = await this.prisma.userAccount.findUnique({
      where: { id: userId },
      include: {
        person: true,
        userRoles: { where: { revokedAt: null }, include: { role: true } },
      },
    });
    if (!user) throw Errors.notFound('User account not found.');
    if (user.status === 'Suspended' || user.status === 'Archived') {
      throw Errors.illegalState(
        `Cannot issue recovery link while account status is '${user.status}'. Reactivate the account first.`,
        'ACCOUNT_INACTIVE',
      );
    }

    const toEmail = (user.email || user.person?.primaryEmail || '').trim();
    if (!toEmail) {
      throw Errors.validation('Account has no email address configured for recovery delivery.');
    }

    const purpose: 'Activation' | 'Recovery' =
      user.status === 'PendingActivation' || user.status === 'Invited' ? 'Activation' : 'Recovery';
    const { rawToken, tokenHash, expiresAt } = this.accountService.generateSecureToken(24);

    await this.prisma.$transaction(async (tx) => {
      await tx.activationToken.updateMany({
        where: { userId, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      await tx.activationToken.create({
        data: {
          userId,
          purpose,
          tokenHash,
          channel: 'Email',
          expiresAt,
        },
      });
      await this.audit.log(
        {
          entityType: 'UserAccount',
          entityId: userId,
          eventCategory: 'IAM',
          action: 'PASSWORD_RECOVERY_ISSUED',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          ipAddress: caller.ipAddress,
          userAgent: caller.userAgent,
          afterState: { username: user.username, purpose, expiresAt: expiresAt.toISOString() },
        },
        tx,
      );
    });

    await this.sessionService.revokeAllUserSessions(userId, 'PasswordRecoveryIssued');

    const fullName =
      `${user.person?.firstName ?? ''} ${user.person?.lastName ?? ''}`.trim() || user.username;
    const roleTitle = user.userRoles[0]?.role?.name || 'Institutional Staff';

    const emailResult = await this.mailer.sendActivationInvite({
      toEmail,
      fullName,
      username: user.username,
      roleTitle,
      activationToken: rawToken,
      expiresAt,
      purpose,
    });

    return {
      success: true,
      purpose,
      emailSent: emailResult.sent,
      emailStatus: emailResult.status,
      emailError: emailResult.error,
    };
  }

  async getActorHistory(userId: string) {
    const user = await this.prisma.userAccount.findUnique({
      where: { id: userId },
      select: { id: true, username: true },
    });
    if (!user) throw Errors.notFound('Actor account not found.');

    const [auditEntries, loginAttempts] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: {
          OR: [{ actorUserId: userId }, { targetId: userId }],
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.loginHistory.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    return {
      actor: user,
      auditEntries,
      loginAttempts,
    };
  }

  async listRolesWithPermissions() {
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const [roles, allPermissions] = await Promise.all([
        this.prisma.$queryRaw<Array<Record<string, any>>>`
          SELECT
            r.id, r.code, r.name,
            r.is_system_role AS "isSystemRole",
            r.authority_boundary AS "authorityBoundary",
            (SELECT COUNT(*)::int FROM user_role ur WHERE ur.role_id = r.id AND ur.revoked_at IS NULL) AS "assignedUsers",
            COALESCE(
              (
                SELECT json_agg(p.code ORDER BY p.code)
                  FROM role_permission rp
                  JOIN permission p ON p.id = rp.permission_id
                 WHERE rp.role_id = r.id
              ),
              '[]'::json
            ) AS permissions
          FROM role r
          ORDER BY r.code ASC`,
        this.prisma.permission.findMany({ orderBy: { code: 'asc' } }),
      ]);
      return {
        roles: roles.map((r) => ({
          id: r.id,
          code: r.code,
          name: r.name,
          isSystemRole: r.isSystemRole,
          authorityBoundary: r.authorityBoundary,
          assignedUsers: Number(r.assignedUsers ?? 0),
          permissions: Array.isArray(r.permissions) ? r.permissions : [],
        })),
        permissions: allPermissions,
      };
    }

    const [roles, allPermissions, activeAssignments] = await Promise.all([
      this.prisma.role.findMany({
        orderBy: { code: 'asc' },
        include: {
          rolePermissions: { include: { permission: true } },
        },
      }),
      this.prisma.permission.findMany({ orderBy: { code: 'asc' } }),
      this.prisma.userRole.groupBy({
        by: ['roleId'],
        where: { revokedAt: null },
        _count: { _all: true },
      }),
    ]);

    const userCountByRole = new Map(activeAssignments.map((r) => [r.roleId, r._count._all]));

    return {
      roles: roles.map((role) => ({
        id: role.id,
        code: role.code,
        name: role.name,
        isSystemRole: role.isSystemRole,
        authorityBoundary: role.authorityBoundary,
        assignedUsers: userCountByRole.get(role.id) ?? 0,
        permissions: role.rolePermissions.map((rp) => rp.permission.code),
      })),
      permissions: allPermissions,
    };
  }

  async updateRolePermissions(
    roleCode: string,
    permissionCodes: string[],
    caller: { userId: string; actorCode: string; ipAddress?: string },
  ) {
    const role = await this.prisma.role.findUnique({
      where: { code: roleCode },
      include: { rolePermissions: { include: { permission: true } } },
    });
    if (!role) throw Errors.notFound(`Role '${roleCode}' not found.`);

    if (roleCode === ActorCode.ACT_01) {
      const forbidden = permissionCodes.find((p) => SUPER_ADMIN_BLOCKED_PERMISSIONS.has(p));
      if (forbidden) {
        throw Errors.separationOfDuties(
          `BR-030 prohibits assigning '${forbidden}' to Super Administrator (ACT-01).`,
          'SUPER_ADMIN_TECHNICAL_BOUNDARY_VIOLATION',
        );
      }
    }

    const validPermissions = await this.prisma.permission.findMany({
      where: { code: { in: permissionCodes } },
    });
    const prevCodes = role.rolePermissions.map((rp) => rp.permission.code);

    await this.prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
      if (validPermissions.length > 0) {
        await tx.rolePermission.createMany({
          data: validPermissions.map((perm) => ({
            roleId: role.id,
            permissionId: perm.id,
          })),
        });
      }
      await this.audit.log(
        {
          entityType: 'Role',
          entityId: role.id,
          eventCategory: 'IAM',
          action: 'ROLE_PERMISSIONS_UPDATED',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          ipAddress: caller.ipAddress,
          beforeState: { code: role.code, permissions: prevCodes },
          afterState: { code: role.code, permissions: validPermissions.map((p) => p.code) },
        },
        tx,
      );
    });

    return {
      success: true,
      code: role.code,
      permissions: validPermissions.map((p) => p.code),
    };
  }

  async listLockouts() {
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const now = new Date();
      const [lockedAccounts, recentFailures] = await Promise.all([
        this.prisma.$queryRaw<Array<Record<string, any>>>`
          SELECT
            u.id AS "userId",
            u.username,
            u.email,
            u.status,
            u.failed_login_count AS "failedLoginCount",
            u.locked_until AS "lockedUntil",
            p.first_name AS "firstName",
            p.last_name AS "lastName",
            p.primary_email AS "primaryEmail",
            (
              SELECT r.code
                FROM user_role ur
                JOIN role r ON r.id = ur.role_id
               WHERE ur.user_id = u.id AND ur.revoked_at IS NULL
               ORDER BY ur.assigned_at ASC
               LIMIT 1
            ) AS "roleCode"
          FROM user_account u
          LEFT JOIN person p ON p.id = u.person_id
          WHERE u.status = 'Locked'
             OR u.failed_login_count >= 1
             OR u.locked_until > ${now}
          ORDER BY u.updated_at DESC`,
        this.prisma.$queryRaw<Array<Record<string, any>>>`
          SELECT
            lh.id, lh.user_id AS "userId", lh.identifier_hash AS "identifierHash",
            lh.outcome, lh.ip_address AS "ipAddress", lh.user_agent AS "userAgent",
            lh.created_at AS "createdAt",
            CASE
              WHEN ua.id IS NOT NULL THEN json_build_object('id', ua.id, 'username', ua.username, 'email', ua.email)
              ELSE NULL
            END AS "user"
          FROM login_history lh
          LEFT JOIN user_account ua ON ua.id = lh.user_id
          WHERE lh.outcome IN ('FailedCredentials', 'Locked', 'Suspended')
          ORDER BY lh.created_at DESC
          LIMIT 100`,
      ]);
      return {
        lockedAccounts: lockedAccounts.map((u) => ({
          userId: u.userId,
          username: u.username,
          fullName: `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || u.username,
          email: u.email || u.primaryEmail || '',
          roleCode: u.roleCode ?? null,
          status: u.status,
          failedLoginCount: u.failedLoginCount,
          lockedUntil: u.lockedUntil,
        })),
        recentFailures,
      };
    }

    const [lockedAccounts, recentFailures] = await Promise.all([
      this.prisma.userAccount.findMany({
        where: {
          OR: [
            { status: 'Locked' },
            { failedLoginCount: { gte: 1 } },
            { lockedUntil: { gt: new Date() } },
          ],
        },
        orderBy: { updatedAt: 'desc' },
        include: {
          person: { select: { firstName: true, lastName: true, primaryEmail: true } },
          userRoles: {
            where: { revokedAt: null },
            include: { role: { select: { code: true, name: true } } },
          },
        },
      }),
      this.prisma.loginHistory.findMany({
        where: { outcome: { in: ['FailedCredentials', 'Locked', 'Suspended'] } },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          user: { select: { id: true, username: true, email: true } },
        },
      }),
    ]);

    return {
      lockedAccounts: lockedAccounts.map((u) => ({
        userId: u.id,
        username: u.username,
        fullName:
          `${u.person?.firstName ?? ''} ${u.person?.lastName ?? ''}`.trim() || u.username,
        email: u.email || u.person?.primaryEmail || '',
        roleCode: u.userRoles[0]?.role?.code ?? null,
        status: u.status,
        failedLoginCount: u.failedLoginCount,
        lockedUntil: u.lockedUntil,
      })),
      recentFailures,
    };
  }

  async unlockAccount(
    userId: string,
    caller: { userId: string; actorCode: string; ipAddress?: string },
  ) {
    const user = await this.prisma.userAccount.findUnique({ where: { id: userId } });
    if (!user) throw Errors.notFound('User account not found.');

    await this.prisma.userAccount.update({
      where: { id: userId },
      data: {
        failedLoginCount: 0,
        lockedUntil: null,
        status: user.status === 'Locked' ? 'Active' : user.status,
      },
    });

    this.rateLimiter.resetFailedLogins(user.username);
    if (user.email) this.rateLimiter.resetFailedLogins(user.email);

    await this.audit.log({
      entityType: 'UserAccount',
      entityId: userId,
      eventCategory: 'Security',
      action: 'ACCOUNT_UNLOCKED',
      actorUserId: caller.userId,
      actorCode: caller.actorCode,
      ipAddress: caller.ipAddress,
      beforeState: { status: user.status, failedLoginCount: user.failedLoginCount },
      afterState: { status: user.status === 'Locked' ? 'Active' : user.status, failedLoginCount: 0 },
    });

    return { success: true };
  }

  async listBackups() {
    const records = await this.prisma.backupRecord.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return {
      backups: records.map((b) => ({
        ...b,
        byteSize: Number(b.byteSize),
      })),
    };
  }

  async createBackup(caller: { userId: string; actorCode: string; ipAddress?: string }) {
    const rawKey = process.env.BACKUP_ENCRYPTION_KEY?.trim();
    if (!rawKey || rawKey.length < 32) {
      throw Errors.validation(
        'BACKUP_ENCRYPTION_KEY must contain at least 32 characters. No backup was created.',
      );
    }
    const databaseUrl =
      process.env.MIGRATION_DATABASE_URL?.trim() ||
      process.env.DIRECT_URL?.trim() ||
      process.env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      throw Errors.validation('No PostgreSQL database URL is configured for backup.');
    }

    let pgDumpOutput: Buffer;
    try {
      const result = await execFileAsync(
        'pg_dump',
        ['--dbname', databaseUrl, '--format=custom', '--no-owner', '--no-privileges'],
        {
          encoding: 'buffer',
          maxBuffer: 512 * 1024 * 1024,
          env: { ...process.env, PGPASSWORD: undefined },
        },
      );
      pgDumpOutput = result.stdout as unknown as Buffer;
    } catch (error: any) {
      this.logger.error(`PostgreSQL dump failed: ${error?.message || 'unknown error'}`);
      throw Errors.illegalState(
        'PostgreSQL backup could not be created. Verify pg_dump is installed and database credentials are available.',
        'BACKUP_DUMP_FAILED',
      );
    }

    const snapshotPayload = pgDumpOutput;
    const key = createHash('sha256').update(rawKey).digest();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(snapshotPayload, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const archiveBytes = Buffer.concat([iv, authTag, encrypted]);
    const sha256Checksum = createHash('sha256').update(archiveBytes).digest('hex');

    const backupDir = resolve(process.env.BACKUP_STORAGE_PATH || './storage/backups');
    await mkdir(backupDir, { recursive: true });
    const filename = `smis_snapshot_${Date.now()}.enc`;
    const archivePath = join(backupDir, filename);
    await writeFile(archivePath, archiveBytes);

    const record = await this.prisma.backupRecord.create({
      data: {
        backupType: 'OnDemand',
        encryptedArchivePath: archivePath,
        sha256Checksum,
        byteSize: BigInt(archiveBytes.byteLength),
        status: 'Completed',
        triggeredByUserId: caller.userId,
      },
    });

    await this.audit.log({
      entityType: 'BackupRecord',
      entityId: record.id,
      eventCategory: 'Ops',
      action: 'BACKUP_CREATED',
      actorUserId: caller.userId,
      actorCode: caller.actorCode,
      ipAddress: caller.ipAddress,
      afterState: { filename, sha256Checksum, byteSize: archiveBytes.byteLength },
    });

    return {
      success: true,
      backup: {
        ...record,
        byteSize: Number(record.byteSize),
      },
    };
  }

  async getTelemetry() {
    const [
      usersCount,
      activeSessionsCount,
      studentsCount,
      applicationsCount,
      paymentsCount,
      auditCount,
      pendingOutbox,
      latestBackup,
      triggerCheck,
      kelemeHealth,
    ] = await Promise.all([
      this.prisma.userAccount.count(),
      this.prisma.session.count({ where: { revokedAt: null, expiresAt: { gt: new Date() } } }),
      this.prisma.student.count(),
      this.prisma.application.count(),
      this.prisma.payment.count(),
      this.prisma.auditLog.count(),
      this.prisma.outboxEvent.count({ where: { status: 'Pending' } }),
      this.prisma.backupRecord.findFirst({ orderBy: { createdAt: 'desc' } }),
      this.prisma.$queryRaw<Array<{ tgname: string }>>`
        SELECT tgname FROM pg_trigger WHERE tgname = 'trg_ic_14_audit_immutable' AND tgisinternal = false
      `,
      this.kelemeLlm
        ? this.kelemeLlm.probeProviderHealth(1200).catch(() => null)
        : Promise.resolve(null),
    ]);

    return {
      databaseConnected: true,
      immutableAuditTriggerActive: triggerCheck.length > 0,
      mailerConfigured: this.mailer.isConfigured(),
      smsConfigured: Boolean(process.env.SMS_API_KEY?.trim()),
      kelemeAiConfigured: kelemeHealth
        ? kelemeHealth.healthy
        : Boolean(
          process.env.KELEME_AI_API_KEY?.trim() &&
          (process.env.KELEME_AI_PROVIDER === 'google_gemini' || process.env.KELEME_AI_PROVIDER === 'openai_compatible'),
        ),
      kelemeStatus: kelemeHealth
        ? {
          status: kelemeHealth.status,
          provider: kelemeHealth.provider,
          model: kelemeHealth.model,
          detail: kelemeHealth.detail,
          latencyMs: kelemeHealth.latencyMs,
          missingEnvVars: kelemeHealth.missingEnvVars,
        }
        : null,
      counts: {
        users: usersCount,
        activeSessions: activeSessionsCount,
        students: studentsCount,
        applications: applicationsCount,
        payments: paymentsCount,
        auditLogs: auditCount,
        pendingOutboxEvents: pendingOutbox,
      },
      latestBackup: latestBackup
        ? {
          id: latestBackup.id,
          status: latestBackup.status,
          byteSize: Number(latestBackup.byteSize),
          createdAt: latestBackup.createdAt,
          restoreVerifiedAt: latestBackup.restoreVerifiedAt,
        }
        : null,
    };
  }

  async getAuditorOverview() {
    const [
      auditLogsCount,
      verifiedPaymentsCount,
      receiptedPaymentsCount,
      totalGuardianLinks,
      verifiedGuardianLinks,
      publishedResultsCount,
      correctionRequestsCount,
      lockedAccountsCount,
      suspendedAccountsCount,
      recentFailuresCount,
      recentReceipts,
      recentAuditLogs,
      triggerCheck,
    ] = await Promise.all([
      this.prisma.auditLog.count(),
      this.prisma.payment.count({ where: { status: { in: ['Verified', 'Allocated', 'Receipted'] } } }),
      this.prisma.receipt.count(),
      this.prisma.parentStudentLink.count(),
      this.prisma.parentStudentLink.count({ where: { verificationStatus: 'Verified' } }),
      this.prisma.publishedResult.count(),
      this.prisma.correctionRequest.count(),
      this.prisma.userAccount.count({ where: { status: 'Locked' } }),
      this.prisma.userAccount.count({ where: { status: 'Suspended' } }),
      this.prisma.loginHistory.count({
        where: {
          outcome: { in: ['FailedCredentials', 'Locked'] },
          createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      }),
      this.prisma.receipt.findMany({
        orderBy: { issuedAt: 'desc' },
        take: 15,
        include: {
          payment: { select: { provider: true, providerReference: true, status: true } },
        },
      }),
      this.audit.queryLogs({ limit: 25 }),
      this.prisma.$queryRaw<Array<{ tgname: string }>>`
        SELECT tgname FROM pg_trigger WHERE tgname = 'trg_ic_14_audit_immutable' AND tgisinternal = false
      `,
    ]);

    return {
      compliance: {
        immutableAuditTriggerActive: triggerCheck.length > 0,
        auditLogsCount,
        verifiedPaymentsCount,
        receiptedPaymentsCount,
        unreceiptedVerifiedPayments: Math.max(0, verifiedPaymentsCount - receiptedPaymentsCount),
        totalGuardianLinks,
        verifiedGuardianLinks,
        publishedResultsCount,
        correctionRequestsCount,
        lockedAccountsCount,
        suspendedAccountsCount,
        failedLogins24h: recentFailuresCount,
      },
      recentReceipts: recentReceipts.map((r) => ({
        id: r.id,
        receiptNumber: r.receiptNumber,
        issuedToName: r.issuedToName,
        amountEtb: Number(r.amountEtb),
        provider: r.payment.provider,
        providerReference: r.payment.providerReference,
        paymentStatus: r.payment.status,
        issuedAt: r.issuedAt,
      })),
      recentAuditLogs,
    };
  }
}
