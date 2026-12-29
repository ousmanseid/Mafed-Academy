import { Controller, Get, Post, Body, Query, Req, HttpCode, HttpStatus, Optional, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { AccountService, AccountStatus } from './account.service.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RateLimiterService } from '../common/guards/rate-limiter.service.js';
import { RateLimiterGuard, AuthRateLimit } from '../common/guards/rate-limiter.guard.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { PublicRoute } from './decorators/auth.decorators.js';
import {
  ActivateAccountSchema,
  ResetPasswordSchema,
  type ActivateAccountDto,
  type ResetPasswordDto,
  ActorCode,
  Errors,
  getActorDisplayName,
} from '@mafed/shared';

@Controller('accounts')
export class AccountController {
  constructor(
    private readonly accountService: AccountService,
    private readonly passwordService: PasswordService,
    private readonly sessionService: SessionService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly rateLimiter?: RateLimiterService,
    @Optional() private readonly mailer?: IamMailerService,
  ) { }

  /**
   * Inspect an activation/recovery token before setting password (does NOT consume token)
   */
  @PublicRoute()
  @Get('activate')
  async inspectToken(@Query('token') token?: string, @Req() req?: Request) {
    const clientIp = req?.ip || 'unknown';
    const rateCheck = this.rateLimiter?.checkLimit(`activate-inspect:${clientIp}`, 20, 60);
    if (rateCheck && !rateCheck.isAllowed) {
      throw Errors.rateLimitExceeded(rateCheck.resetSeconds);
    }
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
      // A known link that expired or was replaced can be renewed by its owner while the account still waits
      // for activation; an unknown token cannot (nothing is revealed about it).
      const account = tokenRecord?.user;
      const used = Boolean(tokenRecord?.consumedAt || (tokenRecord as any)?.usedAt);
      const code = !tokenRecord
        ? 'TOKEN_INVALID'
        : account?.status === 'Active' && !(account as any)?.mustChangePassword
          ? 'ACCOUNT_ALREADY_ACTIVE'
          : used
            ? 'TOKEN_USED'
            : 'TOKEN_EXPIRED';
      return {
        valid: false,
        code,
        canRequestNew:
          Boolean(tokenRecord) &&
          tokenRecord!.purpose === 'Activation' &&
          (account?.status === 'PendingActivation' ||
            account?.status === 'Invited' ||
            (account?.status === 'Active' &&
              Boolean((account as any)?.mustChangePassword) &&
              !(account as any)?.activatedAt)),
        reason:
          code === 'ACCOUNT_ALREADY_ACTIVE'
            ? 'This account is already activated. Sign in with your username and password.'
            : code === 'TOKEN_USED'
              ? 'This activation link has been replaced by a newer one or was already used.'
              : code === 'TOKEN_EXPIRED'
                ? 'This activation link has expired.'
                : error?.message || 'Activation token is expired or already consumed.',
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
  @UseGuards(RateLimiterGuard)
  @AuthRateLimit()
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
    const isPendingPasswordActivation =
      user.status === AccountStatus.ACTIVE &&
      Boolean((tokenRecord?.user as any)?.mustChangePassword);
    if (!isPendingPasswordActivation) {
      // A link sent before the account was suspended or restricted must not switch it on again.
      if (user.status === AccountStatus.SUSPENDED || user.status === AccountStatus.RESTRICTED) {
        throw Errors.illegalState(
          'This account has been stopped by the school. Contact the school office.',
          'ACCOUNT_NOT_WAITING_FOR_ACTIVATION',
        );
      }
      this.accountService.assertCanTransition(user.status as AccountStatus, AccountStatus.ACTIVE);
    }

    const passwordHash = await this.passwordService.hash(password);
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      // Consume the one-time token first and conditionally, so two concurrent submissions of
      // the same link cannot both set a password.
      const consumed = await tx.activationToken.updateMany({
        where: { id: tokenRecord!.id, consumedAt: null },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) {
        throw Errors.illegalState(
          'This token has already been consumed. Please request a new activation link.',
          'TOKEN_ALREADY_USED',
        );
      }
      await tx.userAccount.update({
        where: { id: user.id },
        data: {
          status: 'Active',
          passwordHash,
          activatedAt: now,
          mustChangePassword: false,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
    });

    const activatedUser = tokenRecord?.user as any;
    const [confirmPerson] = await Promise.all([
      activatedUser?.personId
        ? this.prisma.person.findUnique({ where: { id: activatedUser.personId }, select: { firstName: true, lastName: true, primaryEmail: true } })
        : null,
      typeof (this.prisma as any).activationToken?.updateMany === 'function'
        ? this.prisma.activationToken.updateMany({
          where: { userId: user.id, consumedAt: null },
          data: { consumedAt: now },
        })
        : null,
      typeof (this.sessionService as any)?.revokeAllUserSessions === 'function'
        ? this.sessionService.revokeAllUserSessions(user.id, 'AccountActivated')
        : null,
      this.audit.log({
        entityType: 'UserAccount',
        entityId: user.id,
        eventCategory: 'Auth',
        action: 'ACCOUNT_ACTIVATED',
        actorCode: user.actorCode as ActorCode,
        actorUserId: user.id,
        afterState: { status: 'Active' },
      }),
    ]);
    const confirmName = [confirmPerson?.firstName, confirmPerson?.lastName].filter(Boolean).join(' ');
    const confirmEmail = (activatedUser?.email || confirmPerson?.primaryEmail || '').trim();
    const confirmRole = user.actorCode ? getActorDisplayName(user.actorCode as ActorCode) : 'Mafed Academy User';
    if (this.mailer && confirmEmail && confirmEmail.includes('@')) {
      void this.mailer
        .sendAccountActivatedConfirmation({
          toEmail: confirmEmail,
          fullName: confirmName || activatedUser.username,
          username: activatedUser.username,
          roleTitle: confirmRole,
        })
        .catch(() => undefined);
    }

    return { success: true, message: 'Account successfully activated. You may now log in.' };
  }

  /**
   * The owner of an expired (or replaced) activation link asks for a new one. Works only from a link this
   * system issued, only while the account still waits for activation, at most once every 2 minutes; the new
   * link goes to the email address on the account (never to an address given in the request).
   */
  @PublicRoute()
  @UseGuards(RateLimiterGuard)
  @AuthRateLimit()
  @Post('activate/request-new')
  @HttpCode(HttpStatus.OK)
  async requestNewActivationLink(@Body() body: { token?: string }, @Req() req?: Request) {
    const clientIp = req?.ip || 'unknown';
    const rateCheck = this.rateLimiter?.checkLimit(`activate-renew:${clientIp}`, 5, 600);
    if (rateCheck && !rateCheck.isAllowed) throw Errors.rateLimitExceeded(rateCheck.resetSeconds);
    const raw = String(body?.token ?? '').trim();
    if (raw.length < 16) throw Errors.validation('This link is not valid.');
    const record = await this.prisma.activationToken.findUnique({
      where: { tokenHash: this.accountService.hashToken(raw) },
      include: {
        user: {
          include: {
            person: { select: { firstName: true, lastName: true, primaryEmail: true } },
            userRoles: { where: { revokedAt: null }, include: { role: { select: { name: true } } } },
          },
        },
      },
    });
    const user = record?.user;
    const canRenew =
      user?.status === 'PendingActivation' ||
      user?.status === 'Invited' ||
      (user?.status === 'Active' && Boolean((user as any)?.mustChangePassword) && !(user as any)?.activatedAt);
    if (!record || record.purpose !== 'Activation' || !user || !canRenew) {
      throw Errors.validation('A new link cannot be sent for this account. Contact the school office.', undefined, 'RENEW_NOT_ALLOWED');
    }
    const toEmail = (user.email || user.person?.primaryEmail || '').trim();
    if (!toEmail.includes('@')) throw Errors.validation('No email address is on file for this account. Contact the school office.');
    const recent = await this.prisma.activationToken.findFirst({
      where: { userId: user.id, purpose: 'Activation', consumedAt: null, createdAt: { gt: new Date(Date.now() - 2 * 60 * 1000) } },
      select: { id: true },
    });
    if (recent) throw Errors.conflict('A new link was sent less than 2 minutes ago. Check your inbox (and spam folder).', 'INVITATION_RECENTLY_SENT');

    const { rawToken, tokenHash, expiresAt } = this.accountService.generateSecureToken(72);
    const created = await this.prisma.activationToken.create({
      data: { userId: user.id, tokenHash, purpose: 'Activation', channel: 'Email', expiresAt },
      select: { id: true },
    });
    const mail = this.mailer
      ? await this.mailer.sendActivationInvite({
        toEmail,
        fullName: [user.person?.firstName, user.person?.lastName].filter(Boolean).join(' ') || user.username,
        username: user.username,
        roleTitle: user.userRoles?.[0]?.role?.name || 'Mafed Academy user',
        activationToken: rawToken,
        expiresAt,
        purpose: 'Activation',
        selfRequested: true,
      })
      : { sent: false, status: 'SMTP_NOT_CONFIGURED' as const };
    // Only invalidate prior live activation tokens AFTER the replacement email was accepted by SMTP.
    // If SMTP fails, consume only the newly minted failed token so the user isn't locked out.
    if (mail.sent) {
      await this.prisma.activationToken.updateMany({
        where: { userId: user.id, purpose: 'Activation', consumedAt: null, id: { not: created.id } },
        data: { consumedAt: new Date() },
      });
    } else {
      await this.prisma.activationToken.update({ where: { id: created.id }, data: { consumedAt: new Date() } });
    }
    await this.audit.log({
      entityType: 'UserAccount',
      entityId: user.id,
      eventCategory: 'Auth',
      action: 'ACTIVATION_LINK_RENEWED',
      actorUserId: user.id,
      afterState: { emailSent: mail.sent, emailStatus: mail.status },
    } as any);
    if (!mail.sent) {
      throw Errors.conflict('The email could not be sent right now. Try again later or contact the school office.', 'EMAIL_NOT_SENT');
    }
    const masked = toEmail.replace(/^(.)(.*)(.@.*)$/, (_m, a, mid, b) => `${a}${'*'.repeat(Math.max(1, mid.length))}${b}`);
    return { sent: true, toEmailMasked: masked, expiresAt: expiresAt.toISOString() };
  }

  /**
   * Public self-service password recovery initiation (UC-02, BR-032)
   * Dispatches a one-time recovery link to the verified institutional email via IAM mailer.
   */
  @PublicRoute()
  @UseGuards(RateLimiterGuard)
  @AuthRateLimit()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(
    @Body() body: { identifier?: string; email?: string },
    @Req() req?: Request,
  ): Promise<{ success: boolean; message: string }> {
    const rawIdentifier = (body?.identifier || body?.email || '').trim().toLowerCase();
    if (!rawIdentifier || rawIdentifier.length < 3) {
      throw Errors.validation('Please enter your username or institutional email address.');
    }

    const clientIp = req?.ip || 'unknown';
    const rateCheck = this.rateLimiter?.checkLimit(`recovery:${clientIp}:${rawIdentifier}`, 5, 300);
    if (rateCheck && !rateCheck.isAllowed) {
      throw Errors.forbidden(
        'Too many password recovery requests. Please wait a few minutes and try again.',
        'RATE_LIMIT_EXCEEDED',
      );
    }

    const uniformResponse = {
      success: true,
      message:
        'If an active institutional account matches that identifier with a registered email address, password recovery instructions have been sent.',
    };

    const user = await this.prisma.userAccount.findFirst({
      where: {
        OR: [
          { username: { equals: rawIdentifier, mode: 'insensitive' } },
          { email: { equals: rawIdentifier, mode: 'insensitive' } },
          { person: { primaryEmail: { equals: rawIdentifier, mode: 'insensitive' } } },
        ],
      },
      include: {
        person: { select: { firstName: true, lastName: true, primaryEmail: true } },
        userRoles: {
          where: { revokedAt: null },
          orderBy: { assignedAt: 'asc' },
          include: { role: { select: { code: true, name: true } } },
        },
      },
    });

    if (!user || ['Suspended', 'Archived', 'Deactivated'].includes(user.status)) {
      return uniformResponse;
    }

    const toEmail = (user.email || user.person?.primaryEmail || '').trim();
    if (!toEmail) {
      return uniformResponse;
    }

    const { rawToken, tokenHash, expiresAt } = this.accountService.generateSecureToken(24);
    const purpose: 'Activation' | 'Recovery' =
      user.status === 'PendingActivation' || user.status === 'Invited' ? 'Activation' : 'Recovery';

    await this.prisma.$transaction(async (tx) => {
      // Only retire prior tokens of the same purpose so a forgot-password request never kills a pending activation link.
      await tx.activationToken.updateMany({
        where: { userId: user.id, purpose, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      await tx.activationToken.create({
        data: {
          userId: user.id,
          purpose,
          tokenHash,
          channel: 'Email',
          expiresAt,
        },
      });
      await this.audit.log({
        entityType: 'UserAccount',
        entityId: user.id,
        eventCategory: 'Auth',
        action: 'PASSWORD_RECOVERY_REQUESTED',
        actorUserId: user.id,
        actorCode: (user.userRoles?.[0]?.role?.code as ActorCode) || undefined,
        ipAddress: req?.ip,
        userAgent: req?.headers?.['user-agent'],
        afterState: { username: user.username, channel: 'Email', purpose },
      });
    });

    if (this.mailer) {
      const fullName =
        `${user.person?.firstName ?? ''} ${user.person?.lastName ?? ''}`.trim() || user.username;
      const roleTitle = user.userRoles?.[0]?.role?.name || 'Institutional Staff';
      // The answer never says whether an email went out, so it does not wait for the mail server either; the
      // mailer records every delivery and failure.
      void this.mailer
        .sendActivationInvite({
          toEmail,
          fullName,
          username: user.username,
          roleTitle,
          activationToken: rawToken,
          expiresAt,
          purpose,
          selfRequested: true,
        })
        .catch(() => undefined);
    }

    return uniformResponse;
  }

  /**
   * Password reset completion endpoint (UC-02)
   */
  @PublicRoute()
  @UseGuards(RateLimiterGuard)
  @AuthRateLimit()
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

    const sendsNotice = this.mailer && typeof this.mailer.sendPasswordChangedNotice === 'function';
    const [resetUser] = await Promise.all([
      sendsNotice
        ? this.prisma.userAccount
          .findUnique({
            where: { id: user.id },
            select: { email: true, username: true, person: { select: { firstName: true, lastName: true, primaryEmail: true } } },
          })
          .catch(() => null)
        : null,
      typeof (this.prisma as any).activationToken?.updateMany === 'function'
        ? this.prisma.activationToken.updateMany({
          where: { userId: user.id, consumedAt: null },
          data: { consumedAt: now },
        })
        : null,
      this.sessionService.revokeAllUserSessions(user.id, 'PasswordReset'),
      this.audit.log({
        entityType: 'UserAccount',
        entityId: user.id,
        eventCategory: 'Auth',
        action: 'PASSWORD_RESET_COMPLETED',
        actorCode: user.actorCode as ActorCode,
        actorUserId: user.id,
      }),
    ]);

    if (this.mailer && sendsNotice) {
      const notifyEmail = (resetUser?.email || resetUser?.person?.primaryEmail || '').trim();
      if (notifyEmail) {
        const fullName = `${resetUser?.person?.firstName ?? ''} ${resetUser?.person?.lastName ?? ''}`.trim() || resetUser?.username || 'User';
        void this.mailer
          .sendPasswordChangedNotice({ toEmail: notifyEmail, fullName, username: resetUser?.username || '', source: 'password_reset' })
          .catch(() => undefined);
      }
    }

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
