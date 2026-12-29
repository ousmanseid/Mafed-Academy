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
  Optional,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { PasswordService } from './password.service.js';
import { SessionService, type SmisSession } from './session.service.js';
import { MfaService } from './mfa.service.js';
import { normalizeIp } from '../config/client-ip.js';
import { RateLimiterService } from '../common/guards/rate-limiter.service.js';
import { normalizePhoneOnWrite } from '../common/phone-input.js';
import { addisTodayDateOnly, isDateOnlyRangeActive } from '../common/date-only.js';
import { RateLimiterGuard, AuthRateLimit } from '../common/guards/rate-limiter.guard.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { PublicRoute, SkipSessionHydration, CurrentSession } from './decorators/auth.decorators.js';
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
    @Optional() private readonly mailer?: IamMailerService,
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
          ipAddress: normalizeIp(params.ipAddress),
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

  /**
   * Single-roundtrip PostgreSQL login bundle: resolves account + person + latest activation
   * token + active user roles + employee appointments + role permissions in one query using
   * LOWER(username)/LOWER(email)/LOWER(primary_email) B-tree indexes.
   */
  private async findLoginBundleRaw(normalizedIdentifier: string): Promise<{
    user: any;
    latestActivation: { consumedAt: Date | null; expiresAt: Date } | null;
    activeAppointments: Array<{
      id: string;
      employeeId: string;
      appointmentType: string;
      departmentId: string | null;
      gradeId: string | null;
      sectionId: string | null;
      startDate: Date;
      endDate: Date;
      status: string;
      departmentName: string | null;
      gradeName: string | null;
    }>;
    appointmentCount: number;
    flatPermissionRows: Array<{ role: { code: string }; permission: { code: string } }>;
  } | null> {
    const rows = await this.withDbRetry(() =>
      this.prisma.$queryRaw<
        Array<{
          id: string;
          person_id: string;
          username: string;
          email: string | null;
          phone: string | null;
          department: string | null;
          password_hash: string;
          status: string;
          failed_login_count: number;
          locked_until: Date | null;
          mfa_enabled: boolean;
          must_change_password: boolean;
          activated_at: Date | null;
          last_login_at: Date | null;
          first_name: string | null;
          middle_name: string | null;
          last_name: string | null;
          primary_phone: string | null;
          primary_email: string | null;
          user_roles_json: Array<{ id: string; roleId: string; roleCode: string; roleName: string }>;
          latest_activation_json: { consumedAt: string | null; expiresAt: string } | null;
          appointments_json: Array<{
            id: string;
            employeeId: string;
            appointmentType: string;
            departmentId: string | null;
            gradeId: string | null;
            sectionId: string | null;
            startDate: string;
            endDate: string;
            status: string;
            departmentName: string | null;
            gradeName: string | null;
          }>;
          permissions_json: Array<{ roleCode: string; permissionCode: string }>;
        }>
      >`
        WITH matched_user AS (
          SELECT ua.id, ua.person_id, ua.username, ua.email, ua.phone, ua.department,
                 ua.password_hash, ua.status, ua.failed_login_count, ua.locked_until,
                 ua.mfa_enabled, ua.must_change_password, ua.activated_at, ua.last_login_at,
                 p.first_name, p.middle_name, p.last_name, p.primary_phone, p.primary_email
            FROM user_account ua
            LEFT JOIN person p ON p.id = ua.person_id
           WHERE LOWER(ua.username) = ${normalizedIdentifier}
              OR LOWER(ua.email) = ${normalizedIdentifier}
              OR LOWER(p.primary_email) = ${normalizedIdentifier}
           ORDER BY CASE
             WHEN ua.username = ${normalizedIdentifier} THEN 0
             WHEN ua.email = ${normalizedIdentifier} THEN 1
             WHEN p.primary_email = ${normalizedIdentifier} THEN 2
             ELSE 3
           END ASC
           LIMIT 1
        )
        SELECT mu.*,
               COALESCE((
                 SELECT json_agg(json_build_object(
                   'id', ur.id,
                   'roleId', ur.role_id,
                   'roleCode', r.code,
                   'roleName', r.name
                 ) ORDER BY ur.assigned_at ASC)
                   FROM user_role ur
                   JOIN role r ON r.id = ur.role_id
                  WHERE ur.user_id = mu.id AND ur.revoked_at IS NULL
               ), '[]'::json) AS user_roles_json,
               (
                 SELECT json_build_object(
                   'consumedAt', atok.consumed_at,
                   'expiresAt', atok.expires_at
                 )
                   FROM activation_token atok
                  WHERE atok.user_id = mu.id AND atok.purpose = 'Activation'
                  ORDER BY atok.created_at DESC
                  LIMIT 1
               ) AS latest_activation_json,
               COALESCE((
                 SELECT json_agg(json_build_object(
                   'id', a.id,
                   'employeeId', a.employee_id,
                   'appointmentType', a.appointment_type,
                   'departmentId', a.department_id,
                   'gradeId', a.grade_id,
                   'sectionId', a.section_id,
                   'startDate', a.start_date,
                   'endDate', a.end_date,
                   'status', a.status,
                   'departmentName', d.name,
                   'gradeName', g.name
                 ))
                   FROM appointment a
                   JOIN employee e ON e.id = a.employee_id
                   LEFT JOIN department d ON d.id = a.department_id
                   LEFT JOIN grade g ON g.id = a.grade_id
                  WHERE e.person_id = mu.person_id
               ), '[]'::json) AS appointments_json,
               COALESCE((
                 SELECT json_agg(json_build_object(
                   'roleCode', r2.code,
                   'permissionCode', perm.code
                 ))
                   FROM role_permission rp
                   JOIN role r2 ON r2.id = rp.role_id
                   JOIN permission perm ON perm.id = rp.permission_id
                  WHERE r2.code IN ('ACT-09', 'ACT-10')
                     OR EXISTS (
                       SELECT 1 FROM user_role ur2
                        WHERE ur2.user_id = mu.id
                          AND ur2.revoked_at IS NULL
                          AND ur2.role_id = rp.role_id
                     )
               ), '[]'::json) AS permissions_json
          FROM matched_user mu
      `,
    );

    const row = rows[0];
    if (!row) return null;

    const nowMs = Date.now();
    const allAppointments = Array.isArray(row.appointments_json) ? row.appointments_json : [];
    const activeAppointments = allAppointments
      .map((apt) => ({
        ...apt,
        startDate: new Date(apt.startDate),
        endDate: new Date(apt.endDate),
      }))
      .filter(
        (apt) =>
          apt.status === 'Active' &&
          isDateOnlyRangeActive(apt.startDate, apt.endDate),
      );

    const user = {
      id: row.id,
      personId: row.person_id,
      username: row.username,
      email: row.email,
      phone: row.phone,
      department: row.department,
      passwordHash: row.password_hash,
      status: row.status,
      failedLoginCount: row.failed_login_count,
      lockedUntil: row.locked_until ? new Date(row.locked_until) : null,
      mfaEnabled: Boolean(row.mfa_enabled),
      mustChangePassword: Boolean(row.must_change_password),
      activatedAt: row.activated_at ? new Date(row.activated_at) : null,
      lastLoginAt: row.last_login_at ? new Date(row.last_login_at) : null,
      person: {
        firstName: row.first_name,
        middleName: row.middle_name,
        lastName: row.last_name,
        primaryPhone: row.primary_phone,
        primaryEmail: row.primary_email,
      },
      userRoles: (Array.isArray(row.user_roles_json) ? row.user_roles_json : []).map((ur) => ({
        id: ur.id,
        roleId: ur.roleId,
        role: { id: ur.roleId, code: ur.roleCode, name: ur.roleName },
      })),
    };

    const latestActivation = row.latest_activation_json
      ? {
          consumedAt: row.latest_activation_json.consumedAt
            ? new Date(row.latest_activation_json.consumedAt)
            : null,
          expiresAt: new Date(row.latest_activation_json.expiresAt),
        }
      : null;

    const flatPermissionRows = (Array.isArray(row.permissions_json) ? row.permissions_json : []).map(
      (p) => ({
        role: { code: p.roleCode },
        permission: { code: p.permissionCode },
      }),
    );

    return {
      user,
      latestActivation,
      activeAppointments,
      appointmentCount: allAppointments.length,
      flatPermissionRows,
    };
  }

  private async loadActiveAppointments(personId: string) {
    if (!personId || !this.prisma.appointment?.findMany) {
      return [];
    }
    const today = addisTodayDateOnly();
    const rows = await this.withDbRetry(() =>
      this.prisma.appointment.findMany({
        where: {
          employee: { personId },
          status: 'Active',
          startDate: { lte: today },
          endDate: { gte: today },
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
  @SkipSessionHydration()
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
  @SkipSessionHydration()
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

    const { fullName, username, email, password, bootstrapToken } = parsed.data;
    const phone = normalizePhoneOnWrite(parsed.data.phone);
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
          primaryPhone: phone,
          primaryEmail: cleanEmail,
        },
      });

      const user = await tx.userAccount.create({
        data: {
          personId: person.id,
          username: cleanUsername,
          email: cleanEmail,
          phone: phone || null,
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
  @SkipSessionHydration()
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

    const rawBundle =
      typeof (this.prisma as any).$queryRaw === 'function'
        ? await this.findLoginBundleRaw(normalizedIdentifier)
        : null;
    const user = rawBundle ? rawBundle.user : typeof (this.prisma as any).$queryRaw === 'function' ? null : await this.findLoginAccount(normalizedIdentifier);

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

    if (user && ['Suspended', 'Archived', 'Deactivated', 'Restricted'].includes(user.status)) {
      await Promise.all([
        this.recordLoginAttempt({
          userId: user.id,
          identifier,
          outcome: 'Suspended',
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'],
        }),
        this.audit.log({
          entityType: 'UserAccount',
          entityId: user.id,
          eventCategory: 'Auth',
          action: 'LOGIN_BLOCKED_INACTIVE',
          actorUserId: user.id,
          ipAddress: req.ip,
          afterState: { status: user.status },
        }),
      ]);
      throw Errors.forbidden(
        user.status === 'Restricted'
          ? 'This account is currently restricted. Contact the school office.'
          : 'This account is currently suspended or archived. Contact your system administrator.',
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
      // After a lock has run out the count starts again; otherwise one more mistake would lock the account at once.
      const nextFailures = (user.lockedUntil ? 0 : user.failedLoginCount ?? 0) + 1;
      const shouldLock = lockResult.isLocked || nextFailures >= LOCKOUT_MAX_ATTEMPTS;

      // The failure count (or lock) and the login history row are independent; both are saved before the answer.
      await Promise.all([
        this.prisma.userAccount?.update
          ? this.prisma.userAccount.update({
              where: { id: user.id },
              data: {
                failedLoginCount: nextFailures,
                ...(!shouldLock && user.lockedUntil
                  ? { lockedUntil: null, ...(user.status === 'Locked' ? { status: 'Active' } : {}) }
                  : {}),
                ...(shouldLock
                  ? {
                    status: 'Locked',
                    lockedUntil: new Date(Date.now() + LOCKOUT_DURATION_MS),
                  }
                  : {}),
              },
            })
          : null,
        this.recordLoginAttempt({
          userId: user.id,
          identifier,
          outcome: shouldLock ? 'Locked' : 'FailedCredentials',
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'],
        }),
      ]);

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
        // Security alert to the account owner, sent in the background; once per lockout period.
        const lockedUntil = new Date(Date.now() + LOCKOUT_DURATION_MS);
        const ownerEmail = (user.email || user.person?.primaryEmail || '').trim();
        if (this.mailer && ownerEmail && this.mailer.isValidEmail(ownerEmail)) {
          void this.mailer
            .sendSecurityAlertEmail({
              toEmail: ownerEmail,
              title: 'Your account was locked',
              details:
                `Your Mafed Academy account (${user.username}) was locked after ${nextFailures} unsuccessful sign-in attempts. ` +
                `It unlocks automatically at ${lockedUntil.toISOString().slice(11, 16)} UTC (15 minutes). ` +
                'If this was you, wait and sign in again or use "Forgot Password". If it was not you, contact the school at once.',
              dedupeKey: `account-locked:${user.id}`,
              dedupeWindowMs: LOCKOUT_DURATION_MS,
              targetEntityId: user.id,
            })
            .catch(() => undefined);
        }
        throw Errors.forbidden(
          'Account is now locked due to 5 consecutive failed attempts (BR-032, TC-083).',
          'ACCOUNT_LOCKED',
        );
      }
      throw Errors.unauthorized('Invalid username or password.');
    }

    this.rateLimiter.resetFailedLogins(normalizedIdentifier);

    // Enforce expiration when logging in with unactivated temporary credentials that carry an Activation token window
    if (user.mustChangePassword === true && !user.activatedAt) {
      const latestActivation = rawBundle
        ? rawBundle.latestActivation
        : typeof (this.prisma as any).activationToken?.findFirst === 'function'
          ? await this.prisma.activationToken.findFirst({
              where: { userId: user.id, purpose: 'Activation' },
              orderBy: { createdAt: 'desc' },
            })
          : null;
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
    const needsHashUpgrade =
      typeof (this.passwordService as any).needsRehash === 'function' &&
      this.passwordService.needsRehash(user.passwordHash);
    const upgradedPasswordHash = needsHashUpgrade
      ? await this.passwordService.hash(password).catch(() => null)
      : null;

    let activeAppointments: any[];
    let appointmentCount: number;
    let flatPermissionRows: any[] | null;

    if (rawBundle) {
      activeAppointments = rawBundle.activeAppointments;
      appointmentCount = rawBundle.appointmentCount;
      flatPermissionRows = rawBundle.flatPermissionRows;
    } else {
      const [, loadedApts, countedApts, loadedPerms] = await Promise.all([
        this.prisma.userAccount?.update
          ? this.prisma.userAccount.update({
              where: { id: user.id },
              data: {
                failedLoginCount: 0,
                lockedUntil: null,
                lastLoginAt: loginTimestamp,
                ...(upgradedPasswordHash ? { passwordHash: upgradedPasswordHash } : {}),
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
      activeAppointments = loadedApts;
      appointmentCount = countedApts;
      flatPermissionRows = loadedPerms;
    }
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

    const userPhone = user.phone || user.person?.primaryPhone || '';
    const userDepartment = user.department || '';

    if (user.mfaEnabled) {
      if (rawBundle && this.prisma.userAccount?.update) {
        await this.prisma.userAccount.update({
          where: { id: user.id },
          data: {
            failedLoginCount: 0,
            lockedUntil: null,
            lastLoginAt: loginTimestamp,
            ...(upgradedPasswordHash ? { passwordHash: upgradedPasswordHash } : {}),
            ...(user.status === 'Locked' ? { status: 'Active' } : {}),
          },
        });
      }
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
        phone: userPhone,
        department: userDepartment,
        roleTitle,
        mfaEnabled: true,
        lastLoginAt: loginTimestamp,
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

    const userRoleIds = effectiveUserRoles
      .map((ur: any) => ur.id)
      .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);
    const effectiveStatus = user.status === 'Locked' ? 'Active' : user.status;
    let sessionIdToken: string;

    if (
      rawBundle &&
      typeof (this.prisma as any).$queryRaw === 'function' &&
      typeof (this.sessionService as any).seedPrecreatedSession === 'function'
    ) {
      // Single atomic PostgreSQL CTE performs account login update + session insert +
      // login history insert + audit log insert in 1 round-trip.
      const rawToken = `sess_${randomBytes(24).toString('hex')}`;
      const tokenHash = createHash('sha256').update(rawToken).digest('hex');
      const sessionRecordId = randomUUID();
      const loginHistoryId = randomUUID();
      const auditId = randomUUID();
      const expiresAt = new Date(loginTimestamp.getTime() + 8 * 60 * 60 * 1000);
      const safeIp = normalizeIp(req.ip);
      const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null;
      const identifierHash = hashIdentifier(identifier);
      const afterJson = JSON.stringify({
        username: user.username,
        actorCode,
        ...(ua ? { userAgent: ua } : {}),
      });

      await this.withDbRetry(() =>
        this.prisma.$queryRaw`
          WITH upd_user AS (
            UPDATE "user_account"
               SET "failed_login_count" = 0,
                   "locked_until" = NULL,
                   "last_login_at" = ${loginTimestamp},
                   "status" = CASE WHEN "status" = 'Locked' THEN 'Active' ELSE "status" END,
                   "password_hash" = COALESCE(${upgradedPasswordHash}, "password_hash"),
                   "updated_at" = ${loginTimestamp}
             WHERE "id" = ${user.id}::uuid
             RETURNING "id"
          ),
          ins_sess AS (
            INSERT INTO "session" (
              "id", "user_id", "token_hash", "ip_address", "user_agent",
              "expires_at", "last_activity_at", "created_at"
            )
            SELECT
              ${sessionRecordId}::uuid, ${user.id}::uuid, ${tokenHash},
              ${safeIp}, ${ua}, ${expiresAt}, ${loginTimestamp}, ${loginTimestamp}
            FROM upd_user
            RETURNING "id"
          ),
          ins_hist AS (
            INSERT INTO "login_history" (
              "id", "user_id", "identifier_hash", "outcome", "ip_address", "user_agent", "created_at"
            )
            VALUES (
              ${loginHistoryId}::uuid, ${user.id}::uuid, ${identifierHash},
              'Success', ${safeIp}, ${ua}, ${loginTimestamp}
            )
          )
          INSERT INTO "audit_log" (
            "id", "actor_user_id", "actor_role", "event_category", "action",
            "target_entity", "target_id", "after_redacted", "ip_address", "created_at"
          )
          VALUES (
            ${auditId}::uuid, ${user.id}::uuid, ${actorCode}, 'Auth', 'LOGIN',
            'UserAccount', ${user.id}::text, ${afterJson}::jsonb, ${safeIp}, ${loginTimestamp}
          )
        `,
      );

      this.sessionService.seedPrecreatedSession({
        sessionToken: rawToken,
        tokenHash,
        sessionRecordId,
        createdAt: loginTimestamp,
        lastActivityAt: loginTimestamp,
        expiresAt,
        userId: user.id,
        personId: user.personId,
        actorCode,
        roles,
        permissions,
        appointments: activeAppointments,
        accountStatus: effectiveStatus,
        userRoleIds,
        mfaVerified: true,
        mustChangePassword,
        username: user.username,
        name: fullName,
        email: userEmail,
        phone: userPhone,
        department: userDepartment,
        roleTitle,
        mfaEnabled: false,
        lastLoginAt: loginTimestamp,
        ipAddress: safeIp ?? undefined,
        userAgent: ua ?? undefined,
      });
      sessionIdToken = rawToken;
    } else {
      const session = await this.sessionService.createSession({
        userId: user.id,
        personId: user.personId,
        actorCode,
        roles,
        permissions,
        appointments: activeAppointments,
        accountStatus: effectiveStatus,
        userRoleIds,
        seedResolvedCache: true,
        mfaVerified: true,
        mustChangePassword,
        username: user.username,
        name: fullName,
        email: userEmail,
        phone: userPhone,
        department: userDepartment,
        roleTitle,
        mfaEnabled: false,
        lastLoginAt: loginTimestamp,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      sessionIdToken = session.id;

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
    }

    res.cookie(SESSION_COOKIE_NAME, sessionIdToken, this.sessionService.getCookieOptions());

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

    await Promise.all([
      // Permanently invalidate any outstanding activation / temporary-credential tokens once user rotates password
      typeof (this.prisma as any).activationToken?.updateMany === 'function'
        ? this.prisma.activationToken.updateMany({
            where: { userId: user.id, consumedAt: null },
            data: { consumedAt: new Date() },
          })
        : null,
      this.sessionService.revokeAllUserSessions(
        user.id,
        'PasswordRotated',
        session.id,
      ),
      this.audit.log({
        entityType: 'UserAccount',
        entityId: user.id,
        eventCategory: 'Auth',
        action: 'PASSWORD_CHANGED',
        actorUserId: user.id,
        actorCode: session.actorCode,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      }),
    ]);

    if (this.mailer && typeof this.mailer.sendPasswordChangedNotice === 'function') {
      const notifyEmail = (user.email || session.email || '').trim();
      if (notifyEmail) {
        void this.mailer
          .sendPasswordChangedNotice({
            toEmail: notifyEmail,
            fullName: session.name || user.username,
            username: user.username,
            source: 'password_change',
          })
          .catch(() => undefined);
      }
    }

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
  @SkipSessionHydration()
  @HttpCode(HttpStatus.OK)
  async logout(
    @CurrentSession() session: SmisSession,
    @Res({ passthrough: true }) res: Response,
    @Req() req?: Request,
  ): Promise<{ success: boolean }> {
    const cookieToken =
      req?.signedCookies?.[SESSION_COOKIE_NAME] ||
      req?.cookies?.[SESSION_COOKIE_NAME] ||
      (req?.headers?.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.substring(7).trim()
        : undefined);
    const rawToken = cookieToken || session?.id;

    if (
      rawToken &&
      req &&
      typeof (this.sessionService as any).revokeByRawTokenFast === 'function'
    ) {
      await this.sessionService.revokeByRawTokenFast(rawToken, 'ExplicitLogout', req.ip);
    } else if (session?.id) {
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
  @SkipSessionHydration()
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
    if (session.actorCode !== 'ACT-11') return this.readMe(session);
    // A former student gets their own portal instead of the class pages.
    const [me, student] = await Promise.all([
      this.readMe(session),
      Promise.resolve(this.prisma.student?.findUnique?.({ where: { personId: session.personId }, select: { currentLifecycleStatus: true } })).catch(() => null),
    ]);
    return student && me?.user ? { ...me, user: { ...me.user, studentStatus: student.currentLifecycleStatus } } : me;
  }

  private async readMe(session: SmisSession): Promise<any> {
    const userId = session.userId;
    const hasResolvedSessionAccess =
      Array.isArray((session as any).roles) &&
      Array.isArray((session as any).permissions) &&
      Array.isArray((session as any).appointments);

    if (hasResolvedSessionAccess) {
      // Fast path: SessionService already loaded live profile fields from PostgreSQL during guard auth
      if (session.phone !== undefined && session.accountStatus !== undefined) {
        const actorCode = session.actorCode;
        return {
          authenticated: true,
          user: {
            id: session.userId,
            personId: session.personId,
            username: session.username || '',
            name: session.name || session.username || 'User',
            email: session.email || '',
            phone: session.phone || '',
            department: session.department || '',
            status: session.accountStatus,
            actorCode,
            roleTitle: session.roleTitle || 'Institutional Staff',
            roles: session.roles,
            permissions: session.permissions,
            appointments: session.appointments,
            dashboardUrl: ACTOR_DASHBOARDS[actorCode] || '/dashboard',
            mustChangePassword: Boolean(session.mustChangePassword),
            mfaEnabled: Boolean(session.mfaEnabled),
            lastLoginAt: session.lastLoginAt ?? null,
          },
        };
      }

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
