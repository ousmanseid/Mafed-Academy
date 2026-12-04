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

    await this.withDbRetry(() =>
      this.prisma.session.update({
        where: { id: record.id },
        data: { lastActivityAt: now },
      }),
    );

    const user = record.user;
    const activeRoles = user.userRoles ?? [];
    const primaryRole = activeRoles[0]?.role;
    const actorCode = primaryRole?.code as ActorCode | undefined;
    if (!actorCode) {
      throw Errors.forbidden('User account has no active institutional role.', 'NO_ACTIVE_ROLE');
    }

    const activeAppointments: ActiveAppointmentSummary[] = this.prisma.appointment?.findMany
      ? await this.withDbRetry(() =>
          this.prisma.appointment.findMany({
            where: {
              employee: { personId: user.personId },
              status: 'Active',
              startDate: { lte: now },
              endDate: { gte: now },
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
    const appointmentCount =
      typeof (this.prisma as any).appointment?.count === 'function'
        ? await this.withDbRetry(() =>
            this.prisma.appointment.count({ where: { employee: { personId: user.personId } } }),
          )
        : 0;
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

    return {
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
      mfaVerified: record.revokeReason !== 'MFA_PENDING',
      createdAt: record.createdAt,
      lastActivityAt: now,
      expiresAt: record.expiresAt,
      ipAddress: record.ipAddress ?? undefined,
      userAgent: record.userAgent ?? undefined,
    };
  }

  /**
   * Revokes a single session by raw token (Logout)
   */
  async revokeSession(sessionToken: string, reason = 'UserLogout'): Promise<void> {
    if (!sessionToken) return;
    const tokenHash = this.hashToken(sessionToken);
    await this.prisma.session.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: reason },
    });
  }

  /**
   * Revokes a session by DB row UUID (Super Admin / IT Support console)
   */
  async revokeSessionById(sessionId: string, reason = 'AdminRevoked'): Promise<void> {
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
