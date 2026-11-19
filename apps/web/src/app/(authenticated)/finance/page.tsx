'use client';

import React, { useState } from 'react';
import {
  DollarSign,
  Receipt,
  CreditCard,
  CheckCircle,
  Clock,
  Search,
  Filter,
  FileText,
  AlertCircle,
  Building2,
  Smartphone,
  Download,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';

interface PaymentVoucher {
  id: string;
  receiptNumber: string;
  studentName: string;
  studentId: string;
  amountEtb: number;
  channel: 'TELEBIRR' | 'CBE_BIRR' | 'BANK_DEPOSIT';
  transactionRef: string;
  reconciledAt: string;
  reconciledBy: string;
  status: 'RECONCILED' | 'PENDING_SLIP_VERIFICATION';
}

const INITIAL_VOUCHERS: PaymentVoucher[] = [
  {
    id: 'v-01',
    receiptNumber: 'RCT-2026-000412',
    studentName: 'Dawit Alemu Haile',
    studentId: 'STD-2024-0019',
    amountEtb: 4500.0,
    channel: 'TELEBIRR',
    transactionRef: 'TLB-99812480',
    reconciledAt: 'Today, 11:15 AM',
    reconciledBy: 'Tadesse Bekele (ACT-07)',
    status: 'RECONCILED',
  },
  {
    id: 'v-02',
    receiptNumber: 'RCT-2026-000413',
    studentName: 'Selamawit Tadesse',
    studentId: 'STD-2024-0042',
    amountEtb: 4500.0,
    channel: 'CBE_BIRR',
    transactionRef: 'CBE-TXN-419280',
    reconciledAt: 'Today, 10:40 AM',
    reconciledBy: 'Tadesse Bekele (ACT-07)',
    status: 'RECONCILED',
  },
  {
    id: 'v-03',
    receiptNumber: 'RCT-2026-000414',
    studentName: 'Yared Getachew Bekele',
    studentId: 'STD-2024-0088',
    amountEtb: 4500.0,
    channel: 'BANK_DEPOSIT',
    transactionRef: 'SLIP-BOLE-08912',
    reconciledAt: 'Pending Slip Verification',
    reconciledBy: '-',
    status: 'PENDING_SLIP_VERIFICATION',
  },
];

export default function FinanceOfficerConsolePage() {
  const [vouchers, setVouchers] = useState<PaymentVoucher[]>(INITIAL_VOUCHERS);
  const [searchFilter, setSearchFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [feedback, setFeedback] = useState<string | null>(null);

  const filteredVouchers = vouchers.filter((v) => {
    const matchesSearch =
      v.receiptNumber.toLowerCase().includes(searchFilter.toLowerCase()) ||
      v.studentName.toLowerCase().includes(searchFilter.toLowerCase()) ||
      v.studentId.toLowerCase().includes(searchFilter.toLowerCase()) ||
      v.transactionRef.toLowerCase().includes(searchFilter.toLowerCase());

    if (channelFilter === 'ALL') return matchesSearch;
    return matchesSearch && v.channel === channelFilter;
  });

  const handleReconcileSlip = (id: string) => {
    setVouchers((prev) =>
      prev.map((v) =>
        v.id === id
          ? {
              ...v,
              status: 'RECONCILED',
              reconciledAt: 'Just now',
              reconciledBy: 'Tadesse Bekele (ACT-07)',
            }
          : v
      )
    );
    setFeedback(`Bank deposit slip for voucher ${id} verified. Dual-signed receipt generated (IC-13).`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <DollarSign className="w-4 h-4" />
          <span>Financial Operations, Invoicing & ETB Ledger · ACT-07</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Finance & Bursar Console
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Tuition fee invoicing, Telebirr & CBE-Birr transaction reconciliation, and official receipt vouchers
        </p>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_07}
        customNotice="Finance Officer Authority: Fee structures, student invoicing, ETB payment reconciliation, and fiscal ledger management. Academic student grades and teacher evaluations remain restricted."
      />

      {/* Financial Overview Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Collection</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">ETB 14.8M</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">92.8%</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Semester I Tuition & Registration
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Telebirr Collections</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">ETB 8.9M</span>
            <span className="text-xs font-bold text-sky-600 bg-sky-50 px-2 py-0.5 rounded">60.1%</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <Smartphone className="w-3.5 h-3.5 text-sky-600" />
            <span>Instant API Webhook Sync</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">CBE Birr & Banks</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">ETB 5.9M</span>
            <span className="text-xs font-bold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded">39.9%</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <Building2 className="w-3.5 h-3.5 text-slate-400" />
            <span>Commercial Bank of Ethiopia</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Pending Bank Slips</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              {vouchers.filter((v) => v.status === 'PENDING_SLIP_VERIFICATION').length}
            </span>
            <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded">Action</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Manual slip verification required
          </div>
        </Card>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button onClick={() => setFeedback(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Payment Vouchers & Reconciliation Table */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Receipt className="w-4 h-4 text-stitch-gold-700" />
              Reconciled ETB Payment Vouchers (MOD-10, IC-13)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Official institutional receipts with dual officer certification and gateway transaction hashes
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search receipt, student or TXN..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:ring-1 focus:ring-stitch-primary focus:outline-none"
              />
            </div>

            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Gateways</option>
              <option value="TELEBIRR">Telebirr</option>
              <option value="CBE_BIRR">CBE Birr</option>
              <option value="BANK_DEPOSIT">Bank Deposit</option>
            </select>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Receipt No.</th>
                <th className="py-2.5 px-3">Student Name</th>
                <th className="py-2.5 px-3">Amount (ETB)</th>
                <th className="py-2.5 px-3">Gateway & Ref</th>
                <th className="py-2.5 px-3">Reconciliation</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredVouchers.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                    {v.receiptNumber}
                  </td>
                  <td className="py-3 px-3">
                    <span className="font-semibold text-slate-800">{v.studentName}</span>
                    <span className="block text-[10px] text-slate-400 font-mono">{v.studentId}</span>
                  </td>
                  <td className="py-3 px-3 font-bold text-slate-900 font-mono">
                    ETB {v.amountEtb.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-3 px-3">
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-700">
                      {v.channel}
                    </span>
                    <span className="block text-[10px] text-slate-400 font-mono mt-0.5">{v.transactionRef}</span>
                  </td>
                  <td className="py-3 px-3 text-slate-600 text-[11px]">
                    <span>{v.reconciledAt}</span>
                    {v.reconciledBy !== '-' && (
                      <span className="block text-[10px] text-slate-400">{v.reconciledBy}</span>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    {v.status === 'RECONCILED' ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">
                        <CheckCircle className="w-3.5 h-3.5" />
                        Reconciled
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 bg-amber-50 px-2 py-0.5 rounded">
                        <Clock className="w-3.5 h-3.5" />
                        Pending Slip
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right">
                    {v.status === 'PENDING_SLIP_VERIFICATION' ? (
                      <button
                        type="button"
                        onClick={() => handleReconcileSlip(v.id)}
                        className="px-2.5 py-1 rounded-lg bg-stitch-primary text-white text-[11px] font-bold hover:bg-stitch-primary-600 shadow-2xs"
                      >
                        Verify Slip
                      </button>
                    ) : (
                      <a
                        href={`/verify/receipt/${v.receiptNumber}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-stitch-gold-700 hover:underline"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        View PDF
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
