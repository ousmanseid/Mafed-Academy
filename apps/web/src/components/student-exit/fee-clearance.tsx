'use client';

import { useT } from '@/lib/i18n';
import Link from '@/components/ui/link';
import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { errorText, recordsApi } from '@/components/student-records/api';
import { toast } from '@/lib/toast';
import { EXIT_API, ExitDialog, money, useExitRead } from './shared';

export interface FeeClearance {
  studentId: string; studentCode: string; studentName: string; studentStatus: string;
  purpose: 'Leaving' | 'Returning'; policy: 'Warn' | 'Block' | 'Off'; outstandingEtb: number; laterEtb: number;
  exception: { amountEtb: number; reason: string; byName: string; at: string } | null; blocks: boolean;
}

/** The school fees of one student up to the leaving month. */
export const useFeeClearance = (studentId: string | undefined, date?: string | null, enabled = true) =>
  useExitRead<FeeClearance>(enabled ? `${EXIT_API}/clearance?${new URLSearchParams({ ...(studentId ? { studentId } : {}), ...(date ? { date } : {}) })}` : null, ['students', 'parents', 'finance', 'registrar']);

/** What is still to pay before leaving. `payHref` for the family, `onAllow` for the Director. */
export function FeeClearanceNote({ c, payHref, onAllow }: { c: FeeClearance; payHref?: string; onAllow?: () => void }) {
  const tr = useT();
  if (c.outstandingEtb <= 0) {
    return <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900" data-testid="fee-clearance"><strong>{tr('School fees are paid.')}</strong>{c.laterEtb > 0 ? tr(' The later months ({0}) are cancelled when the transfer is completed.', [money(c.laterEtb)]) : ''}</p>;
  }
  return (
    <div className={`space-y-2 rounded-lg border p-3 ${c.exception ? 'border-slate-200 bg-slate-50 text-slate-800' : 'border-amber-200 bg-amber-50 text-amber-950'}`} data-testid="fee-clearance">
      <p><strong>{tr('School fees to pay up to the leaving month: {0}', [money(c.outstandingEtb)])}</strong></p>
      {c.exception
        ? <p>{tr('The Director allowed this with the fees open ({0}): {1} The fees stay owed.', [c.exception.byName, tr(c.exception.reason)])}</p>
        : c.blocks && <p>{payHref ? tr('Please pay them first. The Registrar can approve after that.') : tr('They must be paid first, or the Director makes an exception.')}</p>}
      {c.laterEtb > 0 && <p>{tr('The months after it ({0}) are cancelled when the transfer is completed.', [money(c.laterEtb)])}</p>}
      {payHref && !c.exception && <Link href={payHref} className="inline-block rounded-lg bg-[#0B1843] px-3 py-2 font-bold text-white">{tr('Pay {0}', [money(c.outstandingEtb)])}</Link>}
      {onAllow && c.blocks && <Button size="sm" variant="outline" onClick={onAllow}>{tr('Allow with open fees')}</Button>}
    </div>
  );
}

const PURPOSES = [['Leaving', 'Transfer, graduation or final documents'], ['Returning', 'Coming back to the school']] as const;

/** Director: lets one student go on although fees are open. */
export function FeeExceptionDialog({ studentCode, date, onClose, onDone }: { studentCode?: string; date?: string | null; onClose: () => void; onDone?: () => void }) {
  const tr = useT();
  const [code, setCode] = useState(studentCode ?? '');
  const [purpose, setPurpose] = useState<'Leaving' | 'Returning'>('Leaving');
  const [found, setFound] = useState<FeeClearance | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try { await work(); } catch (err) { setError(tr(errorText(err))); } finally { setBusy(false); }
  };
  const look = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => setFound(await recordsApi<FeeClearance>(`${EXIT_API}/clearance?${new URLSearchParams({ studentId: code.trim(), purpose, ...(date ? { date } : {}) })}`)));
  };
  const allow = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await recordsApi(`${EXIT_API}/clearance/exception`, { studentId: found!.studentId, purpose, date: date ?? undefined, reason });
      toast.success(tr('{0} may go on. The fees stay owed.', [found!.studentName]));
      onDone?.();
      onClose();
    });
  };
  const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-normal';
  return (
    <ExitDialog title={tr('Allow with open fees')} onClose={onClose}>
      {!found ? (
        <form onSubmit={look} className="space-y-3">
          <label className="block font-semibold">{tr('Student ID')}<input required value={code} onChange={(e) => setCode(e.target.value)} className={field} /></label>
          <label className="block font-semibold">{tr('For')}<select value={purpose} onChange={(e) => setPurpose(e.target.value as typeof purpose)} className={field}>{PURPOSES.map(([k, label]) => <option key={k} value={k}>{tr(label)}</option>)}</select></label>
          {error && <p role="alert" className="text-rose-700">{tr(error)}</p>}
          <Button type="submit" size="sm" disabled={busy}>{busy ? tr('Looking…') : tr('Show open fees')}</Button>
        </form>
      ) : (
        <form onSubmit={allow} className="space-y-3">
          <p className="text-sm"><strong>{found.studentName}</strong>, {found.studentCode}<span className="block text-slate-700">{found.outstandingEtb > 0 ? tr('Open school fees: {0}', [money(found.outstandingEtb)]) : tr('This student has no open school fees.')}</span></p>
          {found.outstandingEtb > 0 && <label className="block font-semibold">{tr('Reason')}<textarea required minLength={10} maxLength={1000} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className={field} /></label>}
          <p className="text-slate-600">{tr('The fees are not cancelled. They stay owed and Finance still sees them.')}</p>
          {error && <p role="alert" className="text-rose-700">{tr(error)}</p>}
          <div className="flex gap-2">{found.outstandingEtb > 0 && <Button type="submit" size="sm" disabled={busy}>{busy ? tr('Saving…') : tr('Allow')}</Button>}<Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => (studentCode ? onClose() : setFound(null))}>{tr('Back')}</Button></div>
        </form>
      )}
    </ExitDialog>
  );
}
