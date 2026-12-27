import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { AccountController } from '../../src/auth/account.controller.js';
import { AccountService } from '../../src/auth/account.service.js';
import { AccountSmsService } from '../../src/auth/account-sms.service.js';
import { queueAccountReadySms } from '../../src/communications/account-ready-sms.js';

/** Codes by SMS on a real database. Runs only with MAFED_TEST_DATABASE_URL. */
const TEST_URL = process.env.MAFED_TEST_DATABASE_URL;

describe.skipIf(!TEST_URL)('Account codes by SMS', () => {
  let prisma: PrismaService;
  let codes: AccountSmsService;
  let controller: AccountController;

  const setConfig = (key: string, valueJson: object) =>
    prisma.systemConfig.upsert({ where: { key }, create: { key, category: 'Sms', valueJson }, update: { valueJson } });
  const account = async (over: { role?: string; status?: string; phone?: string; email?: string } = {}) => {
    const code = over.role ?? 'ACT-12';
    const role = await prisma.role.upsert({ where: { code }, create: { code, name: code } as any, update: {} });
    const p: any = await prisma.person.create({
      data: {
        firstName: 'Code', middleName: 'T', lastName: 'User', gender: 'Female', dateOfBirth: new Date('1980-01-01'),
        primaryPhone: over.phone ?? '+251911223344', primaryEmail: over.email,
        userAccount: { create: { username: `code-${randomUUID()}`, email: `${randomUUID()}@example.test`, passwordHash: 'old', status: over.status ?? 'Active' } },
      } as any,
      include: { userAccount: true },
    });
    await prisma.userRole.create({ data: { userId: p.userAccount.id, roleId: role.id } as any });
    return p.userAccount as { id: string; username: string; email: string };
  };
  const messages = (userId: string) => prisma.smsMessage.findMany({ where: { recipientUserId: userId }, orderBy: { createdAt: 'desc' } });
  const codeOf = async (userId: string) => /code is (\d{6})/.exec((await messages(userId))[0]!.body)![1]!;
  const other = (code: string) => (code === '111111' ? '222222' : '111111');
  /** As if the earlier codes were asked for this long ago. */
  const age = (userId: string, minutes: number) =>
    prisma.activationToken.updateMany({ where: { userId }, data: { createdAt: new Date(Date.now() - minutes * 60_000) } });

  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    const audit = new AuditLogService(prisma);
    const accounts = new AccountService();
    codes = new AccountSmsService(prisma, audit, accounts, { getOrThrow: () => 'test-secret-that-is-long-enough-for-this' } as any);
    const passwords = { validatePasswordPolicy: () => undefined, hash: async (p: string) => `hashed:${p}` };
    controller = new AccountController(accounts, passwords as any, { revokeAllUserSessions: async () => undefined } as any, prisma, audit);
  });
  beforeEach(async () => {
    await setConfig('sms.enabled', { enabled: true });
    await setConfig('email.worker.heartbeat', { lastBeatAt: new Date().toISOString(), sms: { problems: [] } });
  });
  afterAll(async () => {
    await prisma.systemConfig.deleteMany({ where: { key: { in: ['sms.enabled', 'email.worker.heartbeat'] } } });
    await prisma.$disconnect();
  });

  it('resets a forgotten password once', async () => {
    const user = await account();
    await codes.requestCode(user.username.toUpperCase());
    const code = await codeOf(user.id);
    expect(JSON.stringify(await prisma.activationToken.findMany({ where: { userId: user.id } }))).not.toContain(code);

    const { token, purpose } = await codes.verifyCode(user.username, code);
    expect(purpose).toBe('Recovery');
    await expect(codes.verifyCode(user.username, code)).rejects.toThrow(/wrong or has expired/);
    await controller.resetPassword({ token, newPassword: 'New#Password2026', confirmPassword: 'New#Password2026' } as any);
    expect((await prisma.userAccount.findUniqueOrThrow({ where: { id: user.id } })).passwordHash).toBe('hashed:New#Password2026');
  });

  it('activates a new account and leaves its emailed link alone until then', async () => {
    const user = await account({ status: 'PendingActivation', role: 'ACT-11' });
    const link = await prisma.activationToken.create({
      data: { userId: user.id, purpose: 'Activation', channel: 'Email', tokenHash: randomUUID().replace(/-/g, '').padEnd(64, '0'), expiresAt: new Date(Date.now() + 3_600_000) },
    });
    await codes.requestCode(user.email);
    expect((await prisma.activationToken.findUniqueOrThrow({ where: { id: link.id } })).consumedAt).toBeNull();
    const { token, purpose } = await codes.verifyCode(user.email, await codeOf(user.id));
    expect(purpose).toBe('Activation');
    await controller.activate({ token, password: 'New#Password2026', confirmPassword: 'New#Password2026' } as any);
    expect((await prisma.userAccount.findUniqueOrThrow({ where: { id: user.id } })).status).toBe('Active');
  });

  it('stops after five wrong guesses, also when they come together', async () => {
    const user = await account();
    await codes.requestCode(user.username);
    const code = await codeOf(user.id);
    await Promise.allSettled(Array.from({ length: 7 }, () => codes.verifyCode(user.username, other(code))));
    await expect(codes.verifyCode(user.username, code)).rejects.toThrow(/wrong or has expired/);
    expect(await prisma.auditLog.count({ where: { actorUserId: user.id, action: 'SMS_CODE_WRONG' } })).toBe(5);
  });

  it('refuses an expired code, and an earlier one after a new one', async () => {
    const user = await account();
    await codes.requestCode(user.username);
    const first = await codeOf(user.id);
    await age(user.id, 3);
    await codes.requestCode(user.username);
    const second = await codeOf(user.id);
    if (first !== second) await expect(codes.verifyCode(user.username, first)).rejects.toThrow();
    await prisma.activationToken.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(0) } });
    await expect(codes.verifyCode(user.username, second)).rejects.toThrow();
  });

  it('sends one code per two minutes and five per day', async () => {
    const user = await account();
    await Promise.all([1, 2, 3].map(() => codes.requestCode(user.username)));
    expect(await messages(user.id)).toHaveLength(1);
    for (let i = 0; i < 6; i++) {
      await age(user.id, 5);
      await codes.requestCode(user.username);
    }
    expect(await messages(user.id)).toHaveLength(5);
  });

  it('sends nothing, and says nothing, for staff, blocked, unknown or unclear accounts', async () => {
    const shared = `${randomUUID()}@example.test`;
    const none = [
      await account({ role: 'ACT-01' }),
      await account({ status: 'Suspended' }),
      await account({ phone: '' }),
      await account({ email: shared }),
      await account({ email: shared }),
    ];
    for (const u of none.slice(0, 3)) await expect(codes.requestCode(u.username)).resolves.toBeUndefined();
    await expect(codes.requestCode(shared)).resolves.toBeUndefined();
    await expect(codes.requestCode('nobody-here')).resolves.toBeUndefined();
    expect(await prisma.smsMessage.count({ where: { recipientUserId: { in: none.map((u) => u.id) } } })).toBe(0);
  });

  it('says so when SMS is switched off', async () => {
    await setConfig('sms.enabled', { enabled: false });
    await expect(codes.requestCode('anybody')).rejects.toThrow(/not available/);
  });

  it('tells a new parent once a day that the account is ready, without a code', async () => {
    const parent = await account({ status: 'PendingActivation' });
    expect(await queueAccountReadySms(prisma, parent.username)).toBe(true);
    expect(await queueAccountReadySms(prisma, parent.username)).toBe(false);
    expect((await messages(parent.id))[0]!.body).toContain(parent.username);
    expect(await queueAccountReadySms(prisma, (await account()).username)).toBe(false);
    expect(await queueAccountReadySms(prisma, (await account({ status: 'PendingActivation', role: 'ACT-02' })).username)).toBe(false);
  });

  it('also serves teaching staff, but nobody who holds an office role too', async () => {
    for (const role of ['ACT-08', 'ACT-09', 'ACT-10']) {
      const user = await account({ role });
      await codes.requestCode(user.username);
      expect((await codes.verifyCode(user.username, await codeOf(user.id))).purpose).toBe('Recovery');
    }
    for (const office of ['ACT-01', 'ACT-02', 'ACT-03', 'ACT-04', 'ACT-05', 'ACT-06', 'ACT-07']) {
      const user = await account({ role: 'ACT-08' });
      const role = await prisma.role.upsert({ where: { code: office }, create: { code: office, name: office } as any, update: {} });
      await prisma.userRole.create({ data: { userId: user.id, roleId: role.id } as any });
      await codes.requestCode(user.username);
      expect(await messages(user.id)).toHaveLength(0);
    }
  });
});
