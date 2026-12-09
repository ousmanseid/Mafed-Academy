'use client';

import React from 'react';
import { Building, Search, Loader2, X } from 'lucide-react';
import type { SchoolReferenceLevel } from '@mafed/shared';

export interface PreviousSchoolValue {
  /** Reference school id when picked from the list. */
  referenceId: string | null;
  name: string;
  /** True when typed through "My school is not listed" (flagged for Registrar review). */
  unlisted: boolean;
}

interface SchoolOption {
  id: string;
  name: string;
  subcity?: string | null;
  city?: string | null;
}

export interface PreviousSchoolPickerProps {
  level: SchoolReferenceLevel;
  value: PreviousSchoolValue;
  onChange: (value: PreviousSchoolValue) => void;
  required?: boolean;
  errorMessage?: string;
}

/**
 * Searchable previous-school dropdown backed by the school reference list (GET /admissions/school-references),
 * filtered by level: primary / junior schools for Grade 9 applicants, high schools for Grades 10–12.
 * "My school is not listed" captures the typed name, which the Registrar reviews.
 */
export function PreviousSchoolPicker({ level, value, onChange, required, errorMessage }: PreviousSchoolPickerProps) {
  const [query, setQuery] = React.useState('');
  const [options, setOptions] = React.useState<SchoolOption[]>([]);
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const boxRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!open || value.unlisted) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      setLoadError(null);
      const qs = new URLSearchParams({ level, limit: '20' });
      if (query.trim()) qs.set('q', query.trim());
      fetch(`/api/v1/admissions/school-references?${qs.toString()}`, { signal: ctrl.signal, cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error('unavailable'))))
        .then((j) => setOptions(Array.isArray(j?.data) ? j.data : []))
        .catch((err) => {
          if (err?.name !== 'AbortError') setLoadError('The school list could not be loaded. You can type your school below.');
        })
        .finally(() => setLoading(false));
    }, 200);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, level, open, value.unlisted]);

  React.useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const levelLabel = level === 'PRIMARY' ? 'primary / junior school' : 'high school';

  if (value.unlisted) {
    return (
      <div className="space-y-1.5">
        <div className="relative">
          <Building className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={value.name}
            onChange={(e) => onChange({ referenceId: null, name: e.target.value, unlisted: true })}
            placeholder={`Full official name of your ${levelLabel}`}
            className={`block w-full rounded-lg border bg-white pl-9 pr-3 py-2.5 text-sm ${
              errorMessage ? 'border-red-500' : 'border-slate-300'
            }`}
          />
        </div>
        <p className="text-xs text-amber-800">
          Not on the list: the Registrar will review this school name.{' '}
          <button
            type="button"
            className="font-bold underline cursor-pointer"
            onClick={() => onChange({ referenceId: null, name: '', unlisted: false })}
          >
            Search the list instead
          </button>
        </p>
        {errorMessage && <p className="text-xs text-rose-600 font-medium">{errorMessage}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-1.5" ref={boxRef}>
      {value.referenceId ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50/60 px-3 py-2.5">
          <span className="flex items-center gap-2 text-sm font-semibold text-slate-800 min-w-0">
            <Building className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="truncate">{value.name}</span>
          </span>
          <button
            type="button"
            title="Change school"
            className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
            onClick={() => {
              onChange({ referenceId: null, name: '', unlisted: false });
              setOpen(true);
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            role="combobox"
            aria-expanded={open}
            aria-required={required}
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            placeholder={`Search your ${levelLabel} by name`}
            className={`block w-full rounded-lg border bg-white pl-9 pr-9 py-2.5 text-sm ${
              errorMessage ? 'border-red-500' : 'border-slate-300'
            }`}
          />
          {loading && <Loader2 className="w-4 h-4 text-slate-400 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />}
          {open && (
            <div className="absolute z-20 mt-1 w-full max-h-64 overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
              {options.map((o) => (
                <button
                  type="button"
                  key={o.id}
                  className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 cursor-pointer"
                  onClick={() => {
                    onChange({ referenceId: o.id, name: o.name, unlisted: false });
                    setOpen(false);
                    setQuery('');
                  }}
                >
                  <span className="font-semibold text-slate-800">{o.name}</span>
                  {(o.subcity || o.city) && (
                    <span className="block text-[11px] text-slate-500">{[o.subcity, o.city].filter(Boolean).join(', ')}</span>
                  )}
                </button>
              ))}
              {!loading && options.length === 0 && (
                <p className="px-3 py-2 text-xs text-slate-500">
                  {loadError || (query.trim() ? 'No matching school on the list.' : `No ${levelLabel}s are on the list yet.`)}
                </p>
              )}
              <button
                type="button"
                className="w-full text-left px-3 py-2 text-xs font-bold text-[#0B1843] border-t border-slate-100 hover:bg-slate-50 cursor-pointer"
                onClick={() => {
                  onChange({ referenceId: null, name: query.trim(), unlisted: true });
                  setOpen(false);
                }}
              >
                My school is not listed
              </button>
              <p className="px-3 py-1.5 text-[10px] text-slate-400 border-t border-slate-100">
                School list includes data ©{' '}
                <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline">
                  OpenStreetMap contributors
                </a>
              </p>
            </div>
          )}
        </div>
      )}
      {errorMessage && <p className="text-xs text-rose-600 font-medium">{errorMessage}</p>}
    </div>
  );
}
