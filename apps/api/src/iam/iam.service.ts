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
import { normalizePhoneOnWrite } from '../common/phone-input.js';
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

/** Accounts the Super Admin creates directly (ACT-02 Admin and the office roles). */
export const SUPER_ADMIN_CREATABLE_ROLES: ActorCode[] = [
  ActorCode.ACT_02,
  ActorCode.ACT_03,
  ActorCode.ACT_04,
  ActorCode.ACT_05,
  ActorCode.ACT_06,
  ActorCode.ACT_07,
  ActorCode.ACT_14,
  ActorCode.ACT_15,
];

/** An Admin (ACT-02) manages accounts like the Super Admin, but never Super Admin or other Admin accounts. */
export function assertCallerMayManage(callerActorCode: string, targetRoleCodes: Array<string | null | undefined>) {
  if (callerActorCode === ActorCode.ACT_01) return;
  if (targetRoleCodes.some((c) => c === ActorCode.ACT_01 || c === ActorCode.ACT_02)) {
    throw Errors.forbidden('Administrators cannot change Super Admin or Administrator accounts.', 'ADMIN_SCOPE');
  }
}

@Injectable()
export class IamService {
  private readonly logger = new Logger(IamService.name);
  private telemetryCache: { value: any; expiresAt: number } | null = null;
  private kelemeHealthCache: { value: any; expiresAt: number } | null = null;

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
    const base = preferred.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '.').slice(0, 50);
    const matches = await this.prisma.userAccount.findMany({
      where: { username: { startsWith: base.slice(0, 42) } },
      select: { username: true },
      take: 200,
    });
    const taken = new Set(matches.map((m) => m.username.toLowerCase()));
    if (!taken.has(base)) return base;
    for (let suffix = 1; suffix <= 9999; suffix++) {
      const candidate = `${base.slice(0, 42)}.${suffix}`;
      if (!taken.has(candidate)) return candidate;
    }
    return `${base.slice(0, 38)}.${randomBytes(4).toString('hex')}`;
  }

  private async generateNextEmployeeCode(): Promise<string> {
    const year = new Date().getFullYear();
    const prefix = `EMP-${year}-`;
    const latest = await this.prisma.employee.findMany({
      where: { employeeCode: { startsWith: prefix } },
      orderBy: { employeeCode: 'desc' },
      select: { employeeCode: true },
      take: 1,
    });
    const lastNum = latest[0]?.employeeCode
      ? Number.parseInt(latest[0].employeeCode.slice(prefix.length), 10)
      : 0;
    const seq = Number.isFinite(lastNum) && lastNum > 0 ? lastNum + 1 : 1;
    return `${prefix}${String(seq).padStart(4, '0')}`;
  }

  async listActors(filters?: {
    search?: string;
    roleCode?: string;
    status?: string;
    limit?: number | string;
    offset?: number | string;
  }) {
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      // Filtered in SQL across all accounts; only one page is returned (with the exact filtered total).
      // The unbounded list was 4 MB at ~7,200 accounts.
      const reqLimit = Number(filters?.limit);
      const limit = Number.isFinite(reqLimit) && reqLimit > 0 ? Math.min(Math.floor(reqLimit), 1000) : 200;
      const reqOffset = Number(filters?.offset);
      const offset = Number.isFinite(reqOffset) && reqOffset > 0 ? Math.floor(reqOffset) : 0;
      const search = filters?.search?.trim() || null;
      const roleCode = filters?.roleCode && filters.roleCode !== 'ALL' ? filters.roleCode : null;
      const status = filters?.status && filters.status !== 'ALL' ? filters.status : null;
      // The Super Admin page filters by ACTIVE / INACTIVE / SUSPENDED; exact statuses also work.
      const STATUS_GROUPS: Record<string, string[]> = {
        ACTIVE: ['Active'],
        SUSPENDED: ['Suspended'],
        INACTIVE: ['PendingActivation', 'Invited', 'Archived', 'Locked'],
      };
      const statuses = status ? (STATUS_GROUPS[status.toUpperCase()] ?? status.split(',').map((v) => v.trim()).filter(Boolean)) : null;
      const pattern = search ? `%${search}%` : null;

      const [users, summaryRows, roleRows] = await Promise.all([
        // Page first, then join: the per-user role and activation lookups run for the rows on the page only.
        // Computing them for every account before LIMIT (COUNT(*) OVER()) took ~730 ms at 7,256 accounts.
        this.prisma.$queryRaw<Array<Record<string, any>>>`
          WITH filtered AS (
            SELECT u.id, u.created_at
            FROM user_account u
            LEFT JOIN person p ON p.id = u.person_id
            WHERE 1 = 1
              ${statuses ? Prisma.sql`AND u.status = ANY(${statuses})` : Prisma.empty}
              ${roleCode ? Prisma.sql`AND EXISTS (SELECT 1 FROM user_role ur JOIN role r ON r.id = ur.role_id WHERE ur.user_id = u.id AND ur.revoked_at IS NULL AND r.code = ${roleCode})` : Prisma.empty}
              ${pattern ? Prisma.sql`AND (u.username ILIKE ${pattern} OR COALESCE(u.email,'') ILIKE ${pattern} OR COALESCE(u.department,'') ILIKE ${pattern} OR COALESCE(p.first_name,'') ILIKE ${pattern} OR COALESCE(p.last_name,'') ILIKE ${pattern} OR COALESCE(p.primary_email,'') ILIKE ${pattern} OR COALESCE(u.phone,'') ILIKE ${pattern} OR COALESCE(p.primary_phone,'') ILIKE ${pattern} OR COALESCE(p.middle_name,'') ILIKE ${pattern})` : Prisma.empty}
          ), page AS (
            SELECT f.id, f.created_at, (SELECT COUNT(*) FROM filtered)::int AS total
            FROM filtered f
            ORDER BY f.created_at DESC, f.id
            LIMIT ${limit} OFFSET ${offset}
          )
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
            s.student_code AS "studentCode",
            pg.total AS "filteredTotal"
          FROM page pg
          JOIN user_account u ON u.id = pg.id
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
          ORDER BY pg.created_at DESC, pg.id`,
        this.prisma.$queryRaw<Array<Record<string, any>>>`
          SELECT
            COUNT(*)::int AS "totalActors",
            COUNT(*) FILTER (WHERE status = 'Active')::int AS "activeActors",
            COUNT(*) FILTER (WHERE status IN ('PendingActivation', 'Invited'))::int AS "pendingActivation",
            COUNT(*) FILTER (WHERE status = 'Suspended')::int AS "suspendedActors",
            COUNT(*) FILTER (WHERE status = 'Locked')::int AS "lockedActors",
            COUNT(*) FILTER (WHERE status = 'Archived')::int AS "archivedActors",
            (SELECT COUNT(*)::int FROM session WHERE revoked_at IS NULL AND expires_at > NOW()) AS "activeSessions",
            (SELECT COUNT(*)::int FROM login_history WHERE outcome IN ('FailedCredentials', 'Locked') AND created_at >= NOW() - INTERVAL '24 hours') AS "failedLogins24h",
            (SELECT COUNT(*)::int FROM student st WHERE st.current_lifecycle_status IN ('Active', 'Enrolled', 'Repeating')) AS "totalStudents",
            (SELECT COUNT(*)::int FROM audit_log WHERE created_at >= NOW() - INTERVAL '24 hours') AS "auditLogs24h"
          FROM user_account`,
        this.prisma.$queryRaw<Array<{ code: string; count: number }>>`
          SELECT r.code, COUNT(DISTINCT ur.user_id)::int AS count
          FROM user_role ur JOIN role r ON r.id = ur.role_id
          WHERE ur.revoked_at IS NULL
          GROUP BY r.code`,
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
      const firstRow = users[0] as { filteredTotal?: number } | undefined;
      // An offset past the end returns no rows (and so no window count): fall back to a count.
      const total = firstRow ? Number(firstRow.filteredTotal ?? 0) : offset > 0 ? null : 0;
      return {
        actors,
        total,
        limit,
        offset,
        roleCounts: Object.fromEntries(roleRows.map((r) => [r.code, Number(r.count)])),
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
          totalStudents: Number(summaryRow.totalStudents ?? 0),
          auditLogs24h: Number(summaryRow.auditLogs24h ?? 0),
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

    const { fullName, email, roleCode, department, title, sendInviteEmail } = parsed.data;
    const phone = normalizePhoneOnWrite(parsed.data.phone);
    if (roleCode === ActorCode.ACT_01) {
      throw Errors.forbidden(
        'Additional Super Administrator accounts cannot be provisioned via this endpoint. Only one primary Super Administrator exists.',
        'UNIQUE_SUPER_ADMIN_ENFORCED',
      );
    }
    // Teachers come from HR hiring; Department Heads and Heads of Grade are appointments on a teacher.
    if (([ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10] as string[]).includes(roleCode)) {
      throw Errors.forbidden(
        'Teachers are created through HR recruitment and hiring, and Department Heads / Heads of Grade through a leadership appointment. They cannot be created here.',
        'ROLE_REQUIRES_DEDICATED_WORKFLOW',
      );
    }
    if (!(SUPER_ADMIN_CREATABLE_ROLES as string[]).includes(roleCode)) {
      throw Errors.forbidden('This role cannot be created from the Super Admin console.', 'ROLE_NOT_CREATABLE');
    }

    const cleanEmail = email.trim().toLowerCase();
    const shouldCreateEmployee = STAFF_EMPLOYEE_ROLES.has(roleCode);
    const [existingEmail, requestedUsername, role, employeeCode] = await Promise.all([
      this.prisma.userAccount.findFirst({
        where: {
          OR: [
            { email: { equals: cleanEmail, mode: 'insensitive' } },
            { person: { primaryEmail: { equals: cleanEmail, mode: 'insensitive' } } },
          ],
        },
      }),
      this.ensureUniqueUsername(parsed.data.username || this.sanitizeUsernameBase(fullName)),
      this.prisma.role.findUnique({ where: { code: roleCode } }),
      shouldCreateEmployee ? this.generateNextEmployeeCode() : null,
    ]);
    if (existingEmail) {
      throw Errors.conflict(
        `An account with email '${cleanEmail}' already exists.`,
        'DUPLICATE_EMAIL',
      );
    }

    if (!role) {
      throw Errors.notFound(`Institutional role '${roleCode}' is not configured.`);
    }

    const nameParts = fullName.trim().split(/\s+/);
    const firstName = nameParts[0] || requestedUsername;
    const lastName = nameParts.slice(1).join(' ') || 'Staff';

    const { rawToken, tokenHash, expiresAt } = this.accountService.generateSecureToken(48);
    // Unusable non-Argon2 hash sentinel ensures PendingActivation accounts cannot log in before activation
    const unactivatedSentinel = `$pending_activation$${randomBytes(24).toString('hex')}`;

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
    assertCallerMayManage(caller.actorCode, existing.userRoles.map((r) => r.role?.code));
    if (body.roleCode && caller.actorCode !== ActorCode.ACT_01) {
      throw Errors.forbidden('Only the Super Admin changes account roles.', 'ADMIN_SCOPE');
    }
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
        'Cannot elevate an existing account to Super Administrator.',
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
    const roleChanges = Boolean(body.roleCode && body.roleCode !== currentRoleCode);
    const [collision, foundRole] = await Promise.all([
      cleanEmail && cleanEmail !== existing.email
        ? this.prisma.userAccount.findFirst({
          where: { id: { not: userId }, email: { equals: cleanEmail, mode: 'insensitive' } },
        })
        : null,
      roleChanges ? this.prisma.role.findUnique({ where: { code: body.roleCode } }) : null,
    ]);
    if (collision) {
      throw Errors.conflict(`Email '${cleanEmail}' is already assigned to another account.`);
    }

    let nextRoleRecord: { id: string; code: string; name: string } | null = null;
    if (roleChanges) {
      if (!foundRole) {
        throw Errors.notFound(`Target role '${body.roleCode}' not found.`);
      }
      nextRoleRecord = foundRole;
    }

    const nextPhone = body.phone !== undefined ? normalizePhoneOnWrite(body.phone) : undefined;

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
            ...(nextPhone !== undefined ? { primaryPhone: nextPhone } : {}),
          },
        });
      }

      await tx.userAccount.update({
        where: { id: userId },
        data: {
          ...(cleanEmail ? { email: cleanEmail } : {}),
          ...(nextPhone !== undefined ? { phone: nextPhone || null } : {}),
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

    const fullName = `${body.fullName?.trim() || `${existing.person?.firstName ?? ''} ${existing.person?.lastName ?? ''}`.trim() || existing.username}`;
    if (body.status && body.status !== existing.status && ['Suspended', 'Active', 'Archived'].includes(body.status)) {
      const notifyEmail = (cleanEmail || existing.email || existing.person?.primaryEmail || '').trim();
      if (notifyEmail && typeof this.mailer?.sendAccountStatusChangedEmail === 'function') {
        void this.mailer
          .sendAccountStatusChangedEmail({
            toEmail: notifyEmail,
            fullName,
            username: existing.username,
            status: body.status as 'Suspended' | 'Active' | 'Archived',
            reason: body.reason,
          })
          .catch(() => undefined);
      }
    }
    if (
      cleanEmail &&
      existing.email &&
      cleanEmail.toLowerCase() !== existing.email.toLowerCase() &&
      typeof this.mailer?.sendEmailAddressChangeNotice === 'function'
    ) {
      void this.mailer
        .sendEmailAddressChangeNotice({
          toEmail: existing.email,
          fullName,
          username: existing.username,
          oldEmail: existing.email,
          newEmail: cleanEmail,
          copyFor: 'old',
        })
        .catch(() => undefined);
      void this.mailer
        .sendEmailAddressChangeNotice({
          toEmail: cleanEmail,
          fullName,
          username: existing.username,
          oldEmail: existing.email,
          newEmail: cleanEmail,
          copyFor: 'new',
        })
        .catch(() => undefined);
    }

    return { success: true };
  }

  /**
   * Permanently deletes a login account. The account row goes, and with it (ON DELETE CASCADE) its roles,
   * sessions, activation/recovery tokens, notification preferences and assistant conversations; login history
   * keeps its rows with the user cleared. The person's notifications and conversation memberships are removed.
   * The person and staff record are deleted too when nothing else references them; a student's academic and
   * financial records are institutional records and stay, without a login. Audit rows are immutable and keep
   * the deletion on record. The deleted user cannot sign in again and does not reappear in any list.
   */
  async deleteOrArchiveActor(
    userId: string,
    _hardDelete: boolean,
    caller: { userId: string; actorCode: string; reason?: string; ipAddress?: string },
  ) {
    const existing = await this.prisma.userAccount.findUnique({
      where: { id: userId },
      include: {
        userRoles: { include: { role: true } },
        person: { include: { student: { select: { id: true, studentCode: true } }, employee: { select: { id: true, employeeCode: true } }, guardian: { select: { id: true } }, candidate: { select: { id: true } } } },
      },
    });
    if (!existing) throw Errors.notFound('Account not found. It may already have been deleted.');

    const roleCodes = existing.userRoles.filter((r) => !r.revokedAt).map((r) => r.role?.code);
    if (existing.isProtected || roleCodes.includes(ActorCode.ACT_01) || userId === caller.userId) {
      throw Errors.forbidden(
        userId === caller.userId ? 'You cannot delete your own account.' : 'The protected primary Super Administrator account cannot be deleted.',
        'PROTECTED_SUPER_ADMIN',
      );
    }
    assertCallerMayManage(caller.actorCode, roleCodes);

    // Sign the user out everywhere first (drops cached sessions; the rows go with the account).
    await this.sessionService.revokeAllUserSessions(userId, 'AccountDeleted').catch(() => 0);

    const person = existing.person;
    const fullName = [person?.firstName, person?.lastName].filter(Boolean).join(' ');
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT 1 FROM user_account WHERE id = ${userId}::uuid FOR UPDATE`;
      await tx.$executeRaw`DELETE FROM notification WHERE recipient_user_id = ${userId}::uuid`;
      await tx.$executeRaw`DELETE FROM conversation_participant WHERE user_id = ${userId}::uuid`;
      await tx.$executeRaw`DELETE FROM user_account WHERE id = ${userId}::uuid`;
      await this.audit.log(
        {
          entityType: 'UserAccount',
          entityId: userId,
          eventCategory: 'IAM',
          action: 'ACTOR_DELETED',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          reason: `Account ${existing.username}${fullName ? ` (${fullName})` : ''} permanently deleted${caller.reason ? `: ${caller.reason}` : ''}`,
          ipAddress: caller.ipAddress,
          beforeState: {
            username: existing.username,
            fullName,
            email: existing.email,
            status: existing.status,
            roles: roleCodes,
            studentCode: person?.student?.studentCode ?? null,
            employeeCode: person?.employee?.employeeCode ?? null,
          },
          afterState: { deleted: true },
        },
        tx,
      );
    });

    // The person (and a staff record) go too when nothing references them any more. A foreign-key refusal
    // means the record is still part of the school's history, so it stays without a login.
    let personRemoved = false;
    if (person && !person.student && !person.guardian && !person.candidate) {
      try {
        await this.prisma.$transaction(async (tx) => {
          if (person.employee) await tx.$executeRaw`DELETE FROM employee WHERE id = ${person.employee.id}::uuid`;
          await tx.$executeRaw`DELETE FROM person WHERE id = ${person.id}::uuid`;
        });
        personRemoved = true;
      } catch {
        personRemoved = false;
      }
    }
    return {
      success: true,
      mode: 'Deleted',
      personRemoved,
      keptRecords: person?.student
        ? 'Student academic and financial records'
        : person?.candidate
          ? 'Recruitment candidate history'
          : !personRemoved && person
            ? 'Staff or guardian records still referenced by school history'
            : null,
    };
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
    // Same rule as assertMayManageUser, on the roles just read (checked before anything about the account is reported).
    assertCallerMayManage(caller.actorCode, (user?.userRoles ?? []).map((r) => r.role?.code));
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

    const isPending =
      user.status === 'PendingActivation' ||
      user.status === 'Invited' ||
      (!user.activatedAt && Boolean(user.mustChangePassword));
    const purpose: 'Activation' | 'Recovery' = isPending ? 'Activation' : 'Recovery';
    const { rawToken, tokenHash, expiresAt } = this.accountService.generateSecureToken(isPending ? 72 : 24);

    const createdToken = await this.prisma.activationToken.create({
      data: {
        userId,
        purpose,
        tokenHash,
        channel: 'Email',
        expiresAt,
      },
    });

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

    if (emailResult.sent) {
      // Retire only prior tokens of the same purpose so issuing Recovery never destroys a live Activation link,
      // and never invalidate prior tokens if SMTP fails.
      await Promise.all([
        this.prisma.activationToken.updateMany({
          where: {
            userId,
            purpose,
            consumedAt: null,
            ...(createdToken?.id ? { id: { not: createdToken.id } } : {}),
          },
          data: { consumedAt: new Date() },
        }),
        purpose === 'Recovery' ? this.sessionService.revokeAllUserSessions(userId, 'PasswordRecoveryIssued') : null,
      ]);
    } else if (createdToken?.id) {
      await this.prisma.activationToken
        .update({ where: { id: createdToken.id }, data: { consumedAt: new Date() } })
        .catch(() => undefined);
    }

    await this.audit.log({
      entityType: 'UserAccount',
      entityId: userId,
      eventCategory: 'IAM',
      action: 'PASSWORD_RECOVERY_ISSUED',
      actorUserId: caller.userId,
      actorCode: caller.actorCode,
      ipAddress: caller.ipAddress,
      userAgent: caller.userAgent,
      afterState: {
        username: user.username,
        purpose,
        expiresAt: expiresAt.toISOString(),
        emailSent: emailResult.sent,
        emailStatus: emailResult.status,
      },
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
    const [user, auditEntries, loginAttempts] = await Promise.all([
      this.prisma.userAccount.findUnique({
        where: { id: userId },
        select: { id: true, username: true },
      }),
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
    if (!user) throw Errors.notFound('Actor account not found.');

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
    const [role, validPermissions] = await Promise.all([
      this.prisma.role.findUnique({
        where: { code: roleCode },
        include: { rolePermissions: { include: { permission: true } } },
      }),
      this.prisma.permission.findMany({
        where: { code: { in: permissionCodes } },
      }),
    ]);
    if (!role) throw Errors.notFound(`Role '${roleCode}' not found.`);

    if (roleCode === ActorCode.ACT_01) {
      const forbidden = permissionCodes.find((p) => SUPER_ADMIN_BLOCKED_PERMISSIONS.has(p));
      if (forbidden) {
        throw Errors.separationOfDuties(
          `BR-030 prohibits assigning '${forbidden}' to Super Administrator.`,
          'SUPER_ADMIN_TECHNICAL_BOUNDARY_VIOLATION',
        );
      }
    }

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

    if (typeof (this.prisma as any).userRole?.findMany === 'function') {
      const assigned = await this.prisma.userRole.findMany({
        where: { roleId: role.id, revokedAt: null },
        select: { userId: true },
        take: 1000,
      });
      for (const ur of assigned) {
        this.sessionService.invalidateUserSessionCache(ur.userId);
      }
    }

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
          ORDER BY u.updated_at DESC
          LIMIT 200`,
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
        take: 200,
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

  /** Admins (ACT-02) may not act on Super Admin / Administrator accounts; one query for the target's roles. */
  async assertMayManageUser(callerActorCode: string, userId: string) {
    if (callerActorCode === ActorCode.ACT_01) return;
    const rows = await this.prisma.$queryRaw<Array<{ code: string }>>`
      SELECT r.code FROM user_role ur JOIN role r ON r.id = ur.role_id WHERE ur.user_id = ${userId}::uuid AND ur.revoked_at IS NULL`;
    assertCallerMayManage(callerActorCode, rows.map((r) => r.code));
  }

  async unlockAccount(
    userId: string,
    caller: { userId: string; actorCode: string; ipAddress?: string },
  ) {
    const mayManage = this.assertMayManageUser(caller.actorCode, userId);
    mayManage.catch(() => undefined); // reported below, after "not found"
    const user = await this.prisma.userAccount.findUnique({ where: { id: userId } });
    if (!user) throw Errors.notFound('User account not found.');
    await mayManage;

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

  private getCachedOrRefreshKelemeHealth() {
    if (!this.kelemeLlm) return null;
    const now = Date.now();
    if (this.kelemeHealthCache && now < this.kelemeHealthCache.expiresAt) {
      return this.kelemeHealthCache.value;
    }
    // Kick off non-blocking probe in background so UI never stalls 1.2s waiting on external LLM API
    void this.kelemeLlm
      .probeProviderHealth(1200)
      .then((res) => {
        this.kelemeHealthCache = { value: res, expiresAt: Date.now() + 60_000 };
      })
      .catch(() => undefined);
    return this.kelemeHealthCache?.value ?? null;
  }

  async getTelemetry() {
    const nowMs = Date.now();
    if (this.telemetryCache && nowMs < this.telemetryCache.expiresAt) {
      return this.telemetryCache.value;
    }

    const kelemeHealth = this.getCachedOrRefreshKelemeHealth();
    let usersCount = 0;
    let activeSessionsCount = 0;
    let studentsCount = 0;
    let applicationsCount = 0;
    let paymentsCount = 0;
    let auditCount = 0;
    let pendingOutbox = 0;
    let triggerActive = false;
    let latestBackup: { id: string; status: string; byteSize: number; createdAt: Date; restoreVerifiedAt: Date | null } | null = null;

    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const [row] = await this.prisma.$queryRaw<
        Array<{
          users_count: number;
          active_sessions_count: number;
          students_count: number;
          applications_count: number;
          payments_count: number;
          audit_count: number;
          pending_outbox: number;
          trigger_active: boolean;
          backup_id: string | null;
          backup_status: string | null;
          backup_byte_size: bigint | number | null;
          backup_created_at: Date | null;
          backup_restore_verified_at: Date | null;
        }>
      >`
        WITH latest_backup AS (
          SELECT id, status, byte_size, created_at, restore_verified_at
            FROM backup_record
           ORDER BY created_at DESC
           LIMIT 1
        )
        SELECT
          (SELECT COUNT(*)::int FROM user_account) AS users_count,
          (SELECT COUNT(*)::int FROM session WHERE revoked_at IS NULL AND expires_at > NOW()) AS active_sessions_count,
          (SELECT COUNT(*)::int FROM student) AS students_count,
          (SELECT COUNT(*)::int FROM application WHERE status <> 'Draft') AS applications_count,
          (SELECT COUNT(*)::int FROM payment) AS payments_count,
          (SELECT COUNT(*)::int FROM audit_log) AS audit_count,
          (SELECT COUNT(*)::int FROM outbox_event WHERE status = 'Pending') AS pending_outbox,
          EXISTS(
            SELECT 1 FROM pg_trigger
             WHERE tgname = 'trg_ic_14_audit_immutable' AND tgisinternal = false
          ) AS trigger_active,
          (SELECT id::text FROM latest_backup) AS backup_id,
          (SELECT status FROM latest_backup) AS backup_status,
          (SELECT byte_size FROM latest_backup) AS backup_byte_size,
          (SELECT created_at FROM latest_backup) AS backup_created_at,
          (SELECT restore_verified_at FROM latest_backup) AS backup_restore_verified_at
      `;
      if (row) {
        usersCount = Number(row.users_count ?? 0);
        activeSessionsCount = Number(row.active_sessions_count ?? 0);
        studentsCount = Number(row.students_count ?? 0);
        applicationsCount = Number(row.applications_count ?? 0);
        paymentsCount = Number(row.payments_count ?? 0);
        auditCount = Number(row.audit_count ?? 0);
        pendingOutbox = Number(row.pending_outbox ?? 0);
        triggerActive = Boolean(row.trigger_active);
        if (row.backup_id) {
          latestBackup = {
            id: row.backup_id,
            status: row.backup_status || 'Completed',
            byteSize: Number(row.backup_byte_size ?? 0),
            createdAt: row.backup_created_at!,
            restoreVerifiedAt: row.backup_restore_verified_at,
          };
        }
      }
    } else {
      const [u, s, st, ap, py, au, ob, bk, tg] = await Promise.all([
        this.prisma.userAccount.count(),
        this.prisma.session.count({ where: { revokedAt: null, expiresAt: { gt: new Date() } } }),
        this.prisma.student.count(),
        this.prisma.application.count({ where: { NOT: { status: 'Draft' } } }),
        this.prisma.payment.count(),
        this.prisma.auditLog.count(),
        this.prisma.outboxEvent.count({ where: { status: 'Pending' } }),
        this.prisma.backupRecord.findFirst({ orderBy: { createdAt: 'desc' } }),
        Promise.resolve([] as Array<{ tgname: string }>),
      ]);
      usersCount = u;
      activeSessionsCount = s;
      studentsCount = st;
      applicationsCount = ap;
      paymentsCount = py;
      auditCount = au;
      pendingOutbox = ob;
      triggerActive = tg.length > 0;
      if (bk) {
        latestBackup = {
          id: bk.id,
          status: bk.status,
          byteSize: Number(bk.byteSize),
          createdAt: bk.createdAt,
          restoreVerifiedAt: bk.restoreVerifiedAt,
        };
      }
    }

    const result = {
      databaseConnected: true,
      immutableAuditTriggerActive: triggerActive,
      mailerConfigured: this.mailer.isConfigured(),
      smsConfigured: Boolean(process.env.SMS_API_KEY?.trim()),
      chapaConfigured: Boolean(process.env.CHAPA_SECRET_KEY?.trim()),
      kelemeAiConfigured: kelemeHealth
        ? kelemeHealth.healthy
        : Boolean(
            process.env.KELEME_AI_API_KEY?.trim() &&
              (process.env.KELEME_AI_PROVIDER === 'google_gemini' ||
                process.env.KELEME_AI_PROVIDER === 'openai_compatible'),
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
      latestBackup,
    };

    this.telemetryCache = { value: result, expiresAt: Date.now() + 10_000 };
    return result;
  }
}
