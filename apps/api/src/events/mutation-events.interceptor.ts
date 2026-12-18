import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor, Optional } from '@nestjs/common';
import type { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import type { Request, Response } from 'express';
import { RealtimeService, type RealtimeDomain } from './realtime.service.js';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Route prefix (after /api/v1/) -> live domains that change when a write on that route succeeds. Longest prefix
 * wins. Routes left out (sign-in, Keleme chat, messaging, file uploads, health, the live stream itself) either
 * change nothing other dashboards show or already push their own user-targeted events.
 */
const ROUTE_DOMAINS: Array<[string, RealtimeDomain[]]> = [
  ['admissions/school-references', ['registrar']],
  ['admissions', ['admissions']],
  ['finance/webhooks', ['finance']],
  ['finance', ['finance']],
  ['registrar/guardians', ['parents', 'registrar']],
  ['registrar', ['registrar', 'students']],
  ['students', ['students', 'registrar']],
  ['student-services', ['registrar', 'students']],
  ['parents', ['parents']],
  ['academics', ['academics']],
  ['gradehead', ['academics']],
  ['teacher', ['academics']],
  ['examinations', ['academics', 'results']],
  ['results', ['results']],
  ['attendance', ['academics']],
  ['hr', ['hr']],
  ['staff', ['hr']],
  ['public/vacancies', ['hr']],
  ['director', ['director']],
  ['governance', ['director']],
  ['superadmin', ['admin']],
  ['itsupport', ['admin']],
  ['system-configs', ['admin']],
  ['accounts', ['admin']],
];

/** Writes on these routes are reads or previews, or change nothing shared. */
const NON_MUTATING_SUFFIXES = [/\/preview\/?$/, /\/search\/?$/, /\/validate\/?$/, /\/calculate\/?$/];

export function domainsForPath(rawPath: string): RealtimeDomain[] {
  const path = rawPath.split('?')[0]!.replace(/^\/+/, '').replace(/^api\/v1\//, '');
  if (NON_MUTATING_SUFFIXES.some((re) => re.test(path))) return [];
  let best: [string, RealtimeDomain[]] | null = null;
  for (const entry of ROUTE_DOMAINS) {
    const prefix = entry[0];
    if ((path === prefix || path.startsWith(`${prefix}/`)) && (!best || prefix.length > best[0].length)) best = entry;
  }
  return best ? best[1] : [];
}

/**
 * Every successful write tells the dashboards that depend on that area to refetch, so a change made by one actor
 * shows up for the others without a page reload — including writes whose service does not publish its own,
 * more specific event. The event names only the area and action (no record data); each dashboard then reloads
 * through its normal, permission-checked endpoints. These broad events are not sent to students, guardians or
 * applicants: their portals get the services' own events, which are scoped to their own records.
 */
@Injectable()
export class MutationEventsInterceptor implements NestInterceptor {
  constructor(@Optional() private readonly realtime?: RealtimeService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http' || !this.realtime) return next.handle();
    const req = context.switchToHttp().getRequest<Request & { userSession?: { actorCode?: string } }>();
    if (!WRITE_METHODS.has(req.method)) return next.handle();
    const domains = domainsForPath(req.originalUrl || req.url || '');
    if (domains.length === 0) return next.handle();
    const res = context.switchToHttp().getResponse<Response>();
    return next.handle().pipe(
      tap(() => {
        if (res.statusCode >= 400) return;
        for (const domain of domains) {
          this.realtime!.publish({ domain, action: `${req.method} write`, actorCode: req.userSession?.actorCode, broad: true });
        }
      }),
    );
  }
}
