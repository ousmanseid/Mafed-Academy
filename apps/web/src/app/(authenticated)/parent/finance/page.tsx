'use client';

import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import Link from 'next/link';
import {
  DollarSign,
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
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useParentStore } from '@/lib/use-parent-store';
import { FeeInvoicesPanel } from '@/components/finance/fee-invoices-panel';

export default function ParentFinancePage() {
  const {
    wards,
    activeWard,
    activePayments,
    isFinancialAccessAllowed,
    isLoading,
    createParentRequest,
    selectChild,
  } = useParentStore();

  // A guardian may pay for several children: let them choose whose fees they are looking at.
  const wardPicker =
    wards.length > 1 ? (
      <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
        <span>Student</span>
        <select
          aria-label="Choose the student whose fees to show"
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
    if (!inquiryNotes || !activeWard.studentCode) return;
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
      setFinanceActionError(err?.message || 'Unable to submit finance inquiry.');
    }
  };

  if (!isFinancialAccessAllowed && isLoading) {
    return (
      <p role="status" className="p-8 text-center text-xs text-slate-500">
        Loading…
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
            Financial Ledger Restricted
          </h2>
          <p className="text-xs text-amber-800 max-w-lg mx-auto">
            You do not have verified financial access for <strong>{activeWard.fullName}</strong>. Legal custody documentation must be confirmed by the Registrar and Bursar Office before fee invoices and payment ledgers are accessible.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <DollarSign className="w-4 h-4 text-stitch-gold" />
            <span>Parent Fee Obligations &amp; Electronic Settlements</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Tuition Fee Ledger for {activeWard.fullName}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {activeWard.grade} · {activeWard.section} · Permanent ID: {activeWard.studentCode} · Payer Status:{' '}
            {activeWard.isPrimaryFinancialPayer ? 'Verified Primary Guardian' : activeWard.relationshipType || 'Guardian'}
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
            Fee Clarification Ticket
          </Button>

        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_12}
        customNotice="Parent Financial Portal: Fees come from the tariff approved by the School Director. Pay online with Chapa; a payment reduces the balance only after the school verifies it with Chapa. Cash paid at the Finance Office is recorded by Finance."
      />

      {activeWard.studentId && (
        <FeeInvoicesPanel key={activeWard.studentId} studentId={activeWard.studentId} payerLabel={activeWard.fullName} />
      )}

      {/* 3 Summary Financial Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Annual Tuition Obligation</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-slate-900 font-heading">
              {activeWard.totalInvoicedEtb.toLocaleString()} ETB
            </span>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Grade {activeWard.grade} · Invoiced by Bursar
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Reconciled &amp; Paid</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-emerald-600 font-heading">
              {activeWard.totalPaidEtb.toLocaleString()} ETB
            </span>
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
              {activeWard.totalInvoicedEtb > 0
                ? `${((activeWard.totalPaidEtb / activeWard.totalInvoicedEtb) * 100).toFixed(0)}% Settled`
                : '100%'}
            </span>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Verified Receipts on File
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Outstanding Balance</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-slate-900 font-heading">
              {activeWard.outstandingBalanceEtb > 0
                ? `${activeWard.outstandingBalanceEtb.toLocaleString()} ETB`
                : '0 ETB'}
            </span>
            <span
              className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                activeWard.outstandingBalanceEtb === 0
                  ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                  : 'text-amber-700 bg-amber-50 border-amber-200'
              }`}
            >
              {activeWard.outstandingBalanceEtb === 0 ? 'Fully Cleared' : 'Installment Due'}
            </span>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Due dates are shown on each invoice above
          </div>
        </Card>
      </div>

      {/* Verified Payment Transaction Ledger */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-stitch-gold-700" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Payment Transaction &amp; Verification Ledger</h3>
              <p className="text-xs text-slate-500">Your payments and their official receipts</p>
            </div>
          </div>
        </div>

        {activePayments.length > 0 && (
          <FilterBar
            filters={filters}
            resultCount={visiblePayments.length}
            fields={[
              { id: 'status', type: 'select', label: 'Status', allLabel: 'All statuses', options: optionsFrom(activePayments, (r) => r.status, readable) },
              { id: 'method', type: 'select', label: 'Method', allLabel: 'All methods', options: optionsFrom(activePayments, (p) => p.paymentMethod) },
              { id: 'from', type: 'date', label: 'From' },
              { id: 'to', type: 'date', label: 'To' },
            ]}
          />
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Reference / Receipt</th>
                <th className="py-2.5 px-3">Period</th>
                <th className="py-2.5 px-3">Channel / Method</th>
                <th className="py-2.5 px-3">Amount</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Audit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visiblePayments.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 text-slate-600 font-medium">
                    {new Date(p.submittedAt).toLocaleDateString()}
                  </td>
                  <td className="py-3 px-3">
                    <span className="font-mono font-bold text-slate-900 block">{p.transactionReference}</span>
                    {p.receiptNumber && (
                      <span className="text-[10px] font-mono text-stitch-primary block">{p.receiptNumber}</span>
                    )}
                  </td>
                  <td className="py-3 px-3 font-semibold text-slate-800">{p.periodLabel}</td>
                  <td className="py-3 px-3 text-slate-600">{p.paymentMethod}</td>
                  <td className="py-3 px-3 font-mono font-bold text-slate-900">
                    {p.amountEtb.toLocaleString()} ETB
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
                      {readable(p.status)}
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
                        <span>Verify</span>
                      </Link>
                    ) : (
                      <span className="text-[11px] text-slate-400">Awaiting verification</span>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <Card className="max-w-md w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-stitch-gold-700" />
                <h3 className="text-base font-bold text-slate-900">Fee Clarification Request</h3>
              </div>
              <button
                onClick={() => setInquiryModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {ticketSuccess ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">Inquiry Ticket Created!</h4>
                <p className="text-xs text-slate-500">
                  Ticket <strong className="font-mono text-slate-800">{ticketSuccess}</strong> has been routed to the Finance &amp; Bursar Office.
                </p>
              </div>
            ) : (
              <form onSubmit={handleInquirySubmit} className="space-y-4 mt-4">
                {financeActionError && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {financeActionError}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Inquiry Notes &amp; Questions
                  </label>
                  <textarea
                    rows={4}
                    value={inquiryNotes}
                    onChange={(e) => setInquiryNotes(e.target.value)}
                    placeholder="Describe any discrepancy in payment allocation, discounts, or receipts..."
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
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    Send Ticket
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
