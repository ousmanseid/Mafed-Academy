'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ExitDialog, EXIT_API, money, useExitRead } from '@/components/student-exit/shared';
import { dayText, errorText, recordsApi } from '@/components/student-records/api';
import { readable } from '@/lib/display-text';
import { toast } from '@/lib/toast';
import { StudentRecordsModal } from './student-records-modal';
import type { AcademicYearDto, GradeDto, SectionDto, StreamDto } from './types';

interface Former { id: string; studentCode: string; fullName: string; currentLifecycleStatus: string; withdrawalDate: string | null; withdrawalReason: string | null }
interface ReturnCheck {
  student: { lastGrade: string | null };
  oldDebtEtb: number;
  exception: { byName: string; reason: string } | null;
  problems: string[];
  return: { id: string; caseCode: string; invoiceNumber: string | null; requiredNowEtb: number; noTariff: boolean } | null;
  ready: boolean;
}
interface Lists { years: AcademicYearDto[]; grades: GradeDto[]; sections: SectionDto[]; streams: StreamDto[] }
const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-normal';

/** Former students who come back: found here, then checked, billed and registered step by step. */
export function ReturningStudentsPanel({ onRefreshRoster, ...lists }: Lists & { onRefreshRoster: () => Promise<void> }) {
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<Former[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<Former | null>(null);
  const seq = useRef(0);
  const search = useCallback(async (q: string) => {
    const mine = ++seq.current;
    setBusy(true);
    try {
      const found = await recordsApi<Former[]>(`/api/v1/registrar/returning/withdrawn?q=${encodeURIComponent(q.trim())}`);
      if (mine !== seq.current) return;
      setRows(found);
      setError(null);
    } catch (err) {
      if (mine === seq.current) setError(errorText(err));
    } finally {
      if (mine === seq.current) setBusy(false);
    }
  }, []);
  useEffect(() => void search(''), [search]);
  return (
    <Card className="space-y-4 border-stitch-border bg-white p-5 text-xs">
      <div>
        <h2 className="text-base font-bold text-slate-900">Students coming back</h2>
        <p className="mt-1 text-slate-600">A student who transferred or withdrew keeps the same student ID, account and results.</p>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void search(query); }} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input type="search" aria-label="Student ID, name, email or phone" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Student ID, name, email or phone" className="w-full rounded-lg border border-slate-300 py-2 pl-8 pr-3" />
        </div>
        <Button type="submit" size="sm" disabled={busy}>{busy ? 'Searching…' : 'Search'}</Button>
      </form>
      {error && <p role="alert" className="text-rose-700">{error}</p>}
      {rows?.length === 0 && <p className="py-4 text-slate-600">No former student was found.</p>}
      <ul className="divide-y divide-slate-100">
        {rows?.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-testid="former-student">
            <div>
              <p className="text-sm font-semibold text-slate-900">{s.fullName}</p>
              <p className="text-slate-600"><span className="font-mono">{s.studentCode}</span>, {s.currentLifecycleStatus === 'Transferred_Out' ? 'transferred' : readable(s.currentLifecycleStatus).toLowerCase()}{s.withdrawalDate ? ` ${dayText(s.withdrawalDate)}` : ''}</p>
            </div>
            <Button size="sm" onClick={() => setChosen(s)}>Bring back</Button>
          </li>
        ))}
      </ul>
      {chosen && <ReturnDialog key={chosen.id} student={chosen} {...lists} onClose={() => setChosen(null)} onDone={async () => { setChosen(null); await Promise.all([search(query), onRefreshRoster()]); }} />}
    </Card>
  );
}

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${done ? 'bg-emerald-700 text-white' : 'bg-slate-200 text-slate-800'}`}>{done ? <Check className="h-4 w-4" /> : n}</span>
      <div className="min-w-0 flex-1 space-y-2 pb-4"><h3 className="pt-1 text-sm font-bold text-slate-900">{title}{done && <span className="sr-only"> (done)</span>}</h3>{children}</div>
    </li>
  );
}

function ReturnDialog({ student, years, grades, sections, streams, onClose, onDone }: Lists & { student: Former; onClose: () => void; onDone: () => Promise<void> }) {
  const [yearId, setYear] = useState(years.find((y) => y.isCurrent)?.id ?? years[0]?.id ?? '');
  const [gradeId, setGrade] = useState('');
  const [sectionId, setSection] = useState('');
  const [streamId, setStream] = useState('');
  const [records, setRecords] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const grade = grades.find((g) => g.id === gradeId);
  const check = useExitRead<ReturnCheck>(yearId && gradeId ? `${EXIT_API}/returns/check?${new URLSearchParams({ studentId: student.id, academicYearId: yearId, gradeId })}` : null);
  const c = yearId && gradeId ? check.data : null;
  const open = sections.filter((s) => s.isActive && s.academicYearId === yearId && s.gradeId === gradeId);
  const streamMissing = Boolean(grade?.requiresStream && !streamId);
  const act = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await work(); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };
  const bill = () => act(async () => {
    await recordsApi(`${EXIT_API}/returns`, { studentId: student.id, academicYearId: yearId, gradeId, streamId: streamId || undefined });
    await check.load();
  });
  const register = () => act(async () => {
    await recordsApi('/api/v1/registrar/returning/reactivate', { studentId: student.id, targetAcademicYearId: yearId, targetGradeId: gradeId, targetSectionId: sectionId || undefined, targetStreamId: grade?.requiresStream ? streamId : undefined });
    toast.success(`${student.fullName} is registered again.`);
    await onDone();
  });
  const clear = Boolean(c && c.problems.length === 0);
  return (
    <>
      <ExitDialog title={`${student.fullName} comes back`} wide onClose={onClose}>
        <p className="text-sm text-slate-700"><span className="font-mono">{student.studentCode}</span>{c?.student.lastGrade ? `, last grade here: ${c.student.lastGrade}` : ''}</p>
        <ol className="space-y-1">
          <Step n={1} title="Marks from the other school" done={false}>
            <p className="text-slate-700">Needed when the student finished a grade there. Skip this when they come back to the same grade.</p>
            <Button size="sm" variant="outline" onClick={() => setRecords(true)}>Open academic records</Button>
          </Step>
          <Step n={2} title="Year, grade and old fees" done={clear}>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block font-semibold">Academic year<select value={yearId} onChange={(e) => { setYear(e.target.value); setSection(''); }} className={field}>{years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select></label>
              <label className="block font-semibold">Grade<select value={gradeId} onChange={(e) => { setGrade(e.target.value); setSection(''); setStream(''); }} className={field}><option value="">Choose a grade</option>{grades.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
              {grade?.requiresStream && <label className="block font-semibold">Stream<select value={streamId} onChange={(e) => setStream(e.target.value)} className={field}><option value="">Choose a stream</option>{streams.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
            </div>
            <div aria-live="polite">
              {check.error && gradeId && <p className="text-rose-700">{check.error}</p>}
              {c && c.problems.length > 0 && <ul className="list-disc space-y-1 rounded-lg border border-amber-200 bg-amber-50 py-2 pl-6 pr-3 text-amber-950">{c.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
              {clear && <p className="text-emerald-800">{c!.oldDebtEtb > 0 && c!.exception ? `Old fees of ${money(c!.oldDebtEtb)} are open. The Director allowed this (${c!.exception.byName}).` : 'No old fees are open, and the student may enter this grade.'}</p>}
            </div>
          </Step>
          <Step n={3} title="First payment" done={Boolean(c?.ready)}>
            {!c?.return && <Button size="sm" disabled={busy || !clear || streamMissing} onClick={() => void bill()}>Make the invoice</Button>}
            {c?.return && !c.ready && <p className="text-slate-700">{c.return.invoiceNumber}: <strong>{money(c.return.requiredNowEtb)}</strong> to pay now. The family pays online, or Finance records a bank payment. This page shows it when it is paid.</p>}
            {c?.ready && <p className="text-emerald-800">{c.return?.invoiceNumber ? 'The first payment is made.' : c.return?.noTariff ? 'Finance has not approved fees for this year yet. The student is billed when they are approved.' : 'Nothing has to be paid first.'}</p>}
          </Step>
          <Step n={4} title="Section" done={false}>
            <label className="block max-w-xs font-semibold">Section<select value={sectionId} disabled={!gradeId} onChange={(e) => setSection(e.target.value)} className={field}><option value="">{open.length ? 'Choose a section' : 'No section yet: assign it later'}</option>{open.map((s) => <option key={s.id} value={s.id} disabled={Number(s.occupied) >= Number(s.capacity)}>{s.name} ({s.occupied}/{s.capacity})</option>)}</select></label>
          </Step>
        </ol>
        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-800">{error}</p>}
        <div className="flex justify-end gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={onClose}>Close</Button><Button size="sm" disabled={busy || !c?.ready || streamMissing || (open.length > 0 && !sectionId)} onClick={() => void register()}>{busy ? 'Saving…' : 'Register the student'}</Button></div>
      </ExitDialog>
      {records && <StudentRecordsModal studentIdOrCode={student.id} years={years} grades={grades} onClose={() => { setRecords(false); void check.load(); }} />}
    </>
  );
}
