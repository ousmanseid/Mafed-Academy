'use client';

import React, { useState } from 'react';
import { Send } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { billingPost, type BillingReference } from './billing-client';

const ONE_TIME = new Set(['Application', 'Registration', 'Enrollment']);

export interface PostFeeResult {
  /** 'revised': the published tariff already had this fee (same category and grade) and it was changed, not added again. */
  action?: 'added' | 'revised';
  feeVersion?: { id: string; name: string; versionNo: number; status: string };
  basedOn?: { id: string; name: string; versionNo: number } | null;
}

/**
 * Finance posts one fee for the School Director's approval (POST finance/billing/fees). The API puts it in a
 * revision of the published tariff: a fee the tariff already has (same category and grade) is changed, a new one
 * is added. Nothing is billed or shown to payers until the Director approves it.
 */
export function PostFeeCard({
  reference,
  academicYearId,
  yearName,
  categoryHelp,
  blockedReason,
  onPosted,
}: {
  reference: BillingReference | null;
  academicYearId: string;
  yearName?: string;
  categoryHelp: Record<string, string>;
  /** Set when a tariff already waits for the Director: posting is refused by the API too. */
  blockedReason?: string | null;
  onPosted: (result: PostFeeResult, label: string) => void | Promise<void>;
}) {
  const [fee, setFee] = useState({ category: 'Registration', description: '', gradeId: '', amountEtb: '', dueDate: '', perPeriod: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const oneTime = ONE_TIME.has(fee.category);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const out = await billingPost<PostFeeResult>('fees', {
        academicYearId,
        category: fee.category,
        description: fee.description.trim() || undefined,
        gradeId: fee.gradeId || undefined,
        amountEtb: Number(fee.amountEtb),
        dueDate: fee.dueDate || undefined,
        isRecurringPeriodized: !oneTime && fee.perPeriod,
      });
      const grade = reference?.grades.find((g) => g.id === fee.gradeId)?.name ?? 'all grades';
      const label = `${fee.description.trim() || fee.category} (${Number(fee.amountEtb).toLocaleString()} ETB, ${grade})`;
      setFee((s) => ({ ...s, description: '', amountEtb: '', dueDate: '' }));
      await onPosted(out, label);
    } catch (err: any) {
      setError(err?.message || 'The fee could not be posted.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5 border-slate-200 bg-white" data-testid="post-fee-card">
      <h2 className="text-sm font-bold text-slate-900">Post a fee for {yearName ?? 'this academic year'}</h2>
      <p className="text-xs text-slate-500 mt-1 mb-3">
        Posting a fee the tariff already has (same category and grade) changes that fee; it is never added twice. Applies after the School Director approves.
      </p>
      {blockedReason && (
        <p role="note" className="mb-3 p-2.5 rounded-lg border border-amber-200 bg-amber-50 text-[11px] text-amber-800">
          {blockedReason}
        </p>
      )}
      {error && (
        <p role="alert" className="mb-3 p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-[11px] font-semibold text-rose-800">
          {error}
        </p>
      )}
      <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className="font-semibold text-slate-600">Fee</span>
          <select
            value={fee.category}
            onChange={(e) => setFee({ ...fee, category: e.target.value })}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
          >
            {(reference?.categories ?? []).map((c) => (
              <option key={c} value={c}>
                {categoryHelp[c] ?? c}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold text-slate-600">Name {fee.category === 'Other' ? '(required)' : '(optional)'}</span>
          <input
            value={fee.description}
            maxLength={120}
            required={fee.category === 'Other'}
            onChange={(e) => setFee({ ...fee, description: e.target.value })}
            placeholder="e.g. Registration fee"
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold text-slate-600">Applies to</span>
          <select
            value={fee.gradeId}
            onChange={(e) => setFee({ ...fee, gradeId: e.target.value })}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
          >
            <option value="">All grades</option>
            {(reference?.grades ?? []).map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold text-slate-600">Amount (ETB)</span>
          <input
            required
            type="number"
            min={0.01}
            step={0.01}
            value={fee.amountEtb}
            onChange={(e) => setFee({ ...fee, amountEtb: e.target.value })}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold text-slate-600">Payment deadline</span>
          <input
            type="date"
            value={fee.dueDate}
            onChange={(e) => setFee({ ...fee, dueDate: e.target.value })}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
          />
        </label>
        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className="font-semibold text-slate-600">Billing</span>
          <select
            value={oneTime || !fee.perPeriod ? 'once' : 'period'}
            disabled={oneTime}
            onChange={(e) => setFee({ ...fee, perPeriod: e.target.value === 'period' })}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
          >
            <option value="once">Once per year</option>
            <option value="period">Every billing period (amount per period)</option>
          </select>
        </label>
        <div className="sm:col-span-2 lg:col-span-4 flex items-end justify-end">
          <Button type="submit" size="sm" disabled={busy || !academicYearId || !!blockedReason}>
            <Send className="w-3.5 h-3.5 mr-1" /> {busy ? 'Sending…' : 'Send for approval'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
