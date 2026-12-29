'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { toast } from '@/lib/toast';
import { errorText, recordsApi } from './api';

/** Registrar: verifies a transfer or withdrawal and sends it for approval. The student stays active until approval. */
export function LeavingDialog({ student, onClose, onSent }: { student: { id: string; fullName: string; studentCode: string }; onClose: () => void; onSent: () => void }) {
  const [kind, setKind] = useState<'Transfer' | 'Withdrawal'>('Transfer');
  const [destinationSchool, setDestination] = useState('');
  const [effectiveDate, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [clearanceReviewed, setReviewed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-normal';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await recordsApi('/api/v1/student-cases/leaving', { studentId: student.id, kind, reason, destinationSchool, effectiveDate, clearanceReviewed });
      toast.success(`${student.fullName}: sent for approval. See Withdrawals & Approvals.`);
      onSent();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4" onKeyDown={(e) => e.key === 'Escape' && !saving && onClose()}>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="leaving-title" className="max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl bg-white p-6 text-xs shadow-xl">
        <div>
          <h3 id="leaving-title" className="text-base font-bold text-slate-900">Transfer or withdraw</h3>
          <p className="text-slate-600">{student.fullName} · {student.studentCode}</p>
        </div>
        <p className="text-slate-600">The student stays active until this is approved. All results and enrollment records are kept.</p>
        <fieldset className="flex gap-4 text-sm">
          <legend className="sr-only">How the student leaves</legend>
          {(['Transfer', 'Withdrawal'] as const).map((k) => (
            <label key={k} className="inline-flex items-center gap-2">
              <input type="radio" name="kind" autoFocus={k === 'Transfer'} checked={kind === k} onChange={() => setKind(k)} />
              {k === 'Transfer' ? 'Moves to another school' : 'Stops studying'}
            </label>
          ))}
        </fieldset>
        {kind === 'Transfer' && (
          <label className="block font-semibold">
            New school
            <input required minLength={2} maxLength={200} value={destinationSchool} onChange={(e) => setDestination(e.target.value)} className={field} />
          </label>
        )}
        <label className="block font-semibold">
          Leaving date
          <input type="date" required value={effectiveDate} onChange={(e) => setDate(e.target.value)} className={field} />
        </label>
        <label className="block font-semibold">
          Reason
          <textarea required minLength={10} maxLength={1000} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className={field} />
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={clearanceReviewed} onChange={(e) => setReviewed(e.target.checked)} />
          I checked the open fees and other clearance of this student.
        </label>
        {error && <p role="alert" className="text-rose-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Sending…' : 'Send for approval'}</Button>
        </div>
      </form>
    </div>
  );
}
