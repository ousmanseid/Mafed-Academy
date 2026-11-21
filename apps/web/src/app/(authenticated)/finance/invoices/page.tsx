'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Receipt,
  Plus,
  Search,
  Filter,
  CheckCircle,
  Clock,
  AlertCircle,
  ArrowLeft,
  Calendar,
  Phone,
  User,
  Download,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useFinanceStore } from '@/lib/use-finance-store';

export default function StudentInvoicesPage() {
  const { invoices, generateStudentInvoice } = useFinanceStore();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showModal, setShowModal] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    studentCode: 'STD-2026-0099',
    studentName: 'Hirut Girma Tadesse',
    gradeLevel: 'Grade 10-A',
    guardianName: 'Girma Tadesse',
    guardianPhone: '+251 91 567 8901',
    totalDueEtb: 4500,
    periodMonth: 'Hidar 2017 / Dec 2026',
    dueDate: '2026-12-10',
  });

  const filteredInvoices = invoices.filter((inv) => {
    const matchesSearch =
      inv.invoiceNumber.toLowerCase().includes(search.toLowerCase()) ||
      inv.studentName.toLowerCase().includes(search.toLowerCase()) ||
      inv.studentCode.toLowerCase().includes(search.toLowerCase()) ||
      inv.guardianName.toLowerCase().includes(search.toLowerCase());

    if (statusFilter === 'ALL') return matchesSearch;
    return matchesSearch && inv.status === statusFilter;
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const created = generateStudentInvoice(formData);
    setShowModal(false);
    setFeedback(`Invoice ${created.invoiceNumber} generated for ${created.studentName} (UC-30, IC-12).`);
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
              Student Invoices & Billing
            </h1>
            <Badge variant="neutral" className="bg-blue-50 text-blue-900 border-blue-200 text-xs">
              UC-30 / IC-12 / BR-024
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Student monthly billing obligations, payment status tracking, and 10-period fee realizations
          </p>
        </div>

        <button
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-stitch-gold text-slate-950 hover:bg-[#c98d20] shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          Generate Invoice
        </button>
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

      {/* Main Table Card */}
      <Card className="p-5 border-slate-200 bg-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-serif">
              Active Student Billing Ledger
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Immutable monthly fee invoices mapped to student accounts (BR-024)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search student or invoice..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-stitch-primary w-56"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="PAID">Paid</option>
              <option value="PARTIAL">Partially Paid</option>
              <option value="UNPAID">Unpaid</option>
              <option value="OVERDUE">Overdue</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Invoice #</th>
                <th className="py-2.5 px-3">Student</th>
                <th className="py-2.5 px-3">Billing Period</th>
                <th className="py-2.5 px-3">Due Date</th>
                <th className="py-2.5 px-3">Total Due (ETB)</th>
                <th className="py-2.5 px-3">Paid (ETB)</th>
                <th className="py-2.5 px-3">Outstanding (ETB)</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredInvoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-slate-900">
                    {inv.invoiceNumber}
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-800">{inv.studentName}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{inv.studentCode} · {inv.gradeLevel}</div>
                  </td>
                  <td className="py-3 px-3 font-medium text-slate-700">{inv.periodMonth}</td>
                  <td className="py-3 px-3">{inv.dueDate}</td>
                  <td className="py-3 px-3 font-mono font-bold text-slate-900">
                    ETB {inv.totalDueEtb.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 font-mono text-emerald-700 font-semibold">
                    ETB {inv.paidAmountEtb.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 font-mono font-bold text-slate-900">
                    {inv.outstandingBalanceEtb > 0 ? (
                      <span className="text-amber-700">ETB {inv.outstandingBalanceEtb.toLocaleString()}</span>
                    ) : (
                      <span className="text-slate-400">0</span>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    {inv.status === 'PAID' && (
                      <Badge className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]">
                        Paid Full
                      </Badge>
                    )}
                    {inv.status === 'PARTIAL' && (
                      <Badge className="bg-blue-50 text-blue-800 border-blue-200 text-[10px]">
                        Partial
                      </Badge>
                    )}
                    {inv.status === 'UNPAID' && (
                      <Badge className="bg-amber-50 text-amber-800 border-amber-200 text-[10px]">
                        Unpaid
                      </Badge>
                    )}
                    {inv.status === 'OVERDUE' && (
                      <Badge className="bg-red-50 text-red-800 border-red-200 text-[10px]">
                        Overdue
                      </Badge>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right">
                    <Link
                      href="/finance/payments"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-stitch-primary hover:underline"
                    >
                      Allocate
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Generate Invoice Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="bg-white p-6 max-w-lg w-full space-y-4 shadow-xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 font-serif">Generate Student Fee Invoice (UC-30)</h3>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">
                ×
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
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
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Grade Level</label>
                  <input
                    type="text"
                    value={formData.gradeLevel}
                    onChange={(e) => setFormData({ ...formData, gradeLevel: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Guardian Phone</label>
                  <input
                    type="text"
                    value={formData.guardianPhone}
                    onChange={(e) => setFormData({ ...formData, guardianPhone: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Period Month</label>
                  <input
                    type="text"
                    value={formData.periodMonth}
                    onChange={(e) => setFormData({ ...formData, periodMonth: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={formData.dueDate}
                    onChange={(e) => setFormData({ ...formData, dueDate: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Total Due (ETB)</label>
                  <input
                    type="number"
                    value={formData.totalDueEtb}
                    onChange={(e) => setFormData({ ...formData, totalDueEtb: Number(e.target.value) })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold"
                    required
                  />
                </div>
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
                  Generate Monthly Invoice
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
