import { Injectable } from '@nestjs/common';
import { filter, interval, map, merge, Observable, Subject } from 'rxjs';
import { ActorCode } from '@mafed/shared';
import type { SmisSession } from '../auth/session.service.js';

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

  publish(event: Omit<RealtimeEventPayload, 'timestamp'>): void {
    this.subject.next({
      ...event,
      timestamp: new Date().toISOString(),
    });
  }

  streamForSession(session: SmisSession): Observable<SseMessageEvent> {
    const allowedDomains = ROLE_SUBSCRIPTIONS[session.actorCode] || new Set<RealtimeDomain>(['academics']);

    const updates$ = this.subject.asObservable().pipe(
      filter((evt) => {
        if (evt.domain === 'academics' || evt.domain === 'director') return true;
        return allowedDomains.has(evt.domain);
      }),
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
