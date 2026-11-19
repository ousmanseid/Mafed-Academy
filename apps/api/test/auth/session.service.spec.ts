import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { SessionService } from '../../src/auth/session.service.js';
import { ActorCode, SmisDomainError } from '@mafed/shared';

describe('SessionService (SC-09, SC-11, SR-01)', () => {
  let service: SessionService;
  let mockConfig: ConfigService;

  beforeEach(() => {
    mockConfig = {
      get: vi.fn((key: string) => {
        if (key === 'NODE_ENV') return 'production';
        return undefined;
      }),
    } as unknown as ConfigService;

    service = new SessionService(mockConfig);
  });

  describe('Cookie Security Options (SC-09, SC-11)', () => {
    it('enforces HttpOnly, Secure in production, SameSite=Strict and signing', () => {
      const options = service.getCookieOptions();
      expect(options.httpOnly).toBe(true);
      expect(options.secure).toBe(true);
      expect(options.sameSite).toBe('strict');
      expect(options.signed).toBe(true);
      expect(options.maxAge).toBe(8 * 60 * 60 * 1000);
    });
  });

  describe('Session Lifecycle & Inactivity Timeout (SR-01)', () => {
    it('creates active session with valid parameters', async () => {
      const session = await service.createSession({
        userId: 'u_101',
        personId: 'p_101',
        actorCode: ActorCode.ACT_08,
        roles: ['Teacher'],
        permissions: ['record:attendance', 'submit:marks'],
      });

      expect(session.id).toMatch(/^sess_[0-9a-f]{48}$/);
      expect(session.userId).toBe('u_101');
      expect(session.actorCode).toBe(ActorCode.ACT_08);
    });

    it('retrieves active session and touches lastActivityAt', async () => {
      const created = await service.createSession({
        userId: 'u_101',
        personId: 'p_101',
        actorCode: ActorCode.ACT_08,
        roles: ['Teacher'],
        permissions: [],
      });

      const retrieved = await service.getSession(created.id);
      expect(retrieved.id).toBe(created.id);
      expect(retrieved.lastActivityAt.getTime()).toBeGreaterThanOrEqual(created.lastActivityAt.getTime());
    });

    it('enforces 30-minute idle inactivity timeout', async () => {
      const session = await service.createSession({
        userId: 'u_102',
        personId: 'p_102',
        actorCode: ActorCode.ACT_03,
        roles: ['Registrar'],
        permissions: [],
      });

      // Simulate 31 minutes of idle time
      session.lastActivityAt = new Date(Date.now() - 31 * 60 * 1000);

      await expect(service.getSession(session.id)).rejects.toThrow(SmisDomainError);
    });

    it('enforces 8-hour maximum session lifetime', async () => {
      const session = await service.createSession({
        userId: 'u_103',
        personId: 'p_103',
        actorCode: ActorCode.ACT_01,
        roles: ['Super Admin'],
        permissions: [],
      });

      // Simulate 8 hours + 1 minute of session existence
      session.createdAt = new Date(Date.now() - (8 * 60 + 1) * 60 * 1000);

      await expect(service.getSession(session.id)).rejects.toThrow(SmisDomainError);
    });

    it('revokes single session on logout', async () => {
      const session = await service.createSession({
        userId: 'u_104',
        personId: 'p_104',
        actorCode: ActorCode.ACT_10,
        roles: ['Parent'],
        permissions: [],
      });

      await service.revokeSession(session.id);
      await expect(service.getSession(session.id)).rejects.toThrow(SmisDomainError);
    });

    it('revokes all active sessions for a user upon security event', async () => {
      await service.createSession({
        userId: 'u_shared',
        personId: 'p_shared',
        actorCode: ActorCode.ACT_08,
        roles: ['Teacher'],
        permissions: [],
      });

      await service.createSession({
        userId: 'u_shared',
        personId: 'p_shared',
        actorCode: ActorCode.ACT_08,
        roles: ['Teacher'],
        permissions: [],
      });

      const revokedCount = await service.revokeAllUserSessions('u_shared');
      expect(revokedCount).toBe(2);
    });
  });
});
