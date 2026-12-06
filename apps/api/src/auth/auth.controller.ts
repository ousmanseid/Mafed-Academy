import {
  Controller,
  Post,
  Get,
  Body,
  Req,
  Res,
  HttpStatus,
  UseGuards,
  HttpCode,
  ForbiddenException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { PasswordService } from './password.service.js';
import { SessionService, type SmisSession } from './session.service.js';
import { MfaService } from './mfa.service.js';
import { RateLimiterService } from '../common/guards/rate-limiter.service.js';
import { RateLimiterGuard, AuthRateLimit } from '../common/guards/rate-limiter.guard.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { PublicRoute, CurrentSession } from './decorators/auth.decorators.js';
import {
  ActorCode,
  BootstrapAdminSchema,
  ChangePasswordSchema,
  Errors,
  LoginSchema,
  type BootstrapAdminDto,
  type ChangePasswordDto,
  type LoginDto,
} from '@mafed/shared';
import { SESSION_COOKIE_NAME, SmisAuthzGuard } from './guards/smis-authz.guard.js';

export const ACTOR_DASHBOARDS: Record<string, string> = {
  [ActorCode.ACT_01]: '/admin/super',
  [ActorCode.ACT_02]: '/admin',
  [ActorCode.ACT_03]: '/director',
  [ActorCode.ACT_04]: '/registrar',
  [ActorCode.ACT_05]: '/admissions/portal',
  [ActorCode.ACT_06]: '/hr',
  [ActorCode.ACT_07]: '/finance',
  [ActorCode.ACT_08]: '/teacher',
  // P-2 & Master Prompt §1: Dept Head & Head of Grade operate inside the Teacher Dashboard
  [ActorCode.ACT_09]: '/teacher',
  [ActorCode.ACT_10]: '/teacher',
  [ActorCode.ACT_11]: '/student',
  [ActorCode.ACT_12]: '/parent',
  [ActorCode.ACT_13]: '/applicant',
  [ActorCode.ACT_14]: '/it-support',
  [ActorCode.ACT_15]: '/board',
  [ActorCode.ACT_16]: '/auditor',
};

const LOCKOUT_MAX_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

function hashIdentifier(identifier: string): string {
  return createHash('sha256').update(identifier.trim().toLowerCase()).digest('hex');
}

function safeTokenEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

@Controller('auth')
@UseGuards(SmisAuthzGuard)
export class AuthController {
  constructor(
    private readonly passwordService: PasswordService,
    private readonly sessionService: SessionService,
    private readonly mfaService: MfaService,
    private readonly rateLimiter: RateLimiterService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) { }

  private withDbRetry<T>(op: () => Promise<T>): Promise<T> {
    return typeof (this.prisma as any).withRetry === 'function'
      ? this.prisma.withRetry(op, 2)
      : op();
  }

  private async recordLoginAttempt(params: {
    userId?: string | null;
    identifier: string;
    outcome: 'Success' | 'FailedCredentials' | 'Locked' | 'MfaRequired' | 'Suspended';
    ipAddress?: string;
    userAgent?: string;
  }) {
    if (!this.prisma.loginHistory?.create) return;
    await this.withDbRetry(() =>
      this.prisma.loginHistory.create({
        data: {
          userId: params.userId ?? null,
          identifierHash: hashIdentifier(params.identifier),
          outcome: params.outcome,
          ipAddress: params.ipAddress ? params.ipAddress.slice(0, 45) : null,
          userAgent: params.userAgent ?? null,
        },
      }),
    );
  }

  /**
   * Resolves the account for a login identifier (username, account e-mail or person e-mail).
   *
   * Performance: exact matches on the (lower-case) normalized identifier use B-tree indexes
   * (user_account.username unique, user_account.email, person.primary_email) instead of the
   * previous single ILIKE OR-across-a-join, which always scanned. A case-insensitive fallback keeps
   * legacy mixed-case stored values working; its LIKE wildcards are escaped so input such as `%` or
   * `_` can never match (or lock out) an unrelated account.
   */
  private async findLoginAccount(normalizedIdentifier: string) {
    const hasFlatPermissions = typeof (this.prisma as any).rolePermission?.findMany === 'function';
    const include = {
      person: true,
      userRoles: {
        where: { revokedAt: null },
        orderBy: { assignedAt: 'asc' as const },
        include: {
          role: hasFlatPermissions
            ? true
            : {
                include: {
                  rolePermissions: {
                    include: {
                      permission: true,
                    },
                  },
                },
              },
        },
      },
    };

    const exactAccount = await this.withDbRetry(() =>
      this.prisma.userAccount.findFirst({
        where: { OR: [{ username: normalizedIdentifier }, { email: normalizedIdentifier }] },
        include,
      }),
    );
    if (exactAccount) return exactAccount;

    const byPersonEmail = await this.withDbRetry(() =>
      this.prisma.userAccount.findFirst({
        where: { person: { primaryEmail: normalizedIdentifier } },
        include,
      }),
    );
    if (byPersonEmail) return byPersonEmail;

    const escaped = normalizedIdentifier.replace(/[\\%_]/g, (ch) => `\\${ch}`);
    return this.withDbRetry(() =>
      this.prisma.userAccount.findFirst({
        where: {
          OR: [
            { username: { equals: escaped, mode: 'insensitive' } },
            { email: { equals: escaped, mode: 'insensitive' } },
            { person: { primaryEmail: { equals: escaped, mode: 'insensitive' } } },
          ],
        },
        include,
      }),
    );
  }

  private async loadActiveAppointments(personId: string) {
    if (!personId || !this.prisma.appointment?.findMany) {
      return [];
    }
    const now = new Date();
    const rows = await this.withDbRetry(() =>
      this.prisma.appointment.findMany({
        where: {
          employee: { personId },
          status: 'Active',
          startDate: { lte: now },
          endDate: { gte: now },
        },
        select: {
          id: true,
          employeeId: true,
          appointmentType: true,
          departmentId: true,
          gradeId: true,
          sectionId: true,
          startDate: true,
          endDate: true,
          status: true,
        },
      }),
    );
    if (rows.length === 0) return [];

    const deptIds = rows.map((r) => r.departmentId).filter((v): v is string => Boolean(v));
    const gradeIds = rows.map((r) => r.gradeId).filter((v): v is string => Boolean(v));

    const [depts, grades] = await Promise.all([
      deptIds.length > 0 && this.prisma.department?.findMany
        ? this.prisma.department.findMany({
            where: { id: { in: deptIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
      gradeIds.length > 0 && this.prisma.grade?.findMany
        ? this.prisma.grade.findMany({
            where: { id: { in: gradeIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
    ]);

    const deptMap = new Map(depts.map((d) => [d.id, d]));
    const gradeMap = new Map(grades.map((g) => [g.id, g]));

    return rows.map((apt) => ({
      ...apt,
      departmentName: apt.departmentId ? deptMap.get(apt.departmentId)?.name ?? null : null,
      gradeName: apt.gradeId ? gradeMap.get(apt.gradeId)?.name ?? null : null,
    }));
  }

  /**
   * One-time initial bootstrap check (no credentials or user data leaked)
   */
  @PublicRoute()
  @Get('bootstrap/status')
  async bootstrapStatus() {
    const [flag, activeSuperAdminCount] = await Promise.all([
      this.prisma.systemConfig.findUnique({ where: { key: 'iam.bootstrap_completed' } }),
      this.prisma.userRole.count({
        where: {
          revokedAt: null,
          role: { code: ActorCode.ACT_01 },
          user: { status: { not: 'Archived' } },
        },
      }),
    ]);

    const locked = Boolean(flag?.valueJson === true || activeSuperAdminCount > 0);
    const bootstrapTokenConfigured = (process.env.BOOTSTRAP_ADMIN_TOKEN?.trim().length ?? 0) >= 16;

    return {
      bootstrapRequired: !locked,
      bootstrapLocked: locked,
      bootstrapTokenConfigured,
    };
  }

  /**
   * One-time protected Super Administrator bootstrap endpoint.
   * Permanently self-disables after the primary ACT-01 administrator is provisioned.
   */
  @PublicRoute()
  @UseGuards(RateLimiterGuard)
  @AuthRateLimit()
  @Post('bootstrap')
  @HttpCode(HttpStatus.CREATED)
  async bootstrapSuperAdmin(
    @Body() body: BootstrapAdminDto,
    @Req() req: Request,
  ) {
    const [flag, activeSuperAdminCount] = await Promise.all([
      this.prisma.systemConfig.findUnique({ where: { key: 'iam.bootstrap_completed' } }),
      this.prisma.userRole.count({
        where: {
          revokedAt: null,
          role: { code: ActorCode.ACT_01 },
          user: { status: { not: 'Archived' } },
        },
      }),
    ]);

    if (flag?.valueJson === true || activeSuperAdminCount > 0) {
      await this.audit.log({
        entityType: 'SystemBootstrap',
        entityId: 'iam.bootstrap_completed',
        eventCategory: 'Auth',
        action: 'BOOTSTRAP_ATTEMPT_BLOCKED',
        reason: 'Bootstrap attempted after primary Super Administrator was already provisioned',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      throw Errors.forbidden(
        'Initial administrator bootstrap has already completed and is permanently disabled.',
        'BOOTSTRAP_PERMANENTLY_DISABLED',
      );
    }

    const expectedToken = process.env.BOOTSTRAP_ADMIN_TOKEN?.trim();
    if (!expectedToken || expectedToken.length < 16) {
      throw Errors.forbidden(
        'Web bootstrap is disabled until BOOTSTRAP_ADMIN_TOKEN (min 16 chars) is configured, or provision via CLI: pnpm --filter @mafed/api run bootstrap:admin.',
        'BOOTSTRAP_TOKEN_NOT_CONFIGURED',
      );
    }

    const parsed = BootstrapAdminSchema.safeParse(body);
    if (!parsed.success) {
      throw Errors.validation(parsed.error.issues[0]?.message || 'Invalid bootstrap input.');
    }

    const { fullName, username, email, phone, password, bootstrapToken } = parsed.data;
    if (!safeTokenEquals(bootstrapToken, expectedToken)) {
      await this.audit.log({
        entityType: 'SystemBootstrap',
        entityId: 'iam.bootstrap_completed',
        eventCategory: 'Auth',
        action: 'BOOTSTRAP_INVALID_TOKEN',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      throw Errors.forbidden('Invalid bootstrap setup token.', 'BOOTSTRAP_INVALID_TOKEN');
    }

    this.passwordService.validatePasswordPolicy(password);
    const passwordHash = await this.passwordService.hash(password);
    const nameParts = fullName.trim().split(/\s+/);
    const firstName = nameParts[0] || 'Super';
    const lastName = nameParts.slice(1).join(' ') || 'Administrator';
    const cleanEmail = email.trim().toLowerCase();
    const cleanUsername = username.trim().toLowerCase();

    const createdUser = await this.prisma.$transaction(async (tx) => {
      const role = await tx.role.findUnique({ where: { code: ActorCode.ACT_01 } });
      if (!role) {
        throw Errors.validation('Role ACT-01 is missing. Run reference data seed first.');
      }

      const existingCount = await tx.userRole.count({
        where: { revokedAt: null, roleId: role.id, user: { status: { not: 'Archived' } } },
      });
      if (existingCount > 0) {
        throw Errors.forbidden(
          'Initial administrator bootstrap is permanently disabled.',
          'BOOTSTRAP_PERMANENTLY_DISABLED',
        );
      }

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

      const user = await tx.userAccount.create({
        data: {
          personId: person.id,
          username: cleanUsername,
          email: cleanEmail,
          phone: phone?.trim() || null,
          passwordHash,
          status: 'Active',
          mustChangePassword: false,
          activatedAt: new Date(),
          isProtected: true,
          department: 'Executive Governance',
        },
      });

      await tx.userRole.create({
        data: {
          userId: user.id,
          roleId: role.id,
          assignedByUserId: user.id,
        },
      });

      await tx.systemConfig.upsert({
        where: { key: 'iam.bootstrap_completed' },
        update: { valueJson: true, updatedByUserId: user.id },
        create: {
          key: 'iam.bootstrap_completed',
          valueJson: true,
          category: 'Security',
          updatedByUserId: user.id,
        },
      });

      await this.audit.log(
        {
          entityType: 'UserAccount',
          entityId: user.id,
          eventCategory: 'Auth',
          action: 'SUPER_ADMIN_BOOTSTRAPPED',
          actorUserId: user.id,
          actorCode: ActorCode.ACT_01,
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'],
          afterState: {
            username: cleanUsername,
            email: cleanEmail,
            role: ActorCode.ACT_01,
            bootstrapLocked: true,
          },
        },
        tx,
      );

      return user;
    });

    return {
      success: true,
      bootstrapLocked: true,
      user: {
        id: createdUser.id,
        username: createdUser.username,
        email: createdUser.email,
        actorCode: ActorCode.ACT_01,
      },
      message: 'Primary Super Administrator provisioned. Bootstrap mechanism is now permanently disabled.',
    };
  }

  /**
   * Secure Login Endpoint (UC-03, SC-02, SC-11, SC-12)
   */
  @PublicRoute()
  @UseGuards(RateLimiterGuard)
  @AuthRateLimit()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() body: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{
    requiresMfa: boolean;
    mustChangePassword?: boolean;
    user?: {
      id: string;
      personId?: string;
      username: string;
      name: string;
      email: string;
      phone?: string;
      department?: string;
      status?: string;
      actorCode: ActorCode;
      roleTitle: string;
      roles: string[];
      permissions: string[];
      appointments?: unknown[];
      dashboardUrl: string;
      mustChangePassword: boolean;
      mfaEnabled?: boolean;
      lastLoginAt?: Date | null;
    };
  }> {
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      throw Errors.validation('Invalid login credentials format.');
    }
    const { identifier, password } = parsed.data;
    const normalizedIdentifier = identifier.trim().toLowerCase();

    if (this.rateLimiter.isAccountLocked(normalizedIdentifier)) {
      await this.recordLoginAttempt({
        identifier,
        outcome: 'Locked',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      throw Errors.forbidden(
        'Account is temporarily locked due to multiple consecutive failed login attempts (BR-032).',
        'ACCOUNT_LOCKED',
      );
    }

    const user = await this.findLoginAccount(normalizedIdentifier);

    if (user?.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      await this.recordLoginAttempt({
        userId: user.id,
        identifier,
        outcome: 'Locked',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      throw Errors.forbidden(
        'Account is temporarily locked due to multiple consecutive failed login attempts (BR-032).',
        'ACCOUNT_LOCKED',
      );
    }

    if (user && (user.status === 'Suspended' || user.status === 'Archived')) {
      await this.recordLoginAttempt({
        userId: user.id,
        identifier,
        outcome: 'Suspended',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      await this.audit.log({
        entityType: 'UserAccount',
        entityId: user.id,
        eventCategory: 'Auth',
        action: 'LOGIN_BLOCKED_INACTIVE',
        actorUserId: user.id,
        ipAddress: req.ip,
        afterState: { status: user.status },
      });
      throw Errors.forbidden(
        'This account is currently suspended or archived. Contact your system administrator.',
        'ACCOUNT_SUSPENDED',
      );
    }

    if (!user || user.status === 'PendingActivation' || user.status === 'Invited') {
      this.rateLimiter.recordFailedLogin(normalizedIdentifier);
      await this.recordLoginAttempt({
        userId: user?.id ?? null,
        identifier,
        outcome: 'FailedCredentials',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      throw Errors.unauthorized('Invalid username or password.');
    }

    const isPasswordValid = await this.passwordService.verify(password, user.passwordHash);
    if (!isPasswordValid) {
      const lockResult = this.rateLimiter.recordFailedLogin(normalizedIdentifier);
      const nextFailures = (user.failedLoginCount ?? 0) + 1;
      const shouldLock = lockResult.isLocked || nextFailures >= LOCKOUT_MAX_ATTEMPTS;

      if (this.prisma.userAccount?.update) {
        await this.prisma.userAccount.update({
          where: { id: user.id },
          data: {
            failedLoginCount: nextFailures,
            ...(shouldLock
              ? {
                status: 'Locked',
                lockedUntil: new Date(Date.now() + LOCKOUT_DURATION_MS),
              }
              : {}),
          },
        });
      }

      await this.recordLoginAttempt({
        userId: user.id,
        identifier,
        outcome: shouldLock ? 'Locked' : 'FailedCredentials',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      if (shouldLock) {
        await this.audit.log({
          entityType: 'UserAccount',
          entityId: user.id,
          eventCategory: 'Auth',
          action: 'ACCOUNT_LOCKED',
          actorUserId: user.id,
          ipAddress: req.ip,
          afterState: { failedLoginCount: nextFailures },
        });
        throw Errors.forbidden(
          'Account is now locked due to 5 consecutive failed attempts (BR-032, TC-083).',
          'ACCOUNT_LOCKED',
        );
      }
      throw Errors.unauthorized('Invalid username or password.');
    }

    this.rateLimiter.resetFailedLogins(normalizedIdentifier);

    // Enforce expiration when logging in with unactivated temporary credentials that carry an Activation token window
    if (
      user.mustChangePassword === true &&
      !user.activatedAt &&
      typeof (this.prisma as any).activationToken?.findFirst === 'function'
    ) {
      const latestActivation = await this.prisma.activationToken.findFirst({
        where: { userId: user.id, purpose: 'Activation' },
        orderBy: { createdAt: 'desc' },
      });
      if (latestActivation && (latestActivation.consumedAt || latestActivation.expiresAt < new Date())) {
        throw Errors.forbidden(
          'Your temporary credential has expired. Please request a fresh credential from the Registrar or use password recovery.',
          'CREDENTIAL_EXPIRED',
        );
      }
    }

    const userRoles = (user as any).userRoles || [];
    const primaryRole = userRoles[0]?.role;
    const actorCode = (primaryRole?.code as ActorCode) || ((user as any).actorCode as ActorCode);
    if (!actorCode) {
      throw new ForbiddenException(
        'This account has no assigned institutional role. Contact IT Support.',
      );
    }

    const hasTeacherRole = userRoles.some((ur: any) => ur.role?.code === ActorCode.ACT_08);
    const hasLeadershipGrant = userRoles.some(
      (ur: any) => ur.role?.code === ActorCode.ACT_09 || ur.role?.code === ActorCode.ACT_10,
    );
    const assignedRoleIds = userRoles
      .map((ur: any) => ur.role?.id || ur.roleId)
      .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);
    const canQueryFlatPerms = typeof (this.prisma as any).rolePermission?.findMany === 'function';
    const loginTimestamp = new Date();

    // Independent post-verification reads & update run concurrently in one database phase.
    const [, activeAppointments, appointmentCount, flatPermissionRows] = await Promise.all([
      this.prisma.userAccount?.update
        ? this.prisma.userAccount.update({
            where: { id: user.id },
            data: {
              failedLoginCount: 0,
              lockedUntil: null,
              lastLoginAt: loginTimestamp,
              ...(user.status === 'Locked' ? { status: 'Active' } : {}),
            },
          })
        : Promise.resolve(null),
      this.loadActiveAppointments(user.personId),
      !hasTeacherRole && hasLeadershipGrant && typeof (this.prisma as any).appointment?.count === 'function'
        ? this.prisma.appointment.count({ where: { employee: { personId: user.personId } } })
        : Promise.resolve(0),
      canQueryFlatPerms
        ? this.withDbRetry(() =>
            this.prisma.rolePermission.findMany({
              where: {
                role: {
                  OR: [
                    ...(assignedRoleIds.length > 0 ? [{ id: { in: assignedRoleIds } }] : []),
                    { code: { in: [ActorCode.ACT_09, ActorCode.ACT_10] } },
                  ],
                },
              },
              select: { role: { select: { code: true } }, permission: { select: { code: true } } },
            }),
          )
        : Promise.resolve(null),
    ]);
    const appointedRoleCodes = activeAppointments.flatMap((a) =>
      a.appointmentType === 'DepartmentHead'
        ? [ActorCode.ACT_09]
        : a.appointmentType === 'HeadOfGrade'
          ? [ActorCode.ACT_10]
          : [],
    );

    const gateLeadershipRolesByAppointment =
      hasTeacherRole || activeAppointments.length > 0 || appointmentCount > 0;
    const effectiveUserRoles = gateLeadershipRolesByAppointment
      ? userRoles.filter((ur: any) => {
          const code = ur.role?.code;
          if (code === ActorCode.ACT_09 || code === ActorCode.ACT_10) {
            return appointedRoleCodes.includes(code);
          }
          return true;
        })
      : userRoles;

    const roleTitle = primaryRole?.name || 'Institutional Staff';
    const roles: string[] = Array.from(
      new Set([
        ...(effectiveUserRoles.length > 0
          ? effectiveUserRoles.map((ur: any) => ur.role.code)
          : [actorCode.toString()]),
        ...appointedRoleCodes,
      ]),
    );
    const permissionSet = new Set<string>();
    if (flatPermissionRows) {
      const permissionsByRole = new Map<string, string[]>();
      for (const rp of flatPermissionRows) {
        const list = permissionsByRole.get(rp.role.code) ?? [];
        list.push(rp.permission.code);
        permissionsByRole.set(rp.role.code, list);
      }
      for (const code of roles) {
        for (const permission of permissionsByRole.get(code) ?? []) {
          permissionSet.add(permission);
        }
      }
    } else {
      for (const ur of effectiveUserRoles) {
        for (const rp of ur.role?.rolePermissions ?? []) {
          permissionSet.add(rp.permission.code);
        }
      }
      if (appointedRoleCodes.length > 0 && this.prisma.role?.findMany) {
        const appointedRoles = await this.prisma.role.findMany({
          where: { code: { in: appointedRoleCodes } },
          include: { rolePermissions: { include: { permission: true } } },
        });
        for (const r of appointedRoles) {
          for (const rp of r.rolePermissions ?? []) {
            permissionSet.add(rp.permission.code);
          }
        }
      }
    }
    const permissions: string[] = Array.from(permissionSet);
    const dashboardUrl = ACTOR_DASHBOARDS[actorCode] || '/dashboard';
    const firstName = user.person?.firstName || '';
    const lastName = user.person?.lastName || '';
    const fullName = firstName || lastName ? `${firstName} ${lastName}`.trim() : user.username;
    const userEmail = user.email || user.person?.primaryEmail || '';
    const mustChangePassword = Boolean(user.mustChangePassword);

    if (user.mfaEnabled) {
      const mfaSession = await this.sessionService.createSession({
        userId: user.id,
        personId: user.personId,
        actorCode,
        roles,
        permissions,
        mfaVerified: false,
        mustChangePassword,
        username: user.username,
        name: fullName,
        email: userEmail,
        roleTitle,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      await this.recordLoginAttempt({
        userId: user.id,
        identifier,
        outcome: 'MfaRequired',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      res.cookie(SESSION_COOKIE_NAME, mfaSession.id, this.sessionService.getCookieOptions());
      return { requiresMfa: true };
    }

    const session = await this.sessionService.createSession({
      userId: user.id,
      personId: user.personId,
      actorCode,
      roles,
      permissions,
      appointments: activeAppointments,
      accountStatus: user.status === 'Locked' ? 'Active' : user.status,
      userRoleIds: effectiveUserRoles
        .map((ur: any) => ur.id)
        .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0),
      seedResolvedCache: true,
      mfaVerified: true,
      mustChangePassword,
      username: user.username,
      name: fullName,
      email: userEmail,
      roleTitle,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.cookie(SESSION_COOKIE_NAME, session.id, this.sessionService.getCookieOptions());

    await Promise.all([
      this.recordLoginAttempt({
        userId: user.id,
        identifier,
        outcome: 'Success',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      }),
      this.audit.log({
        entityType: 'UserAccount',
        entityId: user.id,
        eventCategory: 'Auth',
        action: 'LOGIN',
        actorCode,
        actorUserId: user.id,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        afterState: { username: user.username, actorCode },
      }),
    ]);

    return {
      requiresMfa: false,
      mustChangePassword,
      user: {
        id: user.id,
        personId: user.personId,
        username: user.username,
        name: fullName,
        email: userEmail,
        phone: user.phone || user.person?.primaryPhone || '',
        department: user.department || '',
        status: user.status === 'Locked' ? 'Active' : user.status,
        actorCode,
        roleTitle,
        roles,
        permissions,
        appointments: activeAppointments,
        dashboardUrl,
        mustChangePassword,
        mfaEnabled: Boolean(user.mfaEnabled),
        lastLoginAt: loginTimestamp,
      },
    };
  }

  /**
   * Mandatory / voluntary authenticated password rotation endpoint
   */
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @CurrentSession() session: SmisSession,
    @Body() body: ChangePasswordDto,
    @Req() req: Request,
  ) {
    const parsed = ChangePasswordSchema.safeParse(body);
    if (!parsed.success) {
      throw Errors.validation(parsed.error.issues[0]?.message || 'Invalid password change payload.');
    }

    const { currentPassword, newPassword } = parsed.data;
    const user = await this.prisma.userAccount.findUnique({ where: { id: session.userId } });
    if (!user) {
      throw Errors.unauthorized('User account no longer exists.');
    }

    const validCurrent = await this.passwordService.verify(currentPassword, user.passwordHash);
    if (!validCurrent) {
      throw Errors.unauthorized('Current password is incorrect.');
    }

    if (currentPassword === newPassword) {
      throw Errors.validation('New password must be different from your current password.');
    }

    this.passwordService.validatePasswordPolicy(newPassword);
    const passwordHash = await this.passwordService.hash(newPassword);

    await this.prisma.userAccount.update({
      where: { id: user.id },
      data: {
        passwordHash,
        mustChangePassword: false,
        ...(user.mustChangePassword ? { activatedAt: new Date() } : {}),
      },
    });

    // Permanently invalidate any outstanding activation / temporary-credential tokens once user rotates password
    if (typeof (this.prisma as any).activationToken?.updateMany === 'function') {
      await this.prisma.activationToken.updateMany({
        where: { userId: user.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
    }

    await this.sessionService.revokeAllUserSessions(
      user.id,
      'PasswordRotated',
      session.id,
    );

    await this.audit.log({
      entityType: 'UserAccount',
      entityId: user.id,
      eventCategory: 'Auth',
      action: 'PASSWORD_CHANGED',
      actorUserId: user.id,
      actorCode: session.actorCode,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    return {
      success: true,
      mustChangePassword: false,
      dashboardUrl: session.dashboardUrl || ACTOR_DASHBOARDS[session.actorCode] || '/dashboard',
    };
  }

  /**
   * Logout Endpoint (UC-04)
   *
   * Idempotent: a valid session is revoked (the guard hydrates it on public routes); an expired or
   * already-revoked session still gets its stale cookie cleared instead of a 401, so the browser
   * stops sending a dead cookie on every request.
   */
  @Post('logout')
  @PublicRoute()
  @HttpCode(HttpStatus.OK)
  async logout(
    @CurrentSession() session: SmisSession,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ success: boolean }> {
    if (session?.id) {
      await this.sessionService.revokeSession(session.id, 'ExplicitLogout');
      await this.audit.log({
        entityType: 'UserAccount',
        entityId: session.userId,
        eventCategory: 'Auth',
        action: 'LOGOUT',
        actorCode: session.actorCode,
        actorUserId: session.userId,
      });
    }

    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    return { success: true };
  }

  /**
   * Double-Submit CSRF Bootstrap Endpoint
   * CsrfMiddleware issues the readable XSRF-TOKEN cookie on safe GET requests.
   */
  @PublicRoute()
  @Get('csrf')
  getCsrfToken(@Req() req: Request): { csrfToken: string } {
    const token =
      (req as Request & { csrfToken?: string }).csrfToken ||
      req.cookies?.['XSRF-TOKEN'] ||
      '';
    return { csrfToken: token };
  }

  /**
   * Current Authenticated Profile Endpoint (live from PostgreSQL)
   */
  @Get('me')
  async me(@CurrentSession() session: SmisSession) {
    const userId = session.userId;
    const hasResolvedSessionAccess =
      Array.isArray((session as any).roles) &&
      Array.isArray((session as any).permissions) &&
      Array.isArray((session as any).appointments);

    if (hasResolvedSessionAccess) {
      let user: any = null;
      if (typeof (this.prisma as any).$queryRaw === 'function') {
        const rows = await this.withDbRetry(() =>
          this.prisma.$queryRaw<
            Array<{
              id: string;
              person_id: string;
              username: string;
              email: string | null;
              phone: string | null;
              department: string | null;
              status: string;
              must_change_password: boolean;
              mfa_enabled: boolean;
              last_login_at: Date | null;
              first_name: string | null;
              middle_name: string | null;
              last_name: string | null;
              primary_phone: string | null;
              primary_email: string | null;
            }>
          >`SELECT ua.id, ua.person_id, ua.username, ua.email, ua.phone, ua.department,
                   ua.status, ua.must_change_password, ua.mfa_enabled, ua.last_login_at,
                   p.first_name, p.middle_name, p.last_name, p.primary_phone, p.primary_email
              FROM user_account ua
              LEFT JOIN person p ON p.id = ua.person_id
             WHERE ua.id = ${userId}::uuid
             LIMIT 1`,
        );
        const r = rows[0];
        if (r) {
          user = {
            id: r.id,
            personId: r.person_id,
            username: r.username,
            email: r.email,
            phone: r.phone,
            department: r.department,
            status: r.status,
            mustChangePassword: r.must_change_password,
            mfaEnabled: r.mfa_enabled,
            lastLoginAt: r.last_login_at,
            person: {
              firstName: r.first_name,
              middleName: r.middle_name,
              lastName: r.last_name,
              primaryPhone: r.primary_phone,
              primaryEmail: r.primary_email,
            },
          };
        }
      } else {
        user = await this.prisma.userAccount.findUnique({
          where: { id: userId },
          select: {
            id: true,
            personId: true,
            username: true,
            email: true,
            phone: true,
            department: true,
            status: true,
            mustChangePassword: true,
            mfaEnabled: true,
            lastLoginAt: true,
            person: {
              select: {
                firstName: true,
                middleName: true,
                lastName: true,
                primaryPhone: true,
                primaryEmail: true,
              },
            },
          },
        });
      }

      if (!user) {
        throw Errors.unauthorized('Authenticated account not found.');
      }

      const fullName =
        `${user.person?.firstName ?? ''} ${user.person?.middleName ?? ''} ${user.person?.lastName ?? ''}`
          .replace(/\s+/g, ' ')
          .trim() || user.username;
      const actorCode = session.actorCode;
      return {
        authenticated: true,
        user: {
          id: user.id,
          personId: user.personId,
          username: user.username,
          name: fullName,
          email: user.email || user.person?.primaryEmail || '',
          phone: user.phone || user.person?.primaryPhone || '',
          department: user.department || '',
          status: user.status,
          actorCode,
          roleTitle: session.roleTitle || 'Institutional Staff',
          roles: session.roles,
          permissions: session.permissions,
          appointments: session.appointments,
          dashboardUrl: ACTOR_DASHBOARDS[actorCode] || '/dashboard',
          mustChangePassword: user.mustChangePassword,
          mfaEnabled: user.mfaEnabled,
          lastLoginAt: user.lastLoginAt,
        },
      };
    }

    // Fallback when caller does not supply pre-resolved roles/permissions (e.g. unit-test doubles):
    // issue independent reads concurrently.
    const appointmentCountFor = (personId: string) =>
      typeof (this.prisma as any).appointment?.count === 'function'
        ? this.prisma.appointment.count({ where: { employee: { personId } } })
        : Promise.resolve(0);
    const [user, userRoles, rolePermissionRows, sessionAppointments, sessionAppointmentCount] =
      await Promise.all([
        this.prisma.userAccount.findUnique({
          where: { id: userId },
          select: {
            id: true,
            personId: true,
            username: true,
            email: true,
            phone: true,
            department: true,
            status: true,
            mustChangePassword: true,
            mfaEnabled: true,
            lastLoginAt: true,
            person: {
              select: {
                firstName: true,
                middleName: true,
                lastName: true,
                primaryPhone: true,
                primaryEmail: true,
              },
            },
          },
        }),
        this.prisma.userRole.findMany({
          where: { userId, revokedAt: null },
          select: { role: { select: { code: true, name: true } } },
        }),
        this.prisma.rolePermission.findMany({
          where: {
            role: {
              OR: [
                { userRoles: { some: { userId, revokedAt: null } } },
                { code: { in: [ActorCode.ACT_09, ActorCode.ACT_10] } },
              ],
            },
          },
          select: { role: { select: { code: true } }, permission: { select: { code: true } } },
        }),
        session.personId ? this.loadActiveAppointments(session.personId) : Promise.resolve([]),
        session.personId ? appointmentCountFor(session.personId) : Promise.resolve(0),
      ]);

    if (!user) {
      throw Errors.unauthorized('Authenticated account not found.');
    }

    // The session carries the account's (immutable) personId; fall back to the account row if not.
    const personMatches = session.personId === user.personId;
    const [activeAppointments, appointmentCount] = personMatches
      ? [sessionAppointments, sessionAppointmentCount]
      : await Promise.all([
          this.loadActiveAppointments(user.personId),
          appointmentCountFor(user.personId),
        ]);

    const permissionsByRole = new Map<string, string[]>();
    for (const rp of rolePermissionRows) {
      const list = permissionsByRole.get(rp.role.code) ?? [];
      list.push(rp.permission.code);
      permissionsByRole.set(rp.role.code, list);
    }

    const activeRoles = userRoles ?? [];
    const actorCode = (activeRoles[0]?.role?.code as ActorCode) || session.actorCode;
    const roleTitle = activeRoles[0]?.role?.name || session.roleTitle || 'Institutional Staff';
    const appointedRoleCodes = activeAppointments.flatMap((a) =>
      a.appointmentType === 'DepartmentHead'
        ? [ActorCode.ACT_09]
        : a.appointmentType === 'HeadOfGrade'
          ? [ActorCode.ACT_10]
          : [],
    );

    const hasTeacherRole = activeRoles.some((ur) => ur.role.code === ActorCode.ACT_08);
    const gateLeadershipRolesByAppointment = hasTeacherRole || appointmentCount > 0;
    const effectiveActiveRoles = gateLeadershipRolesByAppointment
      ? activeRoles.filter((ur) => {
          const code = ur.role.code;
          if (code === ActorCode.ACT_09 || code === ActorCode.ACT_10) {
            return appointedRoleCodes.includes(code as ActorCode);
          }
          return true;
        })
      : activeRoles;

    const permissionSet = new Set<string>(
      effectiveActiveRoles.flatMap((ur) => permissionsByRole.get(ur.role.code) ?? []),
    );
    for (const code of appointedRoleCodes) {
      for (const permission of permissionsByRole.get(code) ?? []) {
        permissionSet.add(permission);
      }
    }

    const permissions = Array.from(permissionSet);
    const mergedRoles = Array.from(
      new Set([...effectiveActiveRoles.map((ur) => ur.role.code), ...appointedRoleCodes]),
    );
    const fullName =
      `${user.person?.firstName ?? ''} ${user.person?.middleName ?? ''} ${user.person?.lastName ?? ''}`
        .replace(/\s+/g, ' ')
        .trim() || user.username;

    return {
      authenticated: true,
      user: {
        id: user.id,
        personId: user.personId,
        username: user.username,
        name: fullName,
        email: user.email || user.person?.primaryEmail || '',
        phone: user.phone || user.person?.primaryPhone || '',
        department: user.department || '',
        status: user.status,
        actorCode,
        roleTitle,
        roles: mergedRoles,
        permissions,
        appointments: activeAppointments,
        dashboardUrl: ACTOR_DASHBOARDS[actorCode] || '/dashboard',
        mustChangePassword: user.mustChangePassword,
        mfaEnabled: user.mfaEnabled,
        lastLoginAt: user.lastLoginAt,
      },
    };
  }
}
