/**
 * Real-user performance reporting (Core Web Vitals + Next.js navigation timings).
 * Sends only the metric name, its value and the page path; the API reduces the path to a template
 * (ids and codes become `:id`) before storing it, and nothing about the user is included.
 */

export const REPORTED_METRICS = new Set([
  'TTFB',
  'FCP',
  'LCP',
  'INP',
  'CLS',
  'FID',
  'Next.js-hydration',
  'Next.js-route-change-to-render',
  'Next.js-render',
]);

export const WEB_VITALS_ENDPOINT = '/api/v1/observability/web-vitals';

export interface ReportableMetric {
  name: string;
  value: number;
  /** Unique per metric instance and page load (web-vitals / Next.js); used to drop repeats. */
  id?: string;
}

/** Metrics that describe the document load, as opposed to a later client-side route change. */
const PAGE_LOAD_METRICS = new Set(['TTFB', 'FCP', 'LCP', 'INP', 'CLS', 'FID', 'Next.js-hydration']);

/**
 * Page-load metrics belong to the page the document was loaded on. They are often delivered later
 * (LCP/CLS/INP when the tab is hidden), after client-side navigation, so the current path would
 * attribute the login page's LCP to whatever dashboard the user has moved on to.
 */
export function pageForMetric(name: string, loadPath: string, currentPath: string): string {
  return PAGE_LOAD_METRICS.has(name) ? loadPath : currentPath;
}

/**
 * Next.js re-registers the web-vitals callbacks when the reporting component re-renders (for example
 * on navigation), and web-vitals replays buffered entries to each new registration under a new id, so
 * the same TTFB/FCP/LCP arrived up to 3 times per page load. Page-load metrics happen once per
 * document, so they are keyed by name; route-change timings by their id.
 */
export function createMetricDeduper(max = 500): (metric: ReportableMetric) => boolean {
  const seen = new Set<string>();
  return (metric) => {
    const pageLoad = PAGE_LOAD_METRICS.has(metric.name);
    if (!pageLoad && !metric.id) return true;
    const key = pageLoad ? metric.name : `${metric.name}:${metric.id}`;
    if (seen.has(key)) return false;
    if (seen.size >= max) seen.clear();
    seen.add(key);
    return true;
  };
}

export function shouldReport(metric: ReportableMetric, sampleRate: number, random: () => number = Math.random): boolean {
  if (!REPORTED_METRICS.has(metric.name)) return false;
  if (!Number.isFinite(metric.value) || metric.value < 0) return false;
  return random() < Math.min(1, Math.max(0, sampleRate));
}

export function buildPayload(metric: ReportableMetric, pathname: string): string {
  return JSON.stringify({
    name: metric.name,
    value: Math.round(metric.value * 1000) / 1000,
    page: String(pathname || '/').split(/[?#]/)[0]!.slice(0, 300),
  });
}

/** Fire-and-forget; `keepalive` lets the request finish while the page unloads. Errors are ignored. */
export function sendMetric(metric: ReportableMetric, pathname: string, fetchImpl: typeof fetch = fetch): void {
  try {
    void fetchImpl(WEB_VITALS_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: buildPayload(metric, pathname),
      keepalive: true,
      credentials: 'same-origin',
    }).catch(() => undefined);
  } catch {
    /* reporting must never affect the page */
  }
}
