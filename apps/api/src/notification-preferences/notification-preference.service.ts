import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { readSmsStatus } from '../communications/sms-state.js';
import {
  NOTIFICATION_CATEGORY_DEFINITIONS,
  OPTIONAL_NOTIFICATION_CATEGORIES,
  SMS_NOTIFICATION_CATEGORIES,
  isOptionalNotificationCategory,
  type NotificationCategoryKey,
  type PreferenceChannel,
} from './notification-preference.policy.js';

export interface NotificationPreferenceView {
  category: NotificationCategoryKey;
  label: string;
  description: string;
  mandatory: boolean;
  channels: Array<PreferenceChannel | 'sms'>;
  inApp: boolean;
  email: boolean;
  /** Only guardians get SMS; for anyone else 'sms' is not in `channels`. */
  sms: boolean;
}

export interface NotificationPreferencesResponse {
  preferences: NotificationPreferenceView[];
  /** False while the school has SMS switched off: choices are kept but nothing is sent. */
  smsActive: boolean;
  updatedAt: string | null;
}

const PreferenceUpdateSchema = z.object({
  preferences: z
    .array(
      z.object({
        category: z.string().trim().min(1),
        inApp: z.boolean().optional(),
        email: z.boolean().optional(),
        sms: z.boolean().optional(),
      }),
    )
    .min(1, 'At least one preference is required.')
    .max(20),
});

interface SmsContext {
  byDefault: boolean;
  active: boolean;
}

/**
 * Per-user notification preferences (Part 4). Always keyed to the authenticated session's user id;
 * a user id is never accepted from the client.
 */
@Injectable()
export class NotificationPreferenceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) { }

  async getForUser(userId: string): Promise<NotificationPreferencesResponse> {
    const [rows, sms] = await Promise.all([
      this.prisma.notificationPreference.findMany({
        where: { userId },
        select: { category: true, inApp: true, email: true, sms: true, updatedAt: true },
        take: NOTIFICATION_CATEGORY_DEFINITIONS.length * 4,
      }),
      this.smsContext(userId),
    ]);
    return this.toResponse(rows, sms);
  }

  /** Null for people who are not guardians: the school does not text them. */
  private async smsContext(userId: string): Promise<SmsContext | null> {
    const [guardian, status] = await Promise.all([
      this.prisma.guardian.findFirst({ where: { person: { userAccount: { id: userId } } }, select: { preferredChannel: true } }),
      readSmsStatus(this.prisma),
    ]);
    return guardian ? { byDefault: guardian.preferredChannel === 'SMS', active: status.state === 'ON' } : null;
  }

  async updateForUser(
    userId: string,
    body: unknown,
    context: { actorCode?: string; ipAddress?: string; userAgent?: string } = {},
  ): Promise<NotificationPreferencesResponse> {
    const parsed = PreferenceUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw Errors.validation(parsed.error.issues[0]?.message || 'Invalid notification preferences payload.');
    }

    const byCategory = new Map<string, { inApp?: boolean; email?: boolean; sms?: boolean }>();
    for (const item of parsed.data.preferences) {
      const definition = NOTIFICATION_CATEGORY_DEFINITIONS.find((d) => d.key === item.category);
      if (!definition) {
        throw Errors.validation(`Unknown notification category '${item.category}'.`);
      }
      if (definition.mandatory) {
        if (item.inApp === false || item.email === false) {
          throw Errors.validation(`${definition.label} notifications are mandatory and cannot be turned off.`);
        }
        continue;
      }
      byCategory.set(item.category, { ...byCategory.get(item.category), inApp: item.inApp, email: item.email, sms: item.sms });
    }

    const [before, sms] = await Promise.all([
      this.prisma.notificationPreference.findMany({
        where: { userId },
        select: { category: true, inApp: true, email: true, sms: true, updatedAt: true },
        take: NOTIFICATION_CATEGORY_DEFINITIONS.length * 4,
      }),
      this.smsContext(userId),
    ]);
    const beforeMap = new Map(before.map((r) => [r.category, r]));

    const changes = [...byCategory.entries()].filter(([category]) => isOptionalNotificationCategory(category));
    const nextRows = changes.map(([category, next]) => {
      const current = beforeMap.get(category);
      return {
        userId,
        category,
        inApp: next.inApp ?? current?.inApp ?? true,
        email: next.email ?? current?.email ?? true,
        sms: this.nextSms(category, next.sms, current?.sms ?? null, sms),
      };
    });
    await this.prisma.$transaction(async (tx) => {
      // Replace the changed categories in one batch (atomic inside the transaction).
      await tx.notificationPreference.deleteMany({
        where: { userId, category: { in: nextRows.map((r) => r.category) } },
      });
      await tx.notificationPreference.createMany({ data: nextRows });
      await this.audit.log(
        {
          entityType: 'NotificationPreference',
          entityId: userId,
          eventCategory: 'Communications',
          action: 'NOTIFICATION_PREFERENCES_UPDATED',
          actorUserId: userId,
          actorCode: context.actorCode,
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
          beforeState: Object.fromEntries(before.map((r) => [r.category, { inApp: r.inApp, email: r.email, sms: r.sms }])),
          afterState: Object.fromEntries(changes.map(([category, next]) => [category, next])),
        },
        tx,
      );
    });

    const now = new Date();
    const updatedMap = new Map(before.map((r) => [r.category, r]));
    for (const r of nextRows) {
      updatedMap.set(r.category, { ...r, updatedAt: now });
    }
    return this.toResponse([...updatedMap.values()], sms);
  }

  /** The form sends every switch. One that was not touched stays "never chosen", so the preferred channel still decides. */
  private nextSms(category: string, wanted: boolean | undefined, current: boolean | null, sms: SmsContext | null): boolean | null {
    if (wanted === undefined || !sms || !SMS_NOTIFICATION_CATEGORIES.includes(category)) return current;
    return current === null && wanted === sms.byDefault ? null : wanted;
  }

  private toResponse(
    rows: Array<{ category: string; inApp: boolean; email: boolean; sms?: boolean | null; updatedAt: Date }>,
    sms: SmsContext | null,
  ): NotificationPreferencesResponse {
    const map = new Map(rows.map((r) => [r.category, r]));
    let latest: Date | null = null;
    for (const r of rows) {
      if (OPTIONAL_NOTIFICATION_CATEGORIES.includes(r.category as any) && (!latest || r.updatedAt > latest)) {
        latest = r.updatedAt;
      }
    }
    return {
      preferences: NOTIFICATION_CATEGORY_DEFINITIONS.map((d) => {
        const row = d.mandatory ? undefined : map.get(d.key);
        const hasSms = sms !== null && SMS_NOTIFICATION_CATEGORIES.includes(d.key);
        return {
          category: d.key,
          label: d.label,
          description: d.description,
          mandatory: d.mandatory,
          channels: hasSms ? [...d.channels, 'sms' as const] : d.channels,
          inApp: d.mandatory ? true : row?.inApp ?? true,
          email: d.mandatory ? true : row?.email ?? true,
          sms: hasSms ? row?.sms ?? sms.byDefault : false,
        };
      }),
      smsActive: sms?.active ?? false,
      updatedAt: latest ? latest.toISOString() : null,
    };
  }
}
