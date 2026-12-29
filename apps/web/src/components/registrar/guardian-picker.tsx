'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { cachedJsonFetch } from '@/lib/client-cache';
import type { GuardianDirectoryRow } from './types';

/** Finds a guardian among all guardians by name, email, phone or child; the search runs in the database. */
export function GuardianPicker({
  value,
  onPick,
  label,
}: {
  value: GuardianDirectoryRow | null;
  onPick: (guardian: GuardianDirectoryRow | null) => void;
  label: string;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<GuardianDirectoryRow[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const seq = useRef(0);

  useEffect(() => {
    if (value) return;
    const mine = ++seq.current;
    setState('loading');
    const timer = setTimeout(
      async () => {
        const q = new URLSearchParams({ limit: '25' });
        if (text.trim()) q.set('q', text.trim());
        const res = await cachedJsonFetch<any>(`/api/v1/registrar/guardians?${q}`, { ttlMs: 15_000 }).catch(() => null);
        if (mine !== seq.current) return; // a later search has priority
        if (!res?.ok || !res.data?.success) return setState('error');
        setRows(res.data.guardians || []);
        setState('ready');
      },
      text ? 250 : 0,
    );
    return () => clearTimeout(timer);
  }, [text, value]);

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-slate-300 bg-slate-50">
        <span className="min-w-0">
          <span className="font-bold text-slate-900 block truncate">{value.fullName}</span>
          <span className="text-slate-600 break-all">{[value.email, value.phone].filter(Boolean).join(' · ')}</span>
        </span>
        <button type="button" onClick={() => onPick(null)} className="shrink-0 font-semibold text-[#0B1843] underline cursor-pointer">
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="sr-only">{label}</label>
      <div className="relative">
        <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden />
        <input
          id={id}
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          placeholder="Search by name, email or phone"
          autoComplete="off"
          className="w-full p-2.5 pl-8 rounded-lg border border-slate-300 bg-white"
        />
      </div>
      <ul className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100 bg-white" aria-busy={state === 'loading'}>
        {rows.map((g) => (
          <li key={g.id}>
            <button type="button" onClick={() => onPick(g)} className="w-full text-left px-3 py-2 hover:bg-slate-50 cursor-pointer">
              <span className="font-semibold text-slate-900">{g.fullName}</span>
              <span className="text-slate-600"> · {[g.email, g.phone].filter(Boolean).join(' · ')}</span>
            </button>
          </li>
        ))}
        {rows.length === 0 && (
          <li className="px-3 py-2 text-slate-600">
            {state === 'loading' ? 'Searching…' : state === 'error' ? 'The guardians could not be loaded. Try again.' : 'No guardian found.'}
          </li>
        )}
      </ul>
    </div>
  );
}
