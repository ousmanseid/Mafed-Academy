/**
 * Dependency-free, memory-bounded metrics registry.
 *
 * - Histograms keep cumulative Prometheus buckets (for scraping) and a small ring buffer of recent
 *   samples per series (for rolling-window P50/P95/P99 used by alerts and the summary endpoint).
 * - Every metric caps its number of label sets; anything past the cap is folded into one
 *   `{overflow="true"}` series, so a stream of unusual URLs can never grow memory without bound.
 * - Labels must never carry personal data: callers pass route templates, model names and status
 *   classes only.
 */

export type Labels = Record<string, string>;

export const LATENCY_BUCKETS_MS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000] as const;
const DEFAULT_MAX_SERIES = 400;
const DEFAULT_RING_SIZE = 512;
const OVERFLOW_KEY = 'overflow="true"';

function labelKey(labels: Labels | undefined): string {
  if (!labels) return '';
  return Object.keys(labels)
    .sort()
    .map((k) => `${k}="${String(labels[k]).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ')}"`)
    .join(',');
}

/** Nearest-rank percentile of an unsorted list (p in 0..100). Returns null for an empty list. */
export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))] ?? null;
}

interface HistogramSeries {
  labels: string;
  bucketCounts: number[];
  sum: number;
  count: number;
  ring: Float64Array; // values
  ringAt: Float64Array; // epoch ms
  ringPos: number;
  ringFill: number;
}

export interface WindowStats {
  count: number;
  p50: number | null;
  p95: number | null;
  p99: number | null;
  max: number | null;
}

export class Histogram {
  readonly kind = 'histogram' as const;
  private readonly series = new Map<string, HistogramSeries>();

  constructor(
    readonly name: string,
    readonly help: string,
    private readonly buckets: readonly number[] = LATENCY_BUCKETS_MS,
    private readonly maxSeries = DEFAULT_MAX_SERIES,
    private readonly ringSize = DEFAULT_RING_SIZE,
  ) {}

  observe(value: number, labels?: Labels, now = Date.now()): void {
    if (!Number.isFinite(value) || value < 0) return;
    const s = this.seriesFor(labelKey(labels));
    for (let i = 0; i < this.buckets.length; i++) {
      if (value <= (this.buckets[i] as number)) s.bucketCounts[i] = (s.bucketCounts[i] as number) + 1;
    }
    s.sum += value;
    s.count += 1;
    s.ring[s.ringPos] = value;
    s.ringAt[s.ringPos] = now;
    s.ringPos = (s.ringPos + 1) % this.ringSize;
    s.ringFill = Math.min(this.ringSize, s.ringFill + 1);
  }

  /** Rolling-window stats for one label set, or for all series merged when labels is omitted. */
  window(windowMs: number, labels?: Labels, now = Date.now()): WindowStats {
    const since = now - windowMs;
    const values: number[] = [];
    const pick = (s: HistogramSeries) => {
      for (let i = 0; i < s.ringFill; i++) {
        if ((s.ringAt[i] as number) >= since) values.push(s.ring[i] as number);
      }
    };
    if (labels) {
      const s = this.series.get(labelKey(labels));
      if (s) pick(s);
    } else {
      for (const s of this.series.values()) pick(s);
    }
    return {
      count: values.length,
      p50: percentile(values, 50),
      p95: percentile(values, 95),
      p99: percentile(values, 99),
      max: values.length ? Math.max(...values) : null,
    };
  }

  /** Rolling-window stats per label set (raw Prometheus-style label string as key). */
  windowBySeries(windowMs: number, now = Date.now()): Array<{ labels: string } & WindowStats> {
    const out: Array<{ labels: string } & WindowStats> = [];
    const since = now - windowMs;
    for (const s of this.series.values()) {
      const values: number[] = [];
      for (let i = 0; i < s.ringFill; i++) if ((s.ringAt[i] as number) >= since) values.push(s.ring[i] as number);
      if (!values.length) continue;
      out.push({
        labels: s.labels,
        count: values.length,
        p50: percentile(values, 50),
        p95: percentile(values, 95),
        p99: percentile(values, 99),
        max: Math.max(...values),
      });
    }
    return out;
  }

  seriesCount(): number {
    return this.series.size;
  }

  render(): string {
    const lines = [`# HELP ${this.name} ${this.help}`, `# TYPE ${this.name} histogram`];
    for (const s of this.series.values()) {
      const sep = s.labels ? ',' : '';
      this.buckets.forEach((b, i) => {
        lines.push(`${this.name}_bucket{${s.labels}${sep}le="${b}"} ${s.bucketCounts[i]}`);
      });
      lines.push(`${this.name}_bucket{${s.labels}${sep}le="+Inf"} ${s.count}`);
      const lbl = s.labels ? `{${s.labels}}` : '';
      lines.push(`${this.name}_sum${lbl} ${Math.round(s.sum * 1000) / 1000}`);
      lines.push(`${this.name}_count${lbl} ${s.count}`);
    }
    return lines.join('\n');
  }

  private seriesFor(key: string): HistogramSeries {
    let s = this.series.get(key);
    if (s) return s;
    if (this.series.size >= this.maxSeries) {
      s = this.series.get(OVERFLOW_KEY);
      if (s) return s;
      key = OVERFLOW_KEY;
    }
    s = {
      labels: key,
      bucketCounts: new Array(this.buckets.length).fill(0),
      sum: 0,
      count: 0,
      ring: new Float64Array(this.ringSize),
      ringAt: new Float64Array(this.ringSize),
      ringPos: 0,
      ringFill: 0,
    };
    this.series.set(key, s);
    return s;
  }
}

interface CounterSeries {
  labels: string;
  value: number;
  events: number[]; // epoch ms of recent increments (bounded) for rolling-window rates
}

export class Counter {
  readonly kind = 'counter' as const;
  private readonly series = new Map<string, CounterSeries>();

  constructor(
    readonly name: string,
    readonly help: string,
    private readonly maxSeries = DEFAULT_MAX_SERIES,
    private readonly maxEvents = 2048,
  ) {}

  inc(labels?: Labels, by = 1, now = Date.now()): void {
    let key = labelKey(labels);
    let s = this.series.get(key);
    if (!s) {
      if (this.series.size >= this.maxSeries) key = OVERFLOW_KEY;
      s = this.series.get(key) ?? { labels: key, value: 0, events: [] };
      this.series.set(key, s);
    }
    s.value += by;
    s.events.push(now);
    if (s.events.length > this.maxEvents) s.events.splice(0, s.events.length - this.maxEvents);
  }

  /** Increments within the window, for one label set or summed over all. */
  windowCount(windowMs: number, labels?: Labels, now = Date.now()): number {
    const since = now - windowMs;
    const count = (s: CounterSeries) => s.events.filter((t) => t >= since).length;
    if (labels) {
      const s = this.series.get(labelKey(labels));
      return s ? count(s) : 0;
    }
    let total = 0;
    for (const s of this.series.values()) total += count(s);
    return total;
  }

  /** Sum over series whose labels match the predicate (raw label string). */
  windowCountWhere(windowMs: number, match: (labels: string) => boolean, now = Date.now()): number {
    const since = now - windowMs;
    let total = 0;
    for (const s of this.series.values()) if (match(s.labels)) total += s.events.filter((t) => t >= since).length;
    return total;
  }

  total(labels?: Labels): number {
    if (labels) return this.series.get(labelKey(labels))?.value ?? 0;
    let t = 0;
    for (const s of this.series.values()) t += s.value;
    return t;
  }

  render(): string {
    const lines = [`# HELP ${this.name} ${this.help}`, `# TYPE ${this.name} counter`];
    for (const s of this.series.values()) lines.push(`${this.name}${s.labels ? `{${s.labels}}` : ''} ${s.value}`);
    return lines.join('\n');
  }
}

export class Gauge {
  readonly kind = 'gauge' as const;
  private readonly values = new Map<string, number>();

  constructor(
    readonly name: string,
    readonly help: string,
    private readonly collect?: () => Array<{ labels?: Labels; value: number }>,
  ) {}

  set(value: number, labels?: Labels): void {
    this.values.set(labelKey(labels), value);
  }

  get(labels?: Labels): number | undefined {
    return this.values.get(labelKey(labels));
  }

  render(): string {
    if (this.collect) {
      for (const { labels, value } of this.collect()) this.set(value, labels);
    }
    const lines = [`# HELP ${this.name} ${this.help}`, `# TYPE ${this.name} gauge`];
    for (const [k, v] of this.values) lines.push(`${this.name}${k ? `{${k}}` : ''} ${Math.round(v * 1000) / 1000}`);
    return lines.join('\n');
  }
}

type Metric = Histogram | Counter | Gauge;

export class MetricsRegistry {
  private readonly metrics = new Map<string, Metric>();

  histogram(name: string, help: string, buckets?: readonly number[]): Histogram {
    return this.getOrCreate(name, () => new Histogram(name, help, buckets)) as Histogram;
  }

  counter(name: string, help: string): Counter {
    return this.getOrCreate(name, () => new Counter(name, help)) as Counter;
  }

  gauge(name: string, help: string, collect?: () => Array<{ labels?: Labels; value: number }>): Gauge {
    return this.getOrCreate(name, () => new Gauge(name, help, collect)) as Gauge;
  }

  /** Prometheus text exposition format 0.0.4. */
  render(): string {
    return `${[...this.metrics.values()].map((m) => m.render()).join('\n')}\n`;
  }

  private getOrCreate(name: string, create: () => Metric): Metric {
    let m = this.metrics.get(name);
    if (!m) {
      m = create();
      this.metrics.set(name, m);
    }
    return m;
  }
}
