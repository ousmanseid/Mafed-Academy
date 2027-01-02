'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { confirmDialog, promptDialog } from '@/components/ui/confirm-dialog';
import { dayText, errorText, pdfUrl, recordsApi } from '@/components/student-records/api';
import { yearLabel } from '@/lib/display-text';
import { toast } from '@/lib/toast';
import { FeeClearanceNote, FeeExceptionDialog, useFeeClearance } from './fee-clearance';
import type { ExitSummary } from './graduation-panel';
import { IssueDocumentDialog, type IssueTarget } from './issue-document';
import { Chip, EXIT_API, ExitDialog, ListTable, money, Tabs, useExitList, useExitRead, Who } from './shared';
import { StudentHistoryDialog } from './student-history';
import { TransferForm } from './transfer-requests';

export type TransferStatus = 'REQUESTED' | 'UNDER_REVIEW' | 'PAYMENT_PENDING' | 'PAYMENT_VERIFIED' | 'APPROVED' | 'COMPLETED' | 'REJECTED' | 'CANCELLED';
export interface Transfer {
  id: string; requestNumber: string; status: TransferStatus; studentId: string; studentCode: string; studentName: string; studentStatus: string;
  gradeName: string | null; sectionName: string | null; academicYear: string | null; destinationSchool: string; reason: string;
  requestedAt: string; requestedByName: string | null; requesterRole: string; effectiveDate: string | null;
  approvedByName: string | null; approvedAt: string | null; closedByName: string | null; closedAt: string | null; decisionNote: string | null; waitingForDirector: boolean;
  transcript: { feeEtb: number; paidAt: string | null; invoiceId: string | null; invoiceNumber: string | null; documentId: string | null; documentNumber: string | null; openRequestStatus: string | null } | null;
}
export const TRANSFER_STATUS: Record<TransferStatus, [string, 'wait' | 'good' | 'bad' | 'plain']> = {
  REQUESTED: ['New request', 'wait'], UNDER_REVIEW: ['Under review', 'wait'], PAYMENT_PENDING: ['Payment pending', 'wait'], PAYMENT_VERIFIED: ['Payment verified', 'good'],
  APPROVED: ['Approved', 'good'], COMPLETED: ['Completed', 'good'], REJECTED: ['Rejected', 'bad'], CANCELLED: ['Cancelled', 'plain'],
};
const TABS = [['', 'All'], ...Object.entries(TRANSFER_STATUS).map(([k, [label]]) => [k, label] as const)] as ReadonlyArray<readonly [TransferStatus | '', string]>;

/** Registrar: decides transfer requests. Only completing one changes the student. */
export function TransfersPanel({ readOnly }: { readOnly?: boolean }) {
  const [status, setStatus] = useState<TransferStatus | ''>('');
  const list = useExitList<Transfer>('transfers', { status });
  const summary = useExitRead<ExitSummary>(`${EXIT_API}/summary`);
  const [open, setOpen] = useState<string | null>(null);
  const [filing, setFiling] = useState(false);
  const counts = summary.data && { ...summary.data.transfers, '': Object.values(summary.data.transfers).reduce((a, b) => a + b, 0) };
  const current = list.data?.items.find((t) => t.id === open);
  const refresh = () => { void list.load(); void summary.load(); };
  return (
    <Card className="space-y-4 border-stitch-border bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Tabs label="Transfer status" tabs={TABS} value={status} onChange={setStatus} counts={counts ?? undefined} />
        {!readOnly && <Button size="sm" onClick={() => setFiling(true)}>File for a family</Button>}
      </div>
      <ListTable list={list} searchLabel="Search by name, student ID or request number" empty="No transfer requests." head={['Student', 'Class', 'New school', 'Requested', 'Letter and transcript', 'Status', '']}>
        {(t) => (
          <tr key={t.id} className="align-top" data-testid="transfer-row">
            <td className="px-2 py-2"><Who name={t.studentName} code={t.studentCode} /></td>
            <td className="px-2 py-2">{[t.gradeName, t.sectionName].filter(Boolean).join(', ')}<span className="block text-slate-500">{yearLabel(t.academicYear ?? '')}</span></td>
            <td className="px-2 py-2">{t.destinationSchool}</td>
            <td className="px-2 py-2">{dayText(t.requestedAt)}<span className="block text-slate-500">{t.requestedByName} ({t.requesterRole.toLowerCase()})</span></td>
            <td className="px-2 py-2">{!t.transcript ? 'Not asked for' : t.transcript.documentNumber ?? (t.transcript.paidAt ? 'Paid, not issued' : 'Not paid')}</td>
            <td className="px-2 py-2"><Chip tone={TRANSFER_STATUS[t.status][1]}>{t.waitingForDirector ? 'With the Director' : TRANSFER_STATUS[t.status][0]}</Chip></td>
            <td className="px-2 py-2 text-right"><Button size="sm" variant="outline" onClick={() => setOpen(t.id)}>Open</Button></td>
          </tr>
        )}
      </ListTable>
      {current && <TransferDialog t={current} readOnly={readOnly} onClose={() => setOpen(null)} onChanged={refresh} />}
      {filing && <ExitDialog title="File a transfer request" onClose={() => setFiling(false)}><TransferForm byCode onCancel={() => setFiling(false)} onSaved={() => { setFiling(false); refresh(); }} /></ExitDialog>}
    </Card>
  );
}

function TransferDialog({ t, readOnly, onClose, onChanged }: { t: Transfer; readOnly?: boolean; onClose: () => void; onChanged: () => void }) {
  const [date, setDate] = useState(t.effectiveDate ?? new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Addis_Ababa' }));
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issue, setIssue] = useState<IssueTarget | null>(null);
  const [history, setHistory] = useState(false);
  const [allowing, setAllowing] = useState(false);

  const act = async (step: string, body: object, done: string) => {
    setBusy(true);
    setError(null);
    try {
      await recordsApi(`${EXIT_API}/transfers/${t.id}/${step}`, body);
      toast.success(done);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
      onChanged();
    }
  };
  const reject = async () => {
    const note = await promptDialog({ title: `Reject the transfer of ${t.studentName}?`, message: 'The student stays active. The family sees the reason.', label: 'Reason', required: true, minLength: 5, confirmLabel: 'Reject', tone: 'danger' });
    if (note !== null) await act('reject', { note }, 'Transfer request rejected.');
  };
  const complete = async () => {
    if (await confirmDialog({ title: `Complete the transfer of ${t.studentName}?`, message: 'The enrollment closes and the student leaves the active class lists. Results and payments are kept. Unpaid school months after the transfer month are cancelled.', confirmLabel: 'Complete transfer' })) await act('complete', { clearanceReviewed: reviewed }, `${t.studentName} is transferred.`);
  };

  const unpaid = t.transcript && !t.transcript.paidAt;
  const active = !['COMPLETED', 'REJECTED', 'CANCELLED'].includes(t.status);
  const fees = useFeeClearance(t.studentId, t.effectiveDate ?? date, active);
  const undecided = ['REQUESTED', 'UNDER_REVIEW', 'PAYMENT_PENDING', 'PAYMENT_VERIFIED'].includes(t.status);
  const facts: Array<[string, React.ReactNode]> = [
    ['Student', `${t.studentName}, ${t.studentCode}`], ['Class', [t.gradeName, t.sectionName, yearLabel(t.academicYear ?? '')].filter(Boolean).join(', ')],
    ['New school', t.destinationSchool], ['Reason', t.reason], ['Requested', `${dayText(t.requestedAt)} by ${t.requestedByName ?? 'unknown'} (${t.requesterRole.toLowerCase()})`],
    ['Transfer date', t.effectiveDate ? dayText(t.effectiveDate) : null], ['Approved', t.approvedAt ? `${dayText(t.approvedAt)} by ${t.approvedByName ?? 'the Registrar'}` : null],
    [TRANSFER_STATUS[t.status][0], t.closedAt ? `${dayText(t.closedAt)} by ${t.closedByName ?? 'unknown'}` : null], ['Note', t.decisionNote],
    ['Letter fee', t.transcript ? `${money(t.transcript.feeEtb)}, ${t.transcript.paidAt ? `paid ${dayText(t.transcript.paidAt)}` : 'not paid yet'}${t.transcript.invoiceNumber ? ` (${t.transcript.invoiceNumber})` : ''}` : 'Letter not asked for yet'],
  ];
  return (
    <>
      <ExitDialog title={`Transfer request ${t.requestNumber}`} wide onClose={onClose}>
        <Chip tone={TRANSFER_STATUS[t.status][1]}>{t.waitingForDirector ? 'With the Director' : TRANSFER_STATUS[t.status][0]}</Chip>
        <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">{facts.filter(([, v]) => v).map(([k, v]) => <React.Fragment key={k}><dt className="text-slate-600">{k}</dt><dd className="font-medium text-slate-900">{v}</dd></React.Fragment>)}</dl>
        {active && fees.data && <FeeClearanceNote c={fees.data} onAllow={readOnly ? () => setAllowing(true) : undefined} />}
        {active && fees.error && <p role="alert" className="text-rose-700">{fees.error}</p>}
        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-800">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setHistory(true)}>Academic records</Button>
          {t.transcript?.documentId && <a className="self-center font-semibold text-[#0B1843] underline" href={pdfUrl(t.transcript.documentId)} target="_blank" rel="noopener">Open letter and transcript {t.transcript.documentNumber}</a>}
          {!readOnly && t.transcript && !t.transcript.documentId && ['APPROVED', 'COMPLETED'].includes(t.status) && <Button size="sm" disabled={!!unpaid} onClick={() => setIssue({ title: `Transfer letter and transcript: ${t.studentName}`, transferRequestId: t.id, docType: 'TransferTranscript' })}>Issue letter and transcript</Button>}
          {!readOnly && !t.transcript && !['REJECTED', 'CANCELLED'].includes(t.status) && <Button size="sm" variant="outline" disabled={busy} onClick={() => void act('transcript', {}, 'Transfer letter added. The family can now pay the fee.')}>Add transfer letter ({money(100)})</Button>}
        </div>
        {!readOnly && undecided && (
          <div className="space-y-3 border-t border-slate-200 pt-4">
            {unpaid && <p className="text-amber-900">The family has to pay the letter fee before you can approve. Finance can record a bank payment.</p>}
            <label className="block max-w-xs font-semibold">Transfer date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-normal" /></label>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy || !t.transcript || !!unpaid || !date || !!fees.data?.blocks} onClick={() => void act('approve', { effectiveDate: date }, 'Transfer approved.')}>Approve</Button>
              {t.status === 'REQUESTED' && <Button size="sm" variant="outline" disabled={busy} onClick={() => void act('review', {}, 'Marked as under review.')}>Start review</Button>}
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void reject()}>Reject</Button>
            </div>
          </div>
        )}
        {!readOnly && t.status === 'APPROVED' && !t.waitingForDirector && (
          <div className="space-y-3 border-t border-slate-200 pt-4">
            {t.transcript && !t.transcript.documentId && <p className="text-slate-700">You can issue the letter before or after completing the transfer.</p>}
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />I checked the open fees and other clearance of this student.</label>
            <div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy || !!fees.data?.blocks} onClick={() => void complete()}>Complete transfer</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => void reject()}>Reject</Button></div>
          </div>
        )}
      </ExitDialog>
      {allowing && <FeeExceptionDialog studentCode={t.studentCode} date={t.effectiveDate ?? date} onClose={() => setAllowing(false)} onDone={() => void fees.load()} />}
      {history && <StudentHistoryDialog studentId={t.studentId} name={t.studentName} onClose={() => setHistory(false)} />}
      {issue && <IssueDocumentDialog target={issue} onClose={() => setIssue(null)} onDone={() => { setIssue(null); onChanged(); }} />}
    </>
  );
}
