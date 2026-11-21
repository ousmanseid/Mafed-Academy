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
  Phone,
  QrCode,
  ArrowRight,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useStudentStore } from '@/lib/use-student-store';

export default function StudentFinancePage() {
  const {
    feeObligations,
    payments,
    outstandingBalanceEtb,
    totalPaidEtb,
    totalInvoicedEtb,
    submitPaymentSlip,
    createServiceRequest,
  } = useStudentStore();

  // Payment upload modal state
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState('Megabit 2017 E.C.');
  const [paymentAmount, setPaymentAmount] = useState(4000);
  const [transactionRef, setTransactionRef] = useState('FT2611849204');
  const [slipFileName, setSlipFileName] = useState('CBE_Deposit_Slip_2026.pdf');
  const [paymentSuccess, setPaymentSuccess] = useState(false);

  // Inquiry modal state
  const [inquiryModalOpen, setInquiryModalOpen] = useState(false);
  const [inquiryNotes, setInquiryNotes] = useState('');
  const [ticketSuccess, setTicketSuccess] = useState<string | null>(null);

  const handlePaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!transactionRef || !slipFileName) return;

    submitPaymentSlip(selectedMonth, paymentAmount, transactionRef, slipFileName);
    setPaymentSuccess(true);
    setTimeout(() => {
      setPaymentSuccess(false);
      setPaymentModalOpen(false);
      setTransactionRef('');
    }, 1800);
  };

  const handleInquirySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inquiryNotes) return;

    const ticketNo = createServiceRequest(
      'Fee Clarification',
      'MEDIUM',
      `Tuition Fee Inquiry (${selectedMonth})`,
      inquiryNotes
    );
    setTicketSuccess(ticketNo);
    setTimeout(() => {
      setTicketSuccess(null);
      setInquiryModalOpen(false);
      setInquiryNotes('');
    }, 2000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <DollarSign className="w-4 h-4 text-stitch-gold" />
            <span>Institutional Financial Ledger & Fee Schedule · FR-018, FR-024</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Student Tuition & Payment History
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Secondary Section 11-A · 10-Month Academic Obligation (Tikimt – Hamle 2017 E.C.)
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
            Submit Deposit Slip
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_11}
        customNotice="Official Bursar & Finance Records: Tuition obligations are fixed annually by institutional administration. Direct debit/cash reception is handled at the Finance Office. Deposit slips uploaded online require verification by the Bursar."
      />

      {/* 3 Summary Financial Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Annual Invoiced</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-slate-900 font-heading">
              {totalInvoicedEtb.toLocaleString()} ETB
            </span>
            <span className="text-xs font-mono font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
              10 Months
            </span>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            4,000 ETB / Month · Grade 11 STEM
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Paid & Settled</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-emerald-600 font-heading">
              {totalPaidEtb.toLocaleString()} ETB
            </span>
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
              {((totalPaidEtb / totalInvoicedEtb) * 100).toFixed(0)}% Settled
            </span>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Verified by Bursar Office
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Outstanding Balance</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-slate-900 font-heading">
              {outstandingBalanceEtb > 0 ? `${outstandingBalanceEtb.toLocaleString()} ETB` : '0 ETB'}
            </span>
            <span
              className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                outstandingBalanceEtb === 0
                  ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                  : 'text-amber-700 bg-amber-50 border-amber-200'
              }`}
            >
              {outstandingBalanceEtb === 0 ? 'Fully Cleared' : 'Installment Due'}
            </span>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            {feeObligations.filter((o) => o.status === 'Outstanding').length} Installments Remaining
          </div>
        </Card>
      </div>

      {/* Monthly Obligations Table */}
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
                <th className="py-2.5 px-3">Month (E.C.)</th>
                <th className="py-2.5 px-3">Due Date</th>
                <th className="py-2.5 px-3">Amount Due</th>
                <th className="py-2.5 px-3">Amount Allocated</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Receipt / Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {feeObligations.map((o) => (
                <tr key={o.monthNo} className="hover:bg-slate-50/50 transition-colors">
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
                      {o.status === 'Outstanding' && <AlertCircle className="w-3 h-3" />}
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
                          setSelectedMonth(o.monthName || o.periodLabel);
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
              <h3 className="text-sm font-bold text-slate-900">Payment Transaction & Verification Ledger</h3>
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
              {payments.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 text-slate-600 font-medium">
                    {new Date(p.submittedAt).toLocaleDateString()}
                  </td>
                  <td className="py-3 px-3">
                    <span className="font-mono font-bold text-slate-900 block">{p.transactionReference}</span>
                    {p.receiptCode && (
                      <span className="text-[10px] font-mono text-stitch-primary block">{p.receiptCode}</span>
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
                    {p.receiptCode ? (
                      <Link
                        href={`/verify/receipt/${p.receiptCode}`}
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

      {/* Official School Bank Accounts Reference */}
      <Card className="p-6 bg-slate-50 border border-slate-200">
        <h3 className="text-sm font-bold text-slate-900 mb-2 flex items-center gap-2">
          <Building2 className="w-4 h-4 text-stitch-primary" />
          Official MAFED Academy Settlement Accounts
        </h3>
        <p className="text-xs text-slate-600 mb-4">
          Always specify the Student Permanent ID (<strong className="font-mono text-slate-900">STD-2026-0042</strong>) in the transaction narration/reason.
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
            <span className="text-[10px] text-slate-500 mt-0.5 block">MAFED Bole Campus Payment</span>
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
                <h3 className="text-base font-bold text-slate-900">Submit Payment Deposit Slip</h3>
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
                  Your payment receipt has been delivered to the Bursar for bank reconciliation. Status is marked as <strong>Pending Verification</strong>.
                </p>
              </div>
            ) : (
              <form onSubmit={handlePaymentSubmit} className="space-y-4 mt-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Select Installment Period
                  </label>
                  <select
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  >
                    {feeObligations.map((o) => (
                      <option key={o.monthNo} value={o.monthName}>
                        {o.monthName} (Due {o.dueDate}) · 4,000 ETB ({o.status})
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
                    Deposit Slip Image / PDF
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
                    <p className="text-[10px] text-slate-400 mt-1">Bank deposit slip photo or mobile confirmation screenshot</p>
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
                  Ticket <strong className="font-mono text-slate-800">{ticketSuccess}</strong> has been routed to the Finance & Bursar Office.
                </p>
              </div>
            ) : (
              <form onSubmit={handleInquirySubmit} className="space-y-4 mt-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Inquiry Notes / Questions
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
