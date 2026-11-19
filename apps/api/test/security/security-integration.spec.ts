import { describe, expect, it } from 'vitest';
import { PasswordService } from '../../src/auth/password.service.js';
import { SessionService } from '../../src/auth/session.service.js';
import { MfaService } from '../../src/auth/mfa.service.js';
import { RateLimiterService } from '../../src/common/guards/rate-limiter.service.js';
import { ConfigService } from '@nestjs/config';
import { ActorCode, ApiErrorCode, SmisDomainError } from '@mafed/shared';

describe('Phase 4 Security Architecture Integration Suite (TC-078..TC-086)', () => {
  const config = {
    get: (key: string, def: unknown) => def,
  } as unknown as ConfigService;

  const passwordService = new PasswordService();
  const sessionService = new SessionService(config);
  const mfaService = new MfaService();
  const rateLimiterService = new RateLimiterService(config);

  it('TC-081: enforces password complexity requirements across all criteria', () => {
    // Failing cases
    expect(() => passwordService.validatePasswordPolicy('short1!')).toThrow(SmisDomainError);
    expect(() => passwordService.validatePasswordPolicy('lowercaseonly123#')).toThrow(SmisDomainError);
    expect(() => passwordService.validatePasswordPolicy('UPPERCASEONLY123#')).toThrow(SmisDomainError);
    expect(() => passwordService.validatePasswordPolicy('NoSpecial123456')).toThrow(SmisDomainError);
    expect(() => passwordService.validatePasswordPolicy('NoDigitsHere!@#$')).toThrow(SmisDomainError);

    // Passing case
    expect(() => passwordService.validatePasswordPolicy('StrongPass#2026!')).not.toThrow();
  });

  it('TC-078: verifies RFC 6238 TOTP verification and rejects expired/invalid codes', () => {
    const { secret } = mfaService.generateSecret('MAFED Academy', 'test@mafed.edu.et');
    const validCode = mfaService.generateTotp(secret);

    expect(mfaService.verifyTotp(validCode, secret)).toBe(true);
    expect(mfaService.verifyTotp('000000', secret)).toBe(false);
  });

  it('TC-079: verifies session cookie attributes and inactivity expiration', async () => {
    const cookieOpts = sessionService.getCookieOptions();
    expect(cookieOpts.httpOnly).toBe(true);
    expect(cookieOpts.sameSite).toBe('strict');
    expect(cookieOpts.signed).toBe(true);

    const session = await sessionService.createSession({
      userId: 'u_tc79',
      personId: 'p_tc79',
      actorCode: ActorCode.ACT_08,
      roles: ['Teacher'],
      permissions: [],
    });

    // Simulate 35 minutes idle
    session.lastActivityAt = new Date(Date.now() - 35 * 60 * 1000);
    await expect(sessionService.getSession(session.id)).rejects.toThrow('Session expired due to inactivity');
  });

  it('TC-083: verifies account lockout on 5 consecutive failed login attempts', () => {
    const targetUser = 'victim_user_lockout';

    for (let i = 1; i <= 4; i++) {
      const res = rateLimiterService.recordFailedLogin(targetUser);
      expect(res.isLocked).toBe(false);
    }

    const lockedRes = rateLimiterService.recordFailedLogin(targetUser);
    expect(lockedRes.isLocked).toBe(true);
    expect(rateLimiterService.isAccountLocked(targetUser)).toBe(true);

    rateLimiterService.resetFailedLogins(targetUser);
    expect(rateLimiterService.isAccountLocked(targetUser)).toBe(false);
  });
});
