import { Controller, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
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
   * One-time user account activation (UC-01, UC-02, SR-09, WF-10)
   */
  @PublicRoute()
  @Post('activate')
  @HttpCode(HttpStatus.OK)
  async activate(@Body() body: ActivateAccountDto): Promise<{ success: boolean; message: string }> {
    const parsed = ActivateAccountSchema.safeParse(body);
    if (!parsed.success) {
      throw Errors.validation('Invalid activation submission details.');
    }
    const { token, password } = parsed.data;

    // Validate password complexity (TC-081)
    this.passwordService.validatePasswordPolicy(password);

    const tokenHash = this.accountService.hashToken(token);

    // Look up token record
    const tokenRecord = await this.prisma.activationToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    this.accountService.validateTokenRecord(tokenRecord);

    const user = this.resolveActivationUser(tokenRecord);
    this.accountService.assertCanTransition(user.status as AccountStatus, AccountStatus.ACTIVE);

    // Hash password via Argon2id (SC-12)
    const passwordHash = await this.passwordService.hash(password);

    // Atomically activate user and mark token used
    await this.prisma.$transaction([
      this.prisma.userAccount.update({
        where: { id: user.id },
        data: {
          status: 'Active',
          passwordHash,
          activatedAt: new Date(),
        },
      }),
      this.prisma.activationToken.update({
        where: { id: tokenRecord!.id },
        data: { consumedAt: new Date() },
      }),
    ]);

    // Audit Log (SC-21)
    await this.audit.log({
      entityType: 'UserAccount',
      entityId: user.id,
      action: 'UPDATE',
      actorCode: user.actorCode as ActorCode,
      performedByPersonId: user.personId,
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
      include: { user: true },
    });

    this.accountService.validateTokenRecord(tokenRecord);

    const user = this.resolveActivationUser(tokenRecord);
    const passwordHash = await this.passwordService.hash(newPassword);

    await this.prisma.$transaction([
      this.prisma.userAccount.update({
        where: { id: user.id },
        data: { passwordHash, updatedAt: new Date() },
      }),
      this.prisma.activationToken.update({
        where: { id: tokenRecord!.id },
        data: { consumedAt: new Date() },
      }),
    ]);

    // Revoke all existing sessions for this user on password reset (SR-01)
    await this.sessionService.revokeAllUserSessions(user.id);

    await this.audit.log({
      entityType: 'UserAccount',
      entityId: user.id,
      action: 'UPDATE',
      actorCode: user.actorCode as ActorCode,
      performedByPersonId: user.personId,
    });

    return { success: true, message: 'Password has been reset. All previous sessions have been revoked.' };
  }

  /**
   * Older activation-token payloads expose the related account as `userAccount`
   * while the Prisma relation is named `user`. Accept both shapes so existing
   * callers and persisted records keep working.
   */
  private resolveActivationUser(tokenRecord: unknown): {
    id: string;
    status: string;
    personId: string;
    actorCode?: string;
  } {
    const record = tokenRecord as {
      userAccount?: { id: string; status: string; personId: string; actorCode?: string } | null;
      user?: { id: string; status: string; personId: string; actorCode?: string } | null;
    } | null;

    const user = record?.userAccount ?? record?.user;
    if (!user) {
      throw Errors.notFound('Activation token has no linked user account.');
    }

    return user;
  }
}
