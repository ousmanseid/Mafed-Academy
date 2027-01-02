'use client';

import { useT } from '@/lib/i18n';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Pager } from '@/components/ui/pager';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { errorText, recordsApi } from '@/components/student-records/api';

export const EXIT_API = '/api/v1/student-exit';
export const money = (n: number | null | undefined) => `ETB ${Number(n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const LEFT = ['Graduated', 'Transferred_Out', 'Withdrawn'];
export const LEFT_LABEL: Record<string, string> = { Graduated: 'Graduated', Transferred_Out: 'Transferred', Withdrawn: 'Withdrawn' };

/** One read from the server that stays current; `null` url reads nothing. */
export function useExitRead<T>(url: string | null, domains: Parameters<typeof useRealtimeSync>[0] = ['registrar', 'students', 'finance']) {
  const tr = useT();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current;
    if (!url) return;
    setLoading(true);
    try {
      const next = await recordsApi<T>(url);
      if (mine !== seq.current) return;
      setData(next);
      setError(null);
    } catch (err) {
      if (mine === seq.current) setError(tr(errorText(err)));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [url]);
  useEffect(() => void load(), [load]);
  useRealtimeSync(domains, () => void load());
  return { data, error, loading, load };
}

export interface PageOf<T> { items: T[]; total: number; page: number; pageSize: number }

/** A searched and paged list. The search runs shortly after typing stops. */
export function useExitList<T, Extra = object>(path: string, filters: Record<string, string>) {
  const key = JSON.stringify([path, filters]);
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [at, setAt] = useState({ key, page: 1 });
  const page = at.key === key ? at.page : 1;
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(typed.trim());
      setAt((a) => ({ ...a, page: 1 }));
    }, 300);
    return () => clearTimeout(t);
  }, [typed]);
  const params = new URLSearchParams(Object.entries({ ...filters, q, page: String(page) }).filter(([, v]) => v));
  const read = useExitRead<PageOf<T> & Extra>(`${EXIT_API}/${path}?${params}`);
  return { ...read, typed, setTyped, setPage: (p: number) => setAt({ key, page: p }) };
}

export function Tabs<K extends string>({ label, tabs, value, counts, onChange }: { label: string; tabs: ReadonlyArray<readonly [K, string]>; value: K; counts?: Record<string, number>; onChange: (k: K) => void }) {
  const tr = useT();
  return (
    <div role="group" aria-label={tr(label)} className="flex flex-wrap gap-1.5">
      {tabs.map(([k, text]) => (
        <Button key={k} size="sm" variant={value === k ? 'primary' : 'outline'} aria-pressed={value === k} onClick={() => onChange(k)}>
          {tr(text)}{counts ? ` (${counts[k] ?? 0})` : ''}
        </Button>
      ))}
    </div>
  );
}

/** Search box, table and pages of a list, with its loading, empty and error states. */
export function ListTable<T>({ list, head, empty, searchLabel, children }: { list: ReturnType<typeof useExitList<T>>; head: string[]; empty: string; searchLabel: string; children: (row: T) => React.ReactNode }) {
  const tr = useT();
  const { data, error, loading } = list;
  return (
    <div className="space-y-3">
      <Input type="search" aria-label={tr(searchLabel)} placeholder={tr(searchLabel)} value={list.typed} onChange={(e) => list.setTyped(e.target.value)} className="max-w-sm" />
      {error && <p role="alert" className="text-xs text-rose-700">{tr(error)} <button type="button" className="underline" onClick={() => void list.load()}>{tr('Retry')}</button></p>}
      <div className="overflow-x-auto" aria-busy={loading} tabIndex={0} role="group" aria-label={tr('Table, scrolls sideways')}>
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-600">{head.map((h) => <th key={h} scope="col" className="px-2 py-2 font-semibold">{h || <span className="sr-only">{tr('Actions')}</span>}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data?.items.map((row) => children(row))}
          </tbody>
        </table>
      </div>
      {!data && !error && <p role="status" className="py-6 text-center text-xs text-slate-500">{tr('Loading…')}</p>}
      {data?.items.length === 0 && <p className="py-6 text-center text-xs text-slate-500">{list.typed ? tr('Nothing matches your search.') : empty}</p>}
      {data && <Pager offset={(data.page - 1) * data.pageSize} pageSize={data.pageSize} shown={data.items.length} total={data.total} loading={loading} onChange={(o) => list.setPage(o / data.pageSize + 1)} />}
    </div>
  );
}

export function Who({ name, code }: { name: string; code: string }) {
  return <><span className="block font-semibold text-slate-900">{name}</span><span className="font-mono text-[11px] text-slate-500">{code}</span></>;
}

export function Chip({ tone, children }: { tone: 'wait' | 'good' | 'bad' | 'plain'; children: React.ReactNode }) {
  const style = { wait: 'bg-amber-50 text-amber-900 border-amber-200', good: 'bg-emerald-50 text-emerald-800 border-emerald-200', bad: 'bg-rose-50 text-rose-800 border-rose-200', plain: 'bg-slate-100 text-slate-700 border-slate-200' }[tone];
  return <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold ${style}`}>{children}</span>;
}

export function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  const tr = useT();
  return <div className="rounded-xl border border-stitch-border bg-white p-4"><p className="text-xs text-slate-600">{tr(label)}</p><p className="mt-1 text-xl font-extrabold text-slate-900">{value}</p></div>;
}

/** A dialog that closes with Escape and takes the focus while it is open. */
export function ExitDialog({ title, wide, onClose, children }: { title: string; wide?: boolean; onClose: () => void; children: React.ReactNode }) {
  const tr = useT();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => before?.focus?.();
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={tr(title)} className={`max-h-[90vh] w-full space-y-4 overflow-y-auto rounded-2xl bg-white p-6 text-xs shadow-xl outline-none ${wide ? 'max-w-4xl' : 'max-w-md'}`}>
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">{tr(title)}</h2>
          <button type="button" aria-label={tr('Close')} onClick={onClose} className="rounded p-1 text-slate-500 hover:text-slate-900"><X className="h-4 w-4" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
