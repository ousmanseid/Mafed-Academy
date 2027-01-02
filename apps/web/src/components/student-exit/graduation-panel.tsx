'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { dayText, errorText, recordsApi } from '@/components/student-records/api';
import { StudentAcademicRecordsPanel } from '@/components/academics/academic-record-views';
import { yearLabel } from '@/lib/display-text';
import { toast } from '@/lib/toast';
import { IssueDocumentDialog, type IssueTarget } from './issue-document';
import { IssuedDocuments } from './issued-documents';
import { Chip, EXIT_API, ExitDialog, ListTable, money, Tabs, useExitList, useExitRead, Who } from './shared';
import { StudentHistoryDialog } from './student-history';

interface Row {
  enrollmentId: string; studentId: string; studentCode: string; studentName: string; sectionName: string | null; academicYear: string;
  decisionId: string | null; annualAverage: number | null; graduatedAt: string | null; graduationDate: string | null; caseId: string | null;
  approvedByName: string | null; certificateId: string | null; transcriptId: string | null; reason: string;
}
interface Result { studentName: string | null; success: boolean; outcome: string | null; reason: string | null }
export interface ExitSummary {
  graduation: Record<string, number>; transfers: Record<string, number>; former: Record<string, number>; documents: Record<string, number>;
  fees: { collectedEtb: number; waitingEtb: number; refundedEtb: number; counts: Record<string, number> };
  byYear: Array<{ year: string; graduated: number; transferred: number; withdrawn: number }>;
  directorApproval: 'Optional' | 'Required';
}
const TABS = [['eligible', 'Eligible'], ['not_ready', 'Not ready'], ['waiting', 'Pending approval'], ['graduated', 'Graduated'], ['documents', 'Issued documents']] as const;
type Tab = (typeof TABS)[number][0];

export function GraduationPanel() {
  const [tab, setTab] = useState<Tab>('eligible');
  const summary = useExitRead<ExitSummary>(`${EXIT_API}/summary`);
  const s = summary.data;
  return (
    <Card className="space-y-4 border-stitch-border bg-white p-4">
      <Tabs label="Graduation lists" tabs={TABS} value={tab} onChange={setTab} counts={s ? { ...s.graduation, documents: Object.values(s.documents).reduce((a, b) => a + b, 0) } : undefined} />
      {tab === 'documents' ? <IssuedDocuments /> : <GraduationList key={tab} state={tab} directorApproval={s?.directorApproval ?? 'Optional'} onChanged={() => void summary.load()} />}
    </Card>
  );
}

function GraduationList({ state, directorApproval, onChanged }: { state: Exclude<Tab, 'documents'>; directorApproval: 'Optional' | 'Required'; onChanged: () => void }) {
  const list = useExitList<Row>('graduation', { state });
  const [chosen, setChosen] = useState<Record<string, Row>>({});
  const [approve, setApprove] = useState<Row[] | null>(null);
  const [check, setCheck] = useState<Row | null>(null);
  const [history, setHistory] = useState<Row | null>(null);
  const [issue, setIssue] = useState<IssueTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const picked = Object.values(chosen);
  const refresh = () => { setChosen({}); void list.load(); onChanged(); };

  const decide = async (r: Row, outcome: 'Approved' | 'Cancelled') => {
    if (!(await confirmDialog({ title: `${outcome === 'Approved' ? 'Approve' : 'Take back'} the graduation of ${r.studentName}?`, message: outcome === 'Approved' ? 'The student leaves the active class lists. All records are kept.' : 'The student stays active.', confirmLabel: outcome === 'Approved' ? 'Approve' : 'Take back' }))) return;
    setBusy(true);
    try {
      await recordsApi(`/api/v1/student-cases/${r.caseId}/${outcome === 'Approved' ? 'decision' : 'cancel'}`, { outcome });
      toast.success(`${r.studentName}: ${outcome === 'Approved' ? 'graduated' : 'taken back'}.`);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const head = { eligible: ['', 'Student', 'Class', 'Annual average', ''], not_ready: ['Student', 'Class', 'What is missing', ''], waiting: ['Student', 'Class', 'Graduation date', ''], graduated: ['Student', 'Class', 'Graduated', 'Annual average', 'Documents', ''] }[state];
  const empty = { eligible: 'No Grade 12 student has completed the year and passed yet.', not_ready: 'No other Grade 12 students.', waiting: 'Nothing is waiting for approval.', graduated: 'No students have graduated yet.' }[state];
  return (
    <div className="space-y-3">
      {state === 'eligible' && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-600">Grade 12 results of both semesters are published, the year is passed and no supplementary examination is open.</p>
          <Button size="sm" disabled={picked.length === 0} onClick={() => setApprove(picked)}>{directorApproval === 'Required' ? 'Send to the Director' : 'Approve graduation'}{picked.length ? ` (${picked.length})` : ''}</Button>
        </div>
      )}
      <ListTable list={list} head={head} empty={empty} searchLabel="Search by name or student ID">
        {(r) => {
          const klass = <td className="px-2 py-2">{r.sectionName ?? 'No section'}<span className="block text-slate-500">{yearLabel(r.academicYear)}</span></td>;
          return (
            <tr key={r.enrollmentId} className="align-top" data-testid="graduation-row">
              {state === 'eligible' && <td className="px-2 py-2"><input type="checkbox" aria-label={`Choose ${r.studentName}`} checked={Boolean(chosen[r.enrollmentId])} onChange={(e) => setChosen((c) => { const next = { ...c }; if (e.target.checked) next[r.enrollmentId] = r; else delete next[r.enrollmentId]; return next; })} /></td>}
              <td className="px-2 py-2"><Who name={r.studentName} code={r.studentCode} /></td>
              {klass}
              {state === 'eligible' && <td className="px-2 py-2">{r.annualAverage ?? '–'}</td>}
              {state === 'not_ready' && <td className="px-2 py-2">{r.reason}</td>}
              {state === 'waiting' && <td className="px-2 py-2">{dayText(r.graduationDate)}</td>}
              {state === 'graduated' && <td className="px-2 py-2">{dayText(r.graduatedAt)}{r.approvedByName && <span className="block text-slate-500">approved by {r.approvedByName}</span>}</td>}
              {state === 'graduated' && <td className="px-2 py-2">{r.annualAverage ?? '–'}</td>}
              {state === 'graduated' && (
                <td className="space-y-1 px-2 py-2">
                  {r.certificateId ? <Chip tone="good">Certificate issued</Chip> : <Button size="sm" variant="outline" onClick={() => setIssue({ title: `Graduation certificate: ${r.studentName}`, studentId: r.studentId, docType: 'GraduationCertificate' })}>Issue certificate</Button>}{' '}
                  {r.transcriptId ? <Chip tone="good">Transcript issued</Chip> : <Button size="sm" variant="outline" onClick={() => setIssue({ title: `Final transcript: ${r.studentName}`, studentId: r.studentId, docType: 'Transcript' })}>Issue transcript</Button>}
                </td>
              )}
              <td className="px-2 py-2">
                <div className="flex justify-end gap-2">
                  {state === 'eligible' && <Button size="sm" variant="outline" onClick={() => setCheck(r)}>Check</Button>}
                  {state === 'waiting' && directorApproval === 'Optional' && <Button size="sm" disabled={busy} onClick={() => void decide(r, 'Approved')}>Approve</Button>}
                  {state === 'waiting' && <Button size="sm" variant="outline" disabled={busy} onClick={() => void decide(r, 'Cancelled')}>Take back</Button>}
                  {state !== 'eligible' && <Button size="sm" variant="outline" onClick={() => setHistory(r)}>History</Button>}
                </div>
              </td>
            </tr>
          );
        }}
      </ListTable>
      {check && <CheckDialog row={check} onClose={() => setCheck(null)} onApprove={() => { setApprove([check]); setCheck(null); }} />}
      {approve && <ApproveDialog rows={approve} toDirector={directorApproval === 'Required'} onClose={() => setApprove(null)} onDone={refresh} />}
      {history && <StudentHistoryDialog studentId={history.studentId} name={history.studentName} onClose={() => setHistory(null)} />}
      {issue && <IssueDocumentDialog target={issue} onClose={() => setIssue(null)} onDone={() => { setIssue(null); refresh(); }} />}
    </div>
  );
}

/** Final results and history, with every rule checked again on the server. */
function CheckDialog({ row, onClose, onApprove }: { row: Row; onClose: () => void; onApprove: () => void }) {
  const { data, error } = useExitRead<{ issues: string[]; clearance: { outstandingEtb: number; blocks: boolean; exception: { byName: string } | null } }>(`${EXIT_API}/graduation/${row.decisionId}/check`);
  const ready = data && data.issues.length === 0 && !data.clearance.blocks;
  return (
    <ExitDialog title={`${row.studentName}, ${row.studentCode}`} wide onClose={onClose}>
      <div aria-live="polite">
        {error && <p className="text-rose-700">{error}</p>}
        {!data && !error && <p className="text-slate-500">Checking the graduation rules…</p>}
        {data && data.issues.length > 0 && <ul role="alert" className="list-disc rounded-lg border border-rose-200 bg-rose-50 py-2 pl-6 pr-3 text-rose-800">{data.issues.map((i) => <li key={i}>{i}</li>)}</ul>}
        {data && data.issues.length === 0 && <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 font-semibold text-emerald-800">All graduation rules are met.</p>}
        {data && data.clearance.outstandingEtb > 0 && <p className="mt-2 text-amber-900">Open school fees: {money(data.clearance.outstandingEtb)}{data.clearance.blocks ? '. They must be paid first, or the Director makes an exception.' : data.clearance.exception ? `. The Director allowed this (${data.clearance.exception.byName}).` : ''}</p>}
      </div>
      <StudentAcademicRecordsPanel studentId={row.studentId} />
      <div className="flex justify-end gap-2"><Button variant="outline" size="sm" onClick={onClose}>Close</Button><Button size="sm" disabled={!ready} onClick={onApprove}>Continue to approval</Button></div>
    </ExitDialog>
  );
}

function ApproveDialog({ rows, toDirector, onClose, onDone }: { rows: Row[]; toDirector: boolean; onClose: () => void; onDone: () => void }) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Addis_Ababa' });
  const [graduationDate, setDate] = useState(today);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Result[] | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const r = await recordsApi<{ results: Result[] }>('/api/v1/student-cases/graduation', { decisionIds: rows.map((x) => x.decisionId), graduationDate, finalize: true });
      setResults(r.results);
      onDone();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };
  if (results) {
    const failed = results.filter((r) => !r.success);
    return (
      <ExitDialog title="Graduation" onClose={onClose}>
        <p role="status" className="text-sm font-semibold text-slate-900">{results.length - failed.length} of {results.length} {toDirector ? 'sent to the Director' : 'graduated'}.</p>
        {failed.length > 0 && <ul className="space-y-1 text-rose-800">{failed.map((f) => <li key={f.studentName}><strong>{f.studentName}</strong>: {f.reason}</li>)}</ul>}
        <div className="flex justify-end"><Button size="sm" onClick={onClose}>Close</Button></div>
      </ExitDialog>
    );
  }
  return (
    <ExitDialog title={toDirector ? 'Send to the Director' : 'Approve graduation'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-slate-700">{rows.length === 1 ? `${rows[0]!.studentName}, ${yearLabel(rows[0]!.academicYear)}` : `${rows.length} students`}. {toDirector ? 'The Director approves the graduation.' : 'They leave the active class lists and get the Graduate Portal. All records are kept.'}</p>
        <label className="block font-semibold">Graduation date<input type="date" required max={today} value={graduationDate} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-normal" /></label>
        {error && <p role="alert" className="text-rose-700">{error}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" size="sm" disabled={saving} onClick={onClose}>Cancel</Button><Button type="submit" size="sm" disabled={saving}>{saving ? 'Saving…' : toDirector ? 'Send' : 'Approve graduation'}</Button></div>
      </form>
    </ExitDialog>
  );
}
