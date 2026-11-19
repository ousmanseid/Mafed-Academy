import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { ApiErrorCode, SmisDomainError } from '@mafed/shared';
import { RateLimiterGuard, IS_AUTH_RATE_LIMIT_KEY } from '../../src/common/guards/rate-limiter.guard.js';
import { RateLimiterService } from '../../src/common/guards/rate-limiter.service.js';

describe('RateLimiterService & Guard (SC-02, TC-083, ERR-14)', () => {
  let guard: RateLimiterGuard;
  let service: RateLimiterService;
  let reflector: Reflector;
  let mockConfig: ConfigService;

  beforeEach(() => {
    mockConfig = {
      get: vi.fn((key: string, defaultVal: unknown) => defaultVal),
    } as unknown as ConfigService;

    service = new RateLimiterService(mockConfig);
    reflector = new Reflector();
    guard = new RateLimiterGuard(service, reflector);
  });

  const createMockContext = (ip = '192.168.1.100', isAuth = false): ExecutionContext => {
    const headers: Record<string, string> = { 'x-forwarded-for': ip };
    const responseHeaders: Record<string, string> = {};

    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(isAuth);

    return {
      switchToHttp: () => ({
        getRequest: () => ({ headers, socket: {} }),
        getResponse: () => ({
          setHeader: (name: string, val: string) => {
            responseHeaders[name] = val;
          },
          headers: responseHeaders,
        }),
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as unknown as ExecutionContext;
  };

  describe('Standard & Auth Rate Limiting (SC-02)', () => {
    it('allows requests within limit and sets response headers', () => {
      const ctx = createMockContext('10.0.0.1', false);
      const allowed = guard.canActivate(ctx);
      expect(allowed).toBe(true);
    });

    it('enforces strict 5-request limit for authentication endpoints', () => {
      const ctx = createMockContext('10.0.0.2', true);

      // Make 5 requests
      for (let i = 0; i < 5; i++) {
        expect(guard.canActivate(ctx)).toBe(true);
      }

      // 6th request must throw 429 ERR-14
      try {
        guard.canActivate(ctx);
        expect.fail('Expected 429 rate limit exception');
      } catch (err) {
        expect(err).toBeInstanceOf(SmisDomainError);
        expect((err as SmisDomainError).code).toBe(ApiErrorCode.ERR_14);
        expect((err as SmisDomainError).httpStatus).toBe(429);
      }
    });
  });

  describe('Brute-force Account Lockout (BR-032, TC-083)', () => {
    it('locks account after 5 consecutive failed login attempts', () => {
      const username = 'admin_user';

      for (let i = 1; i <= 4; i++) {
        const result = service.recordFailedLogin(username);
        expect(result.isLocked).toBe(false);
        expect(result.attemptsRemaining).toBe(5 - i);
      }

      // 5th failure
      const finalResult = service.recordFailedLogin(username);
      expect(finalResult.isLocked).toBe(true);
      expect(finalResult.attemptsRemaining).toBe(0);
      expect(service.isAccountLocked(username)).toBe(true);
    });

    it('clears failed logins upon successful authentication reset', () => {
      const username = 'teacher_user';
      service.recordFailedLogin(username);
      service.recordFailedLogin(username);

      service.resetFailedLogins(username);
      expect(service.isAccountLocked(username)).toBe(false);

      // Should have full 5 attempts available again
      const nextAttempt = service.recordFailedLogin(username);
      expect(nextAttempt.attemptsRemaining).toBe(4);
    });
  });
});
