import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { Reflector } from '@nestjs/core';
import { defer, lastValueFrom } from 'rxjs';
import { ActorCode } from '@mafed/shared';
import { SessionService } from '../../src/auth/session.service.js';
import { SmisAuthzGuard } from '../../src/auth/guards/smis-authz.guard.js';
import { SessionConfirmationInterceptor } from '../../src/auth/session-confirmation.interceptor.js';
import { REQUIRED_ACTORS_KEY } from '../../src/auth/decorators/auth.decorators.js';

const TOKEN = 'a-session-token';

function setup(live: Record<string, unknown> | null, method = 'GET', cachedActor = ActorCode.ACT_04) {
  const sessions: any = new SessionService({ get: () => undefined } as any, {} as any);
  const session = {
    userId: 'u1', personId: 'p1', actorCode: cachedActor, roles: [cachedActor], permissions: [], appointments: [],
    accountStatus: 'Active', mustChangePassword: false, mfaVerified: true, expiresAt: new Date(Date.now() + 3_600_000),
  };
  sessions.resolvedCache.set(createHash('sha256').update(TOKEN).digest('hex'), { session, cachedAt: Date.now(), roleFingerprint: 'r1|' });
  let confirm!: () => void;
  sessions.readLiveSessionState = vi.fn(() => new Promise((resolve) => { confirm = () => resolve(live && {
    sessionId: 's1', revokedAt: null, revokeReason: null, expiresAt: session.expiresAt, createdAt: new Date(), lastActivityAt: new Date(),
    status: 'Active', mustChangePassword: false, roleFingerprint: 'r1|', ...live,
  }); }));
  sessions.resolveSessionFromDatabase = vi.fn(async () => ({
    session: { ...session, actorCode: ActorCode.ACT_08, roles: [ActorCode.ACT_08], permissions: [], appointments: [] }, roleFingerprint: 'r2|',
  }));
  const guard = new SmisAuthzGuard(new Reflector(), sessions, {} as any);
  const interceptor = new SessionConfirmationInterceptor(sessions, guard);
  const read = vi.fn(async () => 'secret');
  class Ctl { read() {} }
  Reflect.defineMetadata(REQUIRED_ACTORS_KEY, [ActorCode.ACT_04], Ctl.prototype.read);
  const request: any = { method, originalUrl: '/api/v1/registrar/students', cookies: { mafed_session: TOKEN }, headers: {}, params: {}, query: {} };
  const context: any = { switchToHttp: () => ({ getRequest: () => request }), getHandler: () => Ctl.prototype.read, getClass: () => Ctl };
  const call = async () => {
    await guard.canActivate(context);
    return await lastValueFrom(interceptor.intercept(context, { handle: () => defer(read) }));
  };
  return { call, read, confirm: () => confirm() };
}
const tick = () => new Promise((r) => setTimeout(r, 5));

describe('SessionConfirmationInterceptor', () => {
  it('runs the read during the confirmation and answers only after it', async () => {
    const t = setup({});
    let answered = false;
    const result = t.call().then((v) => { answered = true; return v; });
    await tick();
    expect(t.read).toHaveBeenCalledTimes(1);
    expect(answered).toBe(false);
    t.confirm();
    expect(await result).toBe('secret');
  });

  it('never answers a revoked or deactivated session', async () => {
    const revoked = setup({ revokedAt: new Date() });
    const a = revoked.call(); a.catch(() => {});
    await tick(); revoked.confirm();
    await expect(a).rejects.toThrow(/Invalid or expired session/);
    const inactive = setup({ status: 'Suspended' });
    const b = inactive.call(); b.catch(() => {});
    await tick(); inactive.confirm();
    await expect(b).rejects.toThrow(/not in an active state/);
  });

  it('decides again when the role changed in the meantime', async () => {
    const t = setup({ roleFingerprint: 'r2|' });
    const result = t.call(); result.catch(() => {});
    await tick(); t.confirm();
    await expect(result).rejects.toThrow(/lacks authorization/);
    expect(t.read).toHaveBeenCalledTimes(1);
  });

  it('confirms the session before anything that changes data, and before refusing', async () => {
    const write = setup({}, 'POST');
    const result = write.call();
    await tick();
    expect(write.read).not.toHaveBeenCalled();
    write.confirm();
    expect(await result).toBe('secret');
    const refused = setup({ revokedAt: new Date() }, 'GET', ActorCode.ACT_11);
    const r = refused.call(); r.catch(() => {});
    await tick();
    expect(refused.read).not.toHaveBeenCalled();
    refused.confirm();
    await expect(r).rejects.toThrow(/Invalid or expired session/);
  });
});
