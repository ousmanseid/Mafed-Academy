import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ActorCode, Errors } from '@mafed/shared';
import { SessionService, type SmisSession } from '../session.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import { addisTodayDateOnly, isDateOnlyRangeActive } from '../../common/date-only.js';
import {
  IS_PUBLIC_KEY,
  SKIP_SESSION_HYDRATION_KEY,
  REQUIRED_ACTORS_KEY,
  REQUIRED_PERMISSIONS_KEY,
  REQUIRE_ACTIVE_APPOINTMENT_KEY,
} from '../decorators/auth.decorators.js';

// Nest's own metadata keys and argument kinds (not exported from its public entry point).
const ROUTE_ARGS_METADATA = '__routeArguments__';
const SSE_METADATA = '__sse__';
const RESPONSE_ARGUMENT = 1;
const NEXT_ARGUMENT = 2;

export const SESSION_COOKIE_NAME = 'mafed_session';

/** On a public route a session only adds to the answer, so one that could not use the system adds nothing. */
function isUsableSession(session: SmisSession): boolean {
  return (
    (session.accountStatus === undefined || session.accountStatus === 'Active') &&
    session.mfaVerified !== false &&
    !session.mustChangePassword &&
    !session.restricted
  );
}

/** True for API routes under /finance (the request path, without the query string). */
export function isFinanceRoute(req: { originalUrl?: string; url?: string; baseUrl?: string; path?: string }): boolean {
  const path = String(req.originalUrl ?? req.url ?? `${req.baseUrl ?? ''}${req.path ?? ''}`).split('?')[0] ?? '';
  return /(^|\/)finance(\/|$)/.test(path);
}

/**
 * 5-Layer SMIS Enterprise Authorization Guard
 * Source Authority: ARCHITECTURE.md Section 2.2, SC-04..SC-08, BR-030, IC-04, IC-11
 *
 * Layer 1: Authentication & Session Integrity (SC-04)
 * Layer 2: Account Lifecycle & Lockout Status (SC-05, WF-10)
 * Layer 3: Actor Role & System Permission Check with Super Admin Boundary (SC-06, BR-030)
 * Layer 4: Temporal Leadership Appointment Gating (IC-11, WF-13, TC-026)
 * Layer 5: Scoped Entity Ownership & Data Boundary with Uniform 404 (SC-07, SC-08, TC-085)
 */
@Injectable()
export class SmisAuthzGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessionService: SessionService,
    private readonly prisma: PrismaService,
  ) { }

  private withDbRetry<T>(op: () => Promise<T>): Promise<T> {
    return typeof (this.prisma as any).withRetry === 'function'
      ? this.prisma.withRetry(op, 2)
      : op();
  }

  /** Reads that return their answer to Nest: a handler writing to the response itself cannot be held back. */
  private canDeferConfirmation(context: ExecutionContext, request: Request): boolean {
    if (request.method !== 'GET' || /\/auth\//.test(request.originalUrl ?? '')) return false;
    if (Reflect.getMetadata(SSE_METADATA, context.getHandler())) return false;
    const args = Reflect.getMetadata(ROUTE_ARGS_METADATA, context.getClass(), context.getHandler().name) ?? {};
    return !Object.keys(args).some((key) => key.startsWith(`${RESPONSE_ARGUMENT}:`) || key.startsWith(`${NEXT_ARGUMENT}:`));
  }

  /** `confirmedSession`: set when a read is authorised again with the session the database just confirmed. */
  async canActivate(context: ExecutionContext, confirmedSession?: SmisSession): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { userSession?: SmisSession; activeAppointment?: unknown; pendingSession?: { used: SmisSession; confirmed: Promise<SmisSession>; optional?: boolean } }>();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const skipSessionHydration = this.reflector.getAllAndOverride<boolean>(
      SKIP_SESSION_HYDRATION_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (isPublic) {
      if (!skipSessionHydration) {
        try {
          const sessionId = this.extractSessionId(request);
          if (sessionId && confirmedSession) {
            request.userSession = isUsableSession(confirmedSession) ? confirmedSession : undefined;
          } else if (sessionId) {
            // As below: the read starts now and its answer waits for the confirmation. A session that turns out to
            // be over does not refuse a public read; it is answered again as for a visitor who is not signed in.
            const pending = this.canDeferConfirmation(context, request) ? this.sessionService.beginSession?.(sessionId) ?? null : null;
            if (pending && isUsableSession(pending.used)) {
              request.pendingSession = { ...pending, optional: true };
              request.userSession = pending.used;
              return true;
            }
            const session = await this.sessionService.getSession(sessionId);
            if (session && isUsableSession(session)) {
              request.userSession = session;
            }
          }
        } catch {
          // Optional session hydration on public routes must not block anonymous requests
        }
      }
      return true;
    }

    // =========================================================================
    // LAYER 1: Authentication & Session Verification (SC-04)
    // =========================================================================
    const sessionId = this.extractSessionId(request);
    if (!sessionId) {
      throw Errors.unauthorized('Authentication required. Missing session credentials (SC-04).');
    }

    // A read starts on the session resolved moments ago while the database confirms it; its answer is held back
    // until then (SessionConfirmationInterceptor). Everything that changes data waits for the confirmation here.
    const pending =
      !confirmedSession && this.canDeferConfirmation(context, request) ? this.sessionService.beginSession?.(sessionId) ?? null : null;
    if (pending) {
      request.pendingSession = pending;
      try {
        return await this.authorize(context, request, pending.used);
      } catch {
        // Never refuse on a session that may just have changed: decide again with the confirmed one.
        request.pendingSession = undefined;
        return await this.authorize(context, request, await pending.confirmed);
      }
    }
    return await this.authorize(context, request, confirmedSession ?? (await this.sessionService.getSession(sessionId)));
  }

  /** Layers 2 to 5 for one resolved session. */
  private async authorize(
    context: ExecutionContext,
    request: Request & { userSession?: SmisSession; activeAppointment?: unknown },
    session: SmisSession,
  ): Promise<boolean> {
    request.userSession = session;

    // =========================================================================
    // LAYER 2: Account Lifecycle Status Verification (SC-05, WF-10)
    // =========================================================================
    // Verify that user account is active in database
    // SessionService reads account status in the same round-trip as the session itself (both on
    // full resolution and on the per-request live check of a cached session), so a second lookup
    // is only needed when that live state is unavailable.
    const userAccount =
      session.accountStatus !== undefined
        ? {
          id: session.userId,
          status: session.accountStatus,
          mustChangePassword: Boolean(session.mustChangePassword),
        }
        : await this.withDbRetry(() =>
          this.prisma.userAccount.findUnique({
            where: { id: session.userId },
            select: { id: true, status: true, mustChangePassword: true },
          }),
        );

    if (!userAccount || userAccount.status !== 'Active') {
      throw Errors.forbidden('User account is not in an active state (WF-10).', 'ACCOUNT_INACTIVE');
    }

    const requestPath = (request.originalUrl || request.url || '').split('?')[0] ?? '';
    const allowedMfaPendingPaths = [
      '/api/v1/auth/mfa/verify',
      '/api/v1/auth/logout',
      '/api/v1/auth/me',
      '/auth/mfa/verify',
      '/auth/logout',
      '/auth/me',
    ];
    if (
      session.mfaVerified === false &&
      !allowedMfaPendingPaths.some((p) => requestPath.endsWith(p))
    ) {
      throw Errors.forbidden(
        'Multi-factor authentication verification required before accessing system resources.',
        'MFA_VERIFICATION_REQUIRED',
      );
    }

    // A restriction decided by the school stops everything except leaving and appealing.
    if (
      session.restricted === true &&
      !['/auth/logout', '/governance/restrictions/appeal'].some((p) => requestPath.endsWith(p))
    ) {
      throw Errors.forbidden(
        'Your account is restricted by a decision of the school. Contact the school office to ask about it or to appeal.',
        'ACCOUNT_RESTRICTED',
      );
    }

    const allowedPasswordFlowPaths = [
      '/api/v1/auth/me',
      '/api/v1/auth/logout',
      '/api/v1/auth/change-password',
      '/auth/me',
      '/auth/logout',
      '/auth/change-password',
    ];
    if (
      userAccount.mustChangePassword === true &&
      !allowedPasswordFlowPaths.some((p) => requestPath.endsWith(p))
    ) {
      throw Errors.forbidden(
        'Mandatory password change required before accessing system resources.',
        'PASSWORD_CHANGE_REQUIRED',
      );
    }

    // =========================================================================
    // LAYER 3: Actor Role & System Permission Check (SC-06, BR-030)
    // =========================================================================
    const requiredActors = this.reflector.getAllAndOverride<ActorCode[]>(REQUIRED_ACTORS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(REQUIRED_PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // Rule BR-030: Super Admin technical boundary check
    // Super Admin cannot execute academic mark approvals or fee authorisations
    if (session.actorCode === ActorCode.ACT_01) {
      const restrictedForSuperAdmin = [
        'mark:approve',
        'marks:publish',
        'fee_version:approve',
        'exams.marks.approve_subject',
        'exams.marks.approve_grade',
        'exams.results.publish',
        'exams.results.correct',
        'finance.fees.approve',
      ];
      const hasAcademicApprovalReq = requiredPermissions?.some((p) =>
        restrictedForSuperAdmin.includes(p),
      );
      if (hasAcademicApprovalReq) {
        throw Errors.separationOfDuties(
          'Super Admin is strictly prohibited from academic mark approvals and fee authorisations (BR-030).',
          'SUPER_ADMIN_TECHNICAL_BOUNDARY_VIOLATION',
        );
      }
    }

    if (requiredActors && requiredActors.length > 0) {
      const hasMatchingRole =
        requiredActors.includes(session.actorCode) ||
        requiredActors.some((actor) => (session.roles ?? []).includes(actor));
      if (!hasMatchingRole) {
        throw Errors.forbidden(
          `Actor '${session.actorCode}' lacks authorization for this endpoint (SC-06).`,
          'ACTOR_FORBIDDEN',
        );
      }
    }

    if (requiredPermissions && requiredPermissions.length > 0) {
      const hasAllPermissions = requiredPermissions.every((perm) =>
        session.permissions.includes(perm),
      );
      if (!hasAllPermissions) {
        throw Errors.forbidden(
          'Missing required permissions to perform this action (SC-06).',
          'INSUFFICIENT_PERMISSIONS',
        );
      }
    }

    // =========================================================================
    // LAYER 4: Temporal Leadership Appointment Gating (IC-11, WF-13, TC-026)
    // =========================================================================
    const requiredAppointment = this.reflector.getAllAndOverride<string>(
      REQUIRE_ACTIVE_APPOINTMENT_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (requiredAppointment) {
      const now = new Date();
      const today = addisTodayDateOnly(now);
      const sessionAppointments = Array.isArray((session as any).appointments)
        ? ((session as any).appointments as Array<Record<string, any>>)
        : null;
      const activeAppointment = sessionAppointments
        ? sessionAppointments.find(
          (apt) =>
            apt.appointmentType === requiredAppointment &&
            apt.status === 'Active' &&
            isDateOnlyRangeActive(apt.startDate, apt.endDate, now),
        ) ?? null
        : await this.withDbRetry(() =>
          this.prisma.appointment.findFirst({
            where: {
              employee: { personId: session.personId },
              appointmentType: requiredAppointment,
              status: 'Active',
              startDate: { lte: today },
              endDate: { gte: today },
            },
          }),
        );

      if (!activeAppointment) {
        throw Errors.forbidden(
          `Action requires an active and valid temporal appointment as '${requiredAppointment}' (IC-11).`,
          'APPOINTMENT_EXPIRED_OR_INACTIVE',
        );
      }

      request.activeAppointment = activeAppointment;
    }

    // =========================================================================
    // LAYER 5: Scoped Entity Ownership & Data Boundary with Uniform 404 (SC-07, SC-08, TC-085)
    // =========================================================================
    await this.validateDataScope(session, request);

    return true;
  }

  private extractSessionId(req: Request): string | null {
    // Check signed or raw cookie
    if (req.signedCookies?.[SESSION_COOKIE_NAME]) {
      return req.signedCookies[SESSION_COOKIE_NAME];
    }
    if (req.cookies?.[SESSION_COOKIE_NAME]) {
      return req.cookies[SESSION_COOKIE_NAME];
    }
    // Check Bearer authorization header
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.substring(7).trim();
    }
    return null;
  }

  /**
   * Validates data ownership boundaries and enforces Uniform 404 (SC-08)
   */
  private async validateDataScope(session: SmisSession, req: Request): Promise<void> {
    const bodyStudentId =
      req.body && typeof req.body === 'object'
        ? (req.body as Record<string, unknown>).studentId
        : undefined;
    const targetStudentId = (req.params?.studentId ||
      req.query?.studentId ||
      (typeof bodyStudentId === 'string' && bodyStudentId.trim() ? bodyStudentId : undefined)) as
      | string
      | undefined;

    if (!targetStudentId) {
      return;
    }

    const roles = new Set<string>([session.actorCode, ...(session.roles ?? [])]);

    // If caller is a Parent (ACT-12), verify that an active 'Verified' parent_student_link exists (IC-04, BR-014)
    if (roles.has(ActorCode.ACT_12) && !roles.has(ActorCode.ACT_01) && !roles.has(ActorCode.ACT_04)) {
      const verifiedLink = await this.withDbRetry(() =>
        this.prisma.parentStudentLink.findFirst({
          where: {
            guardian: { personId: session.personId },
            studentId: targetStudentId,
            verificationStatus: 'Verified',
            isActive: true,
            // Finance routes additionally need the link's financial-access grant (IC-04): an
            // academic-only guardian link must not expose a child's fees and payments.
            ...(isFinanceRoute(req) ? { financialAccess: true } : {}),
          },
        }),
      );

      if (!verifiedLink) {
        // Enforce SC-08 & TC-085: Uniform 404 to avoid information disclosure
        throw Errors.notFound('The requested resource was not found.');
      }
      (req as Request & { verifiedParentStudentLink?: unknown }).verifiedParentStudentLink = verifiedLink;
    }

    // If caller is a Student (ACT-11), verify caller's personId matches the target student record
    if (roles.has(ActorCode.ACT_11) && !roles.has(ActorCode.ACT_01) && !roles.has(ActorCode.ACT_04)) {
      const student = await this.withDbRetry(() =>
        this.prisma.student.findUnique({
          where: { id: targetStudentId },
          select: { personId: true },
        }),
      );

      if (!student || student.personId !== session.personId) {
        // Enforce SC-08 & TC-085: Uniform 404 to avoid information disclosure
        throw Errors.notFound('The requested resource was not found.');
      }
    }
  }
}
