import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { from, lastValueFrom, type Observable } from 'rxjs';
import { SessionService, type SmisSession } from './session.service.js';
import { SmisAuthzGuard } from './guards/smis-authz.guard.js';

/** Set by the guard on a read whose session is being confirmed in the database while the read runs. */
export interface PendingSessionRequest extends Request {
  userSession?: SmisSession;
  /** `optional`: a public route, which is answered without a session when the session is over. */
  pendingSession?: { used: SmisSession; confirmed: Promise<SmisSession>; optional?: boolean };
}

/** The confirmed session grants exactly what the read was authorised with. */
function sameAccess(a: SmisSession, b: SmisSession): boolean {
  return (
    a.userId === b.userId &&
    a.personId === b.personId &&
    a.actorCode === b.actorCode &&
    a.accountStatus === b.accountStatus &&
    Boolean(a.mustChangePassword) === Boolean(b.mustChangePassword) &&
    a.mfaVerified === b.mfaVerified &&
    Boolean(a.restricted) === Boolean(b.restricted) &&
    // An unchanged role and appointment fingerprint returns the very same lists.
    a.roles === b.roles &&
    a.permissions === b.permissions &&
    a.appointments === b.appointments
  );
}

/**
 * Every request needs one database round trip to confirm its session. Reads used to wait for it before starting
 * their own queries; with a distant database that doubled the time of a simple read. The guard now lets a read
 * start with the session resolved moments ago, and this interceptor holds its answer (or its error) back until the
 * database has confirmed that session:
 *  - revoked, expired, inactive: the caller gets the 401/403 and nothing of the read;
 *  - roles, appointments or account state changed: the guard and the read run again with the confirmed session.
 */
@Injectable()
export class SessionConfirmationInterceptor implements NestInterceptor {
  constructor(sessions: SessionService, private readonly guard: SmisAuthzGuard) {
    // Without this interceptor in place the guard keeps confirming the session first.
    sessions.allowDeferredConfirmation();
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<PendingSessionRequest>();
    return request?.pendingSession ? from(this.run(context, request, next)) : next.handle();
  }

  private async run(context: ExecutionContext, request: PendingSessionRequest, next: CallHandler): Promise<unknown> {
    const { used, confirmed, optional } = request.pendingSession!;
    const read = () => lastValueFrom(next.handle(), { defaultValue: undefined });
    const outcome = read().then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error }),
    );
    let session: SmisSession;
    try {
      session = await confirmed; // throws when the session is no longer valid
    } catch (error) {
      if (!optional) throw error;
      await outcome;
      request.pendingSession = undefined;
      request.userSession = undefined;
      return read();
    }
    request.pendingSession = undefined;
    if (sameAccess(used, session)) {
      const done = await outcome;
      if (!done.ok) throw done.error;
      return done.value;
    }
    await outcome;
    await this.guard.canActivate(context, session);
    return read();
  }
}
