'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Receipt,
  Search,
  Printer,
  Download,
  CheckCircle,
  Building2,
  Smartphone,
  ArrowLeft,
  QrCode,
  Shield,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useFinanceStore } from '@/lib/use-finance-store';
import { PaymentTransactionItem } from '@/lib/finance-data';

export default function OfficialReceiptsRegisterPage() {
  const { transactions, profile } = useFinanceStore();

  const [search, setSearch] = useState('');
  const [selectedReceipt, setSelectedReceipt] = useState<PaymentTransactionItem | null>(null);

  // Only verified transactions have official receipts
  const receipts = transactions.filter((t) => t.status === 'VERIFIED');

  const filteredReceipts = receipts.filter((r) => {
    return (
      r.receiptNumber.toLowerCase().includes(search.toLowerCase()) ||
      r.studentName.toLowerCase().includes(search.toLowerCase()) ||
      r.studentCode.toLowerCase().includes(search.toLowerCase()) ||
      r.transactionRef.toLowerCase().includes(search.toLowerCase())
    );
  });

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
              Official Receipts Register
            </h1>
            <Badge variant="neutral" className="bg-purple-50 text-purple-900 border-purple-200 text-xs">
              UC-33 / IC-13
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Dual-certified institutional payment receipts with QR verification codes and tamper-evident audit stamps
          </p>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search receipt # or student..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-stitch-primary w-64"
          />
        </div>
      </div>

      {/* Receipts Table */}
      <Card className="p-5 border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Receipt Serial</th>
                <th className="py-2.5 px-3">Student Name</th>
                <th className="py-2.5 px-3">Amount (ETB)</th>
                <th className="py-2.5 px-3">Payment Channel</th>
                <th className="py-2.5 px-3">Allocated Obligation</th>
                <th className="py-2.5 px-3">Certified Time</th>
                <th className="py-2.5 px-3">Signatory</th>
                <th className="py-2.5 px-3 text-right">View Voucher</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredReceipts.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-purple-950">
                    {r.receiptNumber}
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-800">{r.studentName}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{r.studentCode} · {r.gradeLevel}</div>
                  </td>
                  <td className="py-3 px-3 font-mono font-bold text-slate-900">
                    ETB {r.amountEtb.toLocaleString()}
                  </td>
                  <td className="py-3 px-3">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                      {r.channel === 'TELEBIRR' && <Smartphone className="w-3 h-3 text-blue-600" />}
                      {r.channel === 'CBE_BIRR' && <Building2 className="w-3 h-3 text-purple-600" />}
                      {r.channel === 'BANK_DEPOSIT' && <Building2 className="w-3 h-3 text-emerald-600" />}
                      {r.channel}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-slate-700">{r.allocatedObligation}</td>
                  <td className="py-3 px-3 text-slate-500">{r.verifiedAt}</td>
                  <td className="py-3 px-3 text-[11px] text-slate-600">{r.verifiedBy}</td>
                  <td className="py-3 px-3 text-right">
                    <button
                      onClick={() => setSelectedReceipt(r)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-stitch-primary text-white rounded text-[11px] font-semibold hover:bg-stitch-primary-700 transition-colors"
                    >
                      <Receipt className="w-3 h-3" />
                      View Voucher
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Official Receipt Voucher Modal */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <Card className="bg-white p-6 max-w-lg w-full space-y-5 shadow-2xl border-2 border-slate-200">
            {/* Header of Receipt */}
            <div className="text-center pb-4 border-b border-slate-200">
              <div className="text-xs uppercase tracking-widest text-[#D99B26] font-bold">
                MAFED ACADEMY · ADDIS ABABA
              </div>
              <h2 className="text-lg font-serif font-black text-slate-900 mt-0.5">
                OFFICIAL PAYMENT RECEIPT
              </h2>
              <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                Voucher Serial: {selectedReceipt.receiptNumber}
              </div>
            </div>

            {/* Details Grid */}
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div>
                  <span className="text-[10px] text-slate-400 block uppercase">Student Full Name</span>
                  <span className="font-semibold text-slate-900">{selectedReceipt.studentName}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block uppercase">Student ID / Cohort</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {selectedReceipt.studentCode} ({selectedReceipt.gradeLevel})
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div>
                  <span className="text-[10px] text-slate-400 block uppercase">Channel & Reference</span>
                  <span className="font-semibold text-slate-900">
                    {selectedReceipt.channel} · {selectedReceipt.transactionRef}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block uppercase">Allocated Obligation</span>
                  <span className="font-semibold text-slate-900">{selectedReceipt.allocatedObligation}</span>
                </div>
              </div>

              <div className="p-4 bg-emerald-50/80 rounded-xl border border-emerald-200 flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-emerald-800 font-bold block">
                    Amount Received in Ethiopian Birr
                  </span>
                  <span className="text-2xl font-black font-mono text-emerald-950">
                    ETB {selectedReceipt.amountEtb.toLocaleString()}
                  </span>
                </div>
                <Badge className="bg-emerald-600 text-white font-bold">PAID IN FULL</Badge>
              </div>

              {/* Certification Stamp & QR Block */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Shield className="w-3.5 h-3.5 text-stitch-gold" />
                    <span>Certified Institutional Signatory</span>
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5">{selectedReceipt.verifiedBy}</div>
                  <div className="text-[10px] text-slate-400">{selectedReceipt.verifiedAt} · Addis Ababa, Ethiopia</div>
                </div>
                <div className="w-16 h-16 bg-white p-1 border border-slate-200 rounded flex items-center justify-center">
                  <QrCode className="w-14 h-14 text-slate-800" />
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs"
              >
                Close
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Receipt
                </button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
