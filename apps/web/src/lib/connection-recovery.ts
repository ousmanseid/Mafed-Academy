/**
 * Detects recovery from a temporary server/database outage so pages reload the data they failed to
 * fetch. Without it, the authenticated layout's banner cleared after recovery but pages kept their
 * failed (often misleading empty) state until the user navigated away and back.
 *
 * A same-origin API read (GET) failing with a network error or 502/503/504 marks the connection
 * degraded; the next successful API read marks it restored. Endpoints that answer without the
 * database (web vitals, realtime stream, health) are ignored so they cannot fake a recovery.
 */

export const CONNECTION_RESTORED_EVENT = 'smis:connection-restored';

const IGNORED_PATHS = ['/api/v1/observability/', '/api/v1/realtime/', '/api/v1/health', '/api/v1/auth/csrf'];
const OUTAGE_STATUSES = new Set([502, 503, 504]);

export interface ConnectionTracker {
  /** Returns true exactly when this outcome ends a degraded period. */
  note(method: string, path: string, status: number | null): boolean;
  readonly degraded: boolean;
}

export function createConnectionTracker(): ConnectionTracker {
  let degraded = false;
  return {
    get degraded() {
      return degraded;
    },
    note(method, path, status) {
      if (method.toUpperCase() !== 'GET') return false;
      if (IGNORED_PATHS.some((p) => path.startsWith(p))) return false;
      if (status === null || OUTAGE_STATUSES.has(status)) {
        degraded = true;
        return false;
      }
      if (status >= 200 && status < 300 && degraded) {
        degraded = false;
        return true;
      }
      return false;
    },
  };
}

export function apiPathOf(input: RequestInfo | URL): string {
  try {
    const raw =
      typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
    return new URL(raw, typeof window === 'undefined' ? 'http://local.invalid' : window.location.origin).pathname;
  } catch {
    return '';
  }
}

const PROBE_DELAYS_MS = [3_000, 5_000, 10_000, 15_000, 30_000];
/** About 30 minutes of probing; the next read the user triggers starts a new loop. */
const MAX_PROBE_ATTEMPTS = 64;

export interface RecoveryProbeOptions {
  tracker: ConnectionTracker;
  /** Re-issues the failed read; resolves to its HTTP status or null on a network error. */
  probe: (url: string) => Promise<number | null>;
  onRestored: () => void;
  isHidden?: () => boolean;
  setTimer?: (fn: () => void, ms: number) => unknown;
}

/**
 * While the connection is degraded, re-issues the last failed read with backoff (3 s up to every
 * 30 s, paused while the tab is hidden) so recovery is noticed even if the user does nothing; the
 * page then reloads its data instead of keeping a failed or empty state. Stops as soon as any read
 * succeeds. Only GET requests the page itself made are retried, so no state can change.
 */
export function createRecoveryProbe(options: RecoveryProbeOptions) {
  const setTimer = options.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const isHidden = options.isHidden ?? (() => typeof document !== 'undefined' && document.hidden);
  let running = false;
  let lastFailedUrl = '';

  const step = (attempt: number) => {
    if (attempt >= MAX_PROBE_ATTEMPTS) {
      running = false;
      return;
    }
    const delay = PROBE_DELAYS_MS[Math.min(attempt, PROBE_DELAYS_MS.length - 1)] ?? 30_000;
    setTimer(async () => {
      if (!options.tracker.degraded) {
        running = false;
        return;
      }
      if (isHidden()) {
        step(attempt);
        return;
      }
      let status: number | null = null;
      try {
        status = await options.probe(lastFailedUrl);
      } catch {
        status = null;
      }
      if (options.tracker.note('GET', apiPathOf(lastFailedUrl), status)) {
        running = false;
        options.onRestored();
        return;
      }
      if (!options.tracker.degraded) {
        running = false;
        return;
      }
      step(attempt + 1);
    }, delay);
  };

  return {
    /** Call after a read failed with an outage status; starts the probe loop if not running. */
    failed(url: string) {
      lastFailedUrl = url;
      if (running) return;
      running = true;
      step(0);
    },
  };
}
