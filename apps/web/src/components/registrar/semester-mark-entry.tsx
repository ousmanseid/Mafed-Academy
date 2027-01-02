'use client';

import React, { useState } from 'react';
import { Lock, LockOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { confirmDialog, promptDialog } from '@/components/ui/confirm-dialog';
import { errorText, recordsApi } from '@/components/student-records/api';
import { toast } from '@/lib/toast';
import { assessmentShares, describeAssessments, type AssessmentCategory } from './exam-assessments';
import type { EntryWindowView } from './mark-entry-periods';

interface Entry { id: string; gradeId: string; semester: string | null; status: string; entryWindows?: EntryWindowView[] }
interface Result { gradeId: string; gradeName: string; done: boolean; outcome: string }
type State = 'none' | 'open' | 'scheduled' | 'ended';

const STYLE: Record<State, string> = {
  none: 'border-slate-200 bg-slate-100 text-slate-700', open: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  scheduled: 'border-sky-200 bg-sky-50 text-sky-900', ended: 'border-slate-300 bg-slate-200 text-slate-800',
};
const when = (iso: string) => new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Addis_Ababa' }).format(new Date(iso));
const RANK = ['Active', 'Draft', 'Completed', 'Closed'];

/** How the mark entry of one grade and semester stands now. */
export function entryState(entries: Entry[], gradeId: string, semester: string): { state: State; text: string } {
  const entry = entries.filter((e) => e.gradeId === gradeId && e.semester === semester).sort((a, b) => RANK.indexOf(a.status) - RANK.indexOf(b.status))[0];
  const set = entry?.entryWindows?.filter((w) => w.opensAt && w.closesAt) ?? [];
  if (!entry || (set.length === 0 && ['Active', 'Draft'].includes(entry.status))) return { state: 'none', text: 'Not opened yet' };
  const open = entry.status === 'Active' ? set.filter((w) => w.open) : [];
  if (open.length) return { state: 'open', text: `Open until ${when(open.map((w) => w.closesAt!).sort().at(-1)!)}${open.length < set.length ? ` (${open.map((w) => w.label).join(', ')})` : ''}` };
  const next = entry.status === 'Active' ? set.filter((w) => w.state === 'not_started') : [];
  if (next.length) return { state: 'scheduled', text: `Opens ${when(next.map((w) => w.opensAt!).sort()[0]!)}` };
  return { state: 'ended', text: 'Closed' };
}

const SEMESTERS = ['Semester 1', 'Semester 2'] as const;
const day = (shift: number) => new Date(Date.now() + shift * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Addis_Ababa' });
/** A date typed by the Registrar is a school day in Addis Ababa. */
const at = (date: string, time: string) => new Date(`${date}T${time}+03:00`).toISOString();

/** Registrar: opens and closes the mark entry of a semester for some or all grades at once. */
export function SemesterMarkEntry({ academicYearId, yearName, grades, entries, onChanged }: { academicYearId: string; yearName: string; grades: Array<{ id: string; name: string }>; entries: Entry[]; onChanged: () => void }) {
  const [semester, setSemester] = useState<(typeof SEMESTERS)[number]>('Semester 1');
  const [chosen, setChosen] = useState<string[]>([]);
  const [from, setFrom] = useState(day(0));
  const [until, setUntil] = useState(day(14));
  const [assessments, setAssessments] = useState<AssessmentCategory[]>(['test', 'assignment', 'final']);
  const [testMax, setTestMax] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Result[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rows = grades.map((g) => ({ ...g, ...entryState(entries, g.id, semester) }));
  const picked = rows.filter((r) => chosen.includes(r.id));
  const all = rows.length > 0 && picked.length === rows.length;
  const fresh = picked.some((r) => r.state === 'none');
  const { sharedMax } = assessmentShares(assessments);
  const split = assessments.includes('test') && assessments.includes('assignment');

  const act = async (action: 'open' | 'close') => {
    let reason: string | undefined;
    const names = all ? 'all grades' : picked.map((r) => r.name).join(', ');
    if (action === 'close') {
      if (!(await confirmDialog({ title: `Close ${semester} mark entry?`, message: `Teachers of ${names} can no longer enter or change marks. Marks already saved are kept.`, confirmLabel: 'Close mark entry' }))) return;
    } else if (picked.some((r) => r.state === 'ended')) {
      const typed = await promptDialog({ title: `Open ${semester} again?`, message: `The mark entry of ${picked.filter((r) => r.state === 'ended').map((r) => r.name).join(', ')} was already closed.`, label: 'Reason', required: true, minLength: 5, confirmLabel: 'Open again' });
      if (typed === null) return;
      reason = typed.trim();
    }
    setBusy(true);
    setError(null);
    setResults(null);
    try {
      const r = await recordsApi<{ results: Result[] }>('/api/v1/registrar/examinations/semester', {
        academicYearId, semester: semester === 'Semester 1' ? 1 : 2, gradeIds: chosen, action, reason,
        ...(action === 'open' ? { opensAt: from <= day(0) ? new Date().toISOString() : at(from, '00:00:00'), closesAt: at(until, '23:59:00'), assessments, ...(split && testMax ? { testMax: Number(testMax) } : {}) } : {}),
      });
      const failed = r.results.filter((x) => !x.done);
      if (failed.length === 0) toast.success(`${semester} mark entry ${action === 'open' ? 'opened' : 'closed'} for ${names}.`);
      setResults(failed.length ? r.results : null);
      setChosen(failed.map((f) => f.gradeId));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
      onChanged();
    }
  };

  const field = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-normal';
  return (
    <Card className="space-y-4 border-stitch-border bg-white p-4 text-xs" data-testid="semester-mark-entry">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-slate-900">Mark entry, {yearName}</h2>
        <div role="group" aria-label="Semester" className="inline-flex rounded-lg border border-slate-300 p-0.5">
          {SEMESTERS.map((s) => <button key={s} type="button" aria-pressed={semester === s} onClick={() => { setSemester(s); setChosen([]); setResults(null); }} className={`rounded-md px-3 py-1.5 font-bold ${semester === s ? 'bg-[#0B1843] text-white' : 'text-slate-700'}`}>{s}</button>)}
        </div>
      </div>
      <fieldset className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        <legend className="sr-only">Grades</legend>
        <label className="flex cursor-pointer items-center gap-3 bg-slate-50 px-3 py-2.5 text-sm font-bold text-slate-900"><input type="checkbox" className="h-4 w-4" checked={all} ref={(el) => { if (el) el.indeterminate = picked.length > 0 && !all; }} onChange={() => setChosen(all ? [] : rows.map((r) => r.id))} />All grades</label>
        {rows.map((r) => (
          <label key={r.id} className="flex cursor-pointer flex-wrap items-center gap-3 px-3 py-2.5 text-sm text-slate-900">
            <input type="checkbox" className="h-4 w-4" checked={chosen.includes(r.id)} onChange={(e) => setChosen((c) => (e.target.checked ? [...c, r.id] : c.filter((x) => x !== r.id)))} />
            <span className="flex-1 font-semibold">{r.name}</span>
            <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${STYLE[r.state]}`}>{r.text}</span>
          </label>
        ))}
      </fieldset>
      <div className="grid max-w-md grid-cols-2 gap-3">
        <label className="font-semibold">First day<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={field} /></label>
        <label className="font-semibold">Last day<input type="date" value={until} min={from} onChange={(e) => setUntil(e.target.value)} className={field} /></label>
      </div>
      {fresh && (
        <div className="space-y-2">
          <div role="group" aria-label="Assessments" className="flex flex-wrap items-center gap-4 text-sm">
            {(['test', 'assignment', 'final'] as const).map((c) => <label key={c} className="inline-flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={assessments.includes(c)} onChange={(e) => setAssessments((a) => (['test', 'assignment', 'final'] as const).filter((x) => (x === c ? e.target.checked : a.includes(x))))} />{{ test: 'Test', assignment: 'Assignment', final: 'Final Examination' }[c]}</label>)}
            {split && <label className="inline-flex items-center gap-2">Test marks<input type="number" min={1} max={sharedMax - 1} placeholder={String(sharedMax / 2)} value={testMax} onChange={(e) => setTestMax(e.target.value)} className="w-16 rounded-lg border border-slate-300 p-1.5" /></label>}
          </div>
          <p className="text-slate-600">{assessments.length ? describeAssessments(assessments) : 'Choose at least one assessment.'}</p>
        </div>
      )}
      {error && <p role="alert" className="text-rose-700">{error}</p>}
      {results && <ul role="status" className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950">{results.map((r) => <li key={r.gradeId}><strong>{r.gradeName}</strong>: {r.outcome}</li>)}</ul>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy || picked.length === 0 || !from || !until || until < from || (fresh && assessments.length === 0)} onClick={() => void act('open')}><LockOpen className="mr-1 h-3.5 w-3.5" />{busy ? 'Saving…' : 'Open'}</Button>
        <Button size="sm" variant="outline" disabled={busy || !picked.some((r) => r.state === 'open' || r.state === 'scheduled')} onClick={() => void act('close')}><Lock className="mr-1 h-3.5 w-3.5" />Close</Button>
      </div>
    </Card>
  );
}
