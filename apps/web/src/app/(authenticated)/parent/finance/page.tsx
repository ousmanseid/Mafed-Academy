'use client';

import { useT } from '@/lib/i18n';
import React, { useEffect, useRef, useState } from 'react';
import { readable, sectionLabel } from '@/lib/display-text';
import Link from '@/components/ui/link';
import {
  Receipt,
  CheckCircle,
  Clock,
  AlertCircle,
  Lock,
  QrCode,
} from 'lucide-react';
import { FilterBar, inDateRange, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useParentStore } from '@/lib/use-parent-store';
import { FeeInvoicesPanel } from '@/components/finance/fee-invoices-panel';

export default function ParentFinancePage() {
  const tr = useT();
  const {
    wards,
    activeWard,
    activePayments,
    isFinancialAccessAllowed,
    isLoading,
    createParentRequest,
    selectChild,
  } = useParentStore();

  // Sent here to pay for one child (?student=<id>): that child is chosen first, once.
  const childChosen = useRef(false);
  useEffect(() => {
    if (childChosen.current || wards.length === 0) return;
    childChosen.current = true;
    const asked = new URLSearchParams(window.location.search).get('student');
    const ward = asked ? wards.find((w) => w.studentId === asked) : undefined;
    if (ward && ward.studentId !== activeWard.studentId) selectChild(ward.studentCode);
  }, [wards, activeWard.studentId, selectChild]);

  // A guardian may pay for several children: let them choose whose fees they are looking at.
  const wardPicker =
    wards.length > 1 ? (
      <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
        <span>{tr('Student')}</span>
        <select
          aria-label={tr('Choose the student whose fees to show')}
          value={activeWard.studentCode}
          onChange={(e) => selectChild(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
        >
          {wards.map((w) => (
            <option key={w.studentCode} value={w.studentCode}>
              {w.fullName} · {w.studentCode}
            </option>
          ))}
        </select>
      </label>
    ) : null;


  // Inquiry modal state
  const [inquiryModalOpen, setInquiryModalOpen] = useState(false);
  const [inquiryNotes, setInquiryNotes] = useState('');
  const [sending, setSending] = useState(false);
  const [ticketSuccess, setTicketSuccess] = useState<string | null>(null);
  const [financeActionError, setFinanceActionError] = useState<string | null>(null);

  const filters = useFilters({ status: '', method: '', from: '', to: '' });
  const visiblePayments = activePayments.filter(
    (p) =>
      (!filters.applied.status || p.status === filters.applied.status) &&
      (!filters.applied.method || p.paymentMethod === filters.applied.method) &&
      inDateRange(p.submittedAt, filters.applied.from, filters.applied.to),
  );

  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inquiryNotes || !activeWard.studentCode || sending) return;
    setSending(true);
    setFinanceActionError(null);
    try {
      const ticketNo = await createParentRequest(
        activeWard.studentCode,
        'Fee Clarification',
        'MEDIUM',
        `Tuition & Invoice Clarification for ${activeWard.fullName}`,
        inquiryNotes
      );
      setTicketSuccess(ticketNo);
      setTimeout(() => {
        setTicketSuccess(null);
        setInquiryModalOpen(false);
        setInquiryNotes('');
      }, 2000);
    } catch (err: any) {
      setFinanceActionError(tr(err?.message) || tr('Unable to submit finance inquiry.'));
    } finally {
      setSending(false);
    }
  };

  if (!isFinancialAccessAllowed && isLoading) {
    return (
      <p role="status" className="p-8 text-center text-xs text-slate-500">
        {tr('Loading…')}
      </p>
    );
  }
  if (!isFinancialAccessAllowed) {
    return (
      <div className="space-y-6 max-w-7xl mx-auto pb-12">
        {wardPicker && <div className="flex justify-end">{wardPicker}</div>}
        <Card className="p-8 bg-amber-50/60 border-2 border-dashed border-amber-300 rounded-2xl text-center space-y-3">
          <Lock className="w-10 h-10 text-amber-700 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900 font-heading">
            {tr('Fees locked')}
          </h2>
          <p className="text-xs text-amber-800 max-w-lg mx-auto">
            {tr('Visible after the Registrar and Finance confirm your guardianship of')}{' '}<strong>{activeWard.fullName}</strong>.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="page-head flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            {tr('Fees · {0}', [activeWard.fullName])}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {tr('{0} · {1} · Student ID: {2}', [activeWard.grade, tr(sectionLabel(activeWard.section)), activeWard.studentCode])}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {wardPicker}
          <Button
            onClick={() => setInquiryModalOpen(true)}
            variant="outline"
            className="text-xs font-bold border-slate-300"
          >
            <AlertCircle className="w-4 h-4 mr-1 text-slate-600" />
            {tr('Ask Finance')}
          </Button>

        </div>
      </div>


      {activeWard.studentId && (
        <FeeInvoicesPanel key={activeWard.studentId} studentId={activeWard.studentId} payerLabel={activeWard.fullName} />
      )}

      {/* 3 Summary Financial Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">{tr('Total invoiced')}</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-slate-900 font-heading">
              {tr('{0} ETB', [activeWard.totalInvoicedEtb.toLocaleString()])}
            </span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">{tr('Paid')}</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-emerald-600 font-heading">
              {tr('{0} ETB', [activeWard.totalPaidEtb.toLocaleString()])}
            </span>
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
              {activeWard.totalInvoicedEtb > 0
                ? tr('{0}% paid', [((activeWard.totalPaidEtb / activeWard.totalInvoicedEtb) * 100).toFixed(0)])
                : '100%'}
            </span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">{tr('Outstanding Balance')}</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-slate-900 font-heading">
              {activeWard.outstandingBalanceEtb > 0
                ? tr('{0} ETB', [activeWard.outstandingBalanceEtb.toLocaleString()])
                : tr('0 ETB')}
            </span>
            <span
              className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                activeWard.outstandingBalanceEtb === 0
                  ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                  : 'text-amber-700 bg-amber-50 border-amber-200'
              }`}
            >
              {activeWard.outstandingBalanceEtb === 0 ? tr('Paid') : tr('Due')}
            </span>
          </div>
        </Card>
      </div>

      {/* Verified Payment Transaction Ledger */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-stitch-gold-700" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">{tr('Payments')}</h3>
            </div>
          </div>
        </div>

        {activePayments.length > 0 && (
          <FilterBar
            filters={filters}
            resultCount={visiblePayments.length}
            fields={[
              { id: 'status', type: 'select', label: tr('Status'), allLabel: tr('All statuses'), options: optionsFrom(activePayments, (r) => r.status, readable) },
              { id: 'method', type: 'select', label: tr('Method'), allLabel: tr('All methods'), options: optionsFrom(activePayments, (p) => p.paymentMethod) },
              { id: 'from', type: 'date', label: tr('From') },
              { id: 'to', type: 'date', label: tr('To') },
            ]}
          />
        )}

        <div className="mt-4 overflow-x-auto" tabIndex={0} role="group" aria-label={tr('Table, scrolls sideways')}>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">{tr('Date')}</th>
                <th className="py-2.5 px-3">{tr('Reference / Receipt')}</th>
                <th className="py-2.5 px-3">{tr('Period')}</th>
                <th className="py-2.5 px-3">{tr('Channel / Method')}</th>
                <th className="py-2.5 px-3">{tr('Amount')}</th>
                <th className="py-2.5 px-3">{tr('Status')}</th>
                <th className="py-2.5 px-3 text-right">{tr('Receipt')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visiblePayments.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 text-slate-600 font-medium">
                    {tr(new Date(p.submittedAt).toLocaleDateString())}
                  </td>
                  <td className="py-3 px-3">
                    <span className="font-mono font-bold text-slate-900 block">{p.transactionReference}</span>
                    {p.receiptNumber && (
                      <span className="text-[10px] font-mono text-stitch-primary block">{p.receiptNumber}</span>
                    )}
                  </td>
                  <td className="py-3 px-3 font-semibold text-slate-800">{tr(p.periodLabel)}</td>
                  <td className="py-3 px-3 text-slate-600">{p.paymentMethod}</td>
                  <td className="py-3 px-3 font-mono font-bold text-slate-900">
                    {tr('{0} ETB', [p.amountEtb.toLocaleString()])}
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        p.status === 'Verified'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-blue-50 text-blue-700 border border-blue-200'
                      }`}
                    >
                      {p.status === 'Verified' ? <CheckCircle className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                      {tr(readable(p.status))}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    {p.receiptNumber ? (
                      <Link
                        href={p.receiptVerifyUrl || `/verify/receipt/${encodeURIComponent(p.receiptNumber)}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-stitch-primary hover:underline"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>{tr('Verify')}</span>
                      </Link>
                    ) : (
                      <span className="text-[11px] text-slate-500">{tr('Awaiting verification')}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Fee Clarification Ticket Modal */}
      {inquiryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4" data-dialog role="dialog" aria-modal="true" aria-label={tr('Question about fees')}>
          <Card className="max-w-md w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-stitch-gold-700" />
                <h3 className="text-base font-bold text-slate-900">{tr('Question about fees')}</h3>
              </div>
              <button
                onClick={() => setInquiryModalOpen(false)}
                className="text-slate-500 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {ticketSuccess ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">{tr('Question sent')}</h4>
                <p className="text-xs text-slate-500">
                  {tr('Ticket')}{' '}<strong className="font-mono text-slate-800">{ticketSuccess}</strong>{' '}{tr('was sent to the school office.')}
                </p>
              </div>
            ) : (
              <form onSubmit={handleInquirySubmit} className="space-y-4 mt-4">
                {financeActionError && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {tr(financeActionError)}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {tr('Your question')}
                  </label>
                  <textarea
                    aria-label={tr('Your question')}
                    rows={4}
                    value={inquiryNotes}
                    onChange={(e) => setInquiryNotes(e.target.value)}
                    placeholder={tr('Describe any discrepancy in payment allocation, discounts, or receipts...')}
                    required
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setInquiryModalOpen(false)}
                    className="text-xs"
                  >
                    {tr('Cancel')}
                  </Button>
                  <Button
                    type="submit"
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    {tr('Send Ticket')}
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
