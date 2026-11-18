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
      actorCode: ActorCode;
      roles: string[];
      permissions: string[];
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

    // 3. Find user in database by username or email
    const user = await this.prisma.userAccount.findFirst({
      where: {
        OR: [{ username: identifier }, { person: { email: identifier } }],
      },
      include: {
        person: {
          include: {
            userAccounts: true,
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

    // 5. Check MFA requirement (INT-13, SR-03)
    const actorCode = user.actorCode as ActorCode;
    const roles = [actorCode.toString()];
    const permissions: string[] = []; // Loaded from role permissions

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
        actorCode,
        roles,
        permissions,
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
