import { describe, expect, it, vi } from 'vitest';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RateLimiterGuard, authIdentifierOf } from '../../src/common/guards/rate-limiter.guard.js';
import { RateLimiterService } from '../../src/common/guards/rate-limiter.service.js';

const make = (env: Record<string, number> = {}) => {
  const service = new RateLimiterService({ get: vi.fn((k: string, d: unknown) => env[k] ?? d) } as any);
  const reflector = new Reflector();
  vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true); // auth endpoint
  return new RateLimiterGuard(service, reflector);
};
const ctx = (req: Record<string, unknown>): ExecutionContext =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ headers: {}, socket: {}, ...req }), getResponse: () => ({ setHeader: () => {} }) }),
    getHandler: () => ({}),
    getClass: () => ({}),
  }) as unknown as ExecutionContext;
const allowed = (g: RateLimiterGuard, req: Record<string, unknown>) => {
  try {
    return g.canActivate(ctx(req));
  } catch (e: any) {
    if (e?.httpStatus === 429) return false;
    throw e;
  }
};

describe('auth rate limiting for a school behind one NAT address', () => {
  it('60 different people signing in from one address within a minute are all allowed', () => {
    const g = make();
    for (let i = 0; i < 60; i++) {
      expect(allowed(g, { ip: '196.188.1.1', body: { identifier: `student${i}`, password: 'x' } })).toBe(true);
    }
  });

  it('one account hammered from one address is still stopped after RATE_LIMIT_AUTH_MAX', () => {
    const g = make();
    for (let i = 0; i < 5; i++) expect(allowed(g, { ip: '196.188.1.1', body: { identifier: 'Victim' } })).toBe(true);
    expect(allowed(g, { ip: '196.188.1.1', body: { identifier: 'victim ' } })).toBe(false);
    // ...without blocking classmates on the same address
    expect(allowed(g, { ip: '196.188.1.1', body: { identifier: 'classmate' } })).toBe(true);
  });

  it('a single address is capped at RATE_LIMIT_AUTH_IP_MAX across accounts (credential stuffing)', () => {
    const g = make({ RATE_LIMIT_AUTH_IP_MAX: 10 });
    for (let i = 0; i < 10; i++) expect(allowed(g, { ip: '203.0.113.9', body: { identifier: `u${i}` } })).toBe(true);
    expect(allowed(g, { ip: '203.0.113.9', body: { identifier: 'u-next' } })).toBe(false);
    expect(allowed(g, { ip: '203.0.113.10', body: { identifier: 'u-next' } })).toBe(true);
  });

  it('configured limits are honoured instead of hard-coded ones', () => {
    const g = make({ RATE_LIMIT_AUTH_MAX: 2 });
    expect(allowed(g, { ip: '1.1.1.1', body: { email: 'a@b.c' } })).toBe(true);
    expect(allowed(g, { ip: '1.1.1.1', body: { email: 'a@b.c' } })).toBe(true);
    expect(allowed(g, { ip: '1.1.1.1', body: { email: 'a@b.c' } })).toBe(false);
  });

  it('a client-supplied X-Forwarded-For header is ignored (only req.ip, resolved by trust proxy, counts)', () => {
    const g = make();
    for (let i = 0; i < 5; i++) {
      expect(allowed(g, { ip: '9.9.9.9', headers: { 'x-forwarded-for': `10.0.0.${i}` }, body: {} })).toBe(true);
    }
    expect(allowed(g, { ip: '9.9.9.9', headers: { 'x-forwarded-for': '10.0.0.99' }, body: {} })).toBe(false);
  });

  it('identifier extraction', () => {
    expect(authIdentifierOf({ identifier: ' Perf.Registrar ' })).toBe('perf.registrar');
    expect(authIdentifierOf({ username: 'x' })).toBe('x');
    expect(authIdentifierOf({ token: 'abc' })).toBeNull();
    expect(authIdentifierOf(undefined)).toBeNull();
  });
});
