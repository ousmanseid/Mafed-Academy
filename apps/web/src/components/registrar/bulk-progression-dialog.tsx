'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, X, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { invalidateClientCache } from '@/lib/client-cache';

export interface BulkStudent {
  id: string;
  studentName: string;
  studentCode: string;
  streamId: string | null;
  /** The student's own choice for the next grade. */
  streamChoice?: { streamId: string; academicYearId: string } | null;
}

interface BulkResult {
  decisionId: string;
  studentCode: string | null;
  studentName: string | null;
  success: boolean;
  outcome: string | null;
  gradeName?: string | null;
  sectionName?: string | null;
  reason?: string;
}

/** Sent in small groups so the progress shown is what the server has really saved. */
const GROUP = 25;

/** Summary, confirmation, progress and per-student results for promoting (or repeating) many students. */
export function BulkProgressionDialog({
  action,
  students,
  sourceGradeName,
  targetGrade,
  years,
  sections,
  streams,
  onClose,
  onDone,
}: {
  action: 'promote' | 'repeat';
  students: BulkStudent[];
  sourceGradeName: string;
  /** Null for Grade 12: the students are sent for graduation approval. */
  targetGrade: { id: string; name: string; requiresStream: boolean } | null;
  years: Array<{ id: string; name: string }>;
  sections: Array<{ id: string; name: string; academicYearId: string; gradeId: string; capacity: number; occupied: number }>;
  streams: Array<{ id: string; name: string }>;
  onClose: () => void;
  onDone: () => void;
}) {
  const [yearId, setYearId] = useState(years[0]?.id ?? '');
  const [sectionId, setSectionId] = useState('');
  const [streamId, setStreamId] = useState('');
  const [notes, setNotes] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [results, setResults] = useState<BulkResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = progress !== null && results === null;
  const box = useRef<HTMLDivElement>(null);

  const fitting = useMemo(
    () => sections.filter((s) => s.academicYearId === yearId && s.gradeId === targetGrade?.id),
    [sections, yearId, targetGrade?.id],
  );
  const seats = fitting.reduce((n, s) => n + Math.max(0, s.capacity - s.occupied), 0);
  const graduating = action === 'promote' && !targetGrade;
  // Promoted students go where they chose themselves; only a repeating student's missing stream is asked for here.
  const streamOf = (s: BulkStudent) => s.streamId ?? (s.streamChoice?.academicYearId === yearId ? s.streamChoice.streamId : null);
  const withoutStream = targetGrade?.requiresStream ? students.filter((s) => !(action === 'promote' ? streamOf(s) : s.streamId)).length : 0;
  const asksStream = action === 'repeat' && withoutStream > 0;
  const split = action === 'promote' && targetGrade?.requiresStream
    ? streams.map((st) => ({ ...st, count: students.filter((s) => streamOf(s) === st.id).length }))
    : [];
  const ready = graduating || (Boolean(yearId) && fitting.length > 0 && (asksStream ? Boolean(streamId) : withoutStream < students.length || withoutStream === 0));

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => before?.focus?.();
  }, []);

  const confirm = async () => {
    setError(null);
    setProgress(0);
    const all: BulkResult[] = [];
    for (let i = 0; i < students.length; i += GROUP) {
      const group = students.slice(i, i + GROUP);
      try {
        const res = await fetch(graduating ? '/api/v1/student-cases/graduation' : '/api/v1/registrar/progression/bulk', {
          method: 'POST',
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            action,
            decisionIds: group.map((s) => s.id),
            targetAcademicYearId: graduating ? undefined : yearId,
            targetSectionId: sectionId || undefined,
            targetStreamId: streamId || undefined,
            notes: notes.trim() || undefined,
          }),
        });
        const body = await res.json().catch(() => null);
        if (!res.ok || !Array.isArray(body?.data?.results)) throw new Error(body?.error?.message || body?.message || 'The server did not confirm this group.');
        all.push(...body.data.results);
      } catch (err) {
        // Groups already answered are saved; this one and the rest are reported as not confirmed.
        const reason = err instanceof Error ? err.message : 'Not confirmed.';
        all.push(...students.slice(i).map((s, n) => ({
          decisionId: s.id, studentCode: s.studentCode, studentName: s.studentName, success: false, outcome: null,
          reason: n < group.length ? `${reason} Refresh the list to see whether it was saved.` : 'Not sent, because an earlier group failed.',
        })));
        setError(reason);
        break;
      }
      setProgress(Math.min(i + GROUP, students.length));
    }
    invalidateClientCache('/api/v1/registrar/');
    setResults(all);
    onDone();
  };

  const succeeded = results?.filter((r) => r.success) ?? [];
  const failed = results?.filter((r) => !r.success) ?? [];
  const title = graduating ? 'Send for graduation approval' : action === 'promote' ? `Promote to ${targetGrade!.name}` : `Repeat ${sourceGradeName}`;
  const control = 'mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onKeyDown={(e) => e.key === 'Escape' && !running && onClose()}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="bulk-title" className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl bg-white shadow-xl outline-none">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h3 id="bulk-title" className="text-lg font-bold text-slate-900">{title}</h3>
          <button type="button" onClick={onClose} disabled={running} aria-label="Close" className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-40">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-5 py-4 text-sm text-slate-700">
          {!results && (
            <>
              <p>
                <strong className="text-slate-900">{students.length} {students.length === 1 ? 'student' : 'students'}</strong> of {sourceGradeName}{' '}
                {graduating ? 'will wait for graduation approval (Graduation, Pending approval). Each Grade 12 record is checked first.' : action === 'promote' ? `will be enrolled in ${targetGrade!.name}.` : 'will be enrolled in the same grade again.'}{' '}
                Their results of this year stay as they are.
              </p>
              <details className="rounded-lg border border-slate-200 px-3 py-2">
                <summary className="cursor-pointer text-xs font-semibold text-[#0B1843]">Show the selected students</summary>
                <ul className="mt-2 max-h-40 space-y-0.5 overflow-y-auto text-xs">
                  {students.map((s) => <li key={s.id}>{s.studentName} <span className="text-slate-500">{s.studentCode}</span></li>)}
                </ul>
              </details>
              {!graduating && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold">
                    Academic year
                    <select className={control} value={yearId} disabled={running} onChange={(e) => { setYearId(e.target.value); setSectionId(''); }}>
                      {years.length === 0 && <option value="">No later year exists</option>}
                      {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold">
                    Section
                    <select className={control} value={sectionId} disabled={running} onChange={(e) => setSectionId(e.target.value)}>
                      <option value="">Same section name, or one with free seats</option>
                      {fitting.map((s) => <option key={s.id} value={s.id}>{s.name} ({Math.max(0, s.capacity - s.occupied)} free)</option>)}
                    </select>
                  </label>
                  {asksStream && (
                    <label className="text-xs font-semibold sm:col-span-2">
                      Stream for the {withoutStream} {withoutStream === 1 ? 'student' : 'students'} without one
                      <select className={control} value={streamId} disabled={running} onChange={(e) => setStreamId(e.target.value)}>
                        <option value="">Choose a stream</option>
                        {streams.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </label>
                  )}
                </div>
              )}
              {split.length > 0 && (
                <p className="text-xs">
                  Streams chosen by the students: {split.map((s) => `${s.name} ${s.count}`).join(', ')}.
                  {withoutStream > 0 && <strong className="text-amber-800"> {withoutStream} not chosen yet: {withoutStream === 1 ? 'this student stays' : 'these students stay'} unchanged.</strong>}
                </p>
              )}
              <label className="block text-xs font-semibold">
                Note (optional)
                <input className={control} value={notes} disabled={running} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
              </label>
              {!graduating && years.length === 0 && <p role="alert" className="text-xs text-rose-700">No academic year starts after the year of these results. Create the next one on the Registrar dashboard. If it is there already, check its start date.</p>}
              {!graduating && years.length > 0 && fitting.length === 0 && (
                <p role="alert" className="text-xs text-rose-700">{targetGrade?.name} has no section in this year yet. Create one first.</p>
              )}
              {!graduating && fitting.length > 0 && seats < students.length && (
                <p className="text-xs text-amber-800">Only {seats} seats are free. Students without a seat will be listed and stay unchanged.</p>
              )}
              {running && (
                <div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full bg-[#0B1843] transition-[width]" style={{ width: `${Math.round(((progress ?? 0) / students.length) * 100)}%` }} />
                  </div>
                  <p role="status" className="mt-1 text-xs">{progress} of {students.length} processed</p>
                </div>
              )}
            </>
          )}
          {results && (
            <>
              <p role="status" className="flex items-center gap-2 font-semibold text-slate-900">
                <CheckCircle2 className="h-5 w-5 text-emerald-700" /> {succeeded.length} of {results.length} {graduating ? 'sent for approval' : 'confirmed'}
              </p>
              {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
              {failed.length > 0 && (
                <div>
                  <h4 className="mb-1 text-xs font-bold text-slate-900">Not confirmed ({failed.length})</h4>
                  <ul className="max-h-48 space-y-1.5 overflow-y-auto text-xs">
                    {failed.map((r) => (
                      <li key={r.decisionId} className="flex gap-2">
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-700" />
                        <span><strong>{r.studentName ?? 'Student'}</strong> {r.studentCode}: {r.reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {succeeded.length > 0 && (
                <div>
                  <h4 className="mb-1 text-xs font-bold text-slate-900">Confirmed ({succeeded.length})</h4>
                  <ul className="max-h-48 space-y-0.5 overflow-y-auto text-xs">
                    {succeeded.map((r) => (
                      <li key={r.decisionId}>{r.studentName} <span className="text-slate-500">{[r.gradeName, r.sectionName].filter(Boolean).join(', ')}</span></li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
          {results ? (
            <Button onClick={onClose} className="bg-[#0B1843] text-white text-sm">Done</Button>
          ) : (
            <>
              <Button variant="outline" onClick={onClose} disabled={running} className="text-sm">Cancel</Button>
              <Button onClick={() => void confirm()} disabled={!ready || running} className="bg-[#0B1843] text-white text-sm">
                {running ? 'Saving…' : `${graduating ? 'Send' : action === 'promote' ? 'Promote' : 'Register'} ${students.length} ${students.length === 1 ? 'student' : 'students'}`}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
