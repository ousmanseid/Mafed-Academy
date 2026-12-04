import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'node:crypto';
import type { CookieOptions } from 'express';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';

export interface ActiveAppointmentSummary {
  id: string;
  employeeId: string;
  appointmentType: string;
  departmentId?: string | null;
  gradeId?: string | null;
  sectionId?: string | null;
  startDate: Date;
  endDate: Date;
  status: string;
}

export interface SmisSession {
  id: string;
  sessionRecordId?: string;
  userId: string;
  personId: string;
  username?: string;
  name?: string;
  email?: string;
  actorCode: ActorCode;
  roleTitle?: string;
  roles: string[];
  permissions: string[];
  appointments?: ActiveAppointmentSummary[];
  dashboardUrl?: string;
  mustChangePassword?: boolean;
  /** Live user_account.status, read in the same request as the session (lets the guard skip a query). */
  accountStatus?: string;
  mfaVerified: boolean;
  createdAt: Date;
  lastActivityAt: Date;
  expiresAt?: Date;
  ipAddress?: string;
  userAgent?: string;
}

const ROLE_DASHBOARD_MAP: Record<string, string> = {
  [ActorCode.ACT_01]: '/admin/super',
  [ActorCode.ACT_02]: '/admin',
  [ActorCode.ACT_03]: '/director',
  [ActorCode.ACT_04]: '/registrar',
  [ActorCode.ACT_05]: '/admissions/portal',
  [ActorCode.ACT_06]: '/hr',
  [ActorCode.ACT_07]: '/finance',
  [ActorCode.ACT_08]: '/teacher',
  // P-2 & Master Prompt §1: Dept Head & Head of Grade operate inside the Teacher Dashboard
  [ActorCode.ACT_09]: '/teacher',
  [ActorCode.ACT_10]: '/teacher',
  [ActorCode.ACT_11]: '/student',
  [ActorCode.ACT_12]: '/parent',
  [ActorCode.ACT_13]: '/applicant',
  [ActorCode.ACT_14]: '/it-support',
  [ActorCode.ACT_15]: '/board',
  [ActorCode.ACT_16]: '/auditor',
};

/**
 * Enterprise Persistent PostgreSQL Session Management Service
 * Source Authority: SC-09, SC-11, SR-01
 *
 * Rules:
 * - Stored in PostgreSQL `session` table as SHA-256 `tokenHash` (never plain token in DB)
 * - Cookie attributes: HttpOnly, Secure (prod), SameSite=Strict, Signed
 * - Maximum lifetime: 8 hours
 * - Idle timeout: 30 minutes
 * - Revocation persists across server restarts
 */
@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);
  private readonly maxAgeMs = 8 * 60 * 60 * 1000; // 8 hours (SR-01)
  private readonly idleTimeoutMs = 30 * 60 * 1000; // 30 minutes (SR-01)
  /**
   * Performance: dashboards fire many parallel API calls with the same session cookie. Each
   * resolution costs ~10 sequential PostgreSQL round-trips (session → user → person → roles →
   * permissions → appointments + an activity write). We collapse concurrent resolutions of the
   * same token into one promise and reuse the resolved session for a few seconds. Revocations in
   * this process clear the cache immediately; account status is still re-checked by the guard
   * on every request.
   */
  private readonly resolvedCacheTtlMs = 5_000;
  /** lastActivityAt is persisted at most once per interval (idle timeout granularity: 30 min). */
  private readonly activityTouchIntervalMs = 60_000;
  private readonly resolvedCache = new Map<
    string,
    { session: SmisSession; cachedAt: number; roleFingerprint: string }
  >();
  private readonly inFlight = new Map<string, Promise<{ session: SmisSession; roleFingerprint: string }>>();
  /** Bumped on every revocation so results resolved before it are never cached afterwards. */
  private invalidationEpoch = 0;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) { }

  private hashToken(sessionToken: string): string {
    return createHash('sha256').update(sessionToken).digest('hex');
  }

  private withDbRetry<T>(op: () => Promise<T>): Promise<T> {
    return typeof (this.prisma as any).withRetry === 'function'
      ? this.prisma.withRetry(op, 2)
      : op();
  }

  /**
   * Generates production-hardened cookie configuration (SC-09, SC-11)
   */
  getCookieOptions(): CookieOptions {
    const isProduction = this.config.get<string>('NODE_ENV') === 'production';

    return {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'strict',
      maxAge: this.maxAgeMs,
      path: '/',
      signed: true,
    };
  }

  /**
   * Creates a persistent authenticated session in PostgreSQL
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
    mustChangePassword?: boolean;
    username?: string;
    name?: string;
    email?: string;
    roleTitle?: string;
  }): Promise<SmisSession> {
    const sessionToken = `sess_${randomBytes(24).toString('hex')}`;
    const tokenHash = this.hashToken(sessionToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.maxAgeMs);

    const record = await this.withDbRetry(() =>
      this.prisma.session.create({
        data: {
          userId: params.userId,
          tokenHash,
          ipAddress: params.ipAddress ? params.ipAddress.slice(0, 45) : null,
          userAgent: params.userAgent ?? null,
          expiresAt,
          lastActivityAt: now,
          revokeReason: params.mfaVerified === false ? 'MFA_PENDING' : null,
        },
      }),
    );

    return {
      id: sessionToken,
      sessionRecordId: record.id,
      userId: params.userId,
      personId: params.personId,
      username: params.username,
      name: params.name,
      email: params.email,
      actorCode: params.actorCode,
      roleTitle: params.roleTitle,
      roles: params.roles,
      permissions: params.permissions,
      dashboardUrl: ROLE_DASHBOARD_MAP[params.actorCode] || '/dashboard',
      mustChangePassword: params.mustChangePassword ?? false,
      mfaVerified: params.mfaVerified ?? true,
      createdAt: record.createdAt,
      lastActivityAt: record.lastActivityAt,
      expiresAt: record.expiresAt,
      ipAddress: record.ipAddress ?? undefined,
      userAgent: record.userAgent ?? undefined,
    };
  }

  /**
   * Retrieves active session from PostgreSQL, enforces 8h absolute and 30m idle expiry,
   * and updates lastActivityAt cleanly.
   */
  async getSession(sessionToken: string): Promise<SmisSession> {
    if (!sessionToken || typeof sessionToken !== 'string') {
      throw Errors.unauthorized('Invalid or expired session. Please log in.');
    }

    const tokenHash = this.hashToken(sessionToken);
    const nowMs = Date.now();
    const cached = this.resolvedCache.get(tokenHash);
    if (cached) {
      const expiresAtMs = cached.session.expiresAt?.getTime() ?? 0;
      if (nowMs - cached.cachedAt <= this.resolvedCacheTtlMs && nowMs < expiresAtMs) {
        // Cross-instance consistency: one indexed query confirms the session is still live in
        // PostgreSQL (logout / revocation / password-rotation / suspension / role change on ANY
        // API instance takes effect immediately) without re-resolving the whole session.
        const live = await this.readLiveSessionState(tokenHash);
        if (!live || live.revokedAt) {
          this.resolvedCache.delete(tokenHash);
          throw Errors.unauthorized('Invalid or expired session. Please log in.');
        }
        if (live.roleFingerprint === cached.roleFingerprint) {
          return {
            ...cached.session,
            accountStatus: live.status,
            mustChangePassword: live.mustChangePassword,
            mfaVerified: live.revokeReason !== 'MFA_PENDING',
            lastActivityAt: new Date(nowMs),
          };
        }
        // Role assignments changed: fall through to a full re-resolution.
      }
      this.resolvedCache.delete(tokenHash);
    }

    const pending = this.inFlight.get(tokenHash);
    if (pending) {
      return pending.then((resolved) => ({ ...resolved.session }));
    }

    const epochAtStart = this.invalidationEpoch;
    const resolution = this.resolveSessionFromDatabase(sessionToken, tokenHash);
    this.inFlight.set(tokenHash, resolution);
    try {
      const { session, roleFingerprint } = await resolution;
      if (epochAtStart === this.invalidationEpoch) {
        this.pruneResolvedCache(nowMs);
        this.resolvedCache.set(tokenHash, { session, roleFingerprint, cachedAt: Date.now() });
      }
      return { ...session };
    } finally {
      if (this.inFlight.get(tokenHash) === resolution) {
        this.inFlight.delete(tokenHash);
      }
    }
  }

  private pruneResolvedCache(nowMs: number): void {
    if (this.resolvedCache.size < 500) return;
    for (const [key, entry] of this.resolvedCache) {
      if (nowMs - entry.cachedAt > this.resolvedCacheTtlMs) this.resolvedCache.delete(key);
    }
  }

  private invalidateResolvedSessions(predicate: (tokenHash: string, session: SmisSession) => boolean): void {
    this.invalidationEpoch++;
    this.inFlight.clear();
    for (const [key, entry] of this.resolvedCache) {
      if (predicate(key, entry.session)) this.resolvedCache.delete(key);
    }
  }

  /** Clears this process's cached session resolutions for a user (role/permission/account changes). */
  invalidateUserSessionCache(userId: string): void {
    this.invalidateResolvedSessions((_hash, session) => session.userId === userId);
  }

  /**
   * Single-round-trip live check used on cache hits: session revocation/MFA state, account status
   * and a fingerprint of the user's active role assignments.
   */
  private async readLiveSessionState(tokenHash: string): Promise<{
    revokedAt: Date | null;
    revokeReason: string | null;
    status: string;
    mustChangePassword: boolean;
    roleFingerprint: string;
  } | null> {
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const rows = await this.withDbRetry(() =>
        this.prisma.$queryRaw<
          Array<{
            revoked_at: Date | null;
            revoke_reason: string | null;
            status: string;
            must_change_password: boolean;
            role_fingerprint: string | null;
          }>
        >`SELECT s.revoked_at, s.revoke_reason, u.status, u.must_change_password,
                 (SELECT string_agg(ur.id::text, ',' ORDER BY ur.id)
                    FROM user_role ur
                   WHERE ur.user_id = u.id AND ur.revoked_at IS NULL) AS role_fingerprint
            FROM session s
            JOIN user_account u ON u.id = s.user_id
           WHERE s.token_hash = ${tokenHash}
           LIMIT 1`,
      );
      const row = rows[0];
      if (!row) return null;
      return {
        revokedAt: row.revoked_at,
        revokeReason: row.revoke_reason,
        status: row.status,
        mustChangePassword: Boolean(row.must_change_password),
        roleFingerprint: row.role_fingerprint ?? '',
      };
    }
    // Fallback for clients without raw query support (e.g. unit-test doubles).
    const record: any = await this.withDbRetry(() =>
      this.prisma.session.findUnique({
        where: { tokenHash },
        include: { user: { include: { userRoles: { where: { revokedAt: null } } } } },
      }),
    );
    if (!record) return null;
    return {
      revokedAt: record.revokedAt ?? null,
      revokeReason: record.revokeReason ?? null,
      status: record.user?.status ?? 'Active',
      mustChangePassword: Boolean(record.user?.mustChangePassword),
      roleFingerprint: this.roleFingerprintOf(record.user?.userRoles),
    };
  }

  private roleFingerprintOf(userRoles: Array<{ id?: string }> | undefined): string {
    return (userRoles ?? [])
      .map((ur) => String(ur.id ?? ''))
      .sort()
      .join(',');
  }

  private async resolveSessionFromDatabase(
    sessionToken: string,
    tokenHash: string,
  ): Promise<{ session: SmisSession; roleFingerprint: string }> {
    const lookupSession = () =>
      this.prisma.session.findUnique({
        where: { tokenHash },
        include: {
          user: {
            include: {
              person: true,
              userRoles: {
                where: { revokedAt: null },
                orderBy: { assignedAt: 'asc' },
                include: {
                  role: {
                    include: {
                      rolePermissions: {
                        include: { permission: true },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });
    const record = await this.withDbRetry(lookupSession);

    if (!record || record.revokedAt) {
      throw Errors.unauthorized('Invalid or expired session. Please log in.');
    }

    const now = new Date();

    if (
      now.getTime() > record.expiresAt.getTime() ||
      now.getTime() - record.createdAt.getTime() > this.maxAgeMs
    ) {
      await this.withDbRetry(() =>
        this.prisma.session.update({
          where: { id: record.id },
          data: { revokedAt: now, revokeReason: 'ExpiredMaxAge' },
        }),
      );
      throw Errors.unauthorized('Session has exceeded maximum allowable duration (8 hours).');
    }

    if (now.getTime() - record.lastActivityAt.getTime() > this.idleTimeoutMs) {
      await this.withDbRetry(() =>
        this.prisma.session.update({
          where: { id: record.id },
          data: { revokedAt: now, revokeReason: 'IdleTimeout' },
        }),
      );
      throw Errors.unauthorized('Session expired due to inactivity (30 minutes).');
    }

    // Idle-timeout bookkeeping: persist activity at most once per minute instead of on every request.
    if (now.getTime() - record.lastActivityAt.getTime() >= this.activityTouchIntervalMs) {
      await this.withDbRetry(() =>
        this.prisma.session.update({
          where: { id: record.id },
          data: { lastActivityAt: now },
        }),
      );
    }

    const user = record.user;
    const activeRoles = user.userRoles ?? [];
    const primaryRole = activeRoles[0]?.role;
    const actorCode = primaryRole?.code as ActorCode | undefined;
    if (!actorCode) {
      throw Errors.forbidden('User account has no active institutional role.', 'NO_ACTIVE_ROLE');
    }

    // One query for all of the person's appointments (usually 0–3 rows): yields both the active
    // set and the "has any appointment" gate that previously needed a second COUNT round-trip.
    const allAppointments: ActiveAppointmentSummary[] = this.prisma.appointment?.findMany
      ? await this.withDbRetry(() =>
          this.prisma.appointment.findMany({
            where: {
              employee: { personId: user.personId },
            },
            select: {
              id: true,
              employeeId: true,
              appointmentType: true,
              departmentId: true,
              gradeId: true,
              sectionId: true,
              startDate: true,
              endDate: true,
              status: true,
            },
          }),
        )
      : [];
    const activeAppointments = allAppointments.filter(
      (apt) =>
        apt.status === 'Active' &&
        new Date(apt.startDate).getTime() <= now.getTime() &&
        new Date(apt.endDate).getTime() >= now.getTime(),
    );

    const appointedRoleSet = new Set<string>();
    const appointedRoleCodes: string[] = [];
    for (const apt of activeAppointments) {
      if (apt.appointmentType === 'DepartmentHead') {
        appointedRoleSet.add(ActorCode.ACT_09);
        appointedRoleCodes.push(ActorCode.ACT_09);
      } else if (apt.appointmentType === 'HeadOfGrade') {
        appointedRoleSet.add(ActorCode.ACT_10);
        appointedRoleCodes.push(ActorCode.ACT_10);
      }
    }

    const hasTeacherRole = activeRoles.some((ur) => ur.role.code === ActorCode.ACT_08);
    const appointmentCount = allAppointments.length;
    const gateLeadershipRolesByAppointment = hasTeacherRole || appointmentCount > 0;

    const effectiveUserRoles = gateLeadershipRolesByAppointment
      ? activeRoles.filter((ur) => {
          const code = ur.role.code;
          if (code === ActorCode.ACT_09 || code === ActorCode.ACT_10) {
            return appointedRoleSet.has(code);
          }
          return true;
        })
      : activeRoles;

    const roleSet = new Set<string>([
      ...effectiveUserRoles.map((ur) => ur.role.code),
      ...appointedRoleCodes,
    ]);

    const permissionSet = new Set<string>(
      effectiveUserRoles.flatMap((ur) =>
        (ur.role?.rolePermissions ?? []).map((rp) => rp.permission.code),
      ),
    );

    if (appointedRoleCodes.length > 0 && this.prisma.role?.findMany) {
      const appointedRoles = await this.withDbRetry(() =>
        this.prisma.role.findMany({
          where: { code: { in: appointedRoleCodes } },
          include: { rolePermissions: { include: { permission: true } } },
        }),
      );
      for (const r of appointedRoles) {
        for (const rp of r.rolePermissions ?? []) {
          permissionSet.add(rp.permission.code);
        }
      }
    }

    const permissions = Array.from(permissionSet);
    const firstName = user.person?.firstName ?? '';
    const lastName = user.person?.lastName ?? '';
    const name = `${firstName} ${lastName}`.trim() || user.username;

    const session: SmisSession = {
      id: sessionToken,
      sessionRecordId: record.id,
      userId: user.id,
      personId: user.personId,
      username: user.username,
      name,
      email: user.email || user.person?.primaryEmail || '',
      actorCode,
      roleTitle: primaryRole?.name || 'Institutional Staff',
      roles: Array.from(roleSet),
      permissions,
      appointments: activeAppointments,
      dashboardUrl: ROLE_DASHBOARD_MAP[actorCode] || '/dashboard',
      mustChangePassword: Boolean(user.mustChangePassword),
      accountStatus: (user as { status?: string }).status,
      mfaVerified: record.revokeReason !== 'MFA_PENDING',
      createdAt: record.createdAt,
      lastActivityAt: now,
      expiresAt: record.expiresAt,
      ipAddress: record.ipAddress ?? undefined,
      userAgent: record.userAgent ?? undefined,
    };
    return { session, roleFingerprint: this.roleFingerprintOf(activeRoles as Array<{ id?: string }>) };
  }

  /**
   * Revokes a single session by raw token (Logout)
   */
  async revokeSession(sessionToken: string, reason = 'UserLogout'): Promise<void> {
    if (!sessionToken) return;
    const tokenHash = this.hashToken(sessionToken);
    this.invalidateResolvedSessions((hash) => hash === tokenHash);
    await this.prisma.session.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: reason },
    });
  }

  /**
   * Revokes a session by DB row UUID (Super Admin / IT Support console)
   */
  async revokeSessionById(sessionId: string, reason = 'AdminRevoked'): Promise<void> {
    this.invalidateResolvedSessions((_hash, session) => session.sessionRecordId === sessionId);
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: reason },
    });
  }

  /**
   * Lists currently active sessions for Super Admin telemetry & revocation
   */
  async listActiveSessions() {
    const now = new Date();
    const idleCutoff = new Date(now.getTime() - this.idleTimeoutMs);
    const rows = await this.prisma.session.findMany({
      where: {
        revokedAt: null,
        expiresAt: { gt: now },
        lastActivityAt: { gt: idleCutoff },
      },
      orderBy: { lastActivityAt: 'desc' },
      take: 200,
      include: {
        user: {
          select: {
            id: true,
            username: true,
            email: true,
            status: true,
            person: { select: { firstName: true, lastName: true } },
            userRoles: {
              where: { revokedAt: null },
              include: { role: { select: { code: true, name: true } } },
            },
          },
        },
      },
    });

    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      username: row.user.username,
      fullName:
        `${row.user.person?.firstName ?? ''} ${row.user.person?.lastName ?? ''}`.trim() ||
        row.user.username,
      email: row.user.email,
      actorCode: row.user.userRoles[0]?.role?.code ?? null,
      roleName: row.user.userRoles[0]?.role?.name ?? null,
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
      createdAt: row.createdAt,
      lastActivityAt: row.lastActivityAt,
      expiresAt: row.expiresAt,
    }));
  }

  /**
   * Revokes all active sessions for a specific user (Password reset, suspension, lockout)
   */
  async revokeAllUserSessions(
    userId: string,
    reason = 'SecurityEvent',
    exceptSessionToken?: string,
  ): Promise<number> {
    const excludeHash = exceptSessionToken ? this.hashToken(exceptSessionToken) : undefined;
    // Drop every cached resolution for the user (including the kept session) so changed account
    // state such as mustChangePassword is re-read from PostgreSQL on the next request.
    this.invalidateUserSessionCache(userId);
    const result = await this.prisma.session.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(excludeHash ? { tokenHash: { not: excludeHash } } : {}),
      },
      data: {
        revokedAt: new Date(),
        revokeReason: reason,
      },
    });
    this.logger.log(`Revoked ${result.count} active session(s) for user ${userId}`);
    return result.count;
  }
}
