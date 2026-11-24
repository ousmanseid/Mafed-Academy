'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  CreditCard,
  CheckCircle,
  XCircle,
  Search,
  Filter,
  Shield,
  FileText,
  Building2,
  Smartphone,
  ArrowLeft,
  AlertTriangle,
  Receipt,
  Plus,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useFinanceStore } from '@/lib/use-finance-store';

export default function PaymentVerificationDeskPage() {
  const {
    transactions,
    verifyPaymentSlip,
    rejectPaymentSlip,
    recordDirectPayment,
  } = useFinanceStore();

  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [verifyModalId, setVerifyModalId] = useState<string | null>(null);
  const [auditNote, setAuditNote] = useState('');
  const [showDirectPayModal, setShowDirectPayModal] = useState(false);

  // ZERO-MOCK: fabricated records removed; live data hydration pending.
  const [directForm, setDirectForm] = useState({
    studentCode: '',
    studentName: '',
    gradeLevel: '',
    amountEtb: 0,
    channel: 'TELEBIRR' as const,
    transactionRef: '',
    allocatedObligation: '',
  });

  const filteredTransactions = transactions.filter((t) => {
    const matchesSearch =
      t.receiptNumber.toLowerCase().includes(search.toLowerCase()) ||
      t.studentName.toLowerCase().includes(search.toLowerCase()) ||
      t.studentCode.toLowerCase().includes(search.toLowerCase()) ||
      t.transactionRef.toLowerCase().includes(search.toLowerCase());

    if (filterStatus === 'ALL') return matchesSearch;
    return matchesSearch && t.status === filterStatus;
  });

  const handleConfirmVerify = () => {
    if (!verifyModalId) return;
    verifyPaymentSlip(verifyModalId, auditNote || 'Verified against bank transaction evidence.');
    setFeedback(`Transaction recorded as verified locally (not connected to a live service).`);
    setVerifyModalId(null);
    setAuditNote('');
    setTimeout(() => setFeedback(null), 4000);
  };

  const handleConfirmReject = (id: string) => {
    rejectPaymentSlip(id, 'Unverified bank deposit slip or fraudulent reference.');
    setFeedback(`Transaction marked rejected locally (not connected to a live service).`);
    setTimeout(() => setFeedback(null), 4000);
  };

  const handleDirectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const created = recordDirectPayment(directForm);
    setShowDirectPayModal(false);
    setFeedback(`Receipt ${created.receiptNumber} recorded locally for ETB ${created.amountEtb.toLocaleString()} (not connected to a live service).`);
    setTimeout(() => setFeedback(null), 4000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/finance" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Payment Verification Desk
            </h1>
            <Badge variant="neutral" className="bg-red-50 text-red-900 border-red-200 text-xs">
              Rule BR-007 / Policy P-6
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Verification and reconciliation of incoming Telebirr, CBE-Birr, and physical bank deposit slips
          </p>
        </div>

        <button
          onClick={() => setShowDirectPayModal(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-stitch-gold text-slate-950 hover:bg-[#c98d20] shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          Record Direct Payment
        </button>
      </div>

      {/* Strict Policy Banner */}
      <div className="p-4 rounded-xl bg-red-50/80 border border-red-200 text-red-900 text-xs flex items-start gap-3">
        <Shield className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
        <div>
          <div className="font-bold text-sm text-red-950">Statutory Audit Constraint: Bank Slip Verification (BR-007, P-6)</div>
          <p className="mt-0.5 leading-relaxed text-red-900">
            Incoming electronic transfers and physical bank deposit slips do <strong>NOT</strong> reduce student ledger 
            balances until either (a) a cryptographically signed callback webhook is received from the provider (Telebirr/CBE-Birr) 
            or (b) the Accountant verifies physical paper slip evidence with the bank's core settlement reference.
          </p>
        </div>
      </div>

      {/* Toast */}
      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            <span>{feedback}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-slate-400 hover:text-slate-600 font-bold">
            ×
          </button>
        </div>
      )}

      {/* Verification Desk Table */}
      <Card className="p-5 border-slate-200 bg-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-serif">
              Deposit Slips & Gateway Callback Queue
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Review and certify incoming payment claims (UC-32)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search ref or student..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-stitch-primary w-56"
              />
            </div>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING_SLIP_VERIFICATION">Pending Slip</option>
              <option value="VERIFIED">Verified</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Receipt / Ref</th>
                <th className="py-2.5 px-3">Student Name</th>
                <th className="py-2.5 px-3">Amount</th>
                <th className="py-2.5 px-3">Channel</th>
                <th className="py-2.5 px-3">Deposit Proof</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Verified By</th>
                <th className="py-2.5 px-3 text-right">Verification Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTransactions.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-3">
                    <div className="font-mono font-bold text-slate-900">{t.receiptNumber}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{t.transactionRef}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-800">{t.studentName}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{t.studentCode} · {t.gradeLevel}</div>
                  </td>
                  <td className="py-3 px-3 font-mono font-bold text-slate-900">
                    ETB {t.amountEtb.toLocaleString()}
                  </td>
                  <td className="py-3 px-3">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                      {t.channel === 'TELEBIRR' && <Smartphone className="w-3 h-3 text-blue-600" />}
                      {t.channel === 'CBE_BIRR' && <Building2 className="w-3 h-3 text-purple-600" />}
                      {t.channel === 'BANK_DEPOSIT' && <Building2 className="w-3 h-3 text-emerald-600" />}
                      {t.channel}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    {t.paymentProofDoc ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-blue-700 font-medium hover:underline cursor-pointer">
                        <FileText className="w-3.5 h-3.5" />
                        {t.paymentProofDoc}
                      </span>
                    ) : (
                      <span className="text-slate-400 text-[10px]">API Telemetry</span>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    {t.status === 'VERIFIED' && (
                      <Badge className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]">
                        Verified
                      </Badge>
                    )}
                    {t.status === 'PENDING_SLIP_VERIFICATION' && (
                      <Badge className="bg-amber-50 text-amber-800 border-amber-200 text-[10px]">
                        Pending Review
                      </Badge>
                    )}
                    {t.status === 'REJECTED' && (
                      <Badge className="bg-red-50 text-red-800 border-red-200 text-[10px]">
                        Rejected
                      </Badge>
                    )}
                  </td>
                  <td className="py-3 px-3 text-[11px]">
                    <div>{t.verifiedBy}</div>
                    <div className="text-[10px] text-slate-400">{t.verifiedAt}</div>
                  </td>
                  <td className="py-3 px-3 text-right">
                    {t.status === 'PENDING_SLIP_VERIFICATION' ? (
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setVerifyModalId(t.id)}
                          className="px-2.5 py-1 bg-emerald-600 text-white rounded font-medium text-[10px] hover:bg-emerald-700 transition-colors"
                        >
                          Verify & Allocate
                        </button>
                        <button
                          onClick={() => handleConfirmReject(t.id)}
                          className="px-2 py-1 bg-red-100 text-red-700 rounded font-medium text-[10px] hover:bg-red-200 transition-colors"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <Link
                        href="/finance/receipts"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-stitch-primary hover:underline"
                      >
                        <Receipt className="w-3 h-3" />
                        Receipt
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Verify Slip Confirmation Modal */}
      {verifyModalId && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="bg-white p-6 max-w-md w-full space-y-4 shadow-xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 font-serif">Confirm Deposit Slip Verification</h3>
              <button onClick={() => setVerifyModalId(null)} className="text-slate-400 hover:text-slate-600 font-bold">
                ×
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              By confirming verification, you certify that the physical deposit slip has been inspected against MAFED Academy's Commercial Bank of Ethiopia / Telebirr statement. The student's outstanding obligation ledger will be immediately credited.
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Auditor Reconciliation Note (Mandatory per BR-007)
              </label>
              <textarea
                value={auditNote}
                onChange={(e) => setAuditNote(e.target.value)}
                placeholder="e.g. CBE branch stamp verified, slip serial matches core banking deposit."
                className="w-full p-2 text-xs bg-slate-50 border border-slate-200 rounded-lg h-20"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setVerifyModalId(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmVerify}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-semibold"
              >
                Certify & Allocate
              </button>
            </div>
          </Card>
        </div>
      )}

      {/* Record Direct Payment Modal */}
      {showDirectPayModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="bg-white p-6 max-w-lg w-full space-y-4 shadow-xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 font-serif">Record Direct Payment & Issue Receipt</h3>
              <button onClick={() => setShowDirectPayModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">
                ×
              </button>
            </div>

            <form onSubmit={handleDirectSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Student ID Code</label>
                  <input
                    type="text"
                    value={directForm.studentCode}
                    onChange={(e) => setDirectForm({ ...directForm, studentCode: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Student Full Name</label>
                  <input
                    type="text"
                    value={directForm.studentName}
                    onChange={(e) => setDirectForm({ ...directForm, studentName: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Grade Level</label>
                  <input
                    type="text"
                    value={directForm.gradeLevel}
                    onChange={(e) => setDirectForm({ ...directForm, gradeLevel: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Payment Channel</label>
                  <select
                    value={directForm.channel}
                    onChange={(e) => setDirectForm({ ...directForm, channel: e.target.value as any })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="TELEBIRR">Telebirr SuperApp</option>
                    <option value="CBE_BIRR">CBE-Birr Gateway</option>
                    <option value="BANK_DEPOSIT">Bank Branch Deposit</option>
                    <option value="AWASH_BANK">Awash Bank Transfer</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Amount (ETB)</label>
                  <input
                    type="number"
                    value={directForm.amountEtb}
                    onChange={(e) => setDirectForm({ ...directForm, amountEtb: Number(e.target.value) })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Transaction Ref</label>
                  <input
                    type="text"
                    value={directForm.transactionRef}
                    onChange={(e) => setDirectForm({ ...directForm, transactionRef: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Allocated Obligation</label>
                <input
                  type="text"
                  value={directForm.allocatedObligation}
                  onChange={(e) => setDirectForm({ ...directForm, allocatedObligation: e.target.value })}
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowDirectPayModal(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-stitch-primary text-white hover:bg-stitch-primary-700 font-semibold"
                >
                  Record & Generate Receipt Voucher
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
