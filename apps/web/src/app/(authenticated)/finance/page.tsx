'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  DollarSign,
  Receipt,
  CreditCard,
  CheckCircle,
  Clock,
  Search,
  Filter,
  FileSpreadsheet,
  AlertCircle,
  Building2,
  Smartphone,
  Download,
  Shield,
  ArrowUpRight,
  TrendingUp,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useFinanceStore } from '@/lib/use-finance-store';

export default function FinanceOfficerConsolePage() {
  const {
    profile,
    metrics,
    transactions,
    invoices,
    verifyPaymentSlip,
    rejectPaymentSlip,
  } = useFinanceStore();

  const [searchFilter, setSearchFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [selectedTxnId, setSelectedTxnId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const filteredTransactions = transactions.filter((t) => {
    const matchesSearch =
      t.receiptNumber.toLowerCase().includes(searchFilter.toLowerCase()) ||
      t.studentName.toLowerCase().includes(searchFilter.toLowerCase()) ||
      t.studentCode.toLowerCase().includes(searchFilter.toLowerCase()) ||
      t.transactionRef.toLowerCase().includes(searchFilter.toLowerCase());

    if (channelFilter === 'ALL') return matchesSearch;
    return matchesSearch && t.channel === channelFilter;
  });

  const handleVerify = (id: string) => {
    verifyPaymentSlip(id, 'Verified against physical bank deposit voucher.');
    setSelectedTxnId(null);
    setFeedback(`Transaction verified and student ledger balance updated successfully.`);
    setTimeout(() => setFeedback(null), 4000);
  };

  const handleReject = (id: string) => {
    rejectPaymentSlip(id, 'Unmatched transaction reference or invalid deposit voucher.');
    setSelectedTxnId(null);
    setFeedback(`Transaction marked as rejected.`);
    setTimeout(() => setFeedback(null), 4000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Finance & Bursar Console
            </h1>
            <Badge variant="neutral" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-xs">
              Fiscal Year 2026 / 2018–2019 E.C.
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Financial Operations, Invoicing & ETB Ledger · ACT-07 · Bursar Lead: {profile.fullName}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/finance/payments"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-stitch-gold text-slate-950 hover:bg-[#c98d20] shadow-sm transition-colors"
          >
            <CreditCard className="w-4 h-4" />
            Verification Desk
          </Link>
          <Link
            href="/finance/tariffs"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 shadow-sm transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Fee Tariffs (BR-023)
          </Link>
        </div>
      </div>

      {/* Privilege & Authority Constraint Banner */}
      <PrivilegeBanner actorCode={ActorCode.ACT_07} />

      {/* Feedback Toast */}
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

      {/* Key Financial Realization Telemetry Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Fiscal Realization</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            ETB {metrics.totalCollectedEtb.toLocaleString()}
          </div>
          <div className="flex items-center gap-1.5 mt-2 text-xs text-emerald-700">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>{metrics.collectionRatePct}% of ETB {metrics.totalFiscalTargetEtb.toLocaleString()} Target</span>
          </div>
        </Card>

        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Telebirr & CBE Birr</span>
            <Smartphone className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            ETB {(metrics.telebirrTotalEtb + metrics.cbeTotalEtb).toLocaleString()}
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Automated API & Slip Verification Gateway
          </p>
        </Card>

        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Outstanding Receivables</span>
            <AlertCircle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            ETB {metrics.outstandingReceivablesEtb.toLocaleString()}
          </div>
          <p className="text-xs text-amber-700 mt-2 font-medium">
            Pending monthly obligations (BR-026)
          </p>
        </Card>

        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Certified Receipts</span>
            <Receipt className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            {metrics.reconciledReceiptsCount} Vouchers
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Dual-Certified Receipt Ledger (UC-33)
          </p>
        </Card>
      </div>

      {/* Main Payment Vouchers Table & Verification Desk */}
      <Card className="p-5 border-slate-200 bg-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-serif">
              Reconciled ETB Payment Vouchers
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Live electronic payment callbacks, deposit slips and receipt allocations (WF-07, BR-007)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search receipt, student or ref..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-stitch-primary w-56"
              />
            </div>

            {/* Channel Filter */}
            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Payment Channels</option>
              <option value="TELEBIRR">Telebirr SuperApp</option>
              <option value="CBE_BIRR">CBE-Birr Gateway</option>
              <option value="BANK_DEPOSIT">Bank Branch Deposit</option>
            </select>
          </div>
        </div>

        {/* Transactions Table */}
        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Receipt / Ref</th>
                <th className="py-2.5 px-3">Student Name</th>
                <th className="py-2.5 px-3">Grade</th>
                <th className="py-2.5 px-3">Channel</th>
                <th className="py-2.5 px-3">Amount (ETB)</th>
                <th className="py-2.5 px-3">Allocated Obligation</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTransactions.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-3">
                    <div className="font-mono font-bold text-slate-900">{v.receiptNumber}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{v.transactionRef}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-800">{v.studentName}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{v.studentCode}</div>
                  </td>
                  <td className="py-3 px-3">{v.gradeLevel}</td>
                  <td className="py-3 px-3">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                      {v.channel === 'TELEBIRR' && <Smartphone className="w-3 h-3 text-blue-600" />}
                      {v.channel === 'CBE_BIRR' && <Building2 className="w-3 h-3 text-purple-600" />}
                      {v.channel === 'BANK_DEPOSIT' && <Building2 className="w-3 h-3 text-emerald-600" />}
                      {v.channel}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-mono font-bold text-slate-900">
                    ETB {v.amountEtb.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 max-w-[200px] truncate" title={v.allocatedObligation}>
                    {v.allocatedObligation}
                  </td>
                  <td className="py-3 px-3">
                    {v.status === 'VERIFIED' && (
                      <Badge className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]">
                        Reconciled
                      </Badge>
                    )}
                    {v.status === 'PENDING_SLIP_VERIFICATION' && (
                      <Badge className="bg-amber-50 text-amber-800 border-amber-200 text-[10px]">
                        Pending Slip
                      </Badge>
                    )}
                    {v.status === 'REJECTED' && (
                      <Badge className="bg-red-50 text-red-800 border-red-200 text-[10px]">
                        Rejected
                      </Badge>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right">
                    {v.status === 'PENDING_SLIP_VERIFICATION' ? (
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleVerify(v.id)}
                          className="px-2 py-1 bg-emerald-600 text-white rounded font-medium text-[10px] hover:bg-emerald-700 transition-colors"
                        >
                          Verify Slip
                        </button>
                        <button
                          onClick={() => handleReject(v.id)}
                          className="px-2 py-1 bg-slate-200 text-slate-700 rounded font-medium text-[10px] hover:bg-slate-300 transition-colors"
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

      {/* Fast Navigation Quick Links */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          href="/finance/invoices"
          className="p-4 rounded-xl border border-slate-200 bg-white hover:border-stitch-gold/60 hover:shadow-sm transition-all group"
        >
          <div className="flex items-center justify-between text-slate-800 font-bold text-sm mb-1">
            <span className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-stitch-gold" />
              Student Invoicing & Billing
            </span>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-stitch-gold transition-colors" />
          </div>
          <p className="text-xs text-slate-500">
            Generate monthly tuition obligations with 10-installment schedules (UC-30, BR-024).
          </p>
        </Link>

        <Link
          href="/finance/refunds"
          className="p-4 rounded-xl border border-slate-200 bg-white hover:border-stitch-gold/60 hover:shadow-sm transition-all group"
        >
          <div className="flex items-center justify-between text-slate-800 font-bold text-sm mb-1">
            <span className="flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-stitch-gold" />
              Refunds & Adjustments
            </span>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-stitch-gold transition-colors" />
          </div>
          <p className="text-xs text-slate-500">
            Manage fee waivers and dual-approval refund requests exceeding ETB 500 (D-55, BR-025).
          </p>
        </Link>

        <Link
          href="/finance/ledgers"
          className="p-4 rounded-xl border border-slate-200 bg-white hover:border-stitch-gold/60 hover:shadow-sm transition-all group"
        >
          <div className="flex items-center justify-between text-slate-800 font-bold text-sm mb-1">
            <span className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-stitch-gold" />
              Student Obligation Ledgers
            </span>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-stitch-gold transition-colors" />
          </div>
          <p className="text-xs text-slate-500">
            Audit student running balances, debits, credits, and historical payment ledgers (IC-08).
          </p>
        </Link>
      </div>
    </div>
  );
}
