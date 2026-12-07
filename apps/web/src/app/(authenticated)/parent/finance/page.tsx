'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  DollarSign,
  Receipt,
  UploadCloud,
  CheckCircle,
  Clock,
  AlertCircle,
  FileText,
  CreditCard,
  Building2,
  Lock,
  QrCode,
  ArrowRight,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useParentStore } from '@/lib/use-parent-store';

export default function ParentFinancePage() {
  const {
    activeWard,
    activeFeeObligations,
    activePayments,
    isFinancialAccessAllowed,
    submitTuitionPaymentSlip,
    createParentRequest,
  } = useParentStore();

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState('');
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [transactionRef, setTransactionRef] = useState('');
  const [slipFileName, setSlipFileName] = useState('');
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [financeActionError, setFinanceActionError] = useState<string | null>(null);

  // Inquiry modal state
  const [inquiryModalOpen, setInquiryModalOpen] = useState(false);
  const [inquiryNotes, setInquiryNotes] = useState('');
  const [ticketSuccess, setTicketSuccess] = useState<string | null>(null);

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const periodLabel = selectedMonth || activeFeeObligations[0]?.monthName || 'Tuition Settlement';
    if (!transactionRef || !slipFileName || !activeWard.studentCode) return;
    setFinanceActionError(null);
    try {
      await submitTuitionPaymentSlip(
        activeWard.studentCode,
        periodLabel,
        paymentAmount,
        transactionRef,
        slipFileName
      );
      setPaymentSuccess(true);
      setTimeout(() => {
        setPaymentSuccess(false);
        setPaymentModalOpen(false);
        setTransactionRef('');
        setSlipFileName('');
      }, 1800);
    } catch (err: any) {
      setFinanceActionError(err?.message || 'Unable to submit payment slip.');
    }
  };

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

  if (!isFinancialAccessAllowed) {
    return (
      <div className="space-y-6 max-w-7xl mx-auto pb-12">
        <Card className="p-8 bg-amber-50/60 border-2 border-dashed border-amber-300 rounded-2xl text-center space-y-3">
          <Lock className="w-10 h-10 text-amber-700 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900 font-heading">
            Financial Ledger Restricted (IC-04)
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
            <span>Parent Fee Obligations &amp; Electronic Settlements · FR-018, UC-31</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Tuition Fee Ledger for {activeWard.fullName}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {activeWard.grade} · {activeWard.section} · Permanent ID: {activeWard.studentCode} · Payer Status:{' '}
            {activeWard.isPrimaryFinancialPayer ? 'Verified Primary Guardian' : activeWard.relationshipType || 'Guardian'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={() => setInquiryModalOpen(true)}
            variant="outline"
            className="text-xs font-bold border-slate-300"
          >
            <AlertCircle className="w-4 h-4 mr-1 text-slate-600" />
            Fee Clarification Ticket
          </Button>

          <Button
            onClick={() => setPaymentModalOpen(true)}
            className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 shadow-xs"
          >
            <UploadCloud className="w-4 h-4 mr-1.5" />
            Upload Bank Deposit Slip
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_12}
        customNotice="Parent Financial Portal: Tuition installments are fixed annually. Uploaded deposit slips remain marked 'Pending Verification' and do not reduce the outstanding balance until reconciled and verified by the Bursar."
      />

      {/* 3 Summary Financial Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Annual Tuition Obligation</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-slate-900 font-heading">
              {activeWard.totalInvoicedEtb.toLocaleString()} ETB
            </span>
            <span className="text-xs font-mono font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
              Academic 2017 E.C.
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
            Due on 5th of each calendar month
          </div>
        </Card>
      </div>

      {/* Monthly Installments Table */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-stitch-primary" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Academic Year 2017 E.C. Tuition Installments</h3>
              <p className="text-xs text-slate-500">Monthly schedule due on the 5th of each Ethiopian calendar month</p>
            </div>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Month / Schedule</th>
                <th className="py-2.5 px-3">Due Date</th>
                <th className="py-2.5 px-3">Amount Due</th>
                <th className="py-2.5 px-3">Allocated</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Receipt / Pay</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeFeeObligations.map((o) => (
                <tr key={o.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 font-bold text-slate-900">{o.monthName}</td>
                  <td className="py-3 px-3 text-slate-600">{o.dueDate}</td>
                  <td className="py-3 px-3 font-mono font-bold text-slate-800">
                    {o.amountDueEtb.toLocaleString()} ETB
                  </td>
                  <td className="py-3 px-3 font-mono text-slate-700">
                    {o.amountAllocatedEtb.toLocaleString()} ETB
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        o.status === 'Paid'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : o.status === 'PendingVerification'
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}
                    >
                      {o.status === 'Paid' && <CheckCircle className="w-3 h-3" />}
                      {o.status === 'PendingVerification' && <Clock className="w-3 h-3" />}
                      {o.status}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    {o.receiptNumber ? (
                      <Link
                        href={`/verify/receipt/${o.receiptNumber}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-stitch-primary hover:underline"
                      >
                        <QrCode className="w-3 h-3" />
                        <span>{o.receiptNumber}</span>
                      </Link>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => {
                          setSelectedMonth(o.monthName);
                          setPaymentAmount(o.amountDueEtb - o.amountAllocatedEtb);
                          setPaymentModalOpen(true);
                        }}
                        className="text-[11px] h-7 px-2.5 bg-stitch-primary text-white hover:bg-stitch-primary-700"
                      >
                        Pay / Slip
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Verified Payment Transaction Ledger */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-stitch-gold-700" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Payment Transaction &amp; Verification Ledger</h3>
              <p className="text-xs text-slate-500">Dual-reconciled receipts with cryptographic verification links</p>
            </div>
          </div>
        </div>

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
              {activePayments.map((p) => (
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
                      {p.status}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    {p.receiptNumber ? (
                      <Link
                        href={`/verify/receipt/${p.receiptNumber}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-stitch-primary hover:underline"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>Verify</span>
                      </Link>
                    ) : (
                      <span className="text-[11px] text-slate-400 font-mono">{p.slipFileName || 'In Review'}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Official School Settlement Accounts Card */}
      <Card className="p-6 bg-slate-50 border border-slate-200">
        <h3 className="text-sm font-bold text-slate-900 mb-2 flex items-center gap-2">
          <Building2 className="w-4 h-4 text-stitch-primary" />
          Official MAFED Academy Settlement Accounts
        </h3>
        <p className="text-xs text-slate-600 mb-4">
          Always specify the Student Permanent ID (<strong className="font-mono text-slate-900">{activeWard.studentCode}</strong>) in the payment narration/reason.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 bg-white rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Commercial Bank of Ethiopia (CBE)
            </span>
            <span className="text-sm font-mono font-bold text-slate-900 mt-1 block">
              1000 2341 8920 1
            </span>
            <span className="text-[10px] text-slate-500 mt-0.5 block">MAFED Education Services PLC</span>
          </div>

          <div className="p-3 bg-white rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Telebirr Merchant Code
            </span>
            <span className="text-sm font-mono font-bold text-slate-900 mt-1 block">
              492019
            </span>
            <span className="text-[10px] text-slate-500 mt-0.5 block">MAFED Bole Bulbula Campus Payment</span>
          </div>

          <div className="p-3 bg-white rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Awash International Bank
            </span>
            <span className="text-sm font-mono font-bold text-slate-900 mt-1 block">
              0141 0293 8410 00
            </span>
            <span className="text-[10px] text-slate-500 mt-0.5 block">MAFED School Account</span>
          </div>
        </div>
      </Card>

      {/* Upload Deposit Slip Modal */}
      {paymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <UploadCloud className="w-5 h-5 text-stitch-primary" />
                <h3 className="text-base font-bold text-slate-900">
                  Submit Payment Deposit Slip for {activeWard.fullName}
                </h3>
              </div>
              <button
                onClick={() => setPaymentModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {paymentSuccess ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">Deposit Slip Submitted!</h4>
                <p className="text-xs text-slate-500">
                  Your payment receipt has been received by the Bursar. It is logged as <strong>Pending Verification</strong> and will reduce the outstanding balance once bank reconciliation is finalized.
                </p>
              </div>
            ) : (
              <form onSubmit={handlePaymentSubmit} className="space-y-4 mt-4">
                {financeActionError && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {financeActionError}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Select Installment Period
                  </label>
                  <select
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  >
                    {activeFeeObligations.map((o) => (
                      <option key={o.id} value={o.monthName}>
                        {o.monthName} (Due {o.dueDate}) · {o.amountDueEtb.toLocaleString()} ETB ({o.status})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Amount Paid (ETB)
                    </label>
                    <input
                      type="number"
                      value={paymentAmount}
                      onChange={(e) => setPaymentAmount(Number(e.target.value))}
                      required
                      min={100}
                      className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-mono font-bold focus:ring-2 focus:ring-stitch-primary outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Bank Transaction Ref / FT No.
                    </label>
                    <input
                      type="text"
                      value={transactionRef}
                      onChange={(e) => setTransactionRef(e.target.value)}
                      required
                      placeholder="e.g. FT2611849204"
                      className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-mono focus:ring-2 focus:ring-stitch-primary outline-hidden"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Deposit Slip Image / Screenshot
                  </label>
                  <div className="p-3 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 text-center">
                    <FileText className="w-6 h-6 text-stitch-primary mx-auto mb-1" />
                    <input
                      type="text"
                      value={slipFileName}
                      onChange={(e) => setSlipFileName(e.target.value)}
                      required
                      placeholder="CBE_Deposit_Slip_March2026.pdf"
                      className="w-full text-xs font-mono text-center p-1 border border-slate-200 rounded bg-white mt-1"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">Bank deposit slip photo or mobile transaction confirmation</p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setPaymentModalOpen(false)}
                    className="text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    Submit for Verification
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      )}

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
