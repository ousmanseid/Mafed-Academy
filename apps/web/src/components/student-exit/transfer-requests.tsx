'use client';

import Link from '@/components/ui/link';
import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { dayText, errorText, pdfUrl, recordsApi } from '@/components/student-records/api';
import { toast } from '@/lib/toast';
import { Chip, EXIT_API, money, useExitRead } from './shared';
import { TRANSFER_STATUS, type Transfer } from './transfers-panel';

const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-normal';

/** A new request. `byCode`: the Registrar files it for a family and types the student ID. */
export function TransferForm({ studentId, byCode, onCancel, onSaved }: { studentId?: string; byCode?: boolean; onCancel: () => void; onSaved: () => void }) {
  const [code, setCode] = useState('');
  const [destinationSchool, setSchool] = useState('');
  const [reason, setReason] = useState('');
  const [transcript, setTranscript] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const t = await recordsApi<Transfer>(`${EXIT_API}/transfers`, { studentId: byCode ? code.trim() : studentId, destinationSchool, reason, transcript });
      toast.success(`Transfer request ${t.requestNumber} sent.`);
      onSaved();
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-3 text-xs">
      {byCode && <label className="block font-semibold">Student ID<input required value={code} onChange={(e) => setCode(e.target.value)} className={field} /></label>}
      <label className="block font-semibold">New school<input required minLength={2} maxLength={200} value={destinationSchool} onChange={(e) => setSchool(e.target.value)} className={field} /></label>
      <label className="block font-semibold">Reason for the transfer<textarea required minLength={10} maxLength={1000} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className={field} /></label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={transcript} onChange={(e) => setTranscript(e.target.checked)} /><span>Official transfer transcript, {money(100)}<span className="block text-xs text-slate-600">Most schools ask for it. The Registrar can approve after the fee is paid.</span></span></label>
      <p className="text-slate-600">The student goes on studying here until the Registrar completes the transfer.</p>
      {error && <p role="alert" className="text-rose-700">{error}</p>}
      <div className="flex gap-2"><Button type="submit" size="sm" disabled={saving}>{saving ? 'Sending…' : 'Send request'}</Button><Button type="button" size="sm" variant="outline" disabled={saving} onClick={onCancel}>Cancel</Button></div>
    </form>
  );
}

/** Student or guardian: transfer requests of one student, their fee and the transcript. */
export function TransferRequests({ studentId, left, payHref }: { studentId?: string; left: boolean; payHref: string }) {
  const { data, error, load } = useExitRead<{ items: Transfer[] }>(`${EXIT_API}/transfers/mine${studentId ? `?studentId=${studentId}` : ''}`, ['students', 'parents', 'finance']);
  const [filing, setFiling] = useState(false);
  const [busy, setBusy] = useState(false);
  const openRequest = data?.items.some((t) => !['COMPLETED', 'REJECTED', 'CANCELLED'].includes(t.status));
  if (left && data?.items.length === 0) return null;

  const act = async (t: Transfer, step: 'cancel' | 'transcript') => {
    const ok = step === 'cancel'
      ? await confirmDialog({ title: 'Cancel this transfer request?', message: 'You can send a new one later.', confirmLabel: 'Cancel request', cancelLabel: 'Keep it', tone: 'danger' })
      : await confirmDialog({ title: 'Ask for the official transfer transcript?', message: `A document fee of ${money(100)} will be added to your payments.`, confirmLabel: 'Ask for transcript' });
    if (!ok) return;
    setBusy(true);
    try {
      await recordsApi(`${EXIT_API}/transfers/${t.id}/${step}`, {});
      toast.success(step === 'cancel' ? 'Transfer request cancelled.' : 'Transcript added.');
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
      void load();
    }
  };

  return (
    <Card className="space-y-4 border-stitch-border bg-white p-5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-900">Transfer to another school</h2>
        {!left && !openRequest && !filing && data && <Button size="sm" onClick={() => setFiling(true)}>Request a transfer</Button>}
      </div>
      {error && <p role="alert" className="text-rose-700">{error} <button type="button" className="underline" onClick={() => void load()}>Retry</button></p>}
      {!data && !error && <p role="status" className="text-slate-500">Loading…</p>}
      {filing && <TransferForm studentId={studentId} onCancel={() => setFiling(false)} onSaved={() => { setFiling(false); void load(); }} />}
      {data?.items.length === 0 && !filing && <p className="text-slate-600">No transfer has been requested.</p>}
      <ul className="divide-y divide-slate-100">
        {data?.items.map((t) => (
          <li key={t.id} className="space-y-2 py-3" data-testid="my-transfer">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><p className="text-sm font-semibold text-slate-900">To {t.destinationSchool}</p><p className="text-slate-600"><span className="font-mono">{t.requestNumber}</span>, requested {dayText(t.requestedAt)}{t.effectiveDate && ['APPROVED', 'COMPLETED'].includes(t.status) ? `, transfer date ${dayText(t.effectiveDate)}` : ''}</p></div>
              <Chip tone={TRANSFER_STATUS[t.status][1]}>{TRANSFER_STATUS[t.status][0]}</Chip>
            </div>
            {t.decisionNote && <p className="text-slate-700">Note from the school: {t.decisionNote}</p>}
            {t.transcript && !['REJECTED', 'CANCELLED'].includes(t.status) && (
              <p className="text-slate-700">Official transcript: {t.transcript.documentId ? <a className="font-semibold text-[#0B1843] underline" href={pdfUrl(t.transcript.documentId, true)}>download {t.transcript.documentNumber}</a> : t.transcript.paidAt ? 'fee paid, the Registrar will issue it.' : `${money(t.transcript.feeEtb)} to pay.`}</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {t.transcript && !t.transcript.paidAt && !['REJECTED', 'CANCELLED'].includes(t.status) && <Link href={payHref} className="rounded-lg bg-[#0B1843] px-3 py-2 font-bold text-white">Pay {money(t.transcript.feeEtb)}</Link>}
              {!t.transcript && !['REJECTED', 'CANCELLED'].includes(t.status) && <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(t, 'transcript')}>Ask for the official transcript</Button>}
              {['REQUESTED', 'UNDER_REVIEW', 'PAYMENT_PENDING', 'PAYMENT_VERIFIED'].includes(t.status) && <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(t, 'cancel')}>Cancel request</Button>}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
