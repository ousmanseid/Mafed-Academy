// Shared helpers for the performance harness. No dependencies beyond Node 20+.

/** Nearest-rank percentile (p in 0..100) of numbers; null when empty. */
export function pct(values, p) {
  const a = values.filter((v) => Number.isFinite(v)).sort((x, y) => x - y);
  if (!a.length) return null;
  return a[Math.min(a.length - 1, Math.max(0, Math.ceil((p / 100) * a.length) - 1))];
}

export function stats(values) {
  return { n: values.length, p50: pct(values, 50), p95: pct(values, 95), p99: pct(values, 99), max: pct(values, 100) };
}

/** Parses `Server-Timing: app;dur=12.3, db;dur=4.5;desc="3 queries"`. */
export function parseServerTiming(header) {
  if (!header) return null;
  const out = {};
  for (const part of String(header).split(',')) {
    const [name, ...params] = part.trim().split(';');
    const entry = {};
    for (const p of params) {
      const [k, v] = p.split('=');
      if (k === 'dur') entry.dur = Number(v);
      if (k === 'desc') entry.desc = String(v ?? '').replace(/"/g, '');
    }
    out[name] = entry;
  }
  const queries = Number(String(out.db?.desc ?? '').match(/(\d+)\s+quer/)?.[1]);
  return { appMs: out.app?.dur ?? null, dbMs: out.db?.dur ?? null, queries: Number.isFinite(queries) ? queries : null };
}

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const TEST_LABEL = /(^|[.-])(staging|stage|dev|test|qa|sandbox|preview|perf)([.-]|$)/i;

/**
 * Refuses to load-test anything that is not local or clearly a non-production environment.
 * Writes (applications, payments, board packs) are local-only unless PERF_ALLOW_WRITES=1.
 */
export function assertSafeTarget(base, { writes = false, env = process.env } = {}) {
  const url = new URL(base);
  const local = LOCAL.has(url.hostname) || url.hostname.endsWith('.localhost') || url.hostname.endsWith('.test');
  const testEnv = TEST_LABEL.test(url.hostname);
  if (!local && !testEnv && env.PERF_ALLOW_HOST !== url.hostname) {
    throw new Error(
      `Refusing to load-test ${url.hostname}: not local and not labelled staging/dev/test. ` +
        'Set PERF_ALLOW_HOST to that exact hostname only for a non-production environment.',
    );
  }
  if (writes && !local && env.PERF_ALLOW_WRITES !== '1') {
    throw new Error('Write scenarios create records; against a non-local host they need PERF_ALLOW_WRITES=1.');
  }
  return { local, testEnv };
}

/** Normalises concrete API paths into templates for reporting (ids/codes -> :id, no query). */
export function endpointTemplate(path) {
  const [p] = String(path).split('?');
  return p
    .split('/')
    .map((s) =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) || /^\d+$/.test(s) || /^[A-Z]{2,6}-\d{4}-\d+$/.test(s)
        ? ':id'
        : s,
    )
    .join('/');
}
