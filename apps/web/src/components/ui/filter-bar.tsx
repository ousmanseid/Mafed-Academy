'use client';

import { useT } from '@/lib/i18n';
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * One filter row for every list page.
 *
 *   const filters = useFilters({ search: '', status: '', from: '' });
 *   <FilterBar
 *     filters={filters}
 *     fields={[
 *       { id: 'search', type: 'search', label: 'Search', placeholder: 'Name or invoice number' },
 *       { id: 'status', type: 'select', label: 'Status', options: optionsFrom(rows, (r) => r.status) },
 *       { id: 'from', type: 'date', label: 'From' },
 *     ]}
 *     resultCount={visible.length}
 *   />
 *
 * `filters.values` is what the controls show. `filters.applied` follows it, with typing debounced: filter
 * rows or build the request from `applied` (`filters.query` is its ready-made, sorted query string).
 * For a server-paged list pass `onChange` to go back to page 1; it runs in the same update as `applied`.
 */
export interface FilterOption {
  value: string;
  label: string;
}

export type FilterField<K extends string = string> =
  | { id: K; type: 'search'; label: string; placeholder?: string }
  | { id: K; type: 'date'; label: string }
  | { id: K; type: 'select'; label: string; options: FilterOption[]; /** Text of the "no filter" entry. */ allLabel?: string };

export interface FiltersState<T extends Record<string, string>> {
  values: T;
  applied: T;
  set: (id: keyof T & string, value: string) => void;
  clear: () => void;
  /** At least one filter differs from its starting value. */
  active: boolean;
  /** `applied` without empty values, e.g. "search=abebe&status=Open". */
  query: string;
}

const TYPING_PAUSE_MS = 300;

export function useFilters<T extends Record<string, string>>(initial: T, onChange?: () => void): FiltersState<T> {
  const initialRef = useRef(initial);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [values, setValues] = useState<T>(initial);
  const [applied, setApplied] = useState<T>(initial);
  const latest = useRef(values);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const apply = useCallback((next: T) => {
    clearTimeout(timer.current);
    setApplied(next);
    onChangeRef.current?.();
  }, []);

  const set = useCallback(
    (id: keyof T & string, value: string) => {
      const next = { ...latest.current, [id]: value } as T;
      latest.current = next;
      setValues(next);
      clearTimeout(timer.current);
      // Free text waits for a pause in typing; a choice applies at once.
      if (id === 'search') timer.current = setTimeout(() => apply(next), TYPING_PAUSE_MS);
      else apply(next);
    },
    [apply],
  );

  const clear = useCallback(() => {
    latest.current = initialRef.current;
    setValues(initialRef.current);
    apply(initialRef.current);
  }, [apply]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const active = Object.keys(values).some((k) => values[k] !== initialRef.current[k]);
  const query = useMemo(() => {
    const params = new URLSearchParams();
    for (const key of Object.keys(applied).sort()) {
      const value = (applied[key] ?? '').trim();
      if (value) params.set(key, value);
    }
    return params.toString();
  }, [applied]);

  return useMemo(() => ({ values, applied, set, clear, active, query }), [values, applied, set, clear, active, query]);
}

/** The distinct values that really occur in the rows, as sorted options. */
export function optionsFrom<R>(
  rows: readonly R[],
  value: (row: R) => string | null | undefined,
  label: (value: string, row: R) => string = (v) => v,
): FilterOption[] {
  const found = new Map<string, string>();
  for (const row of rows) {
    const v = value(row);
    if (v && !found.has(v)) found.set(v, label(v, row));
  }
  return [...found]
    .map(([v, l]) => ({ value: v, label: l }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

/** True when every word typed occurs in one of the texts (case-insensitive). */
export function matchesSearch(search: string, ...texts: Array<string | number | null | undefined>): boolean {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = texts.filter((t) => t !== null && t !== undefined).join(' ').toLowerCase();
  return words.every((w) => haystack.includes(w));
}

/** True when the date (ISO text or Date) falls on or between the two yyyy-mm-dd days; an empty bound is open. */
export function inDateRange(date: string | Date | null | undefined, from?: string, to?: string): boolean {
  if (!from && !to) return true;
  if (!date) return false;
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return false;
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return (!from || day >= from) && (!to || day <= to);
}

const CONTROL =
  'h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-stitch-primary focus:outline-none focus:ring-2 focus:ring-stitch-primary/20';

export function FilterBar<T extends Record<string, string>>({
  filters,
  fields,
  resultCount,
  className,
  children,
}: {
  filters: FiltersState<T>;
  fields: Array<FilterField<keyof T & string>>;
  /** Matching rows, announced to screen readers and shown while a filter is on. */
  resultCount?: number;
  className?: string;
  /** Extra controls at the end of the row. */
  children?: React.ReactNode;
}) {
  const tr = useT();
  const ids = useId();
  return (
    <div
      role="search"
      aria-label={tr('Filter this list')}
      data-print-hide
      data-testid="filter-bar"
      className={cn('flex flex-wrap items-end gap-x-3 gap-y-2.5 rounded-xl border border-slate-200 bg-white p-3', className)}
    >
      {fields.map((field) => {
        const id = `${ids}-${field.id}`;
        const value = filters.values[field.id] ?? '';
        const change = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => filters.set(field.id, e.target.value);
        return (
          <div
            key={field.id}
            className={field.type === 'search' ? 'w-full min-w-0 sm:w-auto sm:min-w-[14rem] sm:flex-1' : 'min-w-[8.5rem] flex-1 sm:flex-none'}
          >
            <label htmlFor={id} className="mb-1 block text-[11px] font-semibold text-slate-600">
              {tr(field.label)}
            </label>
            {field.type === 'search' ? (
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" aria-hidden />
                <input id={id} type="search" value={value} onChange={change} placeholder={field.placeholder} autoComplete="off" className={cn(CONTROL, 'pl-8')} />
              </div>
            ) : field.type === 'date' ? (
              <input id={id} type="date" value={value} onChange={change} className={CONTROL} />
            ) : (
              <select id={id} value={value} onChange={change} className={cn(CONTROL, 'sm:max-w-[15rem]')}>
                <option value="">{tr(field.allLabel) ?? tr('All')}</option>
                {/* A chosen value stays listed even when the current rows no longer contain it. */}
                {value && !field.options.some((o) => o.value === value) && <option value={value}>{value}</option>}
                {field.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {tr(o.label)}
                  </option>
                ))}
              </select>
            )}
          </div>
        );
      })}
      {children}
      {filters.active && (
        <div className="flex h-9 items-center gap-3">
          <button
            type="button"
            onClick={filters.clear}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-stitch-primary hover:bg-stitch-primary-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            {tr('Clear filters')}
          </button>
        </div>
      )}
      <span role="status" className={cn('self-center text-xs text-slate-500', !filters.active && 'sr-only')}>
        {!filters.active || resultCount === undefined
          ? ''
          : resultCount === 0
            ? tr('Nothing matches these filters.')
            : `${resultCount} ${resultCount === 1 ? 'result' : 'results'}`}
      </span>
    </div>
  );
}
