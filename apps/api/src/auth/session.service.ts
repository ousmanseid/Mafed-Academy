import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import type { CookieOptions } from 'express';
import { ActorCode, Errors } from '@mafed/shared';

export interface SmisSession {
  id: string;
  userId: string;
  personId: string;
  actorCode: ActorCode;
  roles: string[];
  permissions: string[];
  mfaVerified: boolean;
  createdAt: Date;
  lastActivityAt: Date;
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Enterprise Session Management Service
 * Source Authority: SC-09, SC-11, SR-01
 *
 * Rules:
 * - Cookie attributes: HttpOnly, Secure (prod), SameSite=Strict
 * - Maximum lifetime: 8 hours
 * - Idle timeout: 30 minutes
 * - Revocation on security events or explicit logout
 */
@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);
  private readonly sessions = new Map<string, SmisSession>();
  private readonly maxAgeMs = 8 * 60 * 60 * 1000; // 8 hours (SR-01)
  private readonly idleTimeoutMs = 30 * 60 * 1000; // 30 minutes (SR-01)

  constructor(private readonly config: ConfigService) {}

  /**
   * Generates production-hardened cookie configuration (SC-09, SC-11)
   */
  getCookieOptions(): CookieOptions {
    const isProduction = this.config.get<string>('NODE_ENV') === 'production';

    return {
      httpOnly: true, // SC-11: Prevent client-side JS access (mitigate XSS)
      secure: isProduction, // HTTPS only in production
      sameSite: 'strict', // SC-09: Prevent CSRF cookie attachment on cross-site requests
      maxAge: this.maxAgeMs,
      path: '/',
      signed: true,
    };
  }

  /**
   * Creates a new authenticated session
   */
  async createSession(params: {
    userId: string;
    personId: string;
    actorCode: ActorCode;
    roles: string[];
    permissions: string[];
    mfaVerified?: boolean;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<SmisSession> {
    const sessionId = `sess_${randomBytes(24).toString('hex')}`;
    const now = new Date();

    const session: SmisSession = {
      id: sessionId,
      userId: params.userId,
      personId: params.personId,
      actorCode: params.actorCode,
      roles: params.roles,
      permissions: params.permissions,
      mfaVerified: params.mfaVerified ?? false,
      createdAt: now,
      lastActivityAt: now,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    };

    this.sessions.set(sessionId, session);
    return session;
  }

  /**
   * Retrieves and updates the activity timestamp of a valid session
   */
  async getSession(sessionId: string): Promise<SmisSession> {
    const session = this.sessions.get(sessionId);

    if (!session) {
      throw Errors.unauthorized('Invalid or expired session. Please log in.');
    }

    const now = new Date();

    // Check absolute expiration (8 hours)
    if (now.getTime() - session.createdAt.getTime() > this.maxAgeMs) {
      this.sessions.delete(sessionId);
      throw Errors.unauthorized('Session has exceeded maximum allowable duration (8 hours).');
    }

    // Check idle timeout (30 minutes)
    if (now.getTime() - session.lastActivityAt.getTime() > this.idleTimeoutMs) {
      this.sessions.delete(sessionId);
      throw Errors.unauthorized('Session expired due to inactivity (30 minutes).');
    }

    // Touch last activity
    session.lastActivityAt = now;
    return session;
  }

  /**
   * Revokes a single session (Logout)
   */
  async revokeSession(sessionId: string): Promise<void> {
    this.sessions.delete(sessionId);
  }

  /**
   * Revokes all active sessions for a specific user (Password reset, security lockout)
   */
  async revokeAllUserSessions(userId: string): Promise<number> {
    let count = 0;
    for (const [id, session] of this.sessions.entries()) {
      if (session.userId === userId) {
        this.sessions.delete(id);
        count++;
      }
    }
    this.logger.log(`Revoked ${count} active session(s) for user ${userId}`);
    return count;
  }
}
