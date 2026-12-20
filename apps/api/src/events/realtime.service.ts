import { Injectable, Logger, OnModuleDestroy, Optional } from '@nestjs/common';
import { defer, filter, finalize, from, interval, map, merge, Observable, Subject, switchMap, takeUntil } from 'rxjs';
import { ActorCode } from '@mafed/shared';
import type { SmisSession } from '../auth/session.service.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { PrismaService } from '../database/prisma.service.js';

/** Actors whose portals only concern their own student/application records. */
const SELF_SCOPED_ACTORS = new Set<string>([ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_13]);

interface SubscriberScope {
  studentIds: Set<string>;
  applicationIds: Set<string>;
}

export type RealtimeDomain =
  | 'admissions'
  | 'finance'
  | 'registrar'
  | 'academics'
  | 'students'
  | 'parents'
  | 'results'
  | 'director'
  | 'notifications'
  | 'messages'
  /** Staff, vacancies, hiring, contracts and leave. */
  | 'hr'
  /** Accounts, roles, sessions and system configuration. */
  | 'admin';

export interface RealtimeEventPayload {
  domain: RealtimeDomain;
  action: string;
  targetApplicationId?: string;
  targetStudentId?: string;
  /** When set, the event is delivered ONLY to these users (e.g. new notifications), whatever their role. */
  targetUserIds?: string[];
  /** Messaging: the conversation that changed (sent only to its participants). */
  conversationId?: string;
  actorCode?: string;
  /**
   * Set on the generic "something in this area was written" events. Not delivered to students, guardians or
   * applicants, whose portals only follow events about their own records.
   */
  broad?: boolean;
  timestamp: string;
}

/** How often open streams are checked against the session table (revoked / expired / account disabled). */
const SESSION_RECHECK_MS = 60_000;

export interface SseMessageEvent {
  data: string | Record<string, unknown>;
  id?: string;
  type?: string;
  retry?: number;
}

const ROLE_SUBSCRIPTIONS: Record<string, Set<RealtimeDomain>> = {
  [ActorCode.ACT_01]: new Set(['admissions', 'finance', 'registrar', 'academics', 'students', 'parents', 'results', 'director', 'hr', 'admin']),
  [ActorCode.ACT_02]: new Set(['admissions', 'finance', 'registrar', 'academics', 'students', 'parents', 'results', 'director', 'hr', 'admin']),
  [ActorCode.ACT_03]: new Set(['admissions', 'finance', 'registrar', 'academics', 'students', 'parents', 'results', 'director', 'hr']),
  [ActorCode.ACT_04]: new Set(['admissions', 'finance', 'registrar', 'academics', 'students', 'parents', 'results', 'director']),
  [ActorCode.ACT_05]: new Set(['admissions', 'finance', 'academics', 'registrar']),
  [ActorCode.ACT_06]: new Set(['hr', 'director']),
  [ActorCode.ACT_07]: new Set(['finance', 'admissions', 'registrar', 'students']),
  [ActorCode.ACT_08]: new Set(['results', 'academics', 'students']),
  [ActorCode.ACT_09]: new Set(['results', 'academics']),
  [ActorCode.ACT_10]: new Set(['results', 'academics', 'students']),
  [ActorCode.ACT_11]: new Set(['students', 'results', 'academics', 'finance']),
  [ActorCode.ACT_12]: new Set(['parents', 'students', 'results', 'academics', 'finance']),
  [ActorCode.ACT_13]: new Set(['admissions', 'finance']),
  [ActorCode.ACT_14]: new Set(['academics', 'registrar', 'admin']),
  [ActorCode.ACT_15]: new Set(['director', 'results', 'students', 'hr', 'finance']),
};

/**
 * Lightweight in-process RxJS SSE broadcaster that pushes scoped invalidation events
 * to connected institutional portals whenever Postgres operational state changes.
 */
@Injectable()
export class RealtimeService implements OnModuleDestroy {
  private readonly subject = new Subject<RealtimeEventPayload>();
  private readonly logger = new Logger(RealtimeService.name);
  /** Open streams by session record id -> close signals (one session may have several tabs). */
  private readonly openStreams = new Map<string, Set<Subject<void>>>();
  /** Maps session record id -> owning userId so revoking a user closes all their SSE streams instantly. */
  private readonly streamOwners = new Map<string, string>();
  private recheckTimer: ReturnType<typeof setInterval> | null = null;

  constructor(@Optional() private readonly prisma?: PrismaService) {}

  onModuleDestroy() {
    if (this.recheckTimer) clearInterval(this.recheckTimer);
    this.recheckTimer = null;
  }

  /**
   * Tells the given users that they have a new notification (their bell and lists refetch). Call it after the
   * notification row is committed. Delivered only to those users' own streams.
   */
  pushNotifications(userIds: Array<string | null | undefined>, action = 'notification.created'): void {
    const targetUserIds = [...new Set(userIds.filter((u): u is string => typeof u === 'string' && u.length > 0))];
    if (targetUserIds.length === 0) return;
    this.publish({ domain: 'notifications', action, targetUserIds });
  }

  /**
   * Tells a conversation's participants that it changed (new message, read receipt, new member). Sent only to
   * those users; call it after the change is committed.
   */
  pushConversation(userIds: Array<string | null | undefined>, conversationId: string, action = 'message.created'): void {
    const targetUserIds = [...new Set(userIds.filter((u): u is string => typeof u === 'string' && u.length > 0))];
    if (targetUserIds.length === 0) return;
    this.publish({ domain: 'messages', action, targetUserIds, conversationId });
  }

  /** Number of open streams (for tests and diagnostics). */
  openStreamCount(): number {
    let n = 0;
    for (const set of this.openStreams.values()) n += set.size;
    return n;
  }

  private register(sessionKey: string, userId: string, close$: Subject<void>) {
    const set = this.openStreams.get(sessionKey) ?? new Set();
    set.add(close$);
    this.openStreams.set(sessionKey, set);
    if (userId) this.streamOwners.set(sessionKey, userId);
    if (!this.recheckTimer && this.prisma) {
      this.recheckTimer = setInterval(() => void this.recheckSessions(), SESSION_RECHECK_MS);
      this.recheckTimer.unref?.();
    }
  }

  private unregister(sessionKey: string, close$: Subject<void>) {
    const set = this.openStreams.get(sessionKey);
    if (!set) return;
    set.delete(close$);
    if (set.size === 0) {
      this.openStreams.delete(sessionKey);
      this.streamOwners.delete(sessionKey);
    }
    if (this.openStreams.size === 0 && this.recheckTimer) {
      clearInterval(this.recheckTimer);
      this.recheckTimer = null;
    }
  }

  /** Ends the live streams of one session at once (used when an administrator revokes it). */
  closeSessionStreams(sessionId: string): number {
    let closed = 0;
    for (const close$ of [...(this.openStreams.get(sessionId) ?? [])]) {
      close$.next();
      close$.complete();
      closed++;
    }
    this.openStreams.delete(sessionId);
    this.streamOwners.delete(sessionId);
    return closed;
  }

  /** Ends every live stream owned by a user (password reset, suspension, deletion, role change). */
  closeUserStreams(userId: string, exceptSessionId?: string): number {
    let closed = 0;
    for (const [sessionKey, ownerId] of [...this.streamOwners.entries()]) {
      if (ownerId !== userId) continue;
      if (exceptSessionId && sessionKey === exceptSessionId) continue;
      closed += this.closeSessionStreams(sessionKey);
    }
    return closed;
  }

  /**
   * One query for every open stream: closes the streams of sessions that were revoked (logout, admin action),
   * expired, or whose account is no longer Active. The browser reconnects and is refused if signed out.
   */
  async recheckSessions(): Promise<number> {
    const ids = [...this.openStreams.keys()].filter((id) => /^[0-9a-f-]{36}$/i.test(id));
    if (ids.length === 0 || !this.prisma) return 0;
    try {
      const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT s.id::text AS id FROM session s JOIN user_account u ON u.id = s.user_id
        WHERE s.id = ANY(${ids}::uuid[])
          AND s.revoked_at IS NULL AND s.expires_at > now() AND u.status = 'Active'`;
      const live = new Set(rows.map((r) => r.id));
      let closed = 0;
      for (const id of ids) {
        if (live.has(id)) continue;
        for (const close$ of [...(this.openStreams.get(id) ?? [])]) {
          close$.next();
          close$.complete();
          closed++;
        }
        this.openStreams.delete(id);
      }
      if (closed > 0) this.logger.log(`Closed ${closed} live stream(s) of ended sessions.`);
      return closed;
    } catch (err) {
      this.logger.warn(`Live stream session check failed: ${(err as Error).message}`);
      return 0;
    }
  }

  /**
   * Resolves the records a self-scoped subscriber (student / parent / applicant) owns, so targeted
   * events about OTHER students/applications are neither delivered (privacy) nor trigger a
   * dashboard refetch on every connected portal (performance).
   */
  private async resolveSubscriberScope(session: SmisSession): Promise<SubscriberScope | null> {
    if (!SELF_SCOPED_ACTORS.has(session.actorCode) || !this.prisma) return null;
    const scope: SubscriberScope = { studentIds: new Set(), applicationIds: new Set() };
    try {
      if (session.actorCode === ActorCode.ACT_11) {
        const student = await this.prisma.student.findUnique({
          where: { personId: session.personId },
          select: { id: true },
        });
        if (student) scope.studentIds.add(student.id);
      } else if (session.actorCode === ActorCode.ACT_12) {
        const links = await this.prisma.parentStudentLink.findMany({
          where: {
            verificationStatus: 'Verified',
            isActive: true,
            guardian: { personId: session.personId },
          },
          select: { studentId: true },
        });
        for (const l of links) scope.studentIds.add(l.studentId);
      } else if (session.actorCode === ActorCode.ACT_13) {
        const apps = await this.prisma.application.findMany({
          where: { applicantPersonId: session.personId },
          select: { id: true },
        });
        for (const a of apps) scope.applicationIds.add(a.id);
      }
    } catch (err) {
      // Fail closed: an unresolved scope receives only untargeted events.
      this.logger.warn(`Realtime scope resolution failed for ${session.actorCode}: ${(err as Error).message}`);
    }
    return scope;
  }

  private isDeliverable(evt: RealtimeEventPayload, scope: SubscriberScope | null): boolean {
    if (evt.targetUserIds) return false; // user-targeted events are matched by user id, never broadcast
    if (!scope) return true;
    if (evt.broad) return false; // self-scoped portals follow only events about their own records
    if (evt.targetStudentId && !scope.studentIds.has(evt.targetStudentId)) return false;
    if (evt.targetApplicationId && !scope.applicationIds.has(evt.targetApplicationId)) return false;
    return true;
  }

  publish(event: Omit<RealtimeEventPayload, 'timestamp'>): void {
    bumpSyncEpoch(event.domain);
    this.subject.next({
      ...event,
      timestamp: new Date().toISOString(),
    });
  }

  streamForSession(session: SmisSession): Observable<SseMessageEvent> {
    const allowedDomains = ROLE_SUBSCRIPTIONS[session.actorCode] || new Set<RealtimeDomain>(['academics']);

    const updates$ = defer(() => from(this.resolveSubscriberScope(session))).pipe(
      switchMap((scope) =>
        this.subject.asObservable().pipe(
          filter((evt) => {
            // Events addressed to users go to those users only (their own notifications), never to others.
            if (evt.targetUserIds) return evt.targetUserIds.includes(session.userId);
            const domainAllowed = allowedDomains.has(evt.domain);
            return domainAllowed && this.isDeliverable(evt, scope);
          }),
        ),
      ),
      map((evt) => {
        // Recipients' ids are not sent to the browser.
        const { targetUserIds: _t, ...rest } = evt;
        return { type: 'smis_update', data: rest as unknown as Record<string, unknown> };
      }),
    );

    const heartbeat$ = interval(25000).pipe(
      map(() => ({
        type: 'heartbeat',
        data: { timestamp: new Date().toISOString() },
      })),
    );

    // The stream ends when the session ends (checked every minute), not only when the browser disconnects.
    const sessionKey = session.sessionRecordId ?? session.id;
    return defer(() => {
      const close$ = new Subject<void>();
      this.register(sessionKey, session.userId, close$);
      return merge(updates$, heartbeat$).pipe(
        takeUntil(close$),
        finalize(() => this.unregister(sessionKey, close$)),
      );
    });
  }
}
