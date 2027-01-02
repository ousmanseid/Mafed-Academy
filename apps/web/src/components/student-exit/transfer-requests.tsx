'use client';

import { useT } from '@/lib/i18n';
import Link from '@/components/ui/link';
import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { dayText, errorText, pdfUrl, recordsApi } from '@/components/student-records/api';
import { toast } from '@/lib/toast';
import { FeeClearanceNote, useFeeClearance } from './fee-clearance';
import { Chip, EXIT_API, money, useExitRead } from './shared';
import { TRANSFER_STATUS, type Transfer } from './transfers-panel';

const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-normal';

/** A new request. `byCode`: the Registrar files it for a family and types the student ID. */
export function TransferForm({ studentId, byCode, onCancel, onSaved }: { studentId?: string; byCode?: boolean; onCancel: () => void; onSaved: () => void }) {
  const tr = useT();
  const [code, setCode] = useState('');
  const [destinationSchool, setSchool] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const t = await recordsApi<Transfer>(`${EXIT_API}/transfers`, { studentId: byCode ? code.trim() : studentId, destinationSchool, reason });
      toast.success(tr('Transfer request {0} sent.', [t.requestNumber]));
      onSaved();
    } catch (err) {
      setError(tr(errorText(err)));
      setSaving(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-3 text-xs">
      {byCode && <label className="block font-semibold">{tr('Student ID')}<input required value={code} onChange={(e) => setCode(e.target.value)} className={field} /></label>}
      <label className="block font-semibold">{tr('New school')}<input required minLength={2} maxLength={200} value={destinationSchool} onChange={(e) => setSchool(e.target.value)} className={field} /></label>
      <label className="block font-semibold">{tr('Reason for the transfer')}<textarea required minLength={10} maxLength={1000} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className={field} /></label>
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-700">
        <p className="font-semibold text-slate-900">{tr('To pay before the transfer')}</p>
        <ul className="mt-1 list-disc space-y-1 pl-4"><li>{tr('{0} for the transfer letter and the official transcript for the new school', [money(100)])}</li><li>{tr('School fees up to the leaving month. The later months are cancelled.')}</li></ul>
      </div>
      <p className="text-slate-600">{tr('The student goes on studying here until the Registrar completes the transfer.')}</p>
      {error && <p role="alert" className="text-rose-700">{tr(error)}</p>}
      <div className="flex gap-2"><Button type="submit" size="sm" disabled={saving}>{saving ? tr('Sending…') : tr('Send request')}</Button><Button type="button" size="sm" variant="outline" disabled={saving} onClick={onCancel}>{tr('Cancel')}</Button></div>
    </form>
  );
}

/** Student or guardian: transfer requests of one student, their fee and the transcript. */
export function TransferRequests({ studentId, left, payHref }: { studentId?: string; left: boolean; payHref: string }) {
  const tr = useT();
  const { data, error, load } = useExitRead<{ items: Transfer[] }>(`${EXIT_API}/transfers/mine${studentId ? `?studentId=${studentId}` : ''}`, ['students', 'parents', 'finance']);
  const [filing, setFiling] = useState(false);
  const [busy, setBusy] = useState(false);
  const openRequest = data?.items.some((t) => !['COMPLETED', 'REJECTED', 'CANCELLED'].includes(t.status));
  const fees = useFeeClearance(studentId, data?.items.find((t) => !['COMPLETED', 'REJECTED', 'CANCELLED'].includes(t.status))?.effectiveDate ?? new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Addis_Ababa' }), Boolean(!left && (openRequest || filing)));
  if (left && data?.items.length === 0) return null;

  const act = async (t: Transfer, step: 'cancel' | 'transcript') => {
    const ok = step === 'cancel'
      ? await confirmDialog({ title: tr('Cancel this transfer request?'), message: tr('You can send a new one later.'), confirmLabel: tr('Cancel request'), cancelLabel: tr('Keep it'), tone: 'danger' })
      : await confirmDialog({ title: tr('Ask for the transfer letter and transcript?'), message: tr('A document fee of {0} will be added to your payments.', [money(100)]), confirmLabel: tr('Ask for it') });
    if (!ok) return;
    setBusy(true);
    try {
      await recordsApi(`${EXIT_API}/transfers/${t.id}/${step}`, {});
      toast.success(step === 'cancel' ? tr('Transfer request cancelled.') : tr('Transfer letter added.'));
    } catch (err) {
      toast.error(tr(errorText(err)));
    } finally {
      setBusy(false);
      void load();
    }
  };

  return (
    <Card className="space-y-4 border-stitch-border bg-white p-5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-900">{tr('Transfer to another school')}</h2>
        {!left && !openRequest && !filing && data && <Button size="sm" onClick={() => setFiling(true)}>{tr('Request a transfer')}</Button>}
      </div>
      {error && <p role="alert" className="text-rose-700">{tr(error)} <button type="button" className="underline" onClick={() => void load()}>{tr('Retry')}</button></p>}
      {!data && !error && <p role="status" className="text-slate-500">{tr('Loading…')}</p>}
      {!left && (openRequest || filing) && fees.data && <FeeClearanceNote c={fees.data} payHref={payHref} />}
      {filing && <TransferForm studentId={studentId} onCancel={() => setFiling(false)} onSaved={() => { setFiling(false); void load(); }} />}
      {data?.items.length === 0 && !filing && <p className="text-slate-600">{tr('No transfer has been requested.')}</p>}
      <ul className="divide-y divide-slate-100">
        {data?.items.map((t) => (
          <li key={t.id} className="space-y-2 py-3" data-testid="my-transfer">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><p className="text-sm font-semibold text-slate-900">{tr('To {0}', [t.destinationSchool])}</p><p className="text-slate-600"><span className="font-mono">{t.requestNumber}</span>{tr(', requested {0}{1}', [tr(dayText(t.requestedAt)), t.effectiveDate && ['APPROVED', 'COMPLETED'].includes(t.status) ? tr(', transfer date {0}', [tr(dayText(t.effectiveDate))]) : ''])}</p></div>
              <Chip tone={TRANSFER_STATUS[t.status][1]}>{tr(TRANSFER_STATUS[t.status][0])}</Chip>
            </div>
            {t.decisionNote && <p className="text-slate-700">{tr('Note from the school: {0}', [t.decisionNote])}</p>}
            {t.transcript && !['REJECTED', 'CANCELLED'].includes(t.status) && (
              <p className="text-slate-700">{tr('Transfer letter and transcript:')}{' '}{t.transcript.documentId ? <a className="font-semibold text-[#0B1843] underline" href={pdfUrl(t.transcript.documentId, true)}>{tr('download {0}', [t.transcript.documentNumber])}</a> : t.transcript.paidAt ? tr('fee paid, the Registrar will issue it.') : tr('{0} to pay.', [money(t.transcript.feeEtb)])}</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {t.transcript && !t.transcript.paidAt && !['REJECTED', 'CANCELLED'].includes(t.status) && <Link href={payHref} className="rounded-lg bg-[#0B1843] px-3 py-2 font-bold text-white">{tr('Pay {0}', [money(t.transcript.feeEtb)])}</Link>}
              {!t.transcript && !['REJECTED', 'CANCELLED'].includes(t.status) && <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(t, 'transcript')}>{tr('Ask for the transfer letter ({0})', [money(100)])}</Button>}
              {['REQUESTED', 'UNDER_REVIEW', 'PAYMENT_PENDING', 'PAYMENT_VERIFIED'].includes(t.status) && <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(t, 'cancel')}>{tr('Cancel request')}</Button>}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
