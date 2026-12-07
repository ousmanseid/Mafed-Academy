'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  DollarSign,
  Plus,
  Search,
  Filter,
  CheckCircle,
  Clock,
  Shield,
  AlertTriangle,
  ArrowLeft,
  FileText,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useFinanceStore } from '@/lib/use-finance-store';

export default function RefundsAdjustmentsPage() {
  const { refunds, requestRefundAdjustment } = useFinanceStore();

  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // ZERO-MOCK: fabricated records removed; live data hydration pending.
  const [formData, setFormData] = useState({
    invoiceNumber: '',
    studentCode: '',
    studentName: '',
    amountEtb: 0,
    type: 'CREDIT_ADJUSTMENT' as const,
    reason: '',
  });

  const filteredRefunds = refunds.filter((r) => {
    return (
      r.adjustmentRef.toLowerCase().includes(search.toLowerCase()) ||
      r.studentName.toLowerCase().includes(search.toLowerCase()) ||
      r.studentCode.toLowerCase().includes(search.toLowerCase()) ||
      r.invoiceNumber.toLowerCase().includes(search.toLowerCase())
    );
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await requestRefundAdjustment(formData);
      setShowModal(false);
      setFeedback(
        created.status === 'PENDING_DIRECTOR_COAPPROVAL'
          ? `Adjustment ${created.adjustmentRef} recorded and awaiting authorized co-approval.`
          : `Adjustment ${created.adjustmentRef} recorded in the institutional ledger.`,
      );
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Unable to persist the financial adjustment.');
    }
    setTimeout(() => setFeedback(null), 5000);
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
              Refunds & Credit Adjustments
            </h1>
            <Badge variant="neutral" className="bg-amber-50 text-amber-900 border-amber-200 text-xs">
              Rule BR-025 / Decision D-55
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Student fee waivers, credit balance adjustments, and dual-authorization disbursements
          </p>
        </div>

        <button
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-stitch-gold text-slate-950 hover:bg-[#B07D4F] shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          Request Adjustment
        </button>
      </div>

      {/* Dual Authorization Policy Notice */}
      <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-900 text-xs flex items-start gap-3">
        <Shield className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <div className="font-bold text-sm text-amber-950">Dual Authorization Threshold (D-55, BR-025)</div>
          <p className="mt-0.5 leading-relaxed text-amber-900">
            Accountant possesses operational authority to log refund requests and credit adjustments. However, 
            under institutional governance decision <strong>D-55</strong> and rule <strong>BR-025</strong>, any cash refund 
            or credit adjustment exceeding <strong>ETB 500</strong> requires formal counter-signature and co-approval 
            from the School Director (the designated approving officer) before funds can be disbursed.
          </p>
        </div>
      </div>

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

      {/* Refunds Table */}
      <Card className="p-5 border-slate-200 bg-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-serif">
              Adjustment & Refund Requests Docket
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Live audit record of fee reconciliations and waivers (UC-33)
            </p>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search adjustment ref or student..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-stitch-primary w-64"
            />
          </div>
        </div>

        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Adjustment Ref</th>
                <th className="py-2.5 px-3">Target Invoice</th>
                <th className="py-2.5 px-3">Student Name</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Amount (ETB)</th>
                <th className="py-2.5 px-3">Justification</th>
                <th className="py-2.5 px-3">Director Co-Sign</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRefunds.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-slate-900">
                    {r.adjustmentRef}
                  </td>
                  <td className="py-3 px-3 font-mono text-slate-600">{r.invoiceNumber}</td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-800">{r.studentName}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{r.studentCode}</div>
                  </td>
                  <td className="py-3 px-3">
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-800">
                      {r.type}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-mono font-bold text-slate-900">
                    ETB {r.amountEtb.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 max-w-[220px] truncate" title={r.reason}>
                    {r.reason}
                  </td>
                  <td className="py-3 px-3">
                    {r.directorCoApprovedBy ? (
                      <span className="text-[11px] text-emerald-800 font-medium flex items-center gap-1">
                        <CheckCircle className="w-3 h-3 text-emerald-600" />
                        {r.directorCoApprovedBy}
                      </span>
                    ) : (
                      <span className="text-[11px] text-amber-700 font-medium flex items-center gap-1">
                        <Clock className="w-3 h-3 text-amber-600" />
                        Pending Co-Sign
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    {r.status === 'APPROVED' && (
                      <Badge className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]">
                        Approved
                      </Badge>
                    )}
                    {r.status === 'PENDING_DIRECTOR_COAPPROVAL' && (
                      <Badge className="bg-amber-50 text-amber-800 border-amber-200 text-[10px]">
                        Pending Director
                      </Badge>
                    )}
                    {r.status === 'DISBURSED' && (
                      <Badge className="bg-blue-50 text-blue-800 border-blue-200 text-[10px]">
                        Disbursed
                      </Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Request Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="bg-white p-6 max-w-lg w-full space-y-4 shadow-xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 font-serif">Submit Fee Adjustment or Refund (D-55)</h3>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Target Invoice #</label>
                  <input
                    type="text"
                    value={formData.invoiceNumber}
                    onChange={(e) => setFormData({ ...formData, invoiceNumber: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Student ID Code</label>
                  <input
                    type="text"
                    value={formData.studentCode}
                    onChange={(e) => setFormData({ ...formData, studentCode: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Student Full Name</label>
                  <input
                    type="text"
                    value={formData.studentName}
                    onChange={(e) => setFormData({ ...formData, studentName: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Adjustment Type</label>
                  <select
                    value={formData.type}
                    onChange={(e) => setFormData({ ...formData, type: e.target.value as any })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="CREDIT_ADJUSTMENT">Credit Adjustment</option>
                    <option value="REFUND">Direct Cash / Bank Refund</option>
                    <option value="SCHOLARSHIP_CREDIT">Scholarship Fee Waiver</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Amount (ETB)</label>
                <input
                  type="number"
                  value={formData.amountEtb}
                  onChange={(e) => setFormData({ ...formData, amountEtb: Number(e.target.value) })}
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold"
                  required
                />
                {formData.amountEtb > 500 && (
                  <p className="text-[11px] text-amber-700 mt-1">
                    * Amount exceeds ETB 500 threshold — automatic School Director co-approval required (BR-025).
                  </p>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Audit Justification & Reason</label>
                <textarea
                  value={formData.reason}
                  onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg h-20"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-stitch-primary text-white hover:bg-stitch-primary-700 font-semibold"
                >
                  Log Adjustment Request
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
