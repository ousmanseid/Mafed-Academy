'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { readable } from '@/lib/display-text';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { CheckCircle, Plus, RefreshCw, Trash2, Lock, AlertCircle, Send, XCircle, History, Pencil, Ban, Copy, FileText } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { billingGet, billingReference, billingPost, ETB, type BillingReference, type InvoiceRow, type Tariff, type TariffHistoryEntry } from './billing-client';
import { PostFeeCard } from './post-fee-card';
import { FeeIntegrityCard } from './fee-integrity-card';
import { toast } from '@/lib/toast';

const STATUS_STYLE: Record<string, string> = {
  Proposed: 'bg-amber-50 text-amber-800 border-amber-200',
  Draft: 'bg-slate-50 text-slate-700 border-slate-200',
  Active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Superseded: 'bg-slate-100 text-slate-500 border-slate-200',
  Rejected: 'bg-rose-50 text-rose-800 border-rose-200',
  Deactivated: 'bg-slate-100 text-slate-600 border-slate-300',
};

const HISTORY_LABEL: Record<string, string> = {
  FEE_VERSION_CREATED: 'Created as draft',
  FEE_VERSION_PROPOSED: 'Proposed',
  FEE_ITEM_CREATED: 'Fee added',
  FEE_ITEM_DELETED: 'Fee removed',
  FEE_ITEM_UPDATED: 'Fee changed',
  FEE_VERSION_SUBMITTED: 'Submitted for publishing (Director approval)',
  FEE_VERSION_APPROVED: 'Approved and published by the School Director',
  FEE_VERSION_REJECTED: 'Rejected by the School Director',
  FEE_VERSION_DEACTIVATED: 'Deactivated',
};

const day = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : '');

function statusLabel(t: Tariff): string {
  if (t.status === 'Draft') return 'Draft · not published';
  if (t.status === 'Proposed') return 'Awaiting Director approval to publish';
  if (t.status === 'Rejected') return 'Rejected · revise and resubmit';
  if (t.status === 'Deactivated') return 'Deactivated · no longer billed';
  if (t.status === 'Superseded') return 'Replaced by a newer tariff';
  if (t.status === 'Active' || t.status === 'Approved') {
    if (t.effectiveState === 'Scheduled') return `Published · takes effect ${day(t.effectiveFrom)}`;
    if (t.effectiveState === 'Ended') return 'Published · replaced by a newer tariff';
    return 'Published · billed to every eligible payer';
  }
  return t.status;
}

const ONE_TIME = new Set(['Application', 'Registration', 'Enrollment']);

/** What each fee category means for payers, shown where Finance picks the category. */
export const CATEGORY_HELP: Record<string, string> = {
  Registration:
    'Registration fee: paid online by every new applicant BEFORE the application can be submitted. Non-refundable, also if the application is rejected. Never billed to enrolled students.',
  Application: 'Application fee (older tariffs): paid by new applicants together with the registration fee, before submitting',
  Enrollment: 'Enrollment fee: yearly, billed to every enrolled student; admitted applicants pay it before registration',
  Tuition: 'Tuition: billed to enrolled students',
  Educational: 'Educational fee: billed to enrolled students',
  Reinforcement: 'Reinforcement (tutorial): billed to enrolled students',
  Transport: 'Transport: billed to enrolled students',
  Meal: 'Meal: billed to enrolled students',
  Lab: 'Laboratory: billed to enrolled students',
  Exam: 'Examination: billed to enrolled students',
  Other: 'Other (describe it): billed to enrolled students',
};

const feeLineKey = (i: { category: string; description?: string | null; gradeId?: string | null }) =>
  `${i.category.toLowerCase()}|${i.category.toLowerCase() === 'other' ? (i.description ?? '').trim().toLowerCase() : ''}|${i.gradeId ?? ''}`;

/**
 * Fees of the published tariff that a draft or submitted tariff does not carry. Publishing that tariff replaces the
 * published one for the year, so these fees would no longer be billed on new invoices.
 */
export function feesDroppedByReplacing<T extends { category: string; description?: string | null; gradeId?: string | null }>(
  published: T[],
  candidate: Array<{ category: string; description?: string | null; gradeId?: string | null }>,
): T[] {
  const kept = new Set(candidate.map(feeLineKey));
  return published.filter((i) => !kept.has(feeLineKey(i)));
}

/**
 * School-wide fee tariffs (fee versions) for an academic year. A tariff is defined once for the whole school
 * (fee category, amount, grade scope, payment deadline); it is never created per student.
 * - mode "finance": create a draft, add / change / remove its fees, submit it for publishing; revise a published
 *   tariff as a new version (the new one replaces it when published); deactivate a published tariff.
 * - mode "director": approve (publish) or reject (with a reason) submitted tariffs (BR-023); deactivate one.
 *   The API refuses self-approval (SC-06). Every step is recorded with who did it (History).
 * Publishing applies the tariff to every eligible applicant and student automatically. Invoices already issued
 * keep the amounts they were issued with.
 */
export function TariffBoard({ mode }: { mode: 'finance' | 'director' }) {
  const [ref, setRef] = useState<BillingReference | null>(null);
  const [yearId, setYearId] = useState('');
  const [tariffs, setTariffs] = useState<Tariff[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const [showPropose, setShowPropose] = useState(false);
  const [proposal, setProposal] = useState({ name: '', effectiveFrom: '', periodCount: 10, copyFromFeeVersionId: '' });
  const [itemFor, setItemFor] = useState<string | null>(null);
  const [item, setItem] = useState({ category: 'Tuition', description: '', gradeId: '', amountEtb: '', dueDate: '', isRecurringPeriodized: true });
  const [editFor, setEditFor] = useState<string | null>(null);
  const [edit, setEdit] = useState({ amountEtb: '', description: '', dueDate: '' });
  const [deactivateFor, setDeactivateFor] = useState<string | null>(null);
  const [deactivateReason, setDeactivateReason] = useState('');
  const [rejectFor, setRejectFor] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [showArchive, setShowArchive] = useState(false);
  const [invoicesFor, setInvoicesFor] = useState<string | null>(null);
  const [tariffInvoices, setTariffInvoices] = useState<{ total: number; rows: InvoiceRow[] } | null>(null);

  const toggleInvoices = async (id: string) => {
    if (invoicesFor === id) {
      setInvoicesFor(null);
      return;
    }
    setInvoicesFor(id);
    setTariffInvoices(null);
    try {
      setTariffInvoices(await billingGet<{ total: number; rows: InvoiceRow[] }>(`invoices?feeVersionId=${id}&take=50`));
    } catch (e: any) {
      toast.error(e.message);
    }
  };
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
      toast.error(e.message);
    }
  };

  // The reference (years, grades) loads once; it picks the current year, and the year then drives one
  // tariffs request. Previously setting ref/yearId inside load() changed load() itself, so the effect
  // re-ran and every visit fetched the tariffs twice.
  useEffect(() => {
    let cancelled = false;
    billingReference()
      .then((r) => {
        if (cancelled) return;
        setRef(r);
        setYearId((cur) => cur || r.academicYears.find((a) => a.isCurrent)?.id || r.academicYears[0]?.id || '');
      })
      .catch((e: any) => {
        if (!cancelled) toast.error(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    if (!yearId) return;
    setLoading(true);
    try {
      setTariffs(await billingGet<Tariff[]>('tariffs', { academicYearId: yearId }));
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [yearId]);

  useEffect(() => {
    void load();
  }, [load]);
  useRealtimeSync(['finance'], () => void load());

  const year = ref?.academicYears.find((a) => a.id === yearId);
  const active = tariffs.find((t) => t.billable);
  const waiting = tariffs.find((t) => t.status === 'Proposed');
  /** Finance changes fees of a draft directly, and of the published tariff through a revision (one at a time). */
  const canChange = (t: Tariff) => mode === 'finance' && (t.editable || (t.billable && !waiting));

  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try {
      await fn();
      // Keyed by the action, so a more detailed follow-up message for the same action replaces this one.
      toast.success(ok, { id: `tariff-${key}` });
      void load(); // confirmed by the server: close the dialog now, the list reloads behind it
      return true;
    } catch (e: any) {
      toast.error(e.message);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const propose = async (e: React.FormEvent) => {
    e.preventDefault();
    let createdId: string | null = null;
    const done = await run(
      'propose',
      async () => {
        const created = await billingPost<{ id?: string }>('fee-versions/propose', {
          academicYearId: yearId,
          name: proposal.name.trim(),
          effectiveFrom: proposal.effectiveFrom || undefined,
          periodCount: Number(proposal.periodCount),
          copyFromFeeVersionId: proposal.copyFromFeeVersionId || undefined,
        });
        createdId = created?.id ?? null;
      },
      'Draft tariff created. Add its fees below (category, amount, grade), then submit it to the School Director for publishing.',
    );
    if (done) {
      setShowPropose(false);
      setProposal({ name: '', effectiveFrom: '', periodCount: 10, copyFromFeeVersionId: '' });
      // Open the fee form of the new draft at once: a tariff without fees cannot be submitted or billed.
      if (createdId) setItemFor(createdId);
    }
  };

  /** A new tariff starts from the published one, so the year's existing fees stay billed after publishing. */
  const openNewTariff = () => {
    if (showPropose) {
      setShowPropose(false);
      return;
    }
    setProposal({
      name: active ? `${active.name} (updated)`.slice(0, 120) : '',
      effectiveFrom: '',
      periodCount: active?.periodCount ?? 10,
      copyFromFeeVersionId: active?.id ?? '',
    });
    setShowPropose(true);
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
          dueDate: item.dueDate || undefined,
          isRecurringPeriodized: ONE_TIME.has(item.category) ? false : item.isRecurringPeriodized,
        }),
      'Fee added to the tariff.',
    );
    if (done) setItem((s) => ({ ...s, description: '', amountEtb: '', dueDate: '' }));
  };

  /**
   * Draft/Rejected tariff: the fee is edited in place. Published tariff: a revision with this same fee changed is
   * sent to the School Director (never a second fee); invoices already issued keep their amounts.
   */
  const saveEdit = async (e: React.FormEvent, feeItemId: string, published: boolean) => {
    e.preventDefault();
    const body = { amountEtb: Number(edit.amountEtb), description: edit.description.trim() || null, dueDate: edit.dueDate || null };
    let out: { feeVersion?: { versionNo?: number } } = {};
    const done = await run(
      `edit-${feeItemId}`,
      async () => {
        out = await billingPost(published ? `fee-items/${feeItemId}/revise` : `fee-items/${feeItemId}/update`, body);
      },
      'Fee updated.',
    );
    if (done) {
      setEditFor(null);
      if (published) {
        toast.success(`Change sent to the School Director as revision v${out.feeVersion?.versionNo ?? '?'}. It applies once approved.`, {
          id: `tariff-edit-${feeItemId}`,
        });
      }
    }
  };

  /** Removes a fee: from a draft directly, from the published tariff through a revision for the Director. */
  const removeFee = async (feeItemId: string, label: string, published: boolean) => {
    if (
      published &&
      !(await confirmDialog({
        title: `Remove ${label} from the published tariff?`,
        message: 'A revision is sent to the School Director. Invoices already issued are not changed.',
        confirmLabel: 'Remove fee',
        tone: 'danger',
      }))
    )
      return;
    await run(
      `del-${feeItemId}`,
      () => billingPost(published ? `fee-items/${feeItemId}/withdraw` : `fee-items/${feeItemId}/delete`, {}),
      published ? 'Removal sent to the School Director for approval.' : 'Fee removed.',
    );
  };

  /** Director: publish a submitted tariff and report how many students were billed from it. */
  const approve = async (t: Tariff) => {
    let result: { distribution?: { status?: string; invoicesCreated?: number; alreadyInvoiced?: number; enrollments?: number; failed?: number; reason?: string } } = {};
    const ok = await run(
      `approve-${t.id}`,
      async () => {
        result = await billingPost(`fee-versions/${t.id}/approve`, {});
      },
      `${t.name} published.`,
    );
    if (!ok) return;
    const d = result.distribution;
    const text =
      d?.status === 'done'
        ? `${t.name} published. ${d.invoicesCreated ?? 0} student invoice(s) issued now; ${d.alreadyInvoiced ?? 0} student(s) already had these fees` +
        `${d.failed ? `; ${d.failed} could not be billed yet and are retried automatically` : ''}. Applicants see the admission fees at once.`
        : d?.status === 'scheduled'
          ? `${t.name} published. It takes effect on ${day(t.effectiveFrom)}; students are billed automatically from that date.`
          : d?.status === 'running'
            ? `${t.name} published. Students are being billed in the background; their invoices appear in their portals within minutes.`
            : `${t.name} published. Billing students did not finish (${d?.reason ?? 'unknown reason'}); it is retried automatically every few minutes.`;
    if (d?.status === 'retrying') toast.warning(text, { id: `tariff-approve-${t.id}` });
    else toast.success(text, { id: `tariff-approve-${t.id}` });
  };

  const revise = (t: Tariff) => {
    setProposal({ name: `${t.name} (revised)`.slice(0, 120), effectiveFrom: '', periodCount: t.periodCount, copyFromFeeVersionId: t.id });
    setShowPropose(true);
    toast.info(
      `Revising ${t.name}: a new draft copies its fees. Change what you need and submit it; once published it replaces this tariff for new invoices.`,
    );
  };

  const byStatus = useMemo(
    () => {
      // Director: submissions awaiting a decision first; then the published tariff; then the rest, newest first.
      const rank = (t: Tariff) => (mode === 'director' && t.status === 'Proposed' ? 0 : t.billable ? 1 : 2);
      return [...tariffs].sort((a, b) => rank(a) - rank(b) || b.versionNo - a.versionNo);
    },
    [tariffs, mode],
  );
  // Replaced or withdrawn tariffs are kept for the record under Archive, out of the working list.
  const archivedCount = byStatus.filter((t) => t.archived).length;
  const shown = byStatus.filter((t) => Boolean(t.archived) === showArchive);

  return (
    <div className="space-y-5">
      <Card className="p-4 border-slate-200 bg-white flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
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
                Published tariff: <strong className="text-slate-800">{active.name}</strong> (v{active.versionNo})
              </>
            ) : (
              <span className="text-amber-700">No published tariff: applicants and students cannot be billed for this year.</span>
            )}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()} className="text-xs">
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          {mode === 'finance' && (
            <Button size="sm" onClick={openNewTariff} className="text-xs" disabled={!yearId}>
              <Plus className="w-3.5 h-3.5 mr-1" /> New tariff
            </Button>
          )}
        </div>
      </Card>


      {mode === 'finance' && <FeeIntegrityCard onResolved={load} />}

      {mode === 'finance' && (
        <PostFeeCard
          reference={ref}
          academicYearId={yearId}
          yearName={year?.name}
          categoryHelp={CATEGORY_HELP}
          blockedReason={(() => {
            const waiting = tariffs.find((t) => t.status === 'Proposed');
            return waiting
              ? `${waiting.name} (v${waiting.versionNo}) is waiting for the School Director's decision. Post the next fee after it is approved or rejected.`
              : null;
          })()}
          onPosted={async (out, label) => {
            toast.success(
              out.action === 'revised'
                ? `${label}: the published fee is revised (not added again). Sent to the School Director as v${out.feeVersion?.versionNo ?? '?'}.`
                : `${label} sent to the School Director as v${out.feeVersion?.versionNo ?? '?'}. It applies once approved.`,
            );
            await load();
          }}
        />
      )}

      {mode === 'finance' && showPropose && (
        <Card className="p-5 border-slate-200 bg-white">
          <h2 className="text-sm font-bold text-slate-900 mb-1">New tariff (draft) for {year?.name}</h2>
          <p className="text-xs text-slate-500 mb-3" data-testid="tariff-scope-note">
            Start from the published fees so none is dropped.
          </p>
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
              <span className="text-[10px] text-slate-500">Empty: start of the academic year</span>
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
                <option value="">Start empty{active ? ' (the published fees would no longer be billed)' : ''}</option>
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

      {(archivedCount > 0 || showArchive) && (
        <div className="flex items-center gap-2" role="tablist" aria-label="Tariff list">
          <Button variant={showArchive ? 'ghost' : 'outline'} size="sm" className="text-xs" role="tab" aria-selected={!showArchive} onClick={() => setShowArchive(false)}>
            Current
          </Button>
          <Button variant={showArchive ? 'outline' : 'ghost'} size="sm" className="text-xs" role="tab" aria-selected={showArchive} onClick={() => setShowArchive(true)}>
            Archive ({archivedCount})
          </Button>
          {showArchive && <span className="text-[11px] text-slate-500">Replaced or deactivated. Never billed again.</span>}
        </div>
      )}

      {shown.length === 0 && !loading && (
        <Card className="p-8 text-center text-sm text-slate-500 border-slate-200 bg-white">
          {showArchive ? 'No archived tariffs for this academic year.' : 'No tariffs for this academic year yet.'}
        </Card>
      )}

      {shown.map((t) => (
        <Card key={t.id} className="p-5 border-slate-200 bg-white" data-testid={`tariff-${t.id}`}>
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-slate-900">{t.name}</h2>
                <Badge className={`${STATUS_STYLE[t.status] ?? STATUS_STYLE.Draft} text-[10px]`}>
                  {statusLabel(t)}
                </Badge>
                <span className="text-[11px] text-slate-500">v{t.versionNo}</span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {t.academicYear} · {t.periodCount} billing periods · from {String(t.effectiveFrom).slice(0, 10)}
                {t.effectiveTo ? ` to ${String(t.effectiveTo).slice(0, 10)}` : ''} · created by {t.proposedBy ?? 'unknown'}
                {t.submittedBy ? ` · submitted by ${t.submittedBy}` : ''}
                {t.approvedBy ? ` · published by ${t.approvedBy}` : ''}
              </p>
              {t.invoiceCount > 0 && (
                <p className="text-xs text-slate-600 mt-1 flex flex-wrap gap-x-3" data-testid="tariff-money">
                  <span>{t.invoiceCount} invoice(s)</span>
                  {t.money && (
                    <>
                      <span>Billed {ETB(t.money.billedEtb)}</span>
                      <span className="text-emerald-700">Paid {ETB(t.money.paidEtb)}</span>
                      <span className="text-amber-700">Outstanding {ETB(t.money.outstandingEtb)}</span>
                    </>
                  )}
                </p>
              )}
              {(t.duplicateFeeItemIds?.length ?? 0) > 0 && (
                <p className="text-xs text-amber-800 mt-1 flex items-center gap-1" role="note">
                  <AlertCircle className="w-3.5 h-3.5" /> This tariff repeats a fee. The repeated line is not billed
                  {mode === 'finance' && t.billable ? '; revise the tariff to remove it.' : '.'}
                </p>
              )}
              {t.status === 'Deactivated' && (
                <p className="text-xs text-slate-600 mt-1" role="note">
                  Deactivated{t.deactivatedBy ? ` by ${t.deactivatedBy}` : ''}
                  {t.deactivatedAt ? ` on ${day(t.deactivatedAt)}` : ''}: {t.deactivationReason ?? 'no reason recorded'}. Invoices
                  already issued from it are unchanged.
                </p>
              )}
              {t.status === 'Rejected' && (
                <p className="text-xs text-rose-700 mt-1" role="note">
                  Rejected{t.rejectedBy ? ` by ${t.rejectedBy}` : ''}
                  {t.rejectedAt ? ` on ${String(t.rejectedAt).slice(0, 10)}` : ''}: {t.rejectionReason ?? 'no reason recorded'}
                </p>
              )}
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-2 md:max-w-[50%] md:justify-end">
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
              {t.invoiceCount > 0 && (
                <Button variant="ghost" size="sm" className="text-xs" onClick={() => void toggleInvoices(t.id)}>
                  <FileText className="w-3.5 h-3.5 mr-1" /> Invoices
                </Button>
              )}
              {mode === 'finance' && t.deletable && (
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs text-rose-700 border-rose-200"
                  disabled={busy === `delete-${t.id}`}
                  onClick={async () => {
                    const go = await confirmDialog({
                      title: `Delete ${t.name} (version ${t.versionNo})?`,
                      message: 'No invoice was issued from it. This cannot be undone.',
                      confirmLabel: 'Delete permanently',
                      tone: 'danger',
                    });
                    if (go) {
                      void run(`delete-${t.id}`, () => billingPost(`tariffs/${t.id}/delete`, {}), `${t.name} (v${t.versionNo}) deleted.`);
                    }
                  }}
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1" /> Delete
                </Button>
              )}
              {mode === 'finance' && t.archived && !t.deletable && t.deleteBlockedReason && (
                <span className="text-[11px] text-slate-500 max-w-xs">{t.deleteBlockedReason}</span>
              )}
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
                  <Send className="w-3.5 h-3.5 mr-1" /> {t.status === 'Rejected' ? 'Resubmit for publishing' : 'Submit for publishing'}
                </Button>
              )}
              {mode === 'finance' && t.deactivatable && (
                <Button variant="outline" size="sm" className="text-xs" onClick={() => revise(t)}>
                  <Copy className="w-3.5 h-3.5 mr-1" /> Revise
                </Button>
              )}
              {t.deactivatable && (
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs text-rose-700 border-rose-200"
                  onClick={() => {
                    setDeactivateFor(deactivateFor === t.id ? null : t.id);
                    setDeactivateReason('');
                  }}
                >
                  <Ban className="w-3.5 h-3.5 mr-1" /> Deactivate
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
                    onClick={() => void approve(t)}
                  >
                    <CheckCircle className="w-3.5 h-3.5 mr-1" /> Approve &amp; publish
                  </Button>
                </>
              )}
            </div>
          </div>

          {active && t.id !== active.id && ['Draft', 'Rejected', 'Proposed'].includes(t.status) && (() => {
            const dropped = feesDroppedByReplacing(active.feeItems, t.feeItems);
            if (dropped.length === 0) return null;
            return (
              <p className="mt-3 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900" role="note" data-testid="tariff-dropped-fees">
                Publishing <strong>{t.name}</strong> replaces the published tariff <strong>{active.name}</strong>. It does not
                include: {dropped.map((i) => `${i.description?.trim() || i.category} ${Number(i.amountEtb).toLocaleString()} ETB`).join(', ')}.
                Those fees would no longer be billed on new invoices.
                {mode === 'finance' && t.editable ? ' Add them to this tariff first, or create the tariff again starting from the published fees.' : ''}
              </p>
            );
          })()}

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

          {deactivateFor === t.id && (
            <form
              className="flex flex-col md:flex-row gap-2 py-3 border-b border-slate-100 text-xs"
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await run(
                  `deactivate-${t.id}`,
                  () => billingPost(`tariffs/${t.id}/deactivate`, { reason: deactivateReason.trim() }),
                  `${t.name} deactivated. No new invoices use it; issued invoices are unchanged.`,
                );
                if (ok) setDeactivateFor(null);
              }}
            >
              <label className="flex-1 flex flex-col gap-1">
                <span className="font-semibold text-slate-600">
                  Reason for deactivating (recorded). New applicants and students are no longer billed from this tariff.
                </span>
                <input
                  required
                  minLength={5}
                  maxLength={500}
                  value={deactivateReason}
                  onChange={(e) => setDeactivateReason(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
                />
              </label>
              <div className="flex items-end">
                <Button type="submit" size="sm" variant="danger" disabled={busy === `deactivate-${t.id}` || deactivateReason.trim().length < 5}>
                  Confirm deactivation
                </Button>
              </div>
            </form>
          )}

          {historyFor === t.id && (
            <ol className="py-3 border-b border-slate-100 text-[11px] text-slate-600 space-y-1" aria-label={`History of ${t.name}`}>
              {history.length === 0 && <li className="text-slate-500">Loading…</li>}
              {history.map((h) => (
                <li key={h.id}>
                  <span className="font-mono text-slate-500">{String(h.at).slice(0, 16).replace('T', ' ')}</span> ·{' '}
                  <strong className="text-slate-800">{HISTORY_LABEL[h.action] ?? h.action}</strong>
                  {h.fee
                    ? ` (${h.fee.category}${h.fee.description ? `: ${h.fee.description}` : ''}${h.fee.amountEtb != null ? `, ${ETB(Number(h.fee.amountEtb))}` : ''}${h.fee.dueDate ? `, due ${h.fee.dueDate}` : ''
                    })`
                    : ''}
                  {h.by ? ` · by ${h.by}` : ''}
                  {h.reason ? ` · "${h.reason}"` : ''}
                </li>
              ))}
            </ol>
          )}

          {mode === 'finance' && itemFor === t.id && (
            <form onSubmit={(e) => void addItem(e, t.id)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7 gap-3 text-xs py-4 border-b border-slate-100">
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-600">Category</span>
                <select
                  value={item.category}
                  onChange={(e) => setItem({ ...item, category: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
                >
                  {(ref?.categories ?? []).map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_HELP[c] ?? c}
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
                <span className="font-semibold text-slate-600">Payment deadline</span>
                <input
                  type="date"
                  value={item.dueDate}
                  onChange={(e) => setItem({ ...item, dueDate: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
                />
                <span className="text-[10px] text-slate-500">Optional; shown to payers</span>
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

          <div className="overflow-x-auto mt-3" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3">Fee</th>
                  <th className="py-2 px-3">Grade</th>
                  <th className="py-2 px-3">Billing</th>
                  <th className="py-2 px-3 text-right">Amount</th>
                  <th className="py-2 px-3 text-right">Per year</th>
                  <th className="py-2 px-3">Payment deadline</th>
                  {canChange(t) && <th className="py-2 px-3"><span className="sr-only">Actions</span></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {t.feeItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-5 text-center text-slate-500">
                      No fees yet.{mode === 'finance' && t.editable ? ' Use "Add fee".' : ''}
                    </td>
                  </tr>
                ) : (
                  t.feeItems.map((i) =>
                    editFor === i.id ? (
                      <tr key={i.id} className="bg-slate-50">
                        <td colSpan={7} className="py-2 px-3">
                          <form onSubmit={(e) => void saveEdit(e, i.id, !t.editable)} className="flex flex-wrap items-end gap-2 text-xs">
                            <span className="font-semibold text-slate-800 self-center">
                              {i.category} · {i.grade ?? 'All grades'}
                            </span>
                            <label className="flex flex-col gap-0.5">
                              <span className="text-[10px] text-slate-500">Label</span>
                              <input
                                value={edit.description}
                                maxLength={120}
                                required={i.category === 'Other'}
                                onChange={(e) => setEdit({ ...edit, description: e.target.value })}
                                className="px-2 py-1 border border-slate-200 rounded-lg"
                              />
                            </label>
                            <label className="flex flex-col gap-0.5">
                              <span className="text-[10px] text-slate-500">Amount (ETB)</span>
                              <input
                                required
                                type="number"
                                min={0.01}
                                step={0.01}
                                value={edit.amountEtb}
                                onChange={(e) => setEdit({ ...edit, amountEtb: e.target.value })}
                                className="w-28 px-2 py-1 border border-slate-200 rounded-lg"
                              />
                            </label>
                            <label className="flex flex-col gap-0.5">
                              <span className="text-[10px] text-slate-500">Payment deadline</span>
                              <input
                                type="date"
                                value={edit.dueDate}
                                onChange={(e) => setEdit({ ...edit, dueDate: e.target.value })}
                                className="px-2 py-1 border border-slate-200 rounded-lg"
                              />
                            </label>
                            <Button type="submit" size="sm" disabled={busy === `edit-${i.id}`}>
                              {t.editable ? 'Save' : 'Send for approval'}
                            </Button>
                            <Button type="button" variant="ghost" size="sm" onClick={() => setEditFor(null)}>
                              Cancel
                            </Button>
                          </form>
                        </td>
                      </tr>
                    ) : (
                      <tr key={i.id}>
                        <td className="py-2 px-3 font-semibold text-slate-800">
                          {readable(i.category)}
                          {i.description ? `: ${i.description}` : ''}
                          {i.admissionOnly && (
                            <span className="ml-2 text-[10px] font-normal text-slate-500">new applicants only</span>
                          )}
                          {t.duplicateFeeItemIds?.includes(i.id) && (
                            <span className="ml-2 text-[10px] font-semibold text-amber-700">Repeated · not billed</span>
                          )}
                        </td>
                        <td className="py-2 px-3">{i.grade ?? 'All grades'}</td>
                        <td className="py-2 px-3">{i.isRecurringPeriodized ? `Every period (${t.periodCount}×)` : 'Once'}</td>
                        <td className="py-2 px-3 text-right font-mono">{ETB(i.amountEtb)}</td>
                        <td className="py-2 px-3 text-right font-mono font-semibold text-slate-900">{ETB(i.annualAmountEtb)}</td>
                        <td className="py-2 px-3">{i.dueDate ? day(i.dueDate) : <span className="text-slate-500">Not set</span>}</td>
                        {canChange(t) && (
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            {!(t.duplicateFeeItemIds?.includes(i.id) && !t.editable) && (
                              <>
                                <button
                                  type="button"
                                  aria-label={`Change ${i.label}`}
                                  title={t.editable ? 'Change' : 'Change (sent to the School Director)'}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-slate-100 hover:text-slate-900 mr-1"
                                  onClick={() => {
                                    setEditFor(i.id);
                                    setEdit({ amountEtb: String(i.amountEtb), description: i.description ?? '', dueDate: day(i.dueDate) });
                                  }}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Remove ${i.label}`}
                                  title={t.editable ? 'Remove' : 'Remove (sent to the School Director)'}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded text-rose-600 hover:bg-rose-50 hover:text-rose-800"
                                  disabled={busy === `del-${i.id}`}
                                  onClick={() => void removeFee(i.id, i.label, !t.editable)}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </td>
                        )}
                      </tr>
                    ),
                  )
                )}
              </tbody>
            </table>
          </div>
          {invoicesFor === t.id && (
            <div className="mt-3 overflow-x-auto" data-testid={`tariff-invoices-${t.id}`} tabIndex={0} role="group" aria-label="Table, scrolls sideways">
              {!tariffInvoices ? (
                <p className="text-xs text-slate-500">Loading invoices…</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-100">
                      <th className="py-1.5 pr-3">Invoice</th>
                      <th className="py-1.5 pr-3">Payer</th>
                      <th className="py-1.5 pr-3 text-right">Amount</th>
                      <th className="py-1.5 pr-3 text-right">Paid</th>
                      <th className="py-1.5 pr-3 text-right">Outstanding</th>
                      <th className="py-1.5">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tariffInvoices.rows.map((r) => (
                      <tr key={r.invoiceId} className="border-b border-slate-50">
                        <td className="py-1.5 pr-3 whitespace-nowrap font-mono text-[11px]">{r.invoiceNumber}</td>
                        <td className="py-1.5 pr-3">
                          {r.studentName}
                          <span className="text-slate-500"> · {r.applicationNumber ?? r.studentCode}</span>
                        </td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{ETB(r.originalAmountEtb)}</td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{ETB(r.amountPaidEtb)}</td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{ETB(r.outstandingEtb)}</td>
                        <td className="py-1.5">{readable(r.status)}</td>
                      </tr>
                    ))}
                    {tariffInvoices.total > tariffInvoices.rows.length && (
                      <tr>
                        <td colSpan={6} className="py-1.5 text-slate-500">
                          Showing {tariffInvoices.rows.length} of {tariffInvoices.total}. See Invoices for the full list.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}
            </div>
          )}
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
