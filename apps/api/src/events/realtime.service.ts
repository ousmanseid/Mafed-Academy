import { Injectable, Logger, Optional } from '@nestjs/common';
import { defer, filter, from, interval, map, merge, Observable, Subject, switchMap } from 'rxjs';
import { ActorCode } from '@mafed/shared';
import type { SmisSession } from '../auth/session.service.js';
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
  | 'director';

export interface RealtimeEventPayload {
  domain: RealtimeDomain;
  action: string;
  targetApplicationId?: string;
  targetStudentId?: string;
  actorCode?: string;
  timestamp: string;
}

export interface SseMessageEvent {
  data: string | Record<string, unknown>;
  id?: string;
  type?: string;
  retry?: number;
}

const ROLE_SUBSCRIPTIONS: Record<string, Set<RealtimeDomain>> = {
  [ActorCode.ACT_01]: new Set(['admissions', 'finance', 'registrar', 'academics', 'students', 'parents', 'results', 'director']),
  [ActorCode.ACT_02]: new Set(['admissions', 'finance', 'registrar', 'academics', 'students', 'parents', 'results', 'director']),
  [ActorCode.ACT_03]: new Set(['admissions', 'finance', 'registrar', 'academics', 'students', 'parents', 'results', 'director']),
  [ActorCode.ACT_04]: new Set(['admissions', 'finance', 'registrar', 'academics', 'students', 'parents', 'results', 'director']),
  [ActorCode.ACT_05]: new Set(['admissions', 'finance', 'academics']),
  [ActorCode.ACT_07]: new Set(['finance', 'admissions', 'registrar', 'students']),
  [ActorCode.ACT_08]: new Set(['results', 'academics', 'students']),
  [ActorCode.ACT_09]: new Set(['results', 'academics']),
  [ActorCode.ACT_10]: new Set(['results', 'academics', 'students']),
  [ActorCode.ACT_11]: new Set(['students', 'results', 'academics', 'finance']),
  [ActorCode.ACT_12]: new Set(['parents', 'students', 'results', 'finance']),
  [ActorCode.ACT_13]: new Set(['admissions', 'finance']),
  [ActorCode.ACT_14]: new Set(['academics', 'registrar']),
  [ActorCode.ACT_15]: new Set(['director', 'results', 'students']),
  [ActorCode.ACT_16]: new Set(['admissions', 'finance', 'registrar', 'academics', 'students', 'results', 'director']),
};

/**
 * Lightweight in-process RxJS SSE broadcaster that pushes scoped invalidation events
 * to connected institutional portals whenever Postgres operational state changes.
 */
@Injectable()
export class RealtimeService {
  private readonly subject = new Subject<RealtimeEventPayload>();
  private readonly logger = new Logger(RealtimeService.name);

  constructor(@Optional() private readonly prisma?: PrismaService) {}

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
    if (!scope) return true;
    if (evt.targetStudentId && !scope.studentIds.has(evt.targetStudentId)) return false;
    if (evt.targetApplicationId && !scope.applicationIds.has(evt.targetApplicationId)) return false;
    return true;
  }

  publish(event: Omit<RealtimeEventPayload, 'timestamp'>): void {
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
            const domainAllowed =
              evt.domain === 'academics' || allowedDomains.has(evt.domain);
            return domainAllowed && this.isDeliverable(evt, scope);
          }),
        ),
      ),
      map((evt) => ({
        type: 'smis_update',
        data: evt as unknown as Record<string, unknown>,
      })),
    );

    const heartbeat$ = interval(25000).pipe(
      map(() => ({
        type: 'heartbeat',
        data: { timestamp: new Date().toISOString() },
      })),
    );

    return merge(updates$, heartbeat$);
  }
}
