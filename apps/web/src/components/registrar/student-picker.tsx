'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { cachedJsonFetch } from '@/lib/client-cache';
import type { RegistrarStudentRow } from './types';

/** Finds a student among all students by name, student ID or email; the search runs in the database. */
export function StudentPicker({
  value,
  onPick,
  hideWithdrawn = false,
  label,
}: {
  value: RegistrarStudentRow | null;
  onPick: (student: RegistrarStudentRow | null) => void;
  hideWithdrawn?: boolean;
  label: string;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<RegistrarStudentRow[]>([]);
  const [total, setTotal] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const seq = useRef(0);

  useEffect(() => {
    if (value) return;
    const mine = ++seq.current;
    setState('loading');
    const timer = setTimeout(
      async () => {
        const q = new URLSearchParams({ view: 'roster', page: '1', pageSize: '25' });
        if (text.trim()) q.set('q', text.trim());
        const res = await cachedJsonFetch<any>(`/api/v1/registrar/students?${q}`, { ttlMs: 15_000 }).catch(() => null);
        if (mine !== seq.current) return; // a later search has priority
        if (!res?.ok || !res.data?.success) return setState('error');
        setRows((res.data.students as RegistrarStudentRow[]).filter((s) => !hideWithdrawn || s.lifecycleStatus !== 'Withdrawn'));
        setTotal(res.data.total);
        setState('ready');
      },
      text ? 250 : 0,
    );
    return () => clearTimeout(timer);
  }, [text, value, hideWithdrawn]);

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-slate-300 bg-slate-50">
        <span className="min-w-0">
          <span className="font-bold text-slate-900 block truncate">{value.fullName}</span>
          <span className="text-slate-600">
            {value.studentCode}
            {value.latestEnrollment ? ` · ${value.latestEnrollment.gradeName}, ${value.latestEnrollment.sectionName || 'no section'}` : ''}
          </span>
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
          placeholder="Search by name, student ID or email"
          autoComplete="off"
          className="w-full p-2.5 pl-8 rounded-lg border border-slate-300 bg-white"
        />
      </div>
      <ul className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100 bg-white" aria-busy={state === 'loading'}>
        {rows.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => onPick(s)} className="w-full text-left px-3 py-2 hover:bg-slate-50 cursor-pointer">
              <span className="font-semibold text-slate-900">{s.fullName}</span>
              <span className="text-slate-600"> · {s.studentCode} · {s.latestEnrollment?.gradeName || 'No grade'}</span>
              {s.lifecycleStatus === 'Withdrawn' && <span className="text-rose-700"> · Withdrawn</span>}
            </button>
          </li>
        ))}
        {rows.length === 0 && (
          <li className="px-3 py-2 text-slate-600">
            {state === 'loading' ? 'Searching…' : state === 'error' ? 'The students could not be loaded. Try the search again.' : 'No student matches this search.'}
          </li>
        )}
      </ul>
      {state === 'ready' && total > 25 && <p className="text-slate-600">Showing the first 25 of {total}. Type more to narrow the list.</p>}
    </div>
  );
}
