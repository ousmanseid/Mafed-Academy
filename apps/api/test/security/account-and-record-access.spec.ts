import { describe, it, expect, vi } from 'vitest';
import { Reflector } from '@nestjs/core';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard, SESSION_COOKIE_NAME } from '../../src/auth/guards/smis-authz.guard.js';
import { assertMayReadStudentRecord } from '../../src/auth/enrollment-access.js';
import { CsrfMiddleware } from '../../src/common/middleware/csrf.middleware.js';
import { AccountController } from '../../src/auth/account.controller.js';
import { AccountService } from '../../src/auth/account.service.js';
import { PaymentWebhookController } from '../../src/finance/payment-webhook.controller.js';
import { TelebirrAdapter } from '../../src/finance/telebirr.adapter.js';
import { CbeBirrAdapter } from '../../src/finance/cbe-birr.adapter.js';
import { IS_PUBLIC_KEY } from '../../src/auth/decorators/auth.decorators.js';
import { Prisma } from '@prisma/client';

const code = (p: Promise<unknown>) => p.then(() => 'allowed', (e) => e.subCode ?? e.details?.subCode ?? e.code ?? e.message);

describe('a restricted account', () => {
  const session = { id: 's', userId: 'u', personId: 'p', actorCode: ActorCode.ACT_11, roles: [ActorCode.ACT_11], permissions: [], accountStatus: 'Active', restricted: true };
  const run = async (url: string, isPublic = false, over: object = {}) => {
    const reflector = new Reflector();
    vi.spyOn(reflector, 'getAllAndOverride').mockImplementation((key) => (key === IS_PUBLIC_KEY ? isPublic : undefined) as never);
    const request: any = { originalUrl: url, cookies: { [SESSION_COOKIE_NAME]: 'x' }, signedCookies: {}, headers: {}, params: {}, query: {} };
    const ctx: any = { switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({}) }), getHandler: () => ({}), getClass: () => ({}) };
    const guard = new SmisAuthzGuard(reflector, { getSession: vi.fn().mockResolvedValue({ ...session, ...over }) } as any, { userAccount: { findUnique: vi.fn().mockResolvedValue({ status: 'Active' }) } } as any);
    const outcome = await guard.canActivate(ctx).then(() => 'allowed', (e) => String(e.message));
    return { outcome, request };
  };

  it('can use nothing but sign out and appeal', async () => {
    expect((await run('/api/v1/students/profile')).outcome).toMatch(/restricted by a decision of the school/);
    expect((await run('/api/v1/auth/logout')).outcome).toBe('allowed');
    expect((await run('/api/v1/governance/restrictions/appeal')).outcome).toBe('allowed');
    expect((await run('/api/v1/students/profile', false, { restricted: false })).outcome).toBe('allowed');
  });

  it('is an anonymous visitor on public pages', async () => {
    expect((await run('/api/v1/public/files/1', true)).request.userSession).toBeUndefined();
    expect((await run('/api/v1/public/files/1', true, { restricted: false })).request.userSession).toMatchObject({ userId: 'u' });
  });
});

describe('who may read a student record', () => {
  const student = { id: 'st', userId: 'u-student', sectionIds: ['sec-1'] };
  const prisma = (found: { assignment?: object | null; link?: object | null }) =>
    ({
      teacherAssignment: { findFirst: vi.fn().mockResolvedValue(found.assignment ?? null) },
      parentStudentLink: { findFirst: vi.fn().mockResolvedValue(found.link ?? null) },
      employee: { findFirst: vi.fn().mockResolvedValue({ id: 'emp' }), findUnique: vi.fn().mockResolvedValue({ id: 'emp' }) },
      staffProfile: { findFirst: vi.fn().mockResolvedValue({ id: 'emp' }) },
    }) as any;
  const may = (actor: ActorCode, userId: string, found = {}, employeeId?: string) =>
    code(assertMayReadStudentRecord(prisma(found), { actorCode: actor, roles: [actor], userId, personId: 'p', employeeId } as any, student)).then((r) => r === 'allowed');

  it('lets in the office, the student, a verified guardian and the class teacher, and nobody else', async () => {
    expect(await may(ActorCode.ACT_04, 'u-registrar')).toBe(true);
    expect(await may(ActorCode.ACT_11, 'u-student')).toBe(true);
    expect(await may(ActorCode.ACT_11, 'u-other-student')).toBe(false);
    expect(await may(ActorCode.ACT_12, 'u-guardian', { link: { id: 'l' } })).toBe(true);
    expect(await may(ActorCode.ACT_12, 'u-guardian')).toBe(false);
    expect(await may(ActorCode.ACT_08, 'u-teacher', { assignment: { id: 'a' } }, 'emp')).toBe(true);
    expect(await may(ActorCode.ACT_08, 'u-teacher', {}, 'emp')).toBe(false);
    expect(await may(ActorCode.ACT_06, 'u-hr')).toBe(false);
  });
});

describe('CSRF', () => {
  it('cannot be skipped by writing /webhooks/ in the query string', () => {
    const middleware = new CsrfMiddleware({ get: () => 'production' } as any);
    const call = (originalUrl: string) => {
      const next = vi.fn();
      middleware.use({ method: 'POST', originalUrl, path: originalUrl, cookies: {}, headers: {} } as any, { cookie: vi.fn() } as any, next);
      return next;
    };
    expect(() => call('/api/v1/finance/payments?x=/webhooks/')).toThrow();
    expect(call('/api/v1/finance/webhooks/telebirr')).toHaveBeenCalled();
  });
});

describe('an activation link', () => {
  it.each(['Suspended', 'Restricted'])('does not switch a %s account on again', async (status) => {
    const update = vi.fn();
    const prisma: any = {
      activationToken: {
        findUnique: vi.fn().mockResolvedValue({
          id: 't', consumedAt: null, expiresAt: new Date(Date.now() + 60_000), purpose: 'Activation', createdAt: new Date(),
          user: { id: 'u', status, mustChangePassword: true, userRoles: [] },
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      userAccount: { update },
      $transaction: vi.fn((f: any) => f(prisma)),
    };
    const controller = new AccountController(new AccountService(), { validatePasswordPolicy: vi.fn(), hash: vi.fn().mockResolvedValue('h') } as any, { revokeAllUserSessions: vi.fn() } as any, prisma, { log: vi.fn() } as any);
    await expect(controller.activate({ token: 'a'.repeat(64), password: 'Secure#2026Password!', confirmPassword: 'Secure#2026Password!' } as any)).rejects.toThrow(/stopped by the school/);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('a payment callback the provider sends again', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const setup = (finished: boolean) => {
    process.env.TELEBIRR_API_KEY = 'unit_test_signing_key_2026';
    const prisma: any = {
      providerCallback: { create: vi.fn().mockResolvedValue({ id: 'cb' }), findFirst: vi.fn().mockResolvedValue({ id: 'cb-0' }), count: vi.fn().mockResolvedValue(2) },
      reconciliationRecord: { create: vi.fn().mockResolvedValue({}), findMany: vi.fn().mockResolvedValue([]) },
      payment: {
        findUnique: vi.fn().mockResolvedValue({ id, amount: new Prisma.Decimal(2500), status: 'Initiated', provider: 'telebirr', currency: 'ETB' }),
        findFirst: vi.fn(async ({ where }: any) => (where.id === id && finished ? { id } : null)),
        update: vi.fn().mockResolvedValue({ id }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      paymentEvent: { create: vi.fn().mockResolvedValue({}) },
      $executeRaw: vi.fn(), $queryRaw: vi.fn().mockResolvedValue([]),
      $transaction: vi.fn((f: any) => f(prisma)),
    };
    const telebirr = new TelebirrAdapter();
    const data = { outTradeNo: id, tradeNo: 'TBR-1', totalAmount: 2500, tradeDate: new Date().toISOString(), tradeStatus: 'Completed' };
    const controller = new PaymentWebhookController(prisma, { log: vi.fn() } as any, telebirr, new CbeBirrAdapter());
    return { prisma, send: (over = {}) => { const d = { ...data, ...over }; return controller.handleTelebirrWebhook({ ...d, sign: telebirr.generateSignature(d, 'unit_test_signing_key_2026') } as any); } };
  };

  it('is carried out when the first attempt failed, and skipped when it was finished', async () => {
    const retry = setup(false);
    await retry.send();
    expect(retry.prisma.payment.update.mock.calls.length + retry.prisma.payment.updateMany.mock.calls.length).toBeGreaterThan(0);
    const repeat = setup(true);
    await repeat.send();
    expect(repeat.prisma.payment.update).not.toHaveBeenCalled();
  });

  it('keeps the note of a wrong amount outside the rolled-back transaction', async () => {
    const { prisma, send } = setup(false);
    let inside = false;
    prisma.$transaction = vi.fn(async (f: any) => { inside = true; try { return await f(prisma); } finally { inside = false; } });
    const seen: boolean[] = [];
    prisma.reconciliationRecord.create = vi.fn(async () => { seen.push(inside); return {}; });
    await expect(send({ totalAmount: 10 })).rejects.toThrow();
    expect(seen).toEqual([false]);
  });
});
