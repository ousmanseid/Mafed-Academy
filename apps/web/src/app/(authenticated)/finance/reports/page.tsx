'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  BarChart3,
  Download,
  Calendar,
  DollarSign,
  TrendingUp,
  Smartphone,
  Building2,
  PieChart,
  ArrowLeft,
  FileText,
  Shield,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useFinanceStore } from '@/lib/use-finance-store';

export default function FinancialReportsPage() {
  const { metrics, profile } = useFinanceStore();
  const [downloading, setDownloading] = useState(false);

  const handleDownload = () => {
    setDownloading(true);
    setTimeout(() => {
      setDownloading(false);
      alert('Official Financial Report (REP-FIN-01) generated as PDF for Fiscal Year 2026.');
    }, 1000);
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
              Financial Reports & Realization Telemetry
            </h1>
            <Badge variant="neutral" className="bg-emerald-50 text-emerald-900 border-emerald-200 text-xs">
              MOD-10 / REP-FIN-01
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Institutional revenue realization, payment channel liquidity, and statutory tax reporting (ERCA)
          </p>
        </div>

        <button
          onClick={handleDownload}
          disabled={downloading}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-stitch-primary text-white hover:bg-stitch-primary-700 shadow-sm transition-colors"
        >
          <Download className="w-4 h-4" />
          {downloading ? 'Compiling Report...' : 'Export Fiscal Audit PDF'}
        </button>
      </div>

      {/* Telemetry Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 border-slate-200 bg-white">
          <div className="text-slate-500 text-xs font-semibold mb-1">Fiscal Year Budget Target</div>
          <div className="text-xl font-bold font-mono text-slate-900">
            ETB {metrics.totalFiscalTargetEtb.toLocaleString()}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Target for 2026 / 2018–2019 E.C.</p>
        </Card>

        <Card className="p-4 border-slate-200 bg-white">
          <div className="text-slate-500 text-xs font-semibold mb-1">Realized Tuition Revenue</div>
          <div className="text-xl font-bold font-mono text-emerald-700">
            ETB {metrics.totalCollectedEtb.toLocaleString()}
          </div>
          <div className="flex items-center gap-1 text-[11px] text-emerald-600 mt-1 font-semibold">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>{metrics.collectionRatePct}% Collection Rate</span>
          </div>
        </Card>

        <Card className="p-4 border-slate-200 bg-white">
          <div className="text-slate-500 text-xs font-semibold mb-1">Outstanding Receivables</div>
          <div className="text-xl font-bold font-mono text-amber-700">
            ETB {metrics.outstandingReceivablesEtb.toLocaleString()}
          </div>
          <p className="text-[11px] text-amber-600 mt-1">Pending student obligation ledger</p>
        </Card>

        <Card className="p-4 border-slate-200 bg-white">
          <div className="text-slate-500 text-xs font-semibold mb-1">Total Certified Vouchers</div>
          <div className="text-xl font-bold font-mono text-purple-900">
            {metrics.reconciledReceiptsCount}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Dual-signed receipt transactions</p>
        </Card>
      </div>

      {/* Channel Liquidity Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-5 border-slate-200 bg-white space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-blue-600" />
              <h3 className="font-bold text-slate-900 text-sm">Telebirr SuperApp</h3>
            </div>
            <Badge className="bg-blue-50 text-blue-800 text-[10px]">60.0% Share</Badge>
          </div>
          <div className="text-2xl font-bold font-mono text-slate-900">
            ETB {metrics.telebirrTotalEtb.toLocaleString()}
          </div>
          <p className="text-xs text-slate-500">
            Real-time API automated instant settlement and callback validation.
          </p>
        </Card>

        <Card className="p-5 border-slate-200 bg-white space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-purple-600" />
              <h3 className="font-bold text-slate-900 text-sm">CBE-Birr Mobile</h3>
            </div>
            <Badge className="bg-purple-50 text-purple-800 text-[10px]">29.6% Share</Badge>
          </div>
          <div className="text-2xl font-bold font-mono text-slate-900">
            ETB {metrics.cbeTotalEtb.toLocaleString()}
          </div>
          <p className="text-xs text-slate-500">
            Commercial Bank of Ethiopia gateway direct payment reconciliation.
          </p>
        </Card>

        <Card className="p-5 border-slate-200 bg-white space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-emerald-600" />
              <h3 className="font-bold text-slate-900 text-sm">Branch Bank Deposit</h3>
            </div>
            <Badge className="bg-emerald-50 text-emerald-800 text-[10px]">10.4% Share</Badge>
          </div>
          <div className="text-2xl font-bold font-mono text-slate-900">
            ETB {metrics.bankDepositTotalEtb.toLocaleString()}
          </div>
          <p className="text-xs text-slate-500">
            Physical bank slip uploads requiring manual officer reconciliation (BR-007).
          </p>
        </Card>
      </div>

      {/* ERCA & Statutory Tax Compliance Notice */}
      <Card className="p-5 border-slate-200 bg-white">
        <div className="flex items-start gap-3">
          <Shield className="w-5 h-5 text-stitch-gold shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="font-bold text-sm text-slate-900">
              Ethiopian Revenues and Customs Authority (ERCA) Compliance Notice
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              MAFED Academy educational tuition services are classified under statutory VAT exemption (Ethiopian Value Added Tax Proclamation No. 285/2002).
              However, 2% withholding tax on institutional procurements and employee PAYE withholding are strictly balanced and reported monthly by the Bursar.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
