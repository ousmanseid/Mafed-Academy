import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AuthController } from '../../src/auth/auth.controller.js';
import { PasswordService } from '../../src/auth/password.service.js';
import { SessionService, type SmisSession } from '../../src/auth/session.service.js';
import { MfaService } from '../../src/auth/mfa.service.js';
import { RateLimiterService } from '../../src/common/guards/rate-limiter.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { ActorCode, SmisDomainError } from '@mafed/shared';
import type { Request, Response } from 'express';

describe('AuthController Login & Session Endpoints (UC-01..04, SC-02, SC-11)', () => {
  let controller: AuthController;
  let mockPassword: PasswordService;
  let mockSession: SessionService;
  let mockMfa: MfaService;
  let mockRateLimiter: RateLimiterService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  beforeEach(() => {
    mockPassword = {
      verify: vi.fn(),
    } as unknown as PasswordService;

    mockSession = {
      createSession: vi.fn().mockResolvedValue({
        id: 'sess_new_123',
        userId: 'u_1',
        actorCode: ActorCode.ACT_01,
      }),
      revokeSession: vi.fn().mockResolvedValue(undefined),
      getCookieOptions: vi.fn().mockReturnValue({ httpOnly: true }),
    } as unknown as SessionService;

    mockMfa = {} as unknown as MfaService;

    mockRateLimiter = {
      isAccountLocked: vi.fn().mockReturnValue(false),
      recordFailedLogin: vi.fn().mockReturnValue({ isLocked: false, attemptsRemaining: 4 }),
      resetFailedLogins: vi.fn(),
    } as unknown as RateLimiterService;

    mockPrisma = {
      userAccount: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
      loginHistory: { create: vi.fn() },
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    controller = new AuthController(
      mockPassword,
      mockSession,
      mockMfa,
      mockRateLimiter,
      mockPrisma,
      mockAudit,
    );
  });

  const createReqRes = () => {
    const req = {
      ip: '127.0.0.1',
      headers: { 'user-agent': 'Vitest-Test-Agent' },
    } as unknown as Request;

    const cookieMock = vi.fn();
    const clearCookieMock = vi.fn();

    const res = {
      cookie: cookieMock,
      clearCookie: clearCookieMock,
    } as unknown as Response;

    return { req, res, cookieMock, clearCookieMock };
  };

  it('rejects login when account is locked by brute force protection (BR-032)', async () => {
    vi.spyOn(mockRateLimiter, 'isAccountLocked').mockReturnValue(true);
    const { req, res } = createReqRes();

    try {
      await controller.login({ identifier: 'locked_admin', password: 'Password123!#' }, req, res);
      expect.fail('Expected locked account error');
    } catch (err) {
      expect(err).toBeInstanceOf(SmisDomainError);
      expect((err as SmisDomainError).subCode).toBe('ACCOUNT_LOCKED');
    }
  });

  it('authenticates valid credentials, sets HttpOnly cookie, and writes audit record', async () => {
    vi.spyOn(mockPrisma.userAccount, 'findFirst').mockResolvedValue({
      id: 'u_valid',
      username: 'admin',
      status: 'Active',
      passwordHash: 'argon_hash',
      actorCode: ActorCode.ACT_01,
      personId: 'person_admin',
      mfaEnabled: false,
    } as never);

    vi.spyOn(mockPassword, 'verify').mockResolvedValue(true);

    const { req, res, cookieMock } = createReqRes();

    const result = await controller.login(
      { identifier: 'admin', password: 'Password123!#' },
      req,
      res,
    );

    expect(result.requiresMfa).toBe(false);
    expect(result.user?.username).toBe('admin');
    expect(cookieMock).toHaveBeenCalledWith('mafed_session', 'sess_new_123', expect.any(Object));
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: 'UserAccount', action: 'LOGIN' }),
    );
  });

  it('revokes session and clears cookie on logout', async () => {
    const { res, clearCookieMock } = createReqRes();
    const mockUserSession: SmisSession = {
      id: 'sess_to_logout',
      userId: 'u_user',
      personId: 'p_user',
      actorCode: ActorCode.ACT_08,
      roles: ['Teacher'],
      permissions: [],
      mfaVerified: true,
      createdAt: new Date(),
      lastActivityAt: new Date(),
    };

    const result = await controller.logout(mockUserSession, res);

    expect(result.success).toBe(true);
    expect(mockSession.revokeSession).toHaveBeenCalledWith('sess_to_logout', 'ExplicitLogout');
    expect(clearCookieMock).toHaveBeenCalledWith('mafed_session', { path: '/' });
  });

  it('logout is reachable without a valid session and still clears a stale cookie (no 401 loop)', async () => {
    const { IS_PUBLIC_KEY } = await import('../../src/auth/decorators/auth.decorators.js');
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, AuthController.prototype.logout)).toBe(true);

    const { res, clearCookieMock } = createReqRes();
    const result = await controller.logout(undefined as unknown as SmisSession, res);

    expect(result.success).toBe(true);
    expect(mockSession.revokeSession).not.toHaveBeenCalled();
    expect(clearCookieMock).toHaveBeenCalledWith('mafed_session', { path: '/' });
  });
});
