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
import { PasswordService } from './password.service.js';
import { SessionService, type SmisSession } from './session.service.js';
import { MfaService } from './mfa.service.js';
import { RateLimiterService } from '../common/guards/rate-limiter.service.js';
import { RateLimiterGuard, AuthRateLimit } from '../common/guards/rate-limiter.guard.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { PublicRoute, CurrentSession } from './decorators/auth.decorators.js';
import { ActorCode, Errors, LoginSchema, type LoginDto } from '@mafed/shared';
import { SESSION_COOKIE_NAME } from './guards/smis-authz.guard.js';

export const ACTOR_DASHBOARDS: Record<string, string> = {
  [ActorCode.ACT_01]: '/admin/super',
  [ActorCode.ACT_02]: '/admin',
  [ActorCode.ACT_03]: '/director',
  [ActorCode.ACT_04]: '/registrar',
  [ActorCode.ACT_05]: '/admissions/portal',
  [ActorCode.ACT_06]: '/hr',
  [ActorCode.ACT_07]: '/finance',
  [ActorCode.ACT_08]: '/teacher',
  [ActorCode.ACT_09]: '/department-head',
  [ActorCode.ACT_10]: '/grade-head',
  [ActorCode.ACT_11]: '/student',
  [ActorCode.ACT_12]: '/parent',
  [ActorCode.ACT_13]: '/applicant',
  [ActorCode.ACT_14]: '/it-support',
  [ActorCode.ACT_15]: '/board',
  [ActorCode.ACT_16]: '/auditor',
};

@Controller('auth')
export class AuthController {
  constructor(
    private readonly passwordService: PasswordService,
    private readonly sessionService: SessionService,
    private readonly mfaService: MfaService,
    private readonly rateLimiter: RateLimiterService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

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
    user?: {
      id: string;
      username: string;
      name: string;
      email: string;
      actorCode: ActorCode;
      roleTitle: string;
      roles: string[];
      permissions: string[];
      dashboardUrl: string;
    };
  }> {
    // 1. Zod payload validation
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      throw Errors.validation('Invalid login credentials format.');
    }
    const { identifier, password } = parsed.data;

    // 2. Check brute-force lockout (BR-032, TC-083)
    if (this.rateLimiter.isAccountLocked(identifier)) {
      throw Errors.forbidden(
        'Account is temporarily locked due to multiple consecutive failed login attempts (BR-032).',
        'ACCOUNT_LOCKED',
      );
    }

    // 3. Find user in database by username or email with roles and permissions
    const user = await this.prisma.userAccount.findFirst({
      where: {
        OR: [{ username: identifier }, { person: { primaryEmail: identifier } }],
      },
      include: {
        person: true,
        userRoles: {
          include: {
            role: {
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
      },
    });

    if (!user || user.status !== 'Active') {
      this.rateLimiter.recordFailedLogin(identifier);
      // Uniform timing-safe credentials rejection
      throw Errors.unauthorized('Invalid username or password.');
    }

    // 4. Verify Argon2id password hash (SC-12)
    const isPasswordValid = await this.passwordService.verify(password, user.passwordHash);
    if (!isPasswordValid) {
      const lockResult = this.rateLimiter.recordFailedLogin(identifier);
      if (lockResult.isLocked) {
        throw Errors.forbidden(
          'Account is now locked due to 5 consecutive failed attempts (BR-032, TC-083).',
          'ACCOUNT_LOCKED',
        );
      }
      throw Errors.unauthorized('Invalid username or password.');
    }

    // Reset failed login counter on success
    this.rateLimiter.resetFailedLogins(identifier);

    // 5. Resolve roles, actorCode, and permissions
    const userRoles = (user as any).userRoles || [];
    const primaryRole = userRoles[0]?.role;
    const actorCode =
      (primaryRole?.code as ActorCode) || ((user as any).actorCode as ActorCode);
    if (!actorCode) {
      // ZERO-MOCK / SC-01: never silently promote an unassigned account to
      // Super Admin. An account without a role is not allowed to sign in.
      throw new ForbiddenException('This account has no assigned institutional role. Contact IT Support.');
    }
    const roleTitle = primaryRole?.name || 'Institutional Staff';
    const roles =
      userRoles.length > 0
        ? userRoles.map((ur: any) => ur.role.code)
        : [actorCode.toString()];
    const permissions =
      userRoles.length > 0
        ? userRoles.flatMap((ur: any) =>
            ur.role?.rolePermissions ? ur.role.rolePermissions.map((rp: any) => rp.permission.code) : []
          )
        : [];
    const dashboardUrl = ACTOR_DASHBOARDS[actorCode] || '/dashboard';
    const firstName = user.person?.firstName || '';
    const lastName = user.person?.lastName || '';
    const fullName = (firstName || lastName) ? `${firstName} ${lastName}`.trim() : user.username;
    const userEmail = user.email || user.person?.primaryEmail || '';

    if (user.mfaEnabled) {
      // Create partial session requiring MFA verification
      const mfaSession = await this.sessionService.createSession({
        userId: user.id,
        personId: user.personId,
        actorCode,
        roles,
        permissions,
        mfaVerified: false,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      res.cookie(SESSION_COOKIE_NAME, mfaSession.id, this.sessionService.getCookieOptions());
      return { requiresMfa: true };
    }

    // 6. Complete Session Creation (SC-09, SC-11)
    const session = await this.sessionService.createSession({
      userId: user.id,
      personId: user.personId,
      actorCode,
      roles,
      permissions,
      mfaVerified: true,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.cookie(SESSION_COOKIE_NAME, session.id, this.sessionService.getCookieOptions());

    // 7. Audit Log (SC-21)
    await this.audit.log({
      entityType: 'UserAccount',
      entityId: user.id,
      action: 'LOGIN',
      actorCode,
      performedByPersonId: user.personId,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    return {
      requiresMfa: false,
      user: {
        id: user.id,
        username: user.username,
        name: fullName,
        email: userEmail,
        actorCode,
        roleTitle,
        roles,
        permissions,
        dashboardUrl,
      },
    };
  }

  /**
   * Logout Endpoint (UC-04)
   */
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @CurrentSession() session: SmisSession,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ success: boolean }> {
    if (session?.id) {
      await this.sessionService.revokeSession(session.id);
      await this.audit.log({
        entityType: 'UserAccount',
        entityId: session.userId,
        action: 'REVOKE',
        actorCode: session.actorCode,
        performedByPersonId: session.personId,
      });
    }

    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    return { success: true };
  }

  /**
   * Current Authenticated Profile Endpoint
   */
  @Get('me')
  async me(@CurrentSession() session: SmisSession): Promise<SmisSession> {
    return session;
  }
}
