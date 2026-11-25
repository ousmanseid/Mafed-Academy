'use client';

import React from 'react';
import Link from 'next/link';
import {
  DollarSign,
  ArrowLeft,
  TrendingUp,
  Download,
  Building,
  CreditCard,
  CheckCircle,
  FileSpreadsheet,
  PieChart,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useBoardStore } from '@/lib/use-board-store';

export default function BoardFiduciaryPage() {
  const { fiduciary, exportBoardPack, feedbackNotice, setFeedbackNotice } = useBoardStore();

  const current = fiduciary[0];

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Link href="/board" className="hover:underline flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>School Board Executive Review</span>
            </Link>
            <span>/</span>
            <span>Fiduciary Oversight</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Quarterly Fiduciary Solvency & Financial Statement
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Audited financial health, institutional operating reserves, CBE / Telebirr liquidity, and capital funds
          </p>
        </div>

        <button
          type="button"
          onClick={() => exportBoardPack()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 transition-colors shadow-2xs self-start md:self-center"
        >
          <Download className="w-4 h-4 text-stitch-gold" />
          <span>Export Fiduciary Pack</span>
        </button>
      </div>

      {feedbackNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{feedbackNotice}</span>
          <button onClick={() => setFeedbackNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Top Solvency KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Gross Operating Revenue</span>
          <div className="text-2xl font-black text-slate-900 mt-2">
            ETB {((current?.grossTuitionRevenueEtb ?? 0) + (current?.admissionsRegistrationRevenueEtb ?? 0)).toLocaleString()}
          </div>
          <div className="mt-2 text-[11px] text-emerald-700 font-bold flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Awaiting live comparison data</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Faculty & Staff Payroll</span>
          <div className="text-2xl font-black text-slate-900 mt-2">
            ETB {(current?.facultyPayrollEtb ?? 0).toLocaleString()}
          </div>
          <div className="mt-2 text-[11px] text-slate-500">
            Awaiting live expenditure breakdown
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Net Operating Surplus</span>
          <div className="text-2xl font-black text-emerald-700 mt-2">
            ETB {(current?.netOperatingSurplusEtb ?? 0).toLocaleString()}
          </div>
          <div className="mt-2 text-[11px] text-emerald-700 font-bold">
            {current?.surplusMarginPercent ?? 0}% Operating Margin
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Capital Reserve Fund</span>
          <div className="text-2xl font-black text-stitch-gold-700 mt-2">
            ETB {(current?.capitalReserveFundEtb ?? 0).toLocaleString()}
          </div>
          <div className="mt-2 text-[11px] text-slate-500">
            Escrowed for Phase 2 STEM Wing
          </div>
        </Card>
      </div>

      {/* Banking & Liquidity Channels */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-stitch-gold-700" />
            Institutional Banking & Gateway Liquidity Reserves
          </h3>
          <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
            Audit Standing: Clean Unqualified Opinion
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800 text-sm">Commercial Bank of Ethiopia (CBE)</span>
              <span className="font-mono font-bold text-slate-900 text-sm">ETB {(current?.cbeBirrLiquidBalanceEtb ?? 0).toLocaleString()}</span>
            </div>
            <p className="text-slate-500">Corporate Account #1000294819201 · Bole Medhanealem Branch</p>
            <div className="text-[11px] text-slate-400 pt-1 border-t border-slate-200/60">
              Primary treasury account for bulk tuition fee bank-slip deposits and faculty payroll disbursement.
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800 text-sm">Telebirr SuperApp Merchant Liquidity</span>
              <span className="font-mono font-bold text-slate-900 text-sm">ETB {(current?.telebirrLiquidBalanceEtb ?? 0).toLocaleString()}</span>
            </div>
            <p className="text-slate-500">Merchant Code #MB-882194 · Automated Real-Time Settlement</p>
            <div className="text-[11px] text-slate-400 pt-1 border-t border-slate-200/60">
              Instant mobile payment integration supporting cashless cafeteria, uniform, and quarterly tuition payments.
            </div>
          </div>
        </div>
      </Card>

      {/* Comparative Quarters Table */}
      <Card className="p-6 bg-white border-stitch-border">
        <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4 text-stitch-gold-700" />
          Comparative Fiscal Performance by Quarter
        </h3>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                <th className="pb-3">Fiscal Quarter</th>
                <th className="pb-3">Gross Tuition Revenue</th>
                <th className="pb-3">Admissions Rev</th>
                <th className="pb-3">Faculty Payroll</th>
                <th className="pb-3">Campus Ops</th>
                <th className="pb-3">Net Operating Surplus</th>
                <th className="pb-3">Solvency Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono">
              {fiduciary.map((f, i) => (
                <tr key={i} className="py-2.5">
                  <td className="py-3 font-sans font-bold text-slate-800">{f.quarter}</td>
                  <td className="py-3 text-slate-700">ETB {f.grossTuitionRevenueEtb.toLocaleString()}</td>
                  <td className="py-3 text-slate-700">ETB {f.admissionsRegistrationRevenueEtb.toLocaleString()}</td>
                  <td className="py-3 text-slate-700">ETB {f.facultyPayrollEtb.toLocaleString()}</td>
                  <td className="py-3 text-slate-700">ETB {f.campusOperationsEtb.toLocaleString()}</td>
                  <td className="py-3 font-bold text-emerald-700">ETB {f.netOperatingSurplusEtb.toLocaleString()}</td>
                  <td className="py-3 font-sans">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {f.solvencyStatus}
                    </span>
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
