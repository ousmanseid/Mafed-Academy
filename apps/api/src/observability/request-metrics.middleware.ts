import { Injectable, Logger, type NestMiddleware } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';
import { PerformanceMetrics, requestPerfContext, type RequestPerfContext } from './performance-metrics.service.js';

const LOGIN_ROUTE = /\/auth\/login$/;

/**
 * Route template for metric labels: the matched Express route pattern (e.g.
 * `/api/v1/registrar/guardians/:guardianId`), never the concrete URL, so ids, codes and query strings
 * (which can identify students) never reach labels or logs.
 */
export function routeTemplateOf(req: Request): string {
  const routePath = (req as Request & { route?: { path?: unknown } }).route?.path;
  if (typeof routePath === 'string' && routePath) return `${req.baseUrl || ''}${routePath}`;
  return 'unmatched';
}

export function statusClassOf(status: number): string {
  return `${Math.floor(status / 100)}xx`;
}

export function loginOutcomeOf(status: number): 'success' | 'failed' | 'rate_limited' | 'error' {
  if (status === 429) return 'rate_limited';
  if (status >= 500) return 'error';
  if (status >= 400) return 'failed';
  return 'success';
}

/**
 * Measures every API request: latency histogram, request counter, DB operations per request,
 * login outcomes and 429s. Adds a `Server-Timing` header (total, db time, db operation count) so
 * browser dev tools and the perf harness can attribute time without extra tooling. Requests slower
 * than SLOW_REQUEST_MS are logged with route template, status and timings only.
 */
@Injectable()
export class RequestMetricsMiddleware implements NestMiddleware {
  private readonly logger = new Logger('RequestPerformance');
  private readonly slowMs: number;
  private readonly serverTiming: boolean;

  constructor(
    private readonly metrics: PerformanceMetrics,
    config: ConfigService,
  ) {
    this.slowMs = Number(config.get('SLOW_REQUEST_MS') ?? 1000) || 1000;
    this.serverTiming = String(config.get('SERVER_TIMING_ENABLED') ?? 'true') !== 'false';
  }

  use(req: Request, res: Response, next: NextFunction): void {
    const started = process.hrtime.bigint();
    const ctx: RequestPerfContext = { dbQueries: 0, dbMs: 0 };
    const elapsedMs = () => Number(process.hrtime.bigint() - started) / 1e6;

    if (this.serverTiming) {
      const originalWriteHead = res.writeHead;
      res.writeHead = function patchedWriteHead(this: Response, ...args: unknown[]) {
        if (!res.headersSent && !res.getHeader('Server-Timing')) {
          res.setHeader(
            'Server-Timing',
            `app;dur=${elapsedMs().toFixed(1)}, db;dur=${ctx.dbMs.toFixed(1)};desc="${ctx.dbQueries} queries"`,
          );
        }
        return (originalWriteHead as (...a: unknown[]) => Response).apply(this, args);
      } as typeof res.writeHead;
    }

    res.on('finish', () => {
      const ms = elapsedMs();
      const route = routeTemplateOf(req);
      const method = req.method;
      const status = res.statusCode;
      this.metrics.httpDuration.observe(ms, { method, route, status: statusClassOf(status) });
      this.metrics.httpRequests.inc({ method, route, code: String(status) });
      this.metrics.httpDbQueries.observe(ctx.dbQueries, { route });
      if (status === 429) this.metrics.rateLimited.inc({ route });
      if (method === 'POST' && LOGIN_ROUTE.test(route)) {
        this.metrics.authLoginResults.inc({ outcome: loginOutcomeOf(status) });
      }
      if (ms >= this.slowMs) {
        this.logger.warn(
          JSON.stringify({
            event: 'slow_request',
            method,
            route,
            status,
            ms: Math.round(ms),
            dbQueries: ctx.dbQueries,
            dbMs: Math.round(ctx.dbMs),
          }),
        );
      }
    });

    requestPerfContext.run(ctx, () => next());
  }
}
