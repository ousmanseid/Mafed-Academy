import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Errors, normalizeEthiopianPhone } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { readSmsStatus } from '../communications/sms-state.js';
import { mayUseAccountSms } from '../communications/account-ready-sms.js';
import { AccountService } from './account.service.js';

const CODE_MINUTES = 10;
/** Time to choose a password after the code was accepted. */
const TOKEN_HOURS = 0.25;
const MAX_WRONG = 5;
const MAX_CODES_PER_DAY = 5;
const GAP_MS = 2 * 60_000;
/** Kept apart from 'Activation' and 'Recovery', so a code never counts as an emailed link or replaces one. */
const CODE_PURPOSE = 'SmsCode';
const WRONG_CODE = 'SMS_CODE_WRONG';

const BLOCKED = ['Suspended', 'Archived', 'Deactivated'];
const accountInclude = {
  person: { select: { primaryPhone: true } },
  userRoles: { where: { revokedAt: null }, include: { role: { select: { code: true } } } },
} as const;

/**
 * A code by SMS for a forgotten password or a new account. The right code is exchanged for the same one-time token
 * that the email links carry, so the password itself is set by the existing activate and reset-password endpoints.
 */
@Injectable()
export class AccountSmsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly accounts: AccountService,
    private readonly config: ConfigService,
  ) {}

  /** Says nothing about the account: the caller always gives the same answer. */
  async requestCode(identifier: string, meta: { ipAddress?: string; userAgent?: string } = {}): Promise<void> {
    const status = await readSmsStatus(this.prisma);
    if (status.state !== 'ON' || !status.workerOnline) {
      throw Errors.conflict('SMS codes are not available right now. Please use the email link.', 'SMS_NOT_AVAILABLE');
    }
    const user = await this.findAccount(identifier);
    const phone = normalizeEthiopianPhone(user?.person?.primaryPhone);
    if (!user || !phone) return;

    const id = randomUUID();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + CODE_MINUTES * 60_000);
    await this.prisma.$transaction(async (tx) => {
      // One request at a time per account, so parallel requests cannot pass the limits together.
      await tx.$queryRaw`SELECT "id" FROM "user_account" WHERE "id" = ${user.id}::uuid FOR UPDATE`;
      const earlier = await tx.activationToken.findMany({
        where: { userId: user.id, purpose: CODE_PURPOSE, createdAt: { gt: new Date(now.getTime() - 86_400_000) } },
        select: { createdAt: true },
        take: MAX_CODES_PER_DAY,
        orderBy: { createdAt: 'desc' },
      });
      if (earlier.length >= MAX_CODES_PER_DAY) return;
      if (earlier[0] && now.getTime() - earlier[0].createdAt.getTime() < GAP_MS) return;

      await tx.activationToken.updateMany({
        where: { userId: user.id, purpose: CODE_PURPOSE, consumedAt: null },
        data: { consumedAt: now },
      });
      await tx.activationToken.create({
        data: { id, userId: user.id, purpose: CODE_PURPOSE, channel: 'SMS', tokenHash: this.hash(id, code), expiresAt },
      });
      await tx.smsMessage.create({
        data: {
          dedupeKey: `account-code:${id}`,
          category: 'Account',
          template: 'ACCOUNT_CODE',
          recipientUserId: user.id,
          phone,
          body: `Mafed Academy: Your code is ${code}. It works for ${CODE_MINUTES} minutes. Do not share it with anyone. If you did not ask for it, ignore this SMS.`,
          nextAttemptAt: new Date(0), // before any waiting announcements
          expiresAt,
        },
      });
      await this.audit.log(
        {
          entityType: 'UserAccount',
          entityId: user.id,
          eventCategory: 'Auth',
          action: 'PASSWORD_RECOVERY_REQUESTED',
          actorUserId: user.id,
          ...meta,
          afterState: { username: user.username, channel: 'SMS' },
        },
        tx,
      );
    });
  }

  /** The right code gives a token for the password page. Every other case gives the same answer. */
  async verifyCode(identifier: string, code: string, meta: { ipAddress?: string; userAgent?: string } = {}): Promise<{ token: string; purpose: 'Activation' | 'Recovery' }> {
    const user = await this.findAccount(identifier);
    const result = user && /^\d{6}$/.test(code) ? await this.useCode(user, code, meta) : null;
    if (!result) throw Errors.validation('This code is wrong or has expired.', undefined, 'SMS_CODE_INVALID');
    return result;
  }

  private async useCode(user: { id: string; status: string }, code: string, meta: { ipAddress?: string; userAgent?: string }) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "user_account" WHERE "id" = ${user.id}::uuid FOR UPDATE`;
      const now = new Date();
      const record = await tx.activationToken.findFirst({
        where: { userId: user.id, purpose: CODE_PURPOSE, consumedAt: null, expiresAt: { gt: now } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, tokenHash: true },
      });
      if (!record) return null;

      if (!timingSafeEqual(Buffer.from(this.hash(record.id, code)), Buffer.from(record.tokenHash))) {
        // Counted in the database: a restart of the API does not give new guesses.
        const wrong = await tx.auditLog.count({ where: { targetEntity: 'ActivationToken', targetId: record.id, action: WRONG_CODE } });
        await this.audit.log(
          { entityType: 'ActivationToken', entityId: record.id, eventCategory: 'Auth', action: WRONG_CODE, actorUserId: user.id, ...meta },
          tx,
        );
        if (wrong + 1 >= MAX_WRONG) await tx.activationToken.update({ where: { id: record.id }, data: { consumedAt: now } });
        return null;
      }

      const purpose: 'Activation' | 'Recovery' = user.status === 'PendingActivation' || user.status === 'Invited' ? 'Activation' : 'Recovery';
      const { rawToken, tokenHash, expiresAt } = this.accounts.generateSecureToken(TOKEN_HOURS);
      await tx.activationToken.update({ where: { id: record.id }, data: { consumedAt: now } });
      await tx.activationToken.create({ data: { userId: user.id, purpose, channel: 'SMS', tokenHash, expiresAt } });
      await this.audit.log(
        { entityType: 'ActivationToken', entityId: record.id, eventCategory: 'Auth', action: 'SMS_CODE_ACCEPTED', actorUserId: user.id, ...meta, afterState: { purpose } },
        tx,
      );
      return { token: rawToken, purpose };
    });
  }

  private async findAccount(raw: string) {
    const equals = raw.trim();
    const match = { equals, mode: 'insensitive' as const };
    const own = await this.prisma.userAccount.findMany({ where: { OR: [{ username: match }, { email: match }] }, include: accountInclude, take: 2 });
    // A family can share one contact email. Then only the username says which account is meant.
    const found = own.length > 0 ? own : await this.prisma.userAccount.findMany({ where: { person: { primaryEmail: match } }, include: accountInclude, take: 2 });
    const user = found.length === 1 ? found[0]! : null;
    return user && !BLOCKED.includes(user.status) && mayUseAccountSms(user.userRoles.map((r) => r.role.code)) ? user : null;
  }

  /** Six digits are easy to guess from a plain hash, so the hash needs the server's secret. */
  private hash(id: string, code: string): string {
    return createHmac('sha256', this.config.getOrThrow<string>('SESSION_SECRET')).update(`account-sms-code:${id}:${code}`).digest('hex');
  }
}
