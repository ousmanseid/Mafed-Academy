'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, X } from 'lucide-react';
import { cachedJsonFetch } from '@/lib/client-cache';

export interface CourseOption {
  id: string;
  name: string;
  code: string;
  departmentId: string | null;
  departmentName: string | null;
}

const unwrap = (b: any) => (b && typeof b === 'object' && 'data' in b && !Array.isArray(b) ? b.data : b);

/**
 * The courses registered for one grade in course storage (subjects linked to the grade), with their departments.
 * Previous academic history is always recorded against these courses, never against typed names.
 */
export function useGradeCourses(gradeNumber: number | null) {
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!gradeNumber) {
      setCourses([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      const grades = await cachedJsonFetch<any>('/api/v1/academics/grades', { ttlMs: 300_000 });
      const list: any[] = grades.ok ? (Array.isArray(unwrap(grades.data)) ? unwrap(grades.data) : []) : [];
      const grade = list.find((g) => Number(g.gradeNumber) === gradeNumber);
      if (!grade) {
        if (!cancelled) {
          setCourses([]);
          setError(`Grade ${gradeNumber} is not set up in the course list.`);
          setLoading(false);
        }
        return;
      }
      const subs = await cachedJsonFetch<any>(`/api/v1/academics/subjects?gradeId=${encodeURIComponent(grade.id)}`, { ttlMs: 60_000 });
      const rows: any[] = subs.ok ? (Array.isArray(unwrap(subs.data)) ? unwrap(subs.data) : []) : [];
      if (cancelled) return;
      if (!subs.ok) setError('Courses could not be loaded. Try again.');
      setCourses(
        rows
          .map((s) => ({
            id: String(s.id),
            name: String(s.name),
            code: String(s.code ?? ''),
            departmentId: s.departmentId ?? s.department?.id ?? null,
            departmentName: s.department?.name ?? null,
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
      setLoading(false);
    })().catch(() => {
      if (!cancelled) {
        setError('Courses could not be loaded. Try again.');
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [gradeNumber]);

  const departments = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of courses) if (c.departmentId) m.set(c.departmentId, c.departmentName ?? 'Department');
    return [...m.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [courses]);

  return { courses, departments, loading, error };
}

/** Searchable course selector (name or code); only courses of the record's grade, optionally one department. */
export function HistoryCoursePicker({
  courses,
  value,
  departmentId,
  takenIds,
  onChange,
  label,
}: {
  courses: CourseOption[];
  value: string;
  departmentId: string;
  /** Courses already used in other rows (hidden from this row's list). */
  takenIds: Set<string>;
  onChange: (course: CourseOption | null) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; width: number } | null>(null);
  const selected = courses.find((c) => c.id === value) ?? null;

  // The list renders in a portal with fixed coordinates so table scroll areas and modals never clip it.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      const width = Math.min(Math.max(r.width, 288), window.innerWidth - 16);
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
      const below = window.innerHeight - r.bottom;
      setPos(below >= 280 || below >= r.top ? { left, top: r.bottom + 4, width } : { left, bottom: window.innerHeight - r.top + 4, width });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      const t = e.target as Node;
      if (box.current?.contains(t) || panel.current?.contains(t)) return;
      setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const needle = q.trim().toLowerCase();
  const options = courses.filter(
    (c) =>
      (c.id === value || !takenIds.has(c.id)) &&
      (!departmentId || c.departmentId === departmentId) &&
      (!needle || c.name.toLowerCase().includes(needle) || c.code.toLowerCase().includes(needle)),
  );

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-testid="history-course-picker"
        onClick={() => setOpen((o) => !o)}
        className={`flex w-full items-center justify-between gap-2 rounded border px-2 py-1.5 text-left text-xs ${
          selected ? 'border-slate-300 bg-white' : 'border-amber-300 bg-amber-50/50 text-slate-500'
        }`}
      >
        <span className="truncate">
          {selected ? (
            <>
              <span className="font-semibold text-slate-800">{selected.name}</span>
              <span className="ml-1 font-mono text-[10px] text-slate-500">{selected.code}</span>
            </>
          ) : (
            'Select a course…'
          )}
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
      </button>
      {open && pos && createPortal(
        <div
          ref={panel}
          style={{
            position: 'fixed',
            // At least wide enough for full course names; kept inside the window.
            width: Math.max(pos.width, 360),
            left: Math.max(8, Math.min(pos.left, (typeof window !== 'undefined' ? window.innerWidth : 1200) - Math.max(pos.width, 360) - 8)),
            top: pos.top,
            bottom: pos.bottom,
          }}
          className="z-[130] rounded-lg border border-slate-200 bg-white shadow-xl"
        >
          <div className="flex items-center gap-1.5 border-b border-slate-100 px-2 py-1.5">
            <Search className="h-3.5 w-3.5 text-slate-500" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by course name or code"
              className="w-full text-xs outline-none"
              aria-label="Search courses"
            />
            {q && (
              <button type="button" onClick={() => setQ('')} aria-label="Clear search" className="text-slate-500">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <ul role="listbox" className="max-h-56 overflow-y-auto py-1">
            {options.length === 0 && <li className="px-3 py-2 text-[11px] text-slate-500">No matching course in this grade.</li>}
            {options.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={c.id === value}
                  onClick={() => {
                    onChange(c);
                    setOpen(false);
                    setQ('');
                  }}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs hover:bg-slate-50 ${
                    c.id === value ? 'bg-slate-50 font-semibold' : ''
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate" title={c.name}>{c.name}</span>
                    {c.departmentName && <span className="block truncate text-[10px] font-normal text-slate-500">{c.departmentName}</span>}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] text-slate-500">{c.code}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>,
        document.body,
      )}
    </div>
  );
}

/** One course cell for forms that list history rows per grade: loads that grade's courses (shared cache). */
export function GradeCoursePickerCell({
  gradeLevel,
  value,
  takenIds,
  onChange,
  label,
}: {
  gradeLevel: string;
  value: string;
  takenIds: Set<string>;
  onChange: (course: CourseOption | null) => void;
  label: string;
}) {
  const gradeNumber = Number((gradeLevel.match(/\d+/) ?? ['0'])[0]) || null;
  const { courses, loading, error } = useGradeCourses(gradeNumber);
  if (!gradeNumber) return <span className="block rounded border border-dashed border-slate-300 px-2 py-1.5 text-[11px] text-slate-500">Choose the grade first</span>;
  if (loading && !courses.length) return <span className="block px-2 py-1.5 text-[11px] text-slate-500">Loading Grade {gradeNumber} courses…</span>;
  if (error && !courses.length) return <span className="block px-2 py-1.5 text-[11px] text-rose-700">{error}</span>;
  return <HistoryCoursePicker courses={courses} value={value} departmentId="" takenIds={takenIds} onChange={onChange} label={label} />;
}
