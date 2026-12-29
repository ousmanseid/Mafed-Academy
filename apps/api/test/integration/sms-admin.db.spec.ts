import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmsAdminService } from '../../src/communications/sms-admin.service.js';
import { SMS_SWITCH_KEY } from '../../src/communications/sms-state.js';
import { NotificationPreferenceService } from '../../src/notification-preferences/notification-preference.service.js';

/** The SMS switch, history and choices on a real database. Runs only with MAFED_TEST_DATABASE_URL. */
const TEST_URL = process.env.MAFED_TEST_DATABASE_URL;

describe.skipIf(!TEST_URL)('SMS control and history', () => {
  let prisma: PrismaService;
  let sms: SmsAdminService;
  let prefs: NotificationPreferenceService;
  let admin: string;

  const account = async (preferredChannel?: string) => {
    const p = await prisma.person.create({
      data: {
        firstName: 'Sms', middleName: 'T', lastName: 'User', gender: 'Female', dateOfBirth: new Date('1980-01-01'), primaryPhone: '+251911223344',
        userAccount: { create: { username: `sms-${randomUUID()}`, email: `${randomUUID()}@example.test`, passwordHash: 'x', status: 'Active' } },
        ...(preferredChannel ? { guardian: { create: { preferredChannel } } } : {}),
      } as any,
      include: { userAccount: true },
    });
    return (p as any).userAccount.id as string;
  };
  const beat = (problems: string[], at = new Date()) => {
    const data = { category: 'EmailSync', valueJson: { lastBeatAt: at.toISOString(), sms: { problems, senderId: 'MAFED' } } };
    return prisma.systemConfig.upsert({ where: { key: 'email.worker.heartbeat' }, create: { key: 'email.worker.heartbeat', ...data }, update: data });
  };
  const message = (status: string, extra: object = {}) =>
    prisma.smsMessage.create({
      data: { dedupeKey: randomUUID(), category: 'Finance', template: 'PAYMENT_RECEIPT', phone: '+251911223344', body: 'secret text', status, expiresAt: new Date(Date.now() + 3_600_000), ...extra },
    });

  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    const audit = new AuditLogService(prisma);
    sms = new SmsAdminService(prisma, audit);
    prefs = new NotificationPreferenceService(prisma, audit);
    admin = await account();
    await prisma.systemConfig.deleteMany({ where: { key: SMS_SWITCH_KEY } });
  });
  afterAll(async () => {
    await prisma.systemConfig.deleteMany({ where: { key: SMS_SWITCH_KEY } });
    await prisma.$disconnect();
  });

  it('is off by default and only goes on when the running worker has every setting', async () => {
    await beat(['SMS_GATEWAY_URL is missing']);
    expect(await sms.getStatus()).toMatchObject({ state: 'NOT_SET_UP', enabled: false });
    await expect(sms.setEnabled(true, admin)).rejects.toThrow(/SMS_GATEWAY_URL is missing/);
    await beat([], new Date(Date.now() - 3_600_000));
    await expect(sms.setEnabled(true, admin)).rejects.toThrow(/worker is not running/);
    await beat([]);
    expect((await sms.getStatus()).state).toBe('OFF');
    await expect(sms.setEnabled('yes', admin)).rejects.toThrow();
    expect((await sms.setEnabled(true, admin)).state).toBe('ON');
    await beat(['SMS_API_KEY is missing']);
    expect(await sms.setEnabled(false, admin)).toMatchObject({ enabled: false });
    expect(await prisma.auditLog.count({ where: { actorUserId: admin, action: { in: ['SMS_SWITCHED_ON', 'SMS_SWITCHED_OFF'] } } })).toBe(2);
  });

  it('shows the history without the text and with masked numbers', async () => {
    const m = await message('Failed', { lastError: 'HTTP_400' });
    const list = await sms.listMessages({ status: 'Failed' });
    const row = list.items.find((i) => i.id === m.id)!;
    expect(row).toMatchObject({ phone: '+2519****344', canResend: true, lastError: 'HTTP_400' });
    expect(JSON.stringify(list)).not.toMatch(/secret text|911223344/);
    await expect(sms.listMessages({ status: 'Other' })).rejects.toThrow();
  });

  it('sends again only a failed message that is still in time and still wanted', async () => {
    const m = await message('Failed', { attempts: 4 });
    const both = await Promise.allSettled([sms.resend(m.id, admin), sms.resend(m.id, admin)]);
    expect(both.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.smsMessage.findUniqueOrThrow({ where: { id: m.id } })).toMatchObject({ status: 'Pending', attempts: 0 });
    for (const s of ['Accepted', 'Unknown', 'Sending', 'Expired']) await expect(sms.resend((await message(s)).id, admin)).rejects.toThrow();
    await expect(sms.resend((await message('Failed', { expiresAt: new Date(0) })).id, admin)).rejects.toThrow(/too old/);
    const guardian = await account('SMS');
    await prefs.updateForUser(guardian, { preferences: [{ category: 'Finance', sms: false }] });
    await expect(sms.resend((await message('Failed', { recipientUserId: guardian })).id, admin)).rejects.toThrow(/switched off/);
  });

  it('offers SMS to guardians only, following their preferred channel until they choose', async () => {
    const pick = (r: any, c: string) => r.preferences.find((p: any) => p.category === c);
    expect(pick(await prefs.getForUser(admin), 'Finance').channels).not.toContain('sms');
    const g = await account('EMAIL');
    expect(pick(await prefs.getForUser(g), 'Finance')).toMatchObject({ channels: ['inApp', 'email', 'sms'], sms: false });
    expect(pick(await prefs.getForUser(g), 'Security').channels).not.toContain('sms');

    // Saving the form without touching SMS stores no choice.
    await prefs.updateForUser(g, { preferences: [{ category: 'Finance', inApp: true, email: false, sms: false }] });
    expect(await prisma.notificationPreference.findFirstOrThrow({ where: { userId: g, category: 'Finance' } })).toMatchObject({ email: false, sms: null });
    const after = await prefs.updateForUser(g, { preferences: [{ category: 'Finance', sms: true }] });
    expect(pick(after, 'Finance')).toMatchObject({ sms: true, email: false });
    // Another change keeps the choice; someone who is not a guardian cannot store one.
    await prefs.updateForUser(g, { preferences: [{ category: 'Finance', email: true }] });
    expect(pick(await prefs.getForUser(g), 'Finance')).toMatchObject({ sms: true, email: true });
    await prefs.updateForUser(admin, { preferences: [{ category: 'Finance', sms: true }] });
    expect(await prisma.notificationPreference.findFirstOrThrow({ where: { userId: admin } })).toMatchObject({ sms: null });
  });
});
