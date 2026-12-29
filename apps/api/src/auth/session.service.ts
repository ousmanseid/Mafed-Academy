import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { normalizeIp } from '../config/client-ip.js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { CookieOptions } from 'express';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { isDateOnlyRangeActive } from '../common/date-only.js';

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
  phone?: string;
  department?: string;
  actorCode: ActorCode;
  roleTitle?: string;
  roles: string[];
  permissions: string[];
  appointments?: ActiveAppointmentSummary[];
  dashboardUrl?: string;
  mustChangePassword?: boolean;
  mfaEnabled?: boolean;
  lastLoginAt?: Date | null;
  /** Live user_account.status, read in the same request as the session (lets the guard skip a query). */
  accountStatus?: string;
  mfaVerified: boolean;
  /** An account restriction decided by the school is in force (governance). */
  restricted?: boolean;
  createdAt: Date;
  lastActivityAt: Date;
  expiresAt?: Date;
  ipAddress?: string;
  userAgent?: string;
}

/** Appointment columns carried on a resolved session. */
const SESSION_APPOINTMENT_SELECT = {
  id: true,
  employeeId: true,
  appointmentType: true,
  departmentId: true,
  gradeId: true,
  sectionId: true,
  startDate: true,
  endDate: true,
  status: true,
} as const;

/** Changes whenever the permissions of any role are edited (roles are saved by replacing their permission rows). */
/** Failed sign-ins lock the sign-in form (locked_until), not the person who is already signed in: otherwise anyone who
 *  knows a username could throw its owner out. A lock set by an administrator has no end time and does end sessions. */
const ACCOUNT_STATE_SQL = Prisma.sql`(CASE WHEN u.status = 'Locked' AND u.locked_until IS NOT NULL THEN 'Active' ELSE u.status END)`;
const RESTRICTED_SQL = Prisma.sql`EXISTS (SELECT 1 FROM account_restriction ar WHERE ar.user_id = u.id AND ar.status IN ('Active', 'Appealed'))`;
const PERMISSION_VERSION_SQL = Prisma.sql`(SELECT count(*)::text || '/' || COALESCE(max(rpv.granted_at)::text, '') FROM role_permission rpv)`;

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
  private readonly resolvedCacheTtlMs = 30_000;
  /**
   * A session resolved together with its access version (`permsFp`) is reused for longer: every request still reads
   * the live session, account, roles, appointments and permission version, and any difference resolves it again.
   * With only the 30 seconds above, everyone who read a page for half a minute paid a full resolution, and lost the
   * parallel confirmation, on the next click.
   */
  private readonly verifiedCacheTtlMs = 15 * 60_000;
  /** lastActivityAt is persisted at most once per interval (idle timeout granularity: 30 min). */
  private readonly activityTouchIntervalMs = 60_000;
  private readonly resolvedCache = new Map<
    string,
    { session: SmisSession; cachedAt: number; roleFingerprint: string; permsFp?: string }
  >();
  private readonly inFlight = new Map<string, Promise<{ session: SmisSession; roleFingerprint: string; permsFp?: string }>>();
  private readonly liveCheckInFlight = new Map<
    string,
    Promise<{
      sessionId: string;
      revokedAt: Date | null;
      revokeReason: string | null;
      expiresAt: Date | null;
      createdAt: Date | null;
      lastActivityAt: Date | null;
      status: string;
      mustChangePassword: boolean;
      roleFingerprint: string;
      permsFp?: string;
      username?: string;
      name?: string;
      email?: string;
      phone?: string;
      department?: string;
      mfaEnabled?: boolean;
      lastLoginAt?: Date | null;
    } | null>
  >();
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
    appointments?: ActiveAppointmentSummary[];
    accountStatus?: string;
    userRoleIds?: string[];
    seedResolvedCache?: boolean;
    mfaVerified?: boolean;
    ipAddress?: string;
    userAgent?: string;
    mustChangePassword?: boolean;
    username?: string;
    name?: string;
    email?: string;
    phone?: string;
    department?: string;
    roleTitle?: string;
    mfaEnabled?: boolean;
    lastLoginAt?: Date | null;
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
          ipAddress: normalizeIp(params.ipAddress),
          userAgent: params.userAgent ?? null,
          expiresAt,
          lastActivityAt: now,
          revokeReason: params.mfaVerified === false ? 'MFA_PENDING' : null,
        },
      }),
    );

    return this.buildAndCacheSession({
      sessionToken,
      tokenHash,
      sessionRecordId: record.id,
      createdAt: record.createdAt,
      lastActivityAt: record.lastActivityAt,
      expiresAt: record.expiresAt,
      ipAddress: record.ipAddress ?? undefined,
      userAgent: record.userAgent ?? undefined,
      params,
    });
  }

  /**
   * Seeds the in-memory session cache when the caller persisted the session row inside an
   * atomic login CTE, saving an extra database round-trip on immediate redirects.
   */
  seedPrecreatedSession(params: {
    sessionToken: string;
    tokenHash: string;
    sessionRecordId: string;
    createdAt: Date;
    lastActivityAt: Date;
    expiresAt: Date;
    userId: string;
    personId: string;
    actorCode: ActorCode;
    roles: string[];
    permissions: string[];
    appointments?: ActiveAppointmentSummary[];
    accountStatus?: string;
    userRoleIds?: string[];
    mfaVerified?: boolean;
    ipAddress?: string;
    userAgent?: string;
    mustChangePassword?: boolean;
    username?: string;
    name?: string;
    email?: string;
    phone?: string;
    department?: string;
    roleTitle?: string;
    mfaEnabled?: boolean;
    lastLoginAt?: Date | null;
  }): SmisSession {
    return this.buildAndCacheSession({
      sessionToken: params.sessionToken,
      tokenHash: params.tokenHash,
      sessionRecordId: params.sessionRecordId,
      createdAt: params.createdAt,
      lastActivityAt: params.lastActivityAt,
      expiresAt: params.expiresAt,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      params: { ...params, seedResolvedCache: true },
    });
  }

  private buildAndCacheSession(args: {
    sessionToken: string;
    tokenHash: string;
    sessionRecordId: string;
    createdAt: Date;
    lastActivityAt: Date;
    expiresAt: Date;
    ipAddress?: string;
    userAgent?: string;
    params: {
      userId: string;
      personId: string;
      actorCode: ActorCode;
      roles: string[];
      permissions: string[];
      appointments?: ActiveAppointmentSummary[];
      accountStatus?: string;
      userRoleIds?: string[];
      seedResolvedCache?: boolean;
      mfaVerified?: boolean;
      mustChangePassword?: boolean;
      username?: string;
      name?: string;
      email?: string;
      phone?: string;
      department?: string;
      roleTitle?: string;
      mfaEnabled?: boolean;
      lastLoginAt?: Date | null;
    };
  }): SmisSession {
    const { params } = args;
    const createdSession: SmisSession = {
      id: args.sessionToken,
      sessionRecordId: args.sessionRecordId,
      userId: params.userId,
      personId: params.personId,
      username: params.username,
      name: params.name,
      email: params.email,
      phone: params.phone,
      department: params.department,
      actorCode: params.actorCode,
      roleTitle: params.roleTitle,
      roles: params.roles,
      permissions: params.permissions,
      appointments: params.appointments,
      dashboardUrl: ROLE_DASHBOARD_MAP[params.actorCode] || '/dashboard',
      mustChangePassword: params.mustChangePassword ?? false,
      accountStatus: params.accountStatus,
      mfaEnabled: params.mfaEnabled ?? false,
      lastLoginAt: params.lastLoginAt ?? null,
      mfaVerified: params.mfaVerified ?? true,
      createdAt: args.createdAt,
      lastActivityAt: args.lastActivityAt,
      expiresAt: args.expiresAt,
      ipAddress: args.ipAddress,
      userAgent: args.userAgent,
    };

    if (params.seedResolvedCache && Array.isArray(params.userRoleIds)) {
      const nowMs = Date.now();
      this.pruneResolvedCache(nowMs);
      this.resolvedCache.set(args.tokenHash, {
        session: createdSession,
        roleFingerprint: this.accessFingerprintOf(
          params.userRoleIds.map((id) => ({ id })),
          params.appointments ?? [],
        ),
        cachedAt: nowMs,
      });
    }

    return { ...createdSession };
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
      if (nowMs - cached.cachedAt <= this.cacheTtlOf(cached) && nowMs < expiresAtMs) {
        // Cross-instance consistency: coalesced single-roundtrip SQL confirms live session
        // revocation, expiry, idle timeout, account status, and role/appointment fingerprints.
        const live = await this.readLiveSessionState(tokenHash);
        if (!live || live.revokedAt) {
          this.resolvedCache.delete(tokenHash);
          throw Errors.unauthorized('Invalid or expired session. Please log in.');
        }
        if (
          live.expiresAt &&
          (nowMs > live.expiresAt.getTime() ||
            (live.createdAt && nowMs - live.createdAt.getTime() > this.maxAgeMs))
        ) {
          this.resolvedCache.delete(tokenHash);
          await this.withDbRetry(() =>
            this.prisma.session.update({
              where: { id: live.sessionId },
              data: { revokedAt: new Date(nowMs), revokeReason: 'ExpiredMaxAge' },
            }),
          );
          throw Errors.unauthorized('Session has exceeded maximum allowable duration (8 hours).');
        }
        if (live.lastActivityAt && nowMs - live.lastActivityAt.getTime() > this.idleTimeoutMs) {
          this.resolvedCache.delete(tokenHash);
          await this.withDbRetry(() =>
            this.prisma.session.update({
              where: { id: live.sessionId },
              data: { revokedAt: new Date(nowMs), revokeReason: 'IdleTimeout' },
            }),
          );
          throw Errors.unauthorized('Session expired due to inactivity (30 minutes).');
        }
        if (
          live.roleFingerprint === cached.roleFingerprint &&
          (cached.permsFp === undefined || live.permsFp === undefined || live.permsFp === cached.permsFp)
        ) {
          if (
            live.sessionId &&
            live.lastActivityAt &&
            nowMs - live.lastActivityAt.getTime() >= this.activityTouchIntervalMs
          ) {
            live.lastActivityAt = new Date(nowMs);
            void this.withDbRetry(() =>
              this.prisma.session.update({
                where: { id: live.sessionId },
                data: { lastActivityAt: new Date(nowMs) },
              }),
            ).catch(() => undefined);
          }
          return {
            ...cached.session,
            ...(live.username !== undefined ? { username: live.username } : {}),
            ...(live.name !== undefined ? { name: live.name } : {}),
            ...(live.email !== undefined ? { email: live.email } : {}),
            ...(live.phone !== undefined ? { phone: live.phone } : {}),
            ...(live.department !== undefined ? { department: live.department } : {}),
            ...(live.mfaEnabled !== undefined ? { mfaEnabled: live.mfaEnabled } : {}),
            ...(live.lastLoginAt !== undefined ? { lastLoginAt: live.lastLoginAt } : {}),
            accountStatus: live.status,
            restricted: live.restricted ?? cached.session.restricted ?? false,
            mustChangePassword: live.mustChangePassword,
            mfaVerified: live.revokeReason !== 'MFA_PENDING',
            lastActivityAt: new Date(nowMs),
          };
        }
        // Role or appointment assignments changed: fall through to a full re-resolution.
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
      const { session, roleFingerprint, permsFp } = await resolution;
      if (epochAtStart === this.invalidationEpoch) {
        this.pruneResolvedCache(nowMs);
        this.resolvedCache.set(tokenHash, { session, roleFingerprint, permsFp, cachedAt: Date.now() });
      }
      return { ...session };
    } finally {
      if (this.inFlight.get(tokenHash) === resolution) {
        this.inFlight.delete(tokenHash);
      }
    }
  }

  private deferredConfirmation = false;

  /** Called once by SessionConfirmationInterceptor, which holds answers back until the session is confirmed. */
  allowDeferredConfirmation(): void {
    this.deferredConfirmation = true;
  }

  /**
   * For reads: the session resolved moments ago plus the database confirmation already under way (the same live
   * check as getSession). Null when there is nothing recent to start with; the caller then uses getSession.
   */
  beginSession(sessionToken: string): { used: SmisSession; confirmed: Promise<SmisSession> } | null {
    if (!this.deferredConfirmation || !sessionToken) return null;
    const cached = this.resolvedCache.get(this.hashToken(sessionToken));
    if (!cached || cached.session.accountStatus !== 'Active') return null;
    const nowMs = Date.now();
    if (nowMs - cached.cachedAt > this.cacheTtlOf(cached) || nowMs >= (cached.session.expiresAt?.getTime() ?? 0)) return null;
    const used = { ...cached.session };
    const confirmed = this.getSession(sessionToken);
    confirmed.catch(() => undefined); // reported when the interceptor awaits it
    return { used, confirmed };
  }

  private cacheTtlOf(entry: { permsFp?: string }): number {
    return entry.permsFp === undefined ? this.resolvedCacheTtlMs : this.verifiedCacheTtlMs;
  }

  private pruneResolvedCache(nowMs: number): void {
    if (this.resolvedCache.size < 500) return;
    for (const [key, entry] of this.resolvedCache) {
      if (nowMs - entry.cachedAt > this.cacheTtlOf(entry)) this.resolvedCache.delete(key);
    }
  }

  private invalidateResolvedSessions(predicate: (tokenHash: string, session: SmisSession) => boolean): void {
    this.invalidationEpoch++;
    this.inFlight.clear();
    this.liveCheckInFlight.clear();
    for (const [key, entry] of this.resolvedCache) {
      if (predicate(key, entry.session)) this.resolvedCache.delete(key);
    }
  }

  /** Clears this process's cached session resolutions for a user (role/permission/account changes). */
  invalidateUserSessionCache(userId: string): void {
    this.invalidateResolvedSessions((_hash, session) => session.userId === userId);
  }

  /**
   * Coalesced single-round-trip live check used on cache hits: session revocation/expiry/idle/MFA
   * state, account status, and a fingerprint of active roles + active temporal appointments.
   */
  private async readLiveSessionState(tokenHash: string): Promise<{
    sessionId: string;
    revokedAt: Date | null;
    revokeReason: string | null;
    expiresAt: Date | null;
    createdAt: Date | null;
    lastActivityAt: Date | null;
    status: string;
    restricted?: boolean;
    mustChangePassword: boolean;
    roleFingerprint: string;
    permsFp?: string;
    username?: string;
    name?: string;
    email?: string;
    phone?: string;
    department?: string;
    mfaEnabled?: boolean;
    lastLoginAt?: Date | null;
  } | null> {
    const existing = this.liveCheckInFlight.get(tokenHash);
    if (existing) {
      return existing;
    }

    const epochAtStart = this.invalidationEpoch;
    const check = (async () => {
      if (typeof (this.prisma as any).$queryRaw === 'function') {
        const rows = await this.withDbRetry(() =>
          this.prisma.$queryRaw<
            Array<{
              session_id: string;
              revoked_at: Date | null;
              revoke_reason: string | null;
              expires_at: Date | null;
              created_at: Date | null;
              last_activity_at: Date | null;
              status: string;
              must_change_password: boolean;
              restricted?: boolean;
              username: string;
              email: string | null;
              phone: string | null;
              department: string | null;
              mfa_enabled: boolean;
              last_login_at: Date | null;
              first_name: string | null;
              middle_name: string | null;
              last_name: string | null;
              primary_phone: string | null;
              primary_email: string | null;
              roles_fp: string | null;
              apts_fp: string | null;
              perms_fp?: string | null;
            }>
          >`SELECT s.id AS session_id, s.revoked_at, s.revoke_reason,
                   s.expires_at, s.created_at, s.last_activity_at,
                   ${ACCOUNT_STATE_SQL} AS status, ${RESTRICTED_SQL} AS restricted,
                   u.must_change_password, u.username, u.email, u.phone,
                   u.department, u.mfa_enabled, u.last_login_at,
                   p.first_name, p.middle_name, p.last_name, p.primary_phone, p.primary_email,
                   (SELECT COALESCE(string_agg(ur.id::text, ',' ORDER BY ur.id::text), '')
                      FROM user_role ur
                     WHERE ur.user_id = u.id AND ur.revoked_at IS NULL) AS roles_fp,
                   ${PERMISSION_VERSION_SQL} AS perms_fp,
                   (SELECT COALESCE(string_agg(concat_ws(':', a.id::text, a.appointment_type, COALESCE(a.department_id::text, ''),
                             COALESCE(a.grade_id::text, ''), COALESCE(a.section_id::text, '')), ',' ORDER BY a.id::text), '')
                      FROM appointment a
                      JOIN employee e ON e.id = a.employee_id
                     WHERE e.person_id = u.person_id
                       AND a.status = 'Active'
                       AND a.start_date <= (NOW() AT TIME ZONE 'Africa/Addis_Ababa')::date
                       AND a.end_date >= (NOW() AT TIME ZONE 'Africa/Addis_Ababa')::date) AS apts_fp
              FROM session s
              JOIN user_account u ON u.id = s.user_id
              LEFT JOIN person p ON p.id = u.person_id
             WHERE s.token_hash = ${tokenHash}::bpchar
             LIMIT 1`,
        );
        const row = rows[0];
        if (!row) return null;
        const fullName =
          `${row.first_name ?? ''} ${row.middle_name ?? ''} ${row.last_name ?? ''}`
            .replace(/\s+/g, ' ')
            .trim() || row.username;
        return {
          sessionId: row.session_id,
          revokedAt: row.revoked_at,
          revokeReason: row.revoke_reason,
          expiresAt: row.expires_at,
          createdAt: row.created_at,
          lastActivityAt: row.last_activity_at,
          status: row.status,
          restricted: Boolean(row.restricted),
          mustChangePassword: Boolean(row.must_change_password),
          roleFingerprint: `${row.roles_fp ?? ''}|${row.apts_fp ?? ''}`,
          permsFp: row.perms_fp ?? undefined,
          username: row.username,
          name: fullName,
          email: row.email || row.primary_email || '',
          phone: row.phone || row.primary_phone || '',
          department: row.department || '',
          mfaEnabled: Boolean(row.mfa_enabled),
          lastLoginAt: row.last_login_at,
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
        sessionId: record.id ?? '',
        revokedAt: record.revokedAt ?? null,
        revokeReason: record.revokeReason ?? null,
        expiresAt: record.expiresAt ?? null,
        createdAt: record.createdAt ?? null,
        lastActivityAt: record.lastActivityAt ?? null,
        status: record.user?.status ?? 'Active',
        mustChangePassword: Boolean(record.user?.mustChangePassword),
        roleFingerprint: this.accessFingerprintOf(record.user?.userRoles, []),
      };
    })();

    this.liveCheckInFlight.set(tokenHash, check);
    try {
      const result = await check;
      if (epochAtStart !== this.invalidationEpoch) {
        return null;
      }
      return result;
    } finally {
      if (this.liveCheckInFlight.get(tokenHash) === check) {
        this.liveCheckInFlight.delete(tokenHash);
      }
    }
  }

  private accessFingerprintOf(
    userRoles: Array<{ id?: string }> | undefined,
    appointments: Array<Partial<ActiveAppointmentSummary>> | undefined = [],
  ): string {
    const rolesPart = (userRoles ?? [])
      .map((ur) => String(ur.id ?? ''))
      .filter(Boolean)
      .sort()
      .join(',');
    const aptsPart = (appointments ?? [])
      .filter((apt) => apt.id)
      .map((apt) => [apt.id, apt.appointmentType ?? '', apt.departmentId ?? '', apt.gradeId ?? '', apt.sectionId ?? ''].join(':'))
      .sort()
      .join(',');
    return `${rolesPart}|${aptsPart}`;
  }

  private async resolveSessionFromDatabase(
    sessionToken: string,
    tokenHash: string,
  ): Promise<{ session: SmisSession; roleFingerprint: string; permsFp?: string }> {
    // Full resolution runs on the first request after the short resolved-session cache lapses, so it
    // is on the critical path of most navigations. Prisma resolves a nested include one relation level
    // at a time (session -> user -> person -> user_role -> role -> role_permission -> permission, then
    // appointments and appointed-role permissions): ~10 sequential round trips. The role grants, the
    // permissions of those roles (plus the appointment-gated ACT-09/ACT-10 roles) and the person's
    // appointments are all reachable from the token hash, so they are read concurrently with the
    // session itself (~3 sequential round trips). Validation below is unchanged: nothing read here is
    // used unless the session row is live, unexpired and not idle.
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      return await this.resolveSessionFromRawSql(sessionToken, tokenHash);
    }

    const prismaAny = this.prisma as any;
    const parallel =
      typeof prismaAny.userRole?.findMany === 'function' &&
      typeof prismaAny.rolePermission?.findMany === 'function';
    const ownedBySession = { sessions: { some: { tokenHash } } };

    const lookupSession = () =>
      this.prisma.session.findUnique({
        where: { tokenHash },
        include: {
          user: {
            include: parallel
              ? { person: true }
              : {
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
    const [record, parallelRoles, parallelPermissionRows, parallelAppointments] = await Promise.all([
      this.withDbRetry(lookupSession),
      parallel
        ? this.withDbRetry(() =>
          this.prisma.userRole.findMany({
            where: { revokedAt: null, user: ownedBySession },
            orderBy: { assignedAt: 'asc' },
            include: { role: { select: { id: true, code: true, name: true } } },
          }),
        )
        : Promise.resolve(null),
      parallel
        ? this.withDbRetry(() =>
          this.prisma.rolePermission.findMany({
            where: {
              role: {
                OR: [
                  { userRoles: { some: { revokedAt: null, user: ownedBySession } } },
                  { code: { in: [ActorCode.ACT_09, ActorCode.ACT_10] } },
                ],
              },
            },
            select: { role: { select: { code: true } }, permission: { select: { code: true } } },
          }),
        )
        : Promise.resolve(null),
      parallel && this.prisma.appointment?.findMany
        ? this.withDbRetry(() =>
          this.prisma.appointment.findMany({
            where: { employee: { person: { userAccount: { is: ownedBySession } } } },
            select: SESSION_APPOINTMENT_SELECT,
          }),
        )
        : Promise.resolve(null),
    ]);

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

    // Idle-timeout bookkeeping: persist activity asynchronously at most once per minute instead of blocking HTTP reads.
    if (now.getTime() - record.lastActivityAt.getTime() >= this.activityTouchIntervalMs) {
      void this.withDbRetry(() =>
        this.prisma.session.update({
          where: { id: record.id },
          data: { lastActivityAt: now },
        }),
      ).catch(() => undefined);
    }

    const user = record.user as typeof record.user & {
      userRoles?: Array<{
        id?: string;
        role: { code: string; name: string; rolePermissions?: Array<{ permission: { code: string } }> };
      }>;
    };
    const activeRoles: Array<{ id?: string; role: { code: string; name: string } }> =
      (parallel ? parallelRoles : user.userRoles) ?? [];
    const primaryRole = activeRoles[0]?.role;
    const actorCode = primaryRole?.code as ActorCode | undefined;
    if (!actorCode) {
      throw Errors.forbidden('User account has no active institutional role.', 'NO_ACTIVE_ROLE');
    }

    // Permission codes per role code: from the concurrent read, or from the nested include.
    const permissionsByRole = new Map<string, string[]>();
    if (parallel) {
      for (const rp of parallelPermissionRows ?? []) {
        const list = permissionsByRole.get(rp.role.code) ?? [];
        list.push(rp.permission.code);
        permissionsByRole.set(rp.role.code, list);
      }
    } else {
      for (const ur of user.userRoles ?? []) {
        permissionsByRole.set(
          ur.role.code,
          (ur.role?.rolePermissions ?? []).map((rp) => rp.permission.code),
        );
      }
    }

    // One query for all of the person's appointments (usually 0–3 rows): yields both the active
    // set and the "has any appointment" gate that previously needed a second COUNT round-trip.
    const allAppointments: ActiveAppointmentSummary[] = parallel
      ? parallelAppointments ?? []
      : this.prisma.appointment?.findMany
        ? await this.withDbRetry(() =>
          this.prisma.appointment.findMany({
            where: {
              employee: { personId: user.personId },
            },
            select: SESSION_APPOINTMENT_SELECT,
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
      effectiveUserRoles.flatMap((ur) => permissionsByRole.get(ur.role.code) ?? []),
    );

    if (parallel) {
      for (const code of appointedRoleCodes) {
        for (const permission of permissionsByRole.get(code) ?? []) {
          permissionSet.add(permission);
        }
      }
    } else if (appointedRoleCodes.length > 0 && this.prisma.role?.findMany) {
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
      phone: (user as any).phone || (user.person as any)?.primaryPhone || '',
      department: (user as any).department || '',
      actorCode,
      roleTitle: primaryRole?.name || 'Institutional Staff',
      roles: Array.from(roleSet),
      permissions,
      appointments: activeAppointments,
      dashboardUrl: ROLE_DASHBOARD_MAP[actorCode] || '/dashboard',
      mustChangePassword: Boolean(user.mustChangePassword),
      accountStatus: (user as { status?: string }).status,
      mfaEnabled: Boolean((user as any).mfaEnabled),
      lastLoginAt: (user as any).lastLoginAt ?? null,
      mfaVerified: record.revokeReason !== 'MFA_PENDING',
      createdAt: record.createdAt,
      lastActivityAt: now,
      expiresAt: record.expiresAt,
      ipAddress: record.ipAddress ?? undefined,
      userAgent: record.userAgent ?? undefined,
    };
    return {
      session,
      roleFingerprint: this.accessFingerprintOf(
        activeRoles as Array<{ id?: string }>,
        activeAppointments,
      ),
    };
  }

  private async resolveSessionFromRawSql(
    sessionToken: string,
    tokenHash: string,
  ): Promise<{ session: SmisSession; roleFingerprint: string; permsFp?: string }> {
    const rows = await this.withDbRetry(() =>
      this.prisma.$queryRaw<
        Array<{
          session_id: string;
          user_id: string;
          ip_address: string | null;
          user_agent: string | null;
          expires_at: Date;
          last_activity_at: Date;
          revoked_at: Date | null;
          revoke_reason: string | null;
          created_at: Date;
          person_id: string;
          username: string;
          email: string | null;
          phone: string | null;
          department: string | null;
          account_status: string;
          restricted?: boolean;
          must_change_password: boolean;
          mfa_enabled: boolean;
          last_login_at: Date | null;
          first_name: string | null;
          middle_name: string | null;
          last_name: string | null;
          primary_phone: string | null;
          primary_email: string | null;
          roles_json: Array<{ id: string; roleCode: string; roleName: string }>;
          permissions_json: Array<{ roleCode: string; permissionCode: string }>;
          appointments_json: ActiveAppointmentSummary[];
          perms_fp?: string | null;
        }>
      >`SELECT s.id AS session_id, s.user_id, s.ip_address, s.user_agent,
               s.expires_at, s.last_activity_at, s.revoked_at, s.revoke_reason, s.created_at,
               u.person_id, u.username, u.email, u.phone, u.department,
               ${ACCOUNT_STATE_SQL} AS account_status, ${RESTRICTED_SQL} AS restricted, u.must_change_password, u.mfa_enabled, u.last_login_at,
               p.first_name, p.middle_name, p.last_name, p.primary_phone, p.primary_email,
               ${PERMISSION_VERSION_SQL} AS perms_fp,
               COALESCE((
                 SELECT json_agg(json_build_object(
                   'id', ur.id,
                   'roleCode', r.code,
                   'roleName', r.name
                 ) ORDER BY ur.assigned_at ASC)
                   FROM user_role ur
                   JOIN role r ON r.id = ur.role_id
                  WHERE ur.user_id = u.id AND ur.revoked_at IS NULL
               ), '[]'::json) AS roles_json,
               COALESCE((
                 SELECT json_agg(json_build_object(
                   'roleCode', r2.code,
                   'permissionCode', perm.code
                 ))
                   FROM role_permission rp
                   JOIN role r2 ON r2.id = rp.role_id
                   JOIN permission perm ON perm.id = rp.permission_id
                  WHERE r2.code IN ('ACT-09', 'ACT-10')
                     OR EXISTS (
                       SELECT 1 FROM user_role ur2
                        WHERE ur2.user_id = u.id
                          AND ur2.revoked_at IS NULL
                          AND ur2.role_id = rp.role_id
                     )
               ), '[]'::json) AS permissions_json,
               COALESCE((
                 SELECT json_agg(json_build_object(
                   'id', a.id,
                   'employeeId', a.employee_id,
                   'appointmentType', a.appointment_type,
                   'departmentId', a.department_id,
                   'gradeId', a.grade_id,
                   'sectionId', a.section_id,
                   'startDate', a.start_date,
                   'endDate', a.end_date,
                   'status', a.status
                 ))
                   FROM appointment a
                   JOIN employee e ON e.id = a.employee_id
                  WHERE e.person_id = u.person_id
               ), '[]'::json) AS appointments_json
          FROM session s
          JOIN user_account u ON u.id = s.user_id
          LEFT JOIN person p ON p.id = u.person_id
         WHERE s.token_hash = ${tokenHash}::bpchar
         LIMIT 1`,
    );

    const row = rows[0];
    if (!row || row.revoked_at) {
      throw Errors.unauthorized('Invalid or expired session. Please log in.');
    }

    const now = new Date();
    if (
      now.getTime() > new Date(row.expires_at).getTime() ||
      now.getTime() - new Date(row.created_at).getTime() > this.maxAgeMs
    ) {
      await this.withDbRetry(() =>
        this.prisma.session.update({
          where: { id: row.session_id },
          data: { revokedAt: now, revokeReason: 'ExpiredMaxAge' },
        }),
      );
      throw Errors.unauthorized('Session has exceeded maximum allowable duration (8 hours).');
    }

    if (now.getTime() - new Date(row.last_activity_at).getTime() > this.idleTimeoutMs) {
      await this.withDbRetry(() =>
        this.prisma.session.update({
          where: { id: row.session_id },
          data: { revokedAt: now, revokeReason: 'IdleTimeout' },
        }),
      );
      throw Errors.unauthorized('Session expired due to inactivity (30 minutes).');
    }

    if (now.getTime() - new Date(row.last_activity_at).getTime() >= this.activityTouchIntervalMs) {
      void this.withDbRetry(() =>
        this.prisma.session.update({
          where: { id: row.session_id },
          data: { lastActivityAt: now },
        }),
      ).catch(() => undefined);
    }

    const activeRoles = Array.isArray(row.roles_json) ? row.roles_json : [];
    const primaryRole = activeRoles[0];
    const actorCode = primaryRole?.roleCode as ActorCode | undefined;
    if (!actorCode) {
      throw Errors.forbidden('User account has no active institutional role.', 'NO_ACTIVE_ROLE');
    }

    const permissionsByRole = new Map<string, string[]>();
    for (const rp of Array.isArray(row.permissions_json) ? row.permissions_json : []) {
      const list = permissionsByRole.get(rp.roleCode) ?? [];
      list.push(rp.permissionCode);
      permissionsByRole.set(rp.roleCode, list);
    }

    const allAppointments = Array.isArray(row.appointments_json) ? row.appointments_json : [];
    const activeAppointments = allAppointments
      .map((apt) => ({
        ...apt,
        startDate: new Date(apt.startDate),
        endDate: new Date(apt.endDate),
      }))
      .filter(
        (apt) =>
          apt.status === 'Active' &&
          isDateOnlyRangeActive(apt.startDate, apt.endDate, now),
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

    const hasTeacherRole = activeRoles.some((ur) => ur.roleCode === ActorCode.ACT_08);
    const gateLeadershipRolesByAppointment = hasTeacherRole || allAppointments.length > 0;
    const effectiveUserRoles = gateLeadershipRolesByAppointment
      ? activeRoles.filter((ur) =>
        ur.roleCode === ActorCode.ACT_09 || ur.roleCode === ActorCode.ACT_10
          ? appointedRoleSet.has(ur.roleCode)
          : true,
      )
      : activeRoles;

    const roleSet = new Set<string>([
      ...effectiveUserRoles.map((ur) => ur.roleCode),
      ...appointedRoleCodes,
    ]);

    const permissionSet = new Set<string>(
      effectiveUserRoles.flatMap((ur) => permissionsByRole.get(ur.roleCode) ?? []),
    );
    for (const code of appointedRoleCodes) {
      for (const perm of permissionsByRole.get(code) ?? []) {
        permissionSet.add(perm);
      }
    }

    const fullName =
      `${row.first_name ?? ''} ${row.middle_name ?? ''} ${row.last_name ?? ''}`
        .replace(/\s+/g, ' ')
        .trim() || row.username;

    const session: SmisSession = {
      id: sessionToken,
      sessionRecordId: row.session_id,
      userId: row.user_id,
      personId: row.person_id,
      username: row.username,
      name: fullName,
      email: row.email || row.primary_email || '',
      phone: row.phone || row.primary_phone || '',
      department: row.department || '',
      actorCode,
      roleTitle: primaryRole?.roleName || 'Institutional Staff',
      roles: Array.from(roleSet),
      permissions: Array.from(permissionSet),
      appointments: activeAppointments,
      dashboardUrl: ROLE_DASHBOARD_MAP[actorCode] || '/dashboard',
      mustChangePassword: Boolean(row.must_change_password),
      accountStatus: row.account_status,
      restricted: Boolean(row.restricted),
      mfaEnabled: Boolean(row.mfa_enabled),
      lastLoginAt: row.last_login_at,
      mfaVerified: row.revoke_reason !== 'MFA_PENDING',
      createdAt: new Date(row.created_at),
      lastActivityAt: now,
      expiresAt: new Date(row.expires_at),
      ipAddress: row.ip_address ?? undefined,
      userAgent: row.user_agent ?? undefined,
    };

    return {
      session,
      permsFp: row.perms_fp ?? undefined,
      roleFingerprint: this.accessFingerprintOf(
        activeRoles.map((r) => ({ id: r.id })),
        activeAppointments,
      ),
    };
  }

  /**
   * Revokes a single session and writes the immutable LOGOUT audit entry in a single atomic CTE.
   * Bypasses full session resolution on public logout so sign-out never pays extra read round trips.
   */
  async revokeByRawTokenFast(
    sessionToken: string,
    reason = 'ExplicitLogout',
    ipAddress?: string,
  ): Promise<void> {
    if (!sessionToken) return;
    const tokenHash = this.hashToken(sessionToken);
    this.invalidateResolvedSessions((hash) => hash === tokenHash);
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const auditId = randomUUID();
      const safeIp = normalizeIp(ipAddress);
      await this.withDbRetry(() =>
        this.prisma.$queryRaw`
          WITH rev AS (
            UPDATE "session"
               SET "revoked_at" = NOW(),
                   "revoke_reason" = ${reason}
             WHERE "token_hash" = ${tokenHash}::bpchar
               AND "revoked_at" IS NULL
            RETURNING "id", "user_id"
          )
          INSERT INTO "audit_log" (
            "id", "actor_user_id", "actor_role", "event_category", "action",
            "target_entity", "target_id", "reason", "after_redacted", "ip_address", "created_at"
          )
          SELECT
            ${auditId}::uuid,
            rev."user_id",
            (SELECT r."code"
               FROM "user_role" ur
               JOIN "role" r ON r."id" = ur."role_id"
              WHERE ur."user_id" = rev."user_id" AND ur."revoked_at" IS NULL
              ORDER BY ur."assigned_at" ASC
              LIMIT 1),
            'Auth',
            'LOGOUT',
            'UserAccount',
            rev."user_id"::text,
            'User signed out',
            jsonb_build_object('reason', ${reason}::text, 'sessionId', rev."id"::text),
            ${safeIp},
            NOW()
          FROM rev
          RETURNING "id"
        `,
      );
      return;
    }
    await this.revokeSession(sessionToken, reason);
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
  /** Owner and client details of one session (for admin revocation and its audit row). */
  async describeSession(sessionId: string) {
    if (!/^[0-9a-f-]{36}$/i.test(sessionId)) return null;
    const rows = await this.prisma.$queryRaw<
      Array<{ id: string; user_id: string; username: string; ip_address: string | null; user_agent: string | null; created_at: Date; revoked_at: Date | null }>
    >`SELECT s.id::text, s.user_id::text, u.username, s.ip_address, s.user_agent, s.created_at, s.revoked_at
      FROM session s JOIN user_account u ON u.id = s.user_id WHERE s.id = ${sessionId}::uuid`;
    const r = rows[0];
    return r
      ? { id: r.id, userId: r.user_id, username: r.username, ipAddress: normalizeIp(r.ip_address), userAgent: r.user_agent, createdAt: r.created_at, revokedAt: r.revoked_at }
      : null;
  }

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
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const rows = await this.withDbRetry(() =>
        this.prisma.$queryRaw<
          Array<{
            id: string;
            user_id: string;
            username: string;
            first_name: string | null;
            last_name: string | null;
            email: string | null;
            actor_code: string | null;
            role_name: string | null;
            ip_address: string | null;
            user_agent: string | null;
            created_at: Date;
            last_activity_at: Date;
            expires_at: Date;
          }>
        >`SELECT s.id, s.user_id, u.username, p.first_name, p.last_name, u.email,
                 r.code AS actor_code, r.name AS role_name,
                 s.ip_address, s.user_agent, s.created_at, s.last_activity_at, s.expires_at
            FROM session s
            JOIN user_account u ON u.id = s.user_id
            LEFT JOIN person p ON p.id = u.person_id
            LEFT JOIN LATERAL (
              SELECT role.code, role.name
                FROM user_role ur
                JOIN role ON role.id = ur.role_id
               WHERE ur.user_id = u.id AND ur.revoked_at IS NULL
               ORDER BY ur.assigned_at ASC
               LIMIT 1
            ) r ON true
           WHERE s.revoked_at IS NULL
             AND s.expires_at > ${now}
             AND s.last_activity_at > ${idleCutoff}
           ORDER BY s.last_activity_at DESC
           LIMIT 200`,
      );
      return rows.map((row) => ({
        id: row.id,
        userId: row.user_id,
        username: row.username,
        fullName:
          `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim() || row.username,
        email: row.email,
        actorCode: row.actor_code,
        roleName: row.role_name,
        ipAddress: normalizeIp(row.ip_address),
        userAgent: row.user_agent,
        createdAt: row.created_at,
        lastActivityAt: row.last_activity_at,
        expiresAt: row.expires_at,
      }));
    }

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
      ipAddress: normalizeIp(row.ipAddress),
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
    const isUuidId =
      typeof exceptSessionToken === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(exceptSessionToken);
    // Drop every cached resolution for the user (including the kept session) so changed account
    // state such as mustChangePassword is re-read from PostgreSQL on the next request.
    this.invalidateUserSessionCache(userId);
    const result = await this.prisma.session.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(isUuidId
          ? { id: { not: exceptSessionToken } }
          : excludeHash
            ? { tokenHash: { not: excludeHash } }
            : {}),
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
