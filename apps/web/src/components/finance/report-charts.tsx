'use client';

import React, { useState } from 'react';
import { ETB } from '@/components/finance/billing-client';

/**
 * Dependency-free charts for the financial report (SVG). Colours are the validated categorical palette in fixed
 * order (never cycled): more than eight slices fold into "Other". Every chart has a title, a legend with values
 * and percentages, a one-sentence explanation, an accessible label carrying the numbers, and an empty state.
 * The tables on the report page stay as the exact-figures view.
 */
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const OTHER = '#9ca3af';

export interface Slice {
  label: string;
  value: number;
  /** Optional detail for the legend / tooltip (for example a payment count). */
  note?: string;
}

const pct = (v: number, total: number) => (total > 0 ? (v / total) * 100 : 0);
const pctText = (v: number, total: number) => `${pct(v, total).toFixed(1)}%`;

/** Keeps the largest slices; the rest (and anything past the eighth colour) become "Other". */
export function foldSlices(slices: Slice[], max = SERIES.length): Array<Slice & { color: string }> {
  const positive = slices.filter((s) => Number.isFinite(s.value) && s.value > 0).sort((a, b) => b.value - a.value);
  const keep = positive.length > max ? positive.slice(0, max - 1) : positive;
  const rest = positive.slice(keep.length);
  const out = keep.map((s, i) => ({ ...s, color: SERIES[i]! }));
  if (rest.length) out.push({ label: `Other (${rest.length})`, value: rest.reduce((t, s) => t + s.value, 0), color: OTHER });
  return out;
}

function ChartFrame({ title, explanation, children }: { title: string; explanation: string; children: React.ReactNode }) {
  return (
    <figure className="space-y-2 break-inside-avoid">
      <figcaption>
        <h3 className="text-sm font-bold text-slate-800">{title}</h3>
        <p className="text-xs text-slate-500">{explanation}</p>
      </figcaption>
      {children}
    </figure>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">{text}</p>;
}

/** Donut chart. `format` renders a value (money or a count). */
export function DonutChart({
  title,
  explanation,
  slices,
  format = ETB,
  emptyText = 'Nothing recorded for this year yet.',
  centerLabel = 'Total',
}: {
  title: string;
  explanation: string;
  slices: Slice[];
  format?: (n: number) => string;
  emptyText?: string;
  centerLabel?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const data = foldSlices(slices);
  const total = data.reduce((t, s) => t + s.value, 0);
  if (!data.length || total <= 0) {
    return (
      <ChartFrame title={title} explanation={explanation}>
        <Empty text={emptyText} />
      </ChartFrame>
    );
  }

  const R = 60;
  const STROKE = 22;
  const C = 2 * Math.PI * R;
  // 2px surface gap between slices (only when there is more than one).
  const GAP = data.length > 1 ? 2 : 0;
  let acc = 0;
  const arcs = data.map((s) => {
    const len = (s.value / total) * C;
    const arc = { ...s, dash: Math.max(0, len - GAP), offset: -acc };
    acc += len;
    return arc;
  });
  const aria = `${title}. Total ${format(total)}. ${data.map((s) => `${s.label}: ${format(s.value)}, ${pctText(s.value, total)}`).join('; ')}.`;
  const focus = hover != null ? data[hover] : null;

  return (
    <ChartFrame title={title} explanation={explanation}>
      <div className="flex flex-col items-center gap-4">
        <svg viewBox="0 0 160 160" className="w-40 h-40 shrink-0" role="img" aria-label={aria}>
          <g transform="rotate(-90 80 80)">
            <circle cx="80" cy="80" r={R} fill="none" stroke="#f1f5f9" strokeWidth={STROKE} />
            {arcs.map((a, i) => (
              <circle
                key={a.label}
                cx="80"
                cy="80"
                r={R}
                fill="none"
                stroke={a.color}
                strokeWidth={hover === i ? STROKE + 4 : STROKE}
                strokeDasharray={`${a.dash} ${C - a.dash}`}
                strokeDashoffset={a.offset}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                className="transition-[stroke-width] cursor-default"
              >
                <title>{`${a.label}: ${format(a.value)} (${pctText(a.value, total)})${a.note ? ` · ${a.note}` : ''}`}</title>
              </circle>
            ))}
          </g>
          <text x="80" y="74" textAnchor="middle" className="fill-slate-500" fontSize="9">
            {focus ? focus.label.slice(0, 22) : centerLabel}
          </text>
          <text x="80" y="90" textAnchor="middle" className="fill-slate-900" fontSize="11" fontWeight="700">
            {focus ? pctText(focus.value, total) : format(total).replace(/^ETB /, '')}
          </text>
        </svg>
        <ul className="w-full grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs" aria-hidden="true">
          {data.map((s, i) => (
            <li
              key={s.label}
              className={`flex items-start gap-2 rounded px-1 ${hover === i ? 'bg-slate-50' : ''}`}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            >
              <span className="w-3 h-3 mt-0.5 rounded-sm shrink-0" style={{ background: s.color }} />
              <span className="flex-1 min-w-0 text-slate-700 break-words" title={s.label}>
                {s.label}
                {s.note && <span className="text-slate-400"> · {s.note}</span>}
                <span className="block font-mono text-[11px] text-slate-500">
                  {format(s.value)} · {pctText(s.value, total)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </ChartFrame>
  );
}

/** Vertical bar chart over time (one series: one hue). Labels are shown below each bar. */
export function BarChart({
  title,
  explanation,
  bars,
  format = ETB,
  emptyText = 'No verified collections for this year yet.',
}: {
  title: string;
  explanation: string;
  bars: Slice[];
  format?: (n: number) => string;
  emptyText?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const data = bars.filter((b) => Number.isFinite(b.value));
  const total = data.reduce((t, b) => t + Math.max(0, b.value), 0);
  if (!data.length || total <= 0) {
    return (
      <ChartFrame title={title} explanation={explanation}>
        <Empty text={emptyText} />
      </ChartFrame>
    );
  }
  const max = Math.max(...data.map((b) => b.value));
  const W = 560;
  const H = 200;
  const PAD_L = 8;
  const PAD_B = 28;
  const PAD_T = 18;
  const plotH = H - PAD_B - PAD_T;
  const slot = (W - PAD_L * 2) / data.length;
  const barW = Math.max(6, Math.min(48, slot - 2 * 2));
  const peak = data.findIndex((b) => b.value === max);
  const aria = `${title}. Total ${format(total)}. ${data.map((b) => `${b.label}: ${format(b.value)} (${pctText(b.value, total)})`).join('; ')}.`;

  return (
    <ChartFrame title={title} explanation={explanation}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto max-h-60" role="img" aria-label={aria}>
        <line x1={PAD_L} x2={W - PAD_L} y1={H - PAD_B} y2={H - PAD_B} stroke="#e2e8f0" strokeWidth="1" />
        {data.map((b, i) => {
          const h = max > 0 ? Math.max(b.value > 0 ? 2 : 0, (b.value / max) * plotH) : 0;
          const x = PAD_L + i * slot + (slot - barW) / 2;
          const y = H - PAD_B - h;
          const r = Math.min(4, barW / 2, h);
          // Rounded top, square base (anchored to the baseline).
          const d = `M${x},${H - PAD_B} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${H - PAD_B} Z`;
          const showLabel = hover === i || (hover == null && i === peak);
          return (
            <g key={b.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              {/* Hit target larger than the bar. */}
              <rect x={PAD_L + i * slot} y={PAD_T} width={slot} height={plotH + PAD_B} fill="transparent" />
              {h > 0 && <path d={d} fill={hover === i ? '#1b64be' : '#257de0'} />}
              {showLabel && (
                <text x={x + barW / 2} y={Math.max(11, y - 4)} textAnchor="middle" fontSize="10" className="fill-slate-700">
                  {format(b.value).replace(/^ETB /, '')}
                </text>
              )}
              <text x={x + barW / 2} y={H - 10} textAnchor="middle" fontSize="10" className="fill-slate-500">
                {b.label}
              </text>
              <title>{`${b.label}: ${format(b.value)} (${pctText(b.value, total)} of the year)`}</title>
            </g>
          );
        })}
      </svg>
      <p className="text-[11px] text-slate-500">
        Total {format(total)} · highest month {data[peak]?.label} ({format(max)}). Hover a bar for its amount.
      </p>
    </ChartFrame>
  );
}

/** "2026-09" -> "Sep 2026" (falls back to the raw key). */
export function monthLabel(key: string) {
  const m = /^(\d{4})-(\d{2})$/.exec(key);
  if (!m) return key;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1));
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}
