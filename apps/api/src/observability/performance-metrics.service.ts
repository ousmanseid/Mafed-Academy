import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';
import { MetricsRegistry } from './metrics-registry.js';

/** Per-request accumulator, carried through the async call chain of one HTTP request. */
export interface RequestPerfContext {
  dbQueries: number;
  dbMs: number;
}

export const requestPerfContext = new AsyncLocalStorage<RequestPerfContext>();

/**
 * Named application metrics. One instance per process (provided globally by ObservabilityModule).
 * Label values are route templates, model/operation names and status classes, never user data.
 */
@Injectable()
export class PerformanceMetrics {
  readonly registry = new MetricsRegistry();

  readonly httpDuration = this.registry.histogram(
    'smis_http_request_duration_ms',
    'HTTP request latency in milliseconds by method, route template and status class',
  );
  readonly httpRequests = this.registry.counter(
    'smis_http_requests_total',
    'HTTP requests by method, route template and status code',
  );
  readonly httpDbQueries = this.registry.histogram(
    'smis_http_request_db_queries',
    'Database operations issued while serving one HTTP request',
    [1, 2, 4, 8, 16, 32, 64, 128],
  );

  readonly dbDuration = this.registry.histogram(
    'smis_db_operation_duration_ms',
    'Prisma operation latency in milliseconds by model and operation (includes pool wait and retries)',
  );
  readonly dbErrors = this.registry.counter('smis_db_operation_errors_total', 'Failed Prisma operations by error code');
  readonly dbPoolTimeouts = this.registry.counter(
    'smis_db_pool_timeouts_total',
    'Prisma P2024 errors: no pooled connection became free within pool_timeout',
  );
  readonly dbInFlightPeak = this.registry.histogram(
    'smis_db_in_flight_peak',
    'Peak concurrent Prisma operations per sampling interval (compare with connection_limit)',
    [1, 2, 4, 8, 12, 16, 20, 30, 40, 60],
  );

  readonly authLoginResults = this.registry.counter(
    'smis_auth_login_total',
    'Login attempts by outcome (success, failed, rate_limited, error)',
  );
  readonly rateLimited = this.registry.counter('smis_rate_limited_total', 'Requests rejected with 429 by route template');

  readonly webVitals = this.registry.histogram(
    'smis_web_vitals',
    'Browser Core Web Vitals reported by real users (ms; CLS is multiplied by 1000) by metric and page template',
    [50, 100, 200, 400, 800, 1200, 1800, 2500, 4000, 6000, 10000],
  );
  readonly jobDuration = this.registry.histogram(
    'smis_background_job_duration_ms',
    'Background job duration in milliseconds',
  );

  readonly alertsFiring = this.registry.gauge('smis_performance_alert_firing', '1 when a performance alert rule is firing');

  /** Live count of Prisma operations currently awaiting completion. */
  dbInFlight = 0;
  /** Highest dbInFlight since the last sample; reset by the process sampler. */
  dbInFlightMaxSinceSample = 0;
  /** connection_limit from the resolved DATABASE_URL (0 when unknown). */
  dbConnectionLimit = 0;
}
