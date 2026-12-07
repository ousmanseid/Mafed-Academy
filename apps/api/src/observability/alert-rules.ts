/**
 * Performance alert rules. Pure functions + a small state machine so behaviour is unit-testable:
 * a rule fires only after `sustainFor` consecutive breaching evaluations (sustained degradation,
 * not a single spike) and resolves after `clearAfter` consecutive healthy evaluations.
 */

export type Severity = 'warning' | 'critical';

export interface AlertThresholds {
  windowMs: number;
  minRequests: number;
  apiP95Ms: number;
  apiErrorRate: number;
  dbP95Ms: number;
  poolSaturation: number;
  eventLoopP99Ms: number;
  heapUsedRatio: number;
  failedLoginsPerWindow: number;
  rateLimitedPerWindow: number;
  lcpP95Ms: number;
  minVitalsSamples: number;
  sustainFor: number;
  clearAfter: number;
}

export const DEFAULT_ALERT_THRESHOLDS: AlertThresholds = {
  windowMs: 5 * 60_000,
  minRequests: 30,
  apiP95Ms: 1500,
  apiErrorRate: 0.02,
  dbP95Ms: 300,
  poolSaturation: 0.9,
  eventLoopP99Ms: 200,
  heapUsedRatio: 0.85,
  failedLoginsPerWindow: 50,
  rateLimitedPerWindow: 100,
  lcpP95Ms: 4000,
  minVitalsSamples: 20,
  sustainFor: 10, // 10 × 30 s evaluation = 5 minutes
  clearAfter: 4,
};

/**
 * Level that held for most of the window: the median of the per-sample values. Using the window max
 * would let a single 15 s spike keep a gauge "breached" for the whole window and fire a false
 * "sustained" alert (seen in load tests: one burst of queued queries fired db_pool_saturation).
 */
export function sustainedLevel(samples: readonly number[]): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((x, y) => x - y);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
}

/** Snapshot of the signals a single evaluation looks at (all over the rolling window). */
export interface AlertSignals {
  requests: number;
  apiP95Ms: number | null;
  serverErrors: number;
  dbP95Ms: number | null;
  dbOperations: number;
  poolTimeouts: number;
  poolPeak: number;
  poolLimit: number;
  eventLoopP99Ms: number | null;
  heapUsedRatio: number | null;
  failedLogins: number;
  rateLimited: number;
  lcpP95Ms: number | null;
  lcpSamples: number;
}

export interface RuleResult {
  rule: string;
  severity: Severity;
  breached: boolean;
  value: number | null;
  threshold: number;
  /** Rules that fire on the first breach (user-visible failures) ignore sustainFor. */
  immediate?: boolean;
  summary: string;
  action: string;
}

export function evaluateAlertRules(s: AlertSignals, t: AlertThresholds = DEFAULT_ALERT_THRESHOLDS): RuleResult[] {
  const enoughTraffic = s.requests >= t.minRequests;
  const errorRate = s.requests > 0 ? s.serverErrors / s.requests : 0;
  const saturation = s.poolLimit > 0 ? s.poolPeak / s.poolLimit : 0;
  return [
    {
      rule: 'api_latency_p95_high',
      severity: 'warning',
      breached: enoughTraffic && (s.apiP95Ms ?? 0) > t.apiP95Ms,
      value: s.apiP95Ms,
      threshold: t.apiP95Ms,
      summary: 'API P95 latency above target over the rolling window',
      action: 'Open /api/v1/observability/summary; check slowest routes and DB P95; compare with last deploy.',
    },
    {
      rule: 'api_error_rate_high',
      severity: 'critical',
      breached: enoughTraffic && errorRate > t.apiErrorRate,
      value: Math.round(errorRate * 10000) / 10000,
      threshold: t.apiErrorRate,
      summary: 'Share of 5xx responses above threshold',
      action: 'Check API logs for the failing route templates and database connectivity.',
    },
    {
      rule: 'db_pool_timeouts',
      severity: 'critical',
      breached: s.poolTimeouts > 0,
      value: s.poolTimeouts,
      threshold: 0,
      immediate: true,
      summary: 'Prisma pool timeouts (P2024): requests waited longer than pool_timeout for a connection',
      action: 'Pool exhausted. Check pgbouncer flag/connection_limit on DATABASE_URL, slow queries and traffic spike.',
    },
    {
      rule: 'db_pool_saturation',
      severity: 'warning',
      breached: s.poolLimit > 0 && saturation >= t.poolSaturation,
      value: Math.round(saturation * 100) / 100,
      threshold: t.poolSaturation,
      summary: 'Concurrent DB operations near the connection_limit',
      action: 'Expect queueing soon. Look for slow queries or high fan-out endpoints; consider raising connection_limit.',
    },
    {
      rule: 'db_latency_p95_high',
      severity: 'warning',
      breached: s.dbOperations >= t.minRequests && (s.dbP95Ms ?? 0) > t.dbP95Ms,
      value: s.dbP95Ms,
      threshold: t.dbP95Ms,
      summary: 'Database operation P95 above target',
      action: 'Check slow_db_operation logs for the model/operation; verify indexes and Neon region/latency.',
    },
    {
      rule: 'event_loop_lag_high',
      severity: 'warning',
      breached: (s.eventLoopP99Ms ?? 0) > t.eventLoopP99Ms,
      value: s.eventLoopP99Ms,
      threshold: t.eventLoopP99Ms,
      summary: 'Node event loop blocked (CPU-bound work or large synchronous serialisation)',
      action: 'Check CPU; large list endpoints, report generation and password hashing bursts are usual causes.',
    },
    {
      rule: 'memory_heap_high',
      severity: 'warning',
      breached: (s.heapUsedRatio ?? 0) > t.heapUsedRatio,
      value: s.heapUsedRatio === null ? null : Math.round(s.heapUsedRatio * 100) / 100,
      threshold: t.heapUsedRatio,
      summary: 'V8 heap close to its limit (possible leak or oversized responses)',
      action: 'Compare heap trend after restart; inspect unbounded list endpoints and in-memory caches.',
    },
    {
      rule: 'auth_failed_logins_spike',
      severity: 'warning',
      breached: s.failedLogins > t.failedLoginsPerWindow,
      value: s.failedLogins,
      threshold: t.failedLoginsPerWindow,
      summary: 'Unusual number of failed logins (possible credential stuffing)',
      action: 'Review audit log for LOGIN_FAILED by IP; rate limits and lockout stay in force.',
    },
    {
      rule: 'auth_rate_limited_spike',
      severity: 'warning',
      breached: s.rateLimited > t.rateLimitedPerWindow,
      value: s.rateLimited,
      threshold: t.rateLimitedPerWindow,
      summary: 'Many requests rejected with 429',
      action: 'If legitimate users behind one NAT are blocked, check TRUST_PROXY and RATE_LIMIT_AUTH_IP_MAX.',
    },
    {
      rule: 'web_lcp_p95_poor',
      severity: 'warning',
      breached: s.lcpSamples >= t.minVitalsSamples && (s.lcpP95Ms ?? 0) > t.lcpP95Ms,
      value: s.lcpP95Ms,
      threshold: t.lcpP95Ms,
      summary: 'Real-user Largest Contentful Paint P95 is poor',
      action: 'Check which page templates regress in /observability/summary webVitals; compare API latency.',
    },
  ];
}

export interface AlertState {
  rule: string;
  firing: boolean;
  breachStreak: number;
  clearStreak: number;
  since: number | null;
  last: RuleResult | null;
}

export type AlertTransition = { type: 'fired' | 'resolved'; result: RuleResult };

export class AlertTracker {
  private readonly states = new Map<string, AlertState>();

  constructor(private readonly thresholds: AlertThresholds = DEFAULT_ALERT_THRESHOLDS) {}

  update(results: RuleResult[], now = Date.now()): AlertTransition[] {
    const transitions: AlertTransition[] = [];
    for (const r of results) {
      const st = this.states.get(r.rule) ?? {
        rule: r.rule,
        firing: false,
        breachStreak: 0,
        clearStreak: 0,
        since: null,
        last: null,
      };
      st.last = r;
      if (r.breached) {
        st.breachStreak += 1;
        st.clearStreak = 0;
        const needed = r.immediate ? 1 : this.thresholds.sustainFor;
        if (!st.firing && st.breachStreak >= needed) {
          st.firing = true;
          st.since = now;
          transitions.push({ type: 'fired', result: r });
        }
      } else {
        st.clearStreak += 1;
        st.breachStreak = 0;
        if (st.firing && st.clearStreak >= this.thresholds.clearAfter) {
          st.firing = false;
          st.since = null;
          transitions.push({ type: 'resolved', result: r });
        }
      }
      this.states.set(r.rule, st);
    }
    return transitions;
  }

  firing(): AlertState[] {
    return [...this.states.values()].filter((s) => s.firing);
  }

  all(): AlertState[] {
    return [...this.states.values()];
  }
}
