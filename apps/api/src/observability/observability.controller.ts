import { timingSafeEqual } from 'node:crypto';
import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Ip, Post, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { z } from 'zod';
import { ActorCode, Errors } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { PublicRoute, RequireActor } from '../auth/decorators/auth.decorators.js';
import { PerformanceMetrics } from './performance-metrics.service.js';
import { PerformanceMonitorService } from './performance-monitor.service.js';

export const WEB_VITAL_NAMES = [
  'TTFB',
  'FCP',
  'LCP',
  'INP',
  'CLS',
  'FID',
  'Next.js-hydration',
  'Next.js-route-change-to-render',
  'Next.js-render',
] as const;

const webVitalSchema = z.object({
  name: z.enum(WEB_VITAL_NAMES),
  value: z.number().finite().min(0).max(600_000),
  page: z.string().max(300),
});

const ID_LIKE = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+|[A-Za-z]{0,6}[-_]?\d[\w-]{3,})$/i;

/**
 * Page template for vitals labels: strips query/hash and replaces id-like segments (UUIDs, numbers,
 * student/application/receipt codes) with `:id`, so no record identifier is stored.
 */
export function normalizePageTemplate(page: string): string {
  const path = String(page || '/').split(/[?#]/)[0] ?? '/';
  const segments = path
    .split('/')
    .filter(Boolean)
    .slice(0, 6)
    .map((seg) => {
      let s = seg;
      try {
        s = decodeURIComponent(seg);
      } catch {
        /* keep raw */
      }
      if (ID_LIKE.test(s) || s.length > 40) return ':id';
      return /^[a-z0-9-]+$/i.test(s) ? s.toLowerCase() : ':id';
    });
  return `/${segments.join('/')}`;
}

/** Small fixed-window limiter so an anonymous vitals endpoint cannot be used to flood memory or logs. */
class VitalsLimiter {
  private readonly hits = new Map<string, { windowStart: number; count: number }>();
  constructor(private readonly maxPerMinute = 120) {}
  allow(key: string, now = Date.now()): boolean {
    const h = this.hits.get(key);
    if (!h || now - h.windowStart >= 60_000) {
      if (this.hits.size > 5000) this.hits.clear();
      this.hits.set(key, { windowStart: now, count: 1 });
      return true;
    }
    h.count += 1;
    return h.count <= this.maxPerMinute;
  }
}

@Controller()
@UseGuards(SmisAuthzGuard)
export class ObservabilityController {
  private readonly limiter = new VitalsLimiter();
  private readonly metricsToken: string;

  constructor(
    private readonly metrics: PerformanceMetrics,
    private readonly monitor: PerformanceMonitorService,
    config: ConfigService,
  ) {
    this.metricsToken = String(config.get('METRICS_TOKEN') ?? '').trim();
  }

  /** Rolling P50/P95/P99 per route, DB, pool, process health, web vitals and firing alerts. */
  @Get('observability/summary')
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_14)
  getSummary() {
    return this.monitor.summary();
  }

  /** Prometheus exposition for signed-in operators. */
  @Get('observability/metrics')
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_14)
  getMetricsForOperator(@Res() res: Response) {
    res.type('text/plain; version=0.0.4').send(this.metrics.registry.render());
  }

  /**
   * Prometheus scrape endpoint for a monitoring server. Disabled (404) unless METRICS_TOKEN is set;
   * then it requires `Authorization: Bearer <METRICS_TOKEN>`.
   */
  @Get('metrics')
  @PublicRoute()
  getMetricsForScraper(@Headers('authorization') authorization: string | undefined, @Res() res: Response) {
    if (!this.metricsToken) throw Errors.notFound('Not found');
    const supplied = Buffer.from(String(authorization ?? '').replace(/^Bearer\s+/i, ''));
    const expected = Buffer.from(this.metricsToken);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      throw Errors.notFound('Not found');
    }
    res.type('text/plain; version=0.0.4').send(this.metrics.registry.render());
  }

  /** Real-user Core Web Vitals from the browser. Only metric name, value and a page template are kept. */
  @Post('observability/web-vitals')
  @PublicRoute()
  @HttpCode(HttpStatus.NO_CONTENT)
  recordWebVital(@Body() body: unknown, @Ip() ip: string): void {
    if (!this.limiter.allow(ip || 'unknown')) return;
    const parsed = webVitalSchema.safeParse(body);
    if (!parsed.success) return;
    const { name, value, page } = parsed.data;
    const scaled = name === 'CLS' ? value * 1000 : value;
    this.metrics.webVitals.observe(scaled, { metric: name, page: normalizePageTemplate(page) });
  }
}
