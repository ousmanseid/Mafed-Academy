'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { extractApiError } from './types';

interface CoursesData {
  enrollments: Array<{ id: string; academicYearId: string; academicYearName: string | null; gradeName: string | null; status: string }>;
  enrollment: {
    id: string;
    academicYearId: string;
    academicYearName: string | null;
    gradeName: string | null;
    streamName: string | null;
    sectionName: string | null;
    status: string;
    editable: boolean;
    requiresStream: boolean;
    streamMissing: boolean;
  };
  registered: Array<{
    registrationId: string;
    subjectId: string;
    code: string;
    name: string;
    semester: string;
    status: string;
    inCurriculum: boolean;
    subjectActive: boolean;
    hasMarks: boolean;
  }>;
  eligible: Array<{
    subjectId: string;
    code: string;
    name: string;
    semesters: string[];
    registeredSemesters: string[];
    fullyRegistered: boolean;
  }>;
}

/**
 * Registrar view of one student's current-enrollment courses. Courses are chosen from the official
 * curriculum of the enrollment's academic year, grade and stream (never typed), and every change is saved
 * at once to the student's course registrations, which feed the gradebook, assignments and results.
 */
export function StudentCoursesPanel({ studentId, onChanged }: { studentId: string; onChanged?: (msg: string) => void }) {
  const [data, setData] = useState<CoursesData | null>(null);
  const [yearId, setYearId] = useState<string>('');
  const [subjectId, setSubjectId] = useState('');
  const [semester, setSemester] = useState<'Both' | 'Semester 1' | 'Semester 2'>('Both');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const q = yearId ? `?academicYearId=${encodeURIComponent(yearId)}` : '';
    try {
      const res = await fetch(`/api/v1/registrar/students/${encodeURIComponent(studentId)}/courses${q}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.data) {
        setData(json.data);
        if (!yearId) setYearId(json.data.enrollment.academicYearId);
      } else {
        setMessage({ ok: false, text: extractApiError(json, 'Courses could not be loaded.') });
      }
    } finally {
      setLoading(false);
    }
  }, [studentId, yearId]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);
  useRealtimeSync(['registrar', 'academics'], () => void load());

  const current = useMemo(() => (data?.registered ?? []).filter((r) => r.status === 'Registered'), [data]);
  const chosen = data?.eligible.find((c) => c.subjectId === subjectId) ?? null;
  const duplicateWarning = chosen
    ? chosen.fullyRegistered
      ? `${chosen.name} is already registered for ${chosen.registeredSemesters.join(' and ')}.`
      : semester !== 'Both' && chosen.registeredSemesters.includes(semester)
        ? `${chosen.name} is already registered for ${semester}.`
        : null
    : null;

  const add = async () => {
    if (!data || !chosen) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/v1/registrar/students/${encodeURIComponent(studentId)}/courses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          enrollmentId: data.enrollment.id,
          subjectId: chosen.subjectId,
          semesters: semester === 'Both' ? undefined : [semester],
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setMessage({ ok: false, text: extractApiError(json, 'The course could not be added.') });
        return;
      }
      const text = `Added ${chosen.name} (${(json.data.added as string[]).join(', ')}).`;
      setMessage({ ok: true, text });
      setSubjectId('');
      onChanged?.(text);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const drop = async (r: CoursesData['registered'][number]) => {
    if (!window.confirm(`Remove ${r.name} (${r.semester}) from this student's courses?`)) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/v1/registrar/students/${encodeURIComponent(studentId)}/courses/${encodeURIComponent(r.registrationId)}`,
        { method: 'DELETE', credentials: 'include' },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setMessage({ ok: false, text: extractApiError(json, 'The course could not be removed.') });
        return;
      }
      const text = `Removed ${r.name} (${r.semester}).`;
      setMessage({ ok: true, text });
      onChanged?.(text);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const input = 'p-2 rounded-lg border border-slate-300 bg-white text-xs';
  return (
    <section className="space-y-3 text-xs" data-testid="student-courses-panel">
      <div className="flex items-center justify-between">
        <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
          <BookOpen className="w-4 h-4 text-[#0B1843]" /> Current enrollment courses
        </h4>
        <button type="button" onClick={() => void load()} className="text-slate-500 hover:text-slate-900" aria-label="Refresh courses">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
      {message && (
        <div className={`p-2 rounded-lg border font-semibold ${message.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>
          {message.text}
        </div>
      )}
      {loading && !data && <p className="text-slate-500">Loading courses…</p>}
      {data && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <label className="space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Academic year</span>
              <select aria-label="Academic year" value={yearId} onChange={(e) => setYearId(e.target.value)} className={`${input} w-full`}>
                {data.enrollments.map((e) => (
                  <option key={e.id} value={e.academicYearId}>
                    {e.academicYearName ?? 'Year'} · {e.gradeName ?? ''} ({e.status})
                  </option>
                ))}
              </select>
            </label>
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">Grade</span>
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 font-semibold">{data.enrollment.gradeName ?? '—'}</div>
            </div>
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">Stream</span>
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 font-semibold">
                {data.enrollment.requiresStream ? data.enrollment.streamName ?? 'Not assigned' : 'Not applicable'}
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">Section</span>
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 font-semibold">{data.enrollment.sectionName ?? 'Not placed'}</div>
            </div>
          </div>

          {data.enrollment.streamMissing && (
            <p className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
              Grade 11–12 courses depend on the stream. Place the student in Natural Science or Social Science first.
            </p>
          )}

          <table className="w-full">
            <thead className="text-[10px] uppercase text-slate-500">
              <tr>
                <th className="text-left py-1">Course</th>
                <th className="text-left py-1">Semester</th>
                <th className="text-left py-1">Status</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100" data-testid="registered-courses">
              {current.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-2 text-slate-500">No courses are registered for this enrollment.</td>
                </tr>
              )}
              {current.map((r) => (
                <tr key={r.registrationId}>
                  <td className="py-1.5 font-semibold text-slate-800">
                    {r.name} <span className="font-mono text-[10px] text-slate-400">{r.code}</span>
                    {!r.inCurriculum && <span className="ml-1 text-[10px] text-amber-700">(no longer in the curriculum)</span>}
                  </td>
                  <td className="py-1.5">{r.semester}</td>
                  <td className="py-1.5">{r.hasMarks ? 'Has marks' : 'Registered'}</td>
                  <td className="py-1.5 text-right">
                    {data.enrollment.editable && !r.hasMarks && (
                      <button type="button" disabled={busy} onClick={() => void drop(r)} className="text-rose-700 inline-flex items-center gap-1 font-bold disabled:opacity-50">
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {data.enrollment.editable ? (
            <div className="flex flex-wrap items-end gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
              <label className="space-y-1 flex-1 min-w-[200px]">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Add course from the curriculum</span>
                <select aria-label="Eligible course" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className={`${input} w-full`}>
                  <option value="">Choose an eligible course…</option>
                  {data.eligible.map((c) => (
                    <option key={c.subjectId} value={c.subjectId} disabled={c.fullyRegistered}>
                      {`${c.name.includes(`(${c.code})`) ? c.name : `${c.name} (${c.code})`}${c.fullyRegistered ? ' · already registered' : ''}`}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Semester</span>
                <select aria-label="Course semester" value={semester} onChange={(e) => setSemester(e.target.value as any)} className={input}>
                  <option value="Both">Both semesters</option>
                  <option value="Semester 1">Semester 1</option>
                  <option value="Semester 2">Semester 2</option>
                </select>
              </label>
              <Button type="button" disabled={busy || !chosen || Boolean(duplicateWarning)} onClick={() => void add()} className="bg-[#0B1843] text-white font-bold">
                <Plus className="w-3.5 h-3.5 mr-1" /> Add course
              </Button>
              {duplicateWarning && <p className="w-full text-amber-800 font-semibold">{duplicateWarning}</p>}
              {data.eligible.length === 0 && (
                <p className="w-full text-slate-500">No active curriculum courses are configured for this grade and year.</p>
              )}
            </div>
          ) : (
            <p className="text-slate-500">This academic year is closed; its courses are kept as history.</p>
          )}
        </>
      )}
    </section>
  );
}
