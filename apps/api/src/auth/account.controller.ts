import { Controller, Get, Post, Body, Query, HttpCode, HttpStatus } from '@nestjs/common';
import { AccountService, AccountStatus } from './account.service.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { PublicRoute } from './decorators/auth.decorators.js';
import {
  ActivateAccountSchema,
  ResetPasswordSchema,
  type ActivateAccountDto,
  type ResetPasswordDto,
  ActorCode,
  Errors,
} from '@mafed/shared';

@Controller('accounts')
export class AccountController {
  constructor(
    private readonly accountService: AccountService,
    private readonly passwordService: PasswordService,
    private readonly sessionService: SessionService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Inspect an activation/recovery token before setting password (does NOT consume token)
   */
  @PublicRoute()
  @Get('activate')
  async inspectToken(@Query('token') token?: string) {
    if (!token || token.trim().length < 16) {
      return { valid: false, reason: 'Invalid activation token format.' };
    }

    const tokenHash = this.accountService.hashToken(token.trim());
    const tokenRecord = await this.prisma.activationToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            person: { select: { firstName: true, lastName: true, primaryEmail: true } },
            userRoles: {
              where: { revokedAt: null },
              include: { role: { select: { code: true, name: true } } },
            },
          },
        },
      },
    });

    try {
      this.accountService.validateTokenRecord(tokenRecord);
    } catch (error: any) {
      return {
        valid: false,
        reason: error?.message || 'Activation token is expired or already consumed.',
      };
    }

    const user = tokenRecord!.user;
    if (user.status === 'Suspended' || user.status === 'Archived' || user.status === 'Deactivated') {
      return {
        valid: false,
        reason: 'This user account is suspended or deactivated. Please contact IT Support.',
      };
    }

    const role = user.userRoles?.[0]?.role;

    return {
      valid: true,
      purpose: tokenRecord!.purpose,
      username: user.username,
      email: user.email || user.person?.primaryEmail || '',
      fullName:
        `${user.person?.firstName ?? ''} ${user.person?.lastName ?? ''}`.trim() || user.username,
      actorCode: role?.code ?? null,
      roleTitle: role?.name ?? null,
      expiresAt: tokenRecord!.expiresAt,
    };
  }

  /**
   * One-time user account activation (UC-01, UC-02, SR-09, WF-10)
   */
  @PublicRoute()
  @Post('activate')
  @HttpCode(HttpStatus.OK)
  async activate(@Body() body: ActivateAccountDto): Promise<{ success: boolean; message: string }> {
    const parsed = ActivateAccountSchema.safeParse(body);
    if (!parsed.success) {
      throw Errors.validation(parsed.error.issues[0]?.message || 'Invalid activation submission details.');
    }
    const { token, password } = parsed.data;

    this.passwordService.validatePasswordPolicy(password);
    const tokenHash = this.accountService.hashToken(token);

    const tokenRecord = await this.prisma.activationToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            userRoles: {
              where: { revokedAt: null },
              include: { role: { select: { code: true } } },
            },
          },
        },
      },
    });

    this.accountService.validateTokenRecord(tokenRecord);

    const user = this.resolveActivationUser(tokenRecord);
    this.accountService.assertCanTransition(user.status as AccountStatus, AccountStatus.ACTIVE);

    const passwordHash = await this.passwordService.hash(password);
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.userAccount.update({
        where: { id: user.id },
        data: {
          status: 'Active',
          passwordHash,
          activatedAt: now,
          mustChangePassword: false,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      }),
      this.prisma.activationToken.update({
        where: { id: tokenRecord!.id },
        data: { consumedAt: now },
      }),
    ]);

    await this.audit.log({
      entityType: 'UserAccount',
      entityId: user.id,
      eventCategory: 'Auth',
      action: 'ACCOUNT_ACTIVATED',
      actorCode: user.actorCode as ActorCode,
      actorUserId: user.id,
      afterState: { status: 'Active' },
    });

    return { success: true, message: 'Account successfully activated. You may now log in.' };
  }

  /**
   * Password reset completion endpoint (UC-02)
   */
  @PublicRoute()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() body: ResetPasswordDto): Promise<{ success: boolean; message: string }> {
    const parsed = ResetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      throw Errors.validation('Invalid password reset submission.');
    }
    const { token, newPassword } = parsed.data;

    this.passwordService.validatePasswordPolicy(newPassword);
    const tokenHash = this.accountService.hashToken(token);

    const tokenRecord = await this.prisma.activationToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            userRoles: {
              where: { revokedAt: null },
              include: { role: { select: { code: true } } },
            },
          },
        },
      },
    });

    this.accountService.validateTokenRecord(tokenRecord);

    const user = this.resolveActivationUser(tokenRecord);
    if (user.status === 'Suspended' || user.status === 'Archived') {
      throw Errors.forbidden(
        'Cannot reset password for a suspended or archived account.',
        'ACCOUNT_INACTIVE',
      );
    }

    const passwordHash = await this.passwordService.hash(newPassword);
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.userAccount.update({
        where: { id: user.id },
        data: {
          passwordHash,
          mustChangePassword: false,
          failedLoginCount: 0,
          lockedUntil: null,
          status: user.status === 'Locked' || user.status === 'PendingActivation' || user.status === 'Invited' ? 'Active' : user.status,
          activatedAt: now,
          updatedAt: now,
        },
      }),
      this.prisma.activationToken.update({
        where: { id: tokenRecord!.id },
        data: { consumedAt: now },
      }),
    ]);

    await this.sessionService.revokeAllUserSessions(user.id, 'PasswordReset');

    await this.audit.log({
      entityType: 'UserAccount',
      entityId: user.id,
      eventCategory: 'Auth',
      action: 'PASSWORD_RESET_COMPLETED',
      actorCode: user.actorCode as ActorCode,
      actorUserId: user.id,
    });

    return {
      success: true,
      message: 'Password has been reset. All previous sessions have been revoked.',
    };
  }

  private resolveActivationUser(tokenRecord: unknown): {
    id: string;
    status: string;
    personId: string;
    actorCode?: string;
  } {
    const record = tokenRecord as {
      userAccount?: { id: string; status: string; personId: string; actorCode?: string } | null;
      user?: {
        id: string;
        status: string;
        personId: string;
        actorCode?: string;
        userRoles?: Array<{ role?: { code?: string } }>;
      } | null;
    } | null;

    const user = record?.userAccount ?? record?.user;
    if (!user) {
      throw Errors.notFound('Activation token has no linked user account.');
    }

    return {
      id: user.id,
      status: user.status,
      personId: user.personId,
      actorCode: user.actorCode ?? record?.user?.userRoles?.[0]?.role?.code,
    };
  }
}
