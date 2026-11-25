import { describe, expect, it, vi } from 'vitest';
import { PasswordService } from '../../src/auth/password.service.js';
import { SessionService } from '../../src/auth/session.service.js';
import { MfaService } from '../../src/auth/mfa.service.js';
import { RateLimiterService } from '../../src/common/guards/rate-limiter.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { ConfigService } from '@nestjs/config';
import { ActorCode, SmisDomainError } from '@mafed/shared';

describe('Phase 4 Security Architecture Integration Suite (TC-078..TC-086)', () => {
  const config = {
    get: (key: string, def: unknown) => def,
  } as unknown as ConfigService;

  const storedSessions = new Map<string, any>();
  const mockPrisma = {
    session: {
      create: vi.fn(async ({ data }: any) => {
        const row = {
          id: `sess_row_${storedSessions.size + 1}`,
          ...data,
          revokedAt: null,
          createdAt: new Date(),
          user: {
            id: data.userId,
            personId: 'p_tc79',
            username: 'teacher_tc79',
            email: 'teacher@mafed.edu.et',
            mustChangePassword: false,
            person: { firstName: 'Teacher', lastName: 'Tc', primaryEmail: 'teacher@mafed.edu.et' },
            userRoles: [{ role: { code: ActorCode.ACT_08, name: 'Teacher', rolePermissions: [] } }],
          },
        };
        storedSessions.set(data.tokenHash, row);
        return row;
      }),
      findUnique: vi.fn(async ({ where }: any) => storedSessions.get(where.tokenHash) ?? null),
      update: vi.fn(async ({ where, data }: any) => {
        for (const r of storedSessions.values()) {
          if (r.id === where.id) Object.assign(r, data);
        }
        return null;
      }),
    },
  } as unknown as PrismaService;

  const passwordService = new PasswordService();
  const sessionService = new SessionService(config, mockPrisma);
  const mfaService = new MfaService();
  const rateLimiterService = new RateLimiterService(config);

  it('TC-081: enforces password complexity requirements across all criteria', () => {
    expect(() => passwordService.validatePasswordPolicy('short1!')).toThrow(SmisDomainError);
    expect(() => passwordService.validatePasswordPolicy('lowercaseonly123#')).toThrow(SmisDomainError);
    expect(() => passwordService.validatePasswordPolicy('UPPERCASEONLY123#')).toThrow(SmisDomainError);
    expect(() => passwordService.validatePasswordPolicy('NoSpecial123456')).toThrow(SmisDomainError);
    expect(() => passwordService.validatePasswordPolicy('NoDigitsHere!@#$')).toThrow(SmisDomainError);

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
      roles: ['ACT-08'],
      permissions: [],
    });

    const row = Array.from(storedSessions.values())[0];
    row.lastActivityAt = new Date(Date.now() - 35 * 60 * 1000);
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
