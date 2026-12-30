'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Pieces shared by the role dashboards. Every figure passed in is a real one; null means "not known". */

export function Panel({ title, action, className, children, id }: { title: string; action?: React.ReactNode; className?: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className={cn('min-w-0 rounded-xl border border-stitch-border bg-white p-5 shadow-stitch-card', className)}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-slate-900">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function PanelLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 text-xs font-bold text-[#0B1843] hover:underline">
      {children} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
    </Link>
  );
}

export function EmptyNote({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">{children}</p>;
}

export function LoadingLines({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3 motion-safe:animate-pulse" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-10 rounded-lg bg-slate-100" />
      ))}
    </div>
  );
}

export interface WorkItem {
  key: string;
  label: string;
  detail?: string;
  /** null while the figure is not known (still loading, or it could not be read). */
  count: number | null;
  href: string;
}

/** What waits for this person: open work first, finished work ticked. */
export function WorkList({ items }: { items: WorkItem[] }) {
  const rank = (i: WorkItem) => (i.count === 0 ? 1 : 0);
  return (
    <ul className="divide-y divide-slate-100">
      {[...items].sort((a, b) => rank(a) - rank(b)).map((item) => {
        const done = item.count === 0;
        const className = 'group -mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-slate-50';
        const body = (
          <>
            <span
              className={cn(
                'flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-2 text-sm font-bold tabular-nums',
                done ? 'bg-slate-100 text-slate-500' : item.count === null ? 'bg-slate-100 text-slate-500' : 'bg-amber-100 text-amber-900',
              )}
            >
              {done ? <Check className="h-4 w-4" aria-label="Nothing waiting" /> : item.count === null ? <span aria-label="Not known yet">…</span> : item.count.toLocaleString()}
            </span>
            <span className="min-w-0 flex-1">
              <span className={cn('block text-sm', done ? 'text-slate-500' : 'font-semibold text-slate-900')}>{item.label}</span>
              {item.detail && <span className="block text-xs text-slate-500">{item.detail}</span>}
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          </>
        );
        return (
          <li key={item.key}>
            {item.href.startsWith('#') ? <a href={item.href} className={className}>{body}</a> : <Link href={item.href} className={className}>{body}</Link>}
          </li>
        );
      })}
    </ul>
  );
}

export function QuickLinks({ links }: { links: Array<{ href: string; label: string; icon: React.ElementType; newTab?: boolean }> }) {
  return (
    <nav aria-label="Go to" className="flex flex-wrap gap-2">
      {links.map(({ href, label, icon: Icon, newTab }) => (
        <Link key={href} href={href} target={newTab ? '_blank' : undefined} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:border-[#0B1843]">
          <Icon className="h-4 w-4 text-[#B07D4F]" aria-hidden="true" />
          {label}
        </Link>
      ))}
    </nav>
  );
}

const ZONE = 'Africa/Addis_Ababa';

/** The school's own clock, whatever the computer is set to. null until the page runs in the browser. */
export function useSchoolClock(): { day: string; minutes: number } | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  if (!now) return null;
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now).split(':').map(Number);
  return {
    day: new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, weekday: 'long', day: 'numeric', month: 'long' }).format(now),
    minutes: h! * 60 + m!,
  };
}

/** "08:30" -> 510; null when the time is not readable. */
export function toMinutes(time: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(time ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Puts back the months between the first and the last one in which nothing was collected. */
export function fillMonths(rows: Array<{ month: string; amountEtb: number }>): Array<{ month: string; amountEtb: number }> {
  const known = rows.filter((r) => /^\d{4}-\d{2}$/.test(r.month)).sort((a, b) => a.month.localeCompare(b.month));
  if (known.length < 2) return known;
  const index = (key: string) => Number(key.slice(0, 4)) * 12 + Number(key.slice(5)) - 1;
  const amounts = new Map(known.map((r) => [r.month, r.amountEtb]));
  const out: Array<{ month: string; amountEtb: number }> = [];
  for (let i = index(known[0]!.month); i <= index(known[known.length - 1]!.month); i += 1) {
    const month = `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
    out.push({ month, amountEtb: amounts.get(month) ?? 0 });
  }
  return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const compact = (n: number) => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

/** Money collected per month (one series, so one colour and no legend). Hover or focus a column for its exact amount. */
export function MonthColumns({ rows }: { rows: Array<{ month: string; amountEtb: number }> }) {
  const data = fillMonths(rows);
  const max = Math.max(0, ...data.map((d) => d.amountEtb));
  if (max <= 0) return <EmptyNote>No verified payment this academic year yet.</EmptyNote>;
  return (
    <ol className="flex h-52 items-stretch" aria-label="Collected per month">
      {data.map((d) => {
        const [year, month] = d.month.split('-');
        const name = `${MONTHS[Number(month) - 1]} ${year}`;
        const exact = `${name}: ETB ${d.amountEtb.toLocaleString()}`;
        return (
          <li key={d.month} tabIndex={0} aria-label={exact} title={exact} className="group flex min-w-0 flex-1 flex-col rounded-t outline-none focus-visible:ring-2 focus-visible:ring-[#0B1843]">
            <div className="flex min-h-0 flex-1 flex-col items-center justify-end px-0.5 sm:px-1">
              <span className={cn('mb-1 text-[11px] font-semibold tabular-nums text-slate-700', data.length > 7 && d.amountEtb !== max && 'invisible group-hover:visible group-focus:visible')}>
                {d.amountEtb > 0 ? compact(d.amountEtb) : '0'}
              </span>
              <span className="w-full max-w-12 rounded-t bg-[#257de0] group-hover:bg-[#1b64be]" style={{ height: `${(Math.max(0, d.amountEtb) / max) * 82}%`, minHeight: d.amountEtb > 0 ? 2 : 0 }} />
            </div>
            <span className="border-t border-slate-300 pt-1.5 text-center text-[11px] leading-tight text-slate-600">
              {MONTHS[Number(month) - 1]}
              <span className="block text-slate-500">{d === data[0] || month === '01' ? year : '\u00a0'}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Horizontal bars for comparing amounts, each with its exact value written beside it. */
export function ValueBars({ rows, format = (n) => n.toLocaleString() }: { rows: Array<{ label: string; value: number; note?: string }>; format?: (n: number) => string }) {
  const max = Math.max(0, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 text-slate-700">{r.label}{r.note && <span className="text-xs text-slate-500"> · {r.note}</span>}</span>
            <span className="shrink-0 font-semibold tabular-nums text-slate-900">{format(r.value)}</span>
          </div>
          <div className="h-2.5 rounded bg-slate-100" aria-hidden="true">
            <div className="h-full rounded bg-[#257de0]" style={{ width: max > 0 ? `${(r.value / max) * 100}%` : 0 }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
