'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle, Plus, RefreshCw, Trash2, Lock, AlertCircle, Send, XCircle, History } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { billingGet, billingPost, ETB, type BillingReference, type Tariff, type TariffHistoryEntry } from './billing-client';

const STATUS_STYLE: Record<string, string> = {
  Proposed: 'bg-amber-50 text-amber-800 border-amber-200',
  Draft: 'bg-slate-50 text-slate-700 border-slate-200',
  Active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Superseded: 'bg-slate-100 text-slate-500 border-slate-200',
  Rejected: 'bg-rose-50 text-rose-800 border-rose-200',
};

const HISTORY_LABEL: Record<string, string> = {
  FEE_VERSION_CREATED: 'Created as draft',
  FEE_VERSION_PROPOSED: 'Proposed',
  FEE_ITEM_CREATED: 'Fee added',
  FEE_ITEM_DELETED: 'Fee removed',
  FEE_VERSION_SUBMITTED: 'Submitted for Director approval',
  FEE_VERSION_APPROVED: 'Approved by the School Director',
  FEE_VERSION_REJECTED: 'Rejected by the School Director',
};

function statusLabel(t: Tariff): string {
  if (t.status === 'Draft') return 'Draft · not submitted';
  if (t.status === 'Proposed') return 'Awaiting Director approval';
  if (t.status === 'Rejected') return 'Rejected · revise and resubmit';
  if (t.status === 'Active' || t.status === 'Approved') {
    if (t.effectiveState === 'Scheduled') return 'Approved · takes effect later';
    if (t.effectiveState === 'Ended') return 'Approved · replaced by a newer tariff';
    return 'Approved · billable';
  }
  return t.status;
}

const ONE_TIME = new Set(['Application', 'Registration', 'Enrollment']);

/**
 * Fee tariffs (fee versions) for an academic year.
 * - mode "finance": create a draft tariff, add / remove its fees, submit it to the School Director; revise
 *   and resubmit a rejected one. A submitted tariff is locked until the Director decides.
 * - mode "director": approve or reject (with a reason) submitted tariffs (BR-023). The API refuses
 *   self-approval (SC-06). Every step is recorded with who did it (History).
 */
export function TariffBoard({ mode }: { mode: 'finance' | 'director' }) {
  const [ref, setRef] = useState<BillingReference | null>(null);
  const [yearId, setYearId] = useState('');
  const [tariffs, setTariffs] = useState<Tariff[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [showPropose, setShowPropose] = useState(false);
  const [proposal, setProposal] = useState({ name: '', effectiveFrom: '', periodCount: 10, copyFromFeeVersionId: '' });
  const [itemFor, setItemFor] = useState<string | null>(null);
  const [item, setItem] = useState({ category: 'Tuition', description: '', gradeId: '', amountEtb: '', isRecurringPeriodized: true });
  const [rejectFor, setRejectFor] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [history, setHistory] = useState<TariffHistoryEntry[]>([]);

  const toggleHistory = async (id: string) => {
    if (historyFor === id) {
      setHistoryFor(null);
      return;
    }
    setHistoryFor(id);
    setHistory([]);
    try {
      setHistory(await billingGet<TariffHistoryEntry[]>(`tariffs/${id}/history`));
    } catch (e: any) {
      setMessage({ tone: 'error', text: e.message });
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = ref ?? (await billingGet<BillingReference>('reference'));
      if (!ref) setRef(r);
      const y = yearId || r.academicYears.find((a) => a.isCurrent)?.id || r.academicYears[0]?.id || '';
      if (!yearId && y) setYearId(y);
      setTariffs(y ? await billingGet<Tariff[]>('tariffs', { academicYearId: y }) : []);
    } catch (e: any) {
      setMessage({ tone: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, [ref, yearId]);

  useEffect(() => {
    void load();
  }, [load]);
  useRealtimeSync(['finance'], () => void load());

  const year = ref?.academicYears.find((a) => a.id === yearId);
  const active = tariffs.find((t) => t.billable);

  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    setMessage(null);
    try {
      await fn();
      setMessage({ tone: 'ok', text: ok });
      await load();
      return true;
    } catch (e: any) {
      setMessage({ tone: 'error', text: e.message });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const propose = async (e: React.FormEvent) => {
    e.preventDefault();
    const done = await run(
      'propose',
      () =>
        billingPost('fee-versions/propose', {
          academicYearId: yearId,
          name: proposal.name.trim(),
          effectiveFrom: proposal.effectiveFrom || undefined,
          periodCount: Number(proposal.periodCount),
          copyFromFeeVersionId: proposal.copyFromFeeVersionId || undefined,
        }),
      'Draft tariff created. Add its fees, then submit it to the School Director for approval.',
    );
    if (done) {
      setShowPropose(false);
      setProposal({ name: '', effectiveFrom: '', periodCount: 10, copyFromFeeVersionId: '' });
    }
  };

  const addItem = async (e: React.FormEvent, feeVersionId: string) => {
    e.preventDefault();
    const done = await run(
      'item',
      () =>
        billingPost('fee-items', {
          feeVersionId,
          category: item.category,
          description: item.description.trim() || undefined,
          gradeId: item.gradeId || undefined,
          amountEtb: Number(item.amountEtb),
          isRecurringPeriodized: ONE_TIME.has(item.category) ? false : item.isRecurringPeriodized,
        }),
      'Fee added to the tariff.',
    );
    if (done) setItem((s) => ({ ...s, description: '', amountEtb: '' }));
  };

  const byStatus = useMemo(
    () => [...tariffs].sort((a, b) => (a.billable === b.billable ? b.versionNo - a.versionNo : a.billable ? -1 : 1)),
    [tariffs],
  );

  return (
    <div className="space-y-5">
      <Card className="p-4 border-slate-200 bg-white flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <label className="text-xs font-semibold text-slate-600" htmlFor="tariff-year">
            Academic year
          </label>
          <select
            id="tariff-year"
            value={yearId}
            onChange={(e) => setYearId(e.target.value)}
            className="text-sm py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg"
          >
            {(ref?.academicYears ?? []).map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}
                {y.isCurrent ? ' (current)' : ''}
              </option>
            ))}
          </select>
          <span className="text-xs text-slate-500">
            {active ? (
              <>
                Billable tariff: <strong className="text-slate-800">{active.name}</strong> (v{active.versionNo})
              </>
            ) : (
              <span className="text-amber-700">No approved tariff yet: invoices cannot be generated for this year.</span>
            )}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()} className="text-xs">
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          {mode === 'finance' && (
            <Button size="sm" onClick={() => setShowPropose((v) => !v)} className="text-xs" disabled={!yearId}>
              <Plus className="w-3.5 h-3.5 mr-1" /> New tariff
            </Button>
          )}
        </div>
      </Card>

      {message && (
        <div
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={`p-3 rounded-xl text-xs font-semibold border ${
            message.tone === 'error' ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {message.text}
        </div>
      )}

      {mode === 'finance' && showPropose && (
        <Card className="p-5 border-slate-200 bg-white">
          <h2 className="text-sm font-bold text-slate-900 mb-3">New tariff (draft) for {year?.name}</h2>
          <form onSubmit={propose} className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600">Name</span>
              <input
                required
                maxLength={120}
                value={proposal.name}
                onChange={(e) => setProposal({ ...proposal, name: e.target.value })}
                placeholder={`${year?.name ?? ''} school fees`}
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600">Effective from</span>
              <input
                type="date"
                value={proposal.effectiveFrom}
                onChange={(e) => setProposal({ ...proposal, effectiveFrom: e.target.value })}
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
              />
              <span className="text-[10px] text-slate-400">Empty: start of the academic year</span>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600">Billing periods per year</span>
              <input
                type="number"
                min={1}
                max={12}
                value={proposal.periodCount}
                onChange={(e) => setProposal({ ...proposal, periodCount: Number(e.target.value) })}
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600">Copy fees from</span>
              <select
                value={proposal.copyFromFeeVersionId}
                onChange={(e) => setProposal({ ...proposal, copyFromFeeVersionId: e.target.value })}
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
              >
                <option value="">Start empty</option>
                {tariffs.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} (v{t.versionNo}, {t.feeItems.length} fees)
                  </option>
                ))}
              </select>
            </label>
            <div className="md:col-span-4 flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowPropose(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={busy === 'propose'}>
                Create draft
              </Button>
            </div>
          </form>
        </Card>
      )}

      {byStatus.length === 0 && !loading && (
        <Card className="p-8 text-center text-sm text-slate-400 border-slate-200 bg-white">No tariffs for this academic year yet.</Card>
      )}

      {byStatus.map((t) => (
        <Card key={t.id} className="p-5 border-slate-200 bg-white" data-testid={`tariff-${t.id}`}>
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-slate-900">{t.name}</h2>
                <Badge className={`${STATUS_STYLE[t.status] ?? STATUS_STYLE.Draft} text-[10px]`}>
                  {statusLabel(t)}
                </Badge>
                <span className="text-[11px] text-slate-400">v{t.versionNo}</span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {t.academicYear} · {t.periodCount} billing periods · from {String(t.effectiveFrom).slice(0, 10)}
                {t.effectiveTo ? ` to ${String(t.effectiveTo).slice(0, 10)}` : ''} · created by {t.proposedBy ?? 'unknown'}
                {t.submittedBy ? ` · submitted by ${t.submittedBy}` : ''}
                {t.approvedBy ? ` · approved by ${t.approvedBy}` : ''} · {t.invoiceCount} invoice(s)
              </p>
              {t.status === 'Rejected' && (
                <p className="text-xs text-rose-700 mt-1" role="note">
                  Rejected{t.rejectedBy ? ` by ${t.rejectedBy}` : ''}
                  {t.rejectedAt ? ` on ${String(t.rejectedAt).slice(0, 10)}` : ''}: {t.rejectionReason ?? 'no reason recorded'}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {!t.editable && (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                  <Lock className="w-3.5 h-3.5" /> Locked
                </span>
              )}
              {mode === 'finance' && t.editable && (
                <Button variant="outline" size="sm" className="text-xs" onClick={() => setItemFor(itemFor === t.id ? null : t.id)}>
                  <Plus className="w-3.5 h-3.5 mr-1" /> Add fee
                </Button>
              )}
              <Button variant="ghost" size="sm" className="text-xs" onClick={() => void toggleHistory(t.id)}>
                <History className="w-3.5 h-3.5 mr-1" /> History
              </Button>
              {mode === 'finance' && t.editable && (
                <Button
                  size="sm"
                  className="text-xs"
                  disabled={busy === `submit-${t.id}` || t.feeItems.length === 0}
                  title={t.feeItems.length === 0 ? 'Add at least one fee first' : undefined}
                  onClick={() =>
                    void run(
                      `submit-${t.id}`,
                      () => billingPost(`fee-versions/${t.id}/submit`, {}),
                      `${t.name} submitted. The School Director can now approve or reject it.`,
                    )
                  }
                >
                  <Send className="w-3.5 h-3.5 mr-1" /> {t.status === 'Rejected' ? 'Resubmit for approval' : 'Submit for approval'}
                </Button>
              )}
              {mode === 'director' && t.status === 'Proposed' && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs text-rose-700 border-rose-200"
                    onClick={() => {
                      setRejectFor(rejectFor === t.id ? null : t.id);
                      setRejectReason('');
                    }}
                  >
                    <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
                  </Button>
                  <Button
                    size="sm"
                    className="text-xs"
                    disabled={busy === `approve-${t.id}` || t.feeItems.length === 0}
                    onClick={() =>
                      void run(`approve-${t.id}`, () => billingPost(`fee-versions/${t.id}/approve`, {}), `${t.name} approved. Finance can now bill it.`)
                    }
                  >
                    <CheckCircle className="w-3.5 h-3.5 mr-1" /> Approve tariff
                  </Button>
                </>
              )}
            </div>
          </div>

          {mode === 'director' && rejectFor === t.id && (
            <form
              className="flex flex-col md:flex-row gap-2 py-3 border-b border-slate-100 text-xs"
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await run(
                  `reject-${t.id}`,
                  () => billingPost(`fee-versions/${t.id}/reject`, { reason: rejectReason.trim() }),
                  `${t.name} rejected. Finance has been told why and can revise it.`,
                );
                if (ok) setRejectFor(null);
              }}
            >
              <label className="flex-1 flex flex-col gap-1">
                <span className="font-semibold text-slate-600">Reason for rejecting (shown to Finance)</span>
                <input
                  required
                  minLength={5}
                  maxLength={500}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
                />
              </label>
              <div className="flex items-end">
                <Button type="submit" size="sm" variant="danger" disabled={busy === `reject-${t.id}` || rejectReason.trim().length < 5}>
                  Confirm rejection
                </Button>
              </div>
            </form>
          )}

          {historyFor === t.id && (
            <ol className="py-3 border-b border-slate-100 text-[11px] text-slate-600 space-y-1" aria-label={`History of ${t.name}`}>
              {history.length === 0 && <li className="text-slate-400">Loading…</li>}
              {history.map((h) => (
                <li key={h.id}>
                  <span className="font-mono text-slate-400">{String(h.at).slice(0, 16).replace('T', ' ')}</span> ·{' '}
                  <strong className="text-slate-800">{HISTORY_LABEL[h.action] ?? h.action}</strong>
                  {h.fee ? ` (${h.fee.category}${h.fee.description ? `: ${h.fee.description}` : ''}${h.fee.amountEtb != null ? `, ${ETB(Number(h.fee.amountEtb))}` : ''})` : ''}
                  {h.by ? ` · by ${h.by}` : ''}
                  {h.reason ? ` · "${h.reason}"` : ''}
                </li>
              ))}
            </ol>
          )}

          {mode === 'finance' && itemFor === t.id && (
            <form onSubmit={(e) => void addItem(e, t.id)} className="grid grid-cols-1 md:grid-cols-6 gap-3 text-xs py-4 border-b border-slate-100">
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-600">Category</span>
                <select
                  value={item.category}
                  onChange={(e) => setItem({ ...item, category: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
                >
                  {(ref?.categories ?? []).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-600">Label {item.category === 'Other' ? '(required)' : '(optional)'}</span>
                <input
                  value={item.description}
                  maxLength={120}
                  required={item.category === 'Other'}
                  onChange={(e) => setItem({ ...item, description: e.target.value })}
                  placeholder="e.g. Science lab"
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-600">Grade</span>
                <select
                  value={item.gradeId}
                  onChange={(e) => setItem({ ...item, gradeId: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
                >
                  <option value="">All grades</option>
                  {(ref?.grades ?? []).map((g) => (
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
                  value={item.amountEtb}
                  onChange={(e) => setItem({ ...item, amountEtb: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-600">Billing</span>
                <select
                  value={ONE_TIME.has(item.category) || !item.isRecurringPeriodized ? 'once' : 'period'}
                  disabled={ONE_TIME.has(item.category)}
                  onChange={(e) => setItem({ ...item, isRecurringPeriodized: e.target.value === 'period' })}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
                >
                  <option value="period">Every period ({t.periodCount}×)</option>
                  <option value="once">Once per year</option>
                </select>
              </label>
              <div className="flex items-end">
                <Button type="submit" size="sm" disabled={busy === 'item'} className="w-full">
                  Add fee
                </Button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto mt-3">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3">Fee</th>
                  <th className="py-2 px-3">Grade</th>
                  <th className="py-2 px-3">Billing</th>
                  <th className="py-2 px-3 text-right">Amount</th>
                  <th className="py-2 px-3 text-right">Per year</th>
                  {mode === 'finance' && t.editable && <th className="py-2 px-3" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {t.feeItems.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-5 text-center text-slate-400">
                      No fees yet.{mode === 'finance' && t.editable ? ' Use "Add fee".' : ''}
                    </td>
                  </tr>
                ) : (
                  t.feeItems.map((i) => (
                    <tr key={i.id}>
                      <td className="py-2 px-3 font-semibold text-slate-800">
                        {i.category}
                        {i.description ? `: ${i.description}` : ''}
                        {i.admissionOnly && (
                          <span className="ml-2 text-[10px] font-normal text-slate-400">paid by applicants at admission</span>
                        )}
                      </td>
                      <td className="py-2 px-3">{i.grade ?? 'All grades'}</td>
                      <td className="py-2 px-3">{i.isRecurringPeriodized ? `Every period (${t.periodCount}×)` : 'Once'}</td>
                      <td className="py-2 px-3 text-right font-mono">{ETB(i.amountEtb)}</td>
                      <td className="py-2 px-3 text-right font-mono font-semibold text-slate-900">{ETB(i.annualAmountEtb)}</td>
                      {mode === 'finance' && t.editable && (
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            aria-label={`Remove ${i.label}`}
                            className="text-rose-600 hover:text-rose-800"
                            disabled={busy === `del-${i.id}`}
                            onClick={() => void run(`del-${i.id}`, () => billingPost(`fee-items/${i.id}/delete`, {}), 'Fee removed.')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {mode === 'finance' && t.status === 'Proposed' && (
            <p className="mt-2 text-[11px] text-slate-500 flex items-center gap-1">
              <Lock className="w-3.5 h-3.5" /> Submitted: locked while the School Director reviews it.
            </p>
          )}
          {mode === 'director' && t.status === 'Proposed' && t.feeItems.length === 0 && (
            <p className="mt-2 text-[11px] text-amber-700 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5" /> Finance has not added any fees yet.
            </p>
          )}
        </Card>
      ))}
    </div>
  );
}
