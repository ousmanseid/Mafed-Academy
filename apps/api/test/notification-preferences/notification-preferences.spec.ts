import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { NotificationPreferenceService } from '../../src/notification-preferences/notification-preference.service.js';
import { NotificationPreferenceController } from '../../src/notification-preferences/notification-preference.controller.js';
import {
  allowsNotification,
  filterRecipientsByPreference,
  shouldSuppressEmailByPreference,
} from '../../src/notification-preferences/notification-preference.policy.js';
import { NotificationDispatcherService } from '../../src/communications/notification-dispatcher.service.js';
import { IamMailerService } from '../../src/iam/iam-mailer.service.js';

type Row = { id: string; userId: string; category: string; inApp: boolean; email: boolean; updatedAt: Date };

/** In-memory stand-in for the notification_preference table (unique on userId + category). */
function createPreferenceStore() {
  const rows: Row[] = [];
  const matches = (row: Row, where: any) => {
    if (!where) return true;
    if (typeof where.userId === 'string' && row.userId !== where.userId) return false;
    if (where.userId?.in && !where.userId.in.includes(row.userId)) return false;
    if (where.category !== undefined && row.category !== where.category) return false;
    if (where.inApp !== undefined && row.inApp !== where.inApp) return false;
    if (where.email !== undefined && row.email !== where.email) return false;
    return true;
  };
  const delegate = {
    findMany: vi.fn(async ({ where }: any = {}) => rows.filter((r) => matches(r, where)).map((r) => ({ ...r }))),
    deleteMany: vi.fn(async ({ where }: any) => {
      const before = rows.length;
      for (let i = rows.length - 1; i >= 0; i--) {
        const r = rows[i]!;
        if (r.userId === where.userId && (!where.category?.in || where.category.in.includes(r.category))) rows.splice(i, 1);
      }
      return { count: before - rows.length };
    }),
    createMany: vi.fn(async ({ data }: any) => {
      for (const d of data) rows.push({ id: `pref-${rows.length + 1}`, inApp: true, email: true, ...d, updatedAt: new Date() });
      return { count: data.length };
    }),
    upsert: vi.fn(async ({ where, create, update }: any) => {
      const key = where.userId_category;
      const existing = rows.find((r) => r.userId === key.userId && r.category === key.category);
      if (existing) {
        Object.assign(existing, update, { updatedAt: new Date() });
        return { ...existing };
      }
      const row: Row = { id: `pref-${rows.length + 1}`, inApp: true, email: true, ...create, updatedAt: new Date() };
      rows.push(row);
      return { ...row };
    }),
  };
  return { rows, delegate };
}

describe('Notification preferences (Part 4)', () => {
  let store: ReturnType<typeof createPreferenceStore>;
  let prisma: any;
  let audit: any;
  let service: NotificationPreferenceService;

  beforeEach(() => {
    store = createPreferenceStore();
    prisma = {
      notificationPreference: store.delegate,
      guardian: { findFirst: vi.fn().mockResolvedValue(null) },
      systemConfig: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: vi.fn(async (cb: any) => cb(prisma)),
    };
    audit = { log: vi.fn().mockResolvedValue(undefined) };
    service = new NotificationPreferenceService(prisma, audit);
  });

  describe('store and read', () => {
    it('returns every category switched on by default, with Security marked mandatory', async () => {
      const res = await service.getForUser('user-a');
      expect(res.preferences.map((p) => p.category)).toEqual([
        'Academic',
        'Attendance',
        'Finance',
        'Announcement',
        'Security',
      ]);
      expect(res.preferences.every((p) => p.inApp && p.email)).toBe(true);
      expect(res.preferences.find((p) => p.category === 'Security')?.mandatory).toBe(true);
      expect(res.updatedAt).toBeNull();
    });

    it('persists per-user changes and reads them back (survives a new session: storage is per user id)', async () => {
      await service.updateForUser('user-a', {
        preferences: [
          { category: 'Finance', email: false },
          { category: 'Announcement', inApp: false, email: false },
        ],
      });

      // A fresh service instance (e.g. after logout/login) reads the same stored rows.
      const reread = await new NotificationPreferenceService(prisma, audit).getForUser('user-a');
      const finance = reread.preferences.find((p) => p.category === 'Finance')!;
      const announcement = reread.preferences.find((p) => p.category === 'Announcement')!;
      expect(finance).toMatchObject({ inApp: true, email: false });
      expect(announcement).toMatchObject({ inApp: false, email: false });
      expect(reread.updatedAt).not.toBeNull();

      // Another user is unaffected.
      const other = await service.getForUser('user-b');
      expect(other.preferences.every((p) => p.inApp && p.email)).toBe(true);
    });

    it('keeps the stored value of a channel the update does not mention', async () => {
      await service.updateForUser('user-a', { preferences: [{ category: 'Academic', email: false }] });
      await service.updateForUser('user-a', { preferences: [{ category: 'Academic', inApp: false }] });
      const res = await service.getForUser('user-a');
      expect(res.preferences.find((p) => p.category === 'Academic')).toMatchObject({ inApp: false, email: false });
    });

    it('audits every change against the acting user', async () => {
      await service.updateForUser(
        'user-a',
        { preferences: [{ category: 'Attendance', inApp: false }] },
        { actorCode: 'ACT-12' },
      );
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'NOTIFICATION_PREFERENCES_UPDATED',
          entityId: 'user-a',
          actorUserId: 'user-a',
          actorCode: 'ACT-12',
        }),
        prisma,
      );
    });

    it('rejects switching off mandatory Security notifications and unknown categories', async () => {
      await expect(
        service.updateForUser('user-a', { preferences: [{ category: 'Security', email: false }] }),
      ).rejects.toThrow(/mandatory/i);
      await expect(
        service.updateForUser('user-a', { preferences: [{ category: 'Marketing', email: false }] }),
      ).rejects.toThrow(/Unknown notification category/);
      await expect(service.updateForUser('user-a', { preferences: [] })).rejects.toThrow();
      expect(store.rows).toHaveLength(0);
    });

    it('controller always uses the session user, never a user id from the body', async () => {
      const controller = new NotificationPreferenceController(service);
      await controller.updateMine(
        { userId: 'victim-user', preferences: [{ category: 'Finance', inApp: false }] },
        { userId: 'session-user', actorCode: 'ACT-11' } as any,
      );
      expect(store.rows.map((r) => r.userId)).toEqual(['session-user']);
      const mine = await controller.getMine({ userId: 'session-user' } as any);
      expect(mine.preferences.find((p) => p.category === 'Finance')?.inApp).toBe(false);
    });
  });

  describe('enforcement helpers', () => {
    beforeEach(async () => {
      await service.updateForUser('muted-user', {
        preferences: [{ category: 'Academic', inApp: false, email: false }],
      });
    });

    it('filters muted recipients for an optional category and deduplicates', async () => {
      const allowed = await filterRecipientsByPreference(
        prisma,
        ['muted-user', 'open-user', 'open-user', null, ''],
        'Academic',
      );
      expect(allowed).toEqual(['open-user']);
      expect(await allowsNotification(prisma, 'muted-user', 'Academic')).toBe(false);
      expect(await allowsNotification(prisma, 'muted-user', 'Finance')).toBe(true);
    });

    it('never filters mandatory Security notifications', async () => {
      await store.delegate.upsert({
        where: { userId_category: { userId: 'muted-user', category: 'Security' } },
        create: { userId: 'muted-user', category: 'Security', inApp: false, email: false },
        update: {},
      });
      expect(await allowsNotification(prisma, 'muted-user', 'Security')).toBe(true);
      expect(await allowsNotification(prisma, 'muted-user', 'Security', 'email')).toBe(true);
    });

    it('fails open when the preference table cannot be read', async () => {
      const broken = { notificationPreference: { findMany: vi.fn().mockRejectedValue(new Error('P2021')) } };
      expect(await filterRecipientsByPreference(broken, ['muted-user'], 'Academic')).toEqual(['muted-user']);
      expect(await filterRecipientsByPreference({}, ['x'], 'Academic')).toEqual(['x']);
    });
  });

  describe('enforcement on in-app delivery (NotificationDispatcherService)', () => {
    let dispatcher: NotificationDispatcherService;

    beforeEach(() => {
      prisma.notification = {
        create: vi.fn(async ({ data }: any) => ({ id: 'notif-1', ...data })),
      };
      prisma.notificationDelivery = {
        createMany: vi.fn(async ({ data }: any) => ({ count: data.length })),
      };
      dispatcher = new NotificationDispatcherService(prisma, audit);
    });

    it('creates no notification for a recipient who switched the category off in-app', async () => {
      await service.updateForUser('user-a', { preferences: [{ category: 'Announcement', inApp: false }] });
      const result = await dispatcher.dispatchNotification({
        recipientUserId: 'user-a',
        category: 'Announcement',
        title: 'Sports day',
        body: 'Friday',
        channels: ['InApp', 'Email'],
      });
      expect(result).toMatchObject({ notificationId: null, suppressedByPreference: true, deliveries: [] });
      expect(prisma.notification.create).not.toHaveBeenCalled();
    });

    it('drops only the Email delivery when the recipient switched email off', async () => {
      await service.updateForUser('user-a', { preferences: [{ category: 'Finance', email: false }] });
      const result = await dispatcher.dispatchNotification({
        recipientUserId: 'user-a',
        category: 'Finance',
        title: 'Invoice issued',
        body: 'Term 1',
        channels: ['InApp', 'Email'],
      });
      expect(result.notificationId).toBe('notif-1');
      expect(result.deliveries.map((d) => d.channel)).toEqual(['InApp']);
    });

    it('always delivers Security notifications', async () => {
      const result = await dispatcher.dispatchNotification({
        recipientUserId: 'user-a',
        category: 'Security',
        title: 'Password changed',
        body: 'Your password was changed.',
      });
      expect(result.notificationId).toBe('notif-1');
      expect(prisma.notification.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('enforcement on email delivery (IamMailerService.sendMail)', () => {
    afterEach(() => vi.unstubAllEnvs());

    const createMailer = () => {
      vi.stubEnv('SMTP_HOST', '');
      vi.stubEnv('SMTP_USER', '');
      vi.stubEnv('SMTP_PASS', '');
      const config = { get: vi.fn(() => undefined) } as any;
      prisma.userAccount = {
        findMany: vi.fn(async ({ where }: any) => {
          const address = where.OR[0].email.equals.toLowerCase();
          return address === 'parent@example.org' ? [{ id: 'parent-user' }] : [];
        }),
      };
      prisma.auditLog = { findFirst: vi.fn().mockResolvedValue(null) };
      return new IamMailerService(config, prisma, audit);
    };

    it('withholds an optional-category email the recipient switched off and records why', async () => {
      const mailer = createMailer();
      await service.updateForUser('parent-user', { preferences: [{ category: 'Attendance', email: false }] });
      const res = await mailer.sendAttendanceAbsenceEmail({
        toEmail: 'Parent@Example.org',
        recipientName: 'Parent',
        studentName: 'Student',
        details: 'Absent in period 1',
      });
      expect(res).toMatchObject({ sent: false, status: 'SUPPRESSED_BY_PREFERENCE' });
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'EMAIL_SUPPRESSED_BY_PREFERENCE', entityType: 'EmailDelivery' }),
      );
    });

    it('still sends mandatory account emails (activation / password recovery) regardless of preferences', async () => {
      const mailer = createMailer();
      for (const category of ['Academic', 'Attendance', 'Finance', 'Announcement']) {
        await service.updateForUser('parent-user', { preferences: [{ category, inApp: false, email: false }] });
      }
      const res = await mailer.sendMail({
        to: 'parent@example.org',
        subject: 'Reset your password',
        text: 'link',
        html: '<p>link</p>',
        templateType: 'PASSWORD_RECOVERY',
        sensitiveCredential: true,
      });
      // Not suppressed: the attempt goes through to SMTP (which is not configured in this test).
      expect(res.status).toBe('SMTP_NOT_CONFIGURED');
      expect(
        (await shouldSuppressEmailByPreference(prisma, 'parent@example.org', 'ACCOUNT_ACTIVATION')).suppress,
      ).toBe(false);
    });

    it('sends optional-category emails to recipients who kept them on or have no account', async () => {
      const mailer = createMailer();
      const res = await mailer.sendFeeInvoiceOrReminderEmail({
        toEmail: 'unknown@example.org',
        recipientName: 'Guardian',
        studentName: 'Student',
        studentCode: 'STU-1',
        invoiceNumber: 'INV-1',
        amountEtb: 100,
      });
      expect(res.status).toBe('SMTP_NOT_CONFIGURED');
      expect((await shouldSuppressEmailByPreference(prisma, 'parent@example.org', 'FEE_INVOICE_ISSUED')).suppress).toBe(
        false,
      );
    });
  });
});
