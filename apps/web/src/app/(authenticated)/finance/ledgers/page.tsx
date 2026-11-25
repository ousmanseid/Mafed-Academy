'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Search,
  User,
  ArrowLeft,
  Calendar,
  CheckCircle,
  AlertCircle,
  Clock,
  DollarSign,
  ArrowDownLeft,
  ArrowUpRight,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useFinanceStore } from '@/lib/use-finance-store';

export default function StudentObligationLedgersPage() {
  const { invoices, transactions } = useFinanceStore();

  // ZERO-MOCK: fabricated records removed; live data hydration pending.
  const [searchStudent, setSearchStudent] = useState('');

  // Find invoices and transactions for selected student
  const studentInvoices = invoices.filter(
    (inv) =>
      inv.studentCode.toLowerCase().includes(searchStudent.toLowerCase()) ||
      inv.studentName.toLowerCase().includes(searchStudent.toLowerCase())
  );

  const studentTransactions = transactions.filter(
    (t) =>
      t.studentCode.toLowerCase().includes(searchStudent.toLowerCase()) ||
      t.studentName.toLowerCase().includes(searchStudent.toLowerCase())
  );

  const totalDebits = studentInvoices.reduce((sum, inv) => sum + inv.totalDueEtb, 0);
  const totalCredits = studentTransactions.reduce((sum, t) => sum + (t.status === 'VERIFIED' ? t.amountEtb : 0), 0);
  const netBalance = totalDebits - totalCredits;

  // ZERO-MOCK: fabricated records removed; live data hydration pending.
  const activeStudent = studentInvoices[0] || {
    studentName: '',
    studentCode: '',
    gradeLevel: '',
    guardianName: '',
    guardianPhone: '',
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
              Student Obligation Ledgers
            </h1>
            <Badge variant="neutral" className="bg-emerald-50 text-emerald-900 border-emerald-200 text-xs">
              IC-08 / IC-09 / DBR-05
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Running double-entry debit and credit ledgers across the 10-month academic fee cycle
          </p>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search student code (e.g. STD-2026-0019)..."
            value={searchStudent}
            onChange={(e) => setSearchStudent(e.target.value)}
            className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-stitch-primary w-72"
          />
        </div>
      </div>

      {/* Student Profile & Balance Card */}
      <Card className="p-5 border-slate-200 bg-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-stitch-primary/10 border border-stitch-primary/20 flex items-center justify-center text-stitch-primary font-bold text-lg">
              {activeStudent.studentName ? activeStudent.studentName.charAt(0) : 'S'}
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 font-serif">
                {activeStudent.studentName}
              </h2>
              <p className="text-xs text-slate-500 font-mono">
                {activeStudent.studentCode} · {activeStudent.gradeLevel} · Guardian: {activeStudent.guardianName} ({activeStudent.guardianPhone})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="text-[10px] uppercase font-bold text-slate-400">Net Running Balance</div>
              <div className="text-xl font-bold font-mono">
                {netBalance > 0 ? (
                  <span className="text-amber-700">ETB {netBalance.toLocaleString()} Due</span>
                ) : (
                  <span className="text-emerald-700">ETB 0.00 (Settled)</span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Ledger Summary Stats */}
        <div className="grid grid-cols-3 gap-3 pt-4 text-xs">
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
            <div className="text-slate-500 flex items-center gap-1">
              <ArrowUpRight className="w-3.5 h-3.5 text-blue-600" />
              <span>Total Debits (Billed)</span>
            </div>
            <div className="text-base font-mono font-bold text-slate-900 mt-1">
              ETB {totalDebits.toLocaleString()}
            </div>
          </div>

          <div className="p-3 bg-emerald-50/60 rounded-lg border border-emerald-200">
            <div className="text-emerald-800 flex items-center gap-1 font-medium">
              <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />
              <span>Total Credits (Paid)</span>
            </div>
            <div className="text-base font-mono font-bold text-emerald-900 mt-1">
              ETB {totalCredits.toLocaleString()}
            </div>
          </div>

          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
            <div className="text-slate-500 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-purple-600" />
              <span>Academic Year Installments</span>
            </div>
            <div className="text-base font-mono font-bold text-slate-900 mt-1">
              10 Monthly Periods (BR-026)
            </div>
          </div>
        </div>
      </Card>

      {/* Ledger History: Debits (Invoices) vs Credits (Payments) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Debits Card */}
        <Card className="p-5 border-slate-200 bg-white">
          <h3 className="font-serif font-bold text-slate-900 text-sm pb-2 border-b border-slate-100 flex items-center justify-between">
            <span>Monthly Billed Obligations (Debits)</span>
            <span className="text-xs font-mono text-slate-500">{studentInvoices.length} Entries</span>
          </h3>

          <div className="divide-y divide-slate-100 mt-2">
            {studentInvoices.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">No invoices found for this student.</p>
            ) : (
              studentInvoices.map((inv) => (
                <div key={inv.id} className="py-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-mono font-bold text-slate-800">{inv.invoiceNumber}</div>
                    <div className="text-slate-500 text-[11px]">{inv.periodMonth} · Due {inv.dueDate}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-bold text-slate-900">ETB {inv.totalDueEtb.toLocaleString()}</div>
                    <Badge variant="neutral" className="text-[9px] mt-0.5">
                      {inv.status}
                    </Badge>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* Credits Card */}
        <Card className="p-5 border-slate-200 bg-white">
          <h3 className="font-serif font-bold text-slate-900 text-sm pb-2 border-b border-slate-100 flex items-center justify-between">
            <span>Reconciled Payments (Credits)</span>
            <span className="text-xs font-mono text-slate-500">{studentTransactions.length} Entries</span>
          </h3>

          <div className="divide-y divide-slate-100 mt-2">
            {studentTransactions.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">No payment transactions on record.</p>
            ) : (
              studentTransactions.map((t) => (
                <div key={t.id} className="py-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-mono font-bold text-emerald-900">{t.receiptNumber}</div>
                    <div className="text-slate-500 text-[11px]">{t.channel} · Ref: {t.transactionRef}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-bold text-emerald-700">ETB {t.amountEtb.toLocaleString()}</div>
                    <Badge className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[9px] mt-0.5">
                      {t.status}
                    </Badge>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
