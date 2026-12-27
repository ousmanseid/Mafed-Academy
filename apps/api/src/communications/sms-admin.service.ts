import { Injectable } from '@nestjs/common';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { SMS_SWITCH_KEY, readSmsStatus } from './sms-state.js';

export const SMS_STATUSES = ['Pending', 'Sending', 'Accepted', 'Delivered', 'Failed', 'Unknown', 'Expired'] as const;
const PAGE_SIZE = 25;

/** +2519****344: enough to recognise a number, not enough to call it. */
export const maskPhone = (phone: string) => (phone.length < 9 ? '****' : `${phone.slice(0, 5)}****${phone.slice(-3)}`);

/** The Super Admin's view of SMS: is it working, on or off, and what happened to each message. */
@Injectable()
export class SmsAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  async getStatus() {
    const [status, counts] = await Promise.all([
      readSmsStatus(this.prisma),
      this.prisma.smsMessage.groupBy({
        by: ['status'],
        where: { createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } },
        _count: { _all: true },
      }),
    ]);
    return { ...status, last7Days: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) };
  }

  /** Switching off always works. Switching on is refused until the worker is running with every setting. */
  async setEnabled(enabled: unknown, actorUserId: string) {
    if (typeof enabled !== 'boolean') throw Errors.validation('Say whether SMS should be on or off.');
    const before = await readSmsStatus(this.prisma);
    if (enabled && (before.problems.length > 0 || !before.workerOnline)) {
      const why = before.problems.length > 0 ? before.problems.join('; ') : 'the background worker is not running';
      throw Errors.validation(`SMS cannot be switched on yet: ${why}.`);
    }
    await this.prisma.$transaction(async (tx) => {
      const data = { valueJson: { enabled }, category: 'Sms', updatedByUserId: actorUserId };
      await tx.systemConfig.upsert({ where: { key: SMS_SWITCH_KEY }, create: { key: SMS_SWITCH_KEY, ...data }, update: data });
      await this.audit.log(
        {
          entityType: 'SystemConfig',
          entityId: SMS_SWITCH_KEY,
          eventCategory: 'Communications',
          action: enabled ? 'SMS_SWITCHED_ON' : 'SMS_SWITCHED_OFF',
          actorUserId,
          actorCode: ActorCode.ACT_01,
          beforeState: { enabled: before.enabled },
          afterState: { enabled },
        },
        tx,
      );
    });
    return this.getStatus();
  }

  /** The history, without the text of the messages and with masked numbers. */
  async listMessages(query: { status?: string; page?: string }) {
    if (query.status && !(SMS_STATUSES as readonly string[]).includes(query.status)) {
      throw Errors.validation(`Unknown SMS status '${query.status}'.`);
    }
    const page = Math.max(1, Math.trunc(Number(query.page)) || 1);
    const where = query.status ? { status: query.status } : {};
    const [total, rows] = await Promise.all([
      this.prisma.smsMessage.count({ where }),
      this.prisma.smsMessage.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true, template: true, category: true, phone: true, status: true, attempts: true, lastError: true,
          expiresAt: true, acceptedAt: true, deliveredAt: true, createdAt: true,
        },
      }),
    ]);
    const now = Date.now();
    return {
      items: rows.map(({ expiresAt, phone, ...r }) => ({
        ...r,
        phone: maskPhone(phone),
        canResend: r.status === 'Failed' && r.category !== 'Account' && r.lastError !== 'NUMBER_NOT_SUPPORTED' && expiresAt.getTime() > now,
      })),
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    };
  }

  /** Only a message that certainly did not go out, is still in time, and is still wanted by its recipient. */
  async resend(id: string, actorUserId: string) {
    const message = await this.prisma.smsMessage.findUnique({
      where: { id },
      select: { status: true, expiresAt: true, category: true, recipientUserId: true },
    });
    if (!message) throw Errors.notFound('This SMS was not found.');
    if (message.status !== 'Failed') throw Errors.validation('Only a failed SMS can be sent again.');
    // The text of an account message is wiped after sending: the person asks for a new code instead.
    if (message.category === 'Account') throw Errors.validation('An account SMS cannot be sent again. The person can ask for a new code.');
    if (message.expiresAt.getTime() <= Date.now()) throw Errors.validation('This SMS is too old to send again.');
    if (message.recipientUserId) {
      const refused = await this.prisma.notificationPreference.count({
        where: { userId: message.recipientUserId, category: message.category, sms: false },
      });
      if (refused > 0) throw Errors.validation('The recipient has switched off SMS for this kind of message.');
    }
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.smsMessage.updateMany({
        where: { id, status: 'Failed' },
        data: { status: 'Pending', attempts: 0, nextAttemptAt: new Date(), lastError: null },
      });
      if (count === 0) throw Errors.validation('Only a failed SMS can be sent again.');
      await this.audit.log(
        {
          entityType: 'SmsMessage',
          entityId: id,
          eventCategory: 'Communications',
          action: 'SMS_RESEND_REQUESTED',
          actorUserId,
          actorCode: ActorCode.ACT_01,
        },
        tx,
      );
    });
    return { queued: true };
  }
}
