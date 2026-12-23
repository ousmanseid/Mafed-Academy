'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  FileText,
  Award,
  DollarSign,
  Download,
  CheckCircle,
  Building,
  Shield,
  ShieldAlert,
  Sparkles,
  User,
  ArrowRight,
  Scale,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { DashboardWelcome } from '@/components/layout/dashboard-welcome';
import { useBoardStore } from '@/lib/use-board-store';

export default function SchoolBoardConsolePage() {
  const {
    fiduciary,
    benchmarks,
    resolutions,
    expulsions,
    projects,
    accreditation,
    feedbackNotice,
    feedbackIsError,
    setFeedbackNotice,
    exportBoardPack,
  } = useBoardStore();

  const [exportingPack, setExportingPack] = useState(false);

  const handleExportPack = async () => {
    if (exportingPack) return;
    setExportingPack(true);
    try {
      await exportBoardPack();
    } finally {
      setExportingPack(false);
    }
  };

  const currentFiduciary = fiduciary[0];
  const pendingExpulsionsCount = expulsions.filter((e) => e.boardDecision === 'PENDING_RATIFICATION').length;
  const recordedDecisionsCount = resolutions.length;
  const policyApprovalsCount = resolutions.filter((r) => r.decisionType === 'PolicyApproval').length;
  const fiscalSolvency = currentFiduciary
    ? `${currentFiduciary.collectionRatePercent}% collected`
    : '—';
  const etb = (value: number | undefined) =>
    value === undefined ? '—' : `ETB ${value.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
  const academicQuality = benchmarks[0]?.currentValue || '—';
  const accreditationStanding = accreditation.regulatoryBody
    ? accreditation.standing.replace(/_/g, ' ')
    : '—';

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <DashboardWelcome
        actions={
          <button
            type="button"
            disabled={exportingPack}
            onClick={() => void handleExportPack()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 transition-colors shadow-2xs self-start sm:self-auto disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-stitch-gold" />
            <span>{exportingPack ? 'Generating...' : 'Generate Board Pack'}</span>
          </button>
        }
      />

      {feedbackNotice && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between animate-in fade-in duration-200 ${
            feedbackIsError ? 'bg-red-50 border-red-200 text-red-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4" />
            {feedbackNotice}
          </span>
          <button onClick={() => setFeedbackNotice(null)} className="font-bold hover:underline ml-4">
            Dismiss
          </button>
        </div>
      )}

      {/* High-Level Board KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border hover:shadow-md transition-shadow">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Academic Quality</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{academicQuality}</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Live</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
            <span>{benchmarks[0]?.title || 'No academic benchmark on record'}</span>
            <Link href="/board/academics" className="text-stitch-primary hover:underline font-bold flex items-center gap-0.5">
              <span>View</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border hover:shadow-md transition-shadow">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Fee Collection</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{fiscalSolvency}</span>
            <span className="text-xs font-bold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded">Live</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
            <span>Outstanding: {etb(currentFiduciary?.totalOutstandingEtb)}</span>
            <Link href="/board/fiduciary" className="text-stitch-primary hover:underline font-bold flex items-center gap-0.5">
              <span>Ledgers</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border hover:shadow-md transition-shadow">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Accreditation</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{accreditationStanding}</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Standing</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
            <span>{accreditation.regulatoryBody || 'No accreditation record on file'}</span>
            <Link href="/board/accreditation" className="text-stitch-primary hover:underline font-bold flex items-center gap-0.5">
              <span>License</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border hover:shadow-md transition-shadow">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Capacity Utilization</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">—</span>
            <span className="text-xs font-bold text-sky-600 bg-sky-50 px-2 py-0.5 rounded">Awaiting live enrollment data</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
            <span>Not computed by the system yet</span>
            <Link href="/board/strategic" className="text-stitch-primary hover:underline font-bold flex items-center gap-0.5">
              <span>Expansion</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </Card>
      </div>

      {/* School Board 10-Module Navigation Directory */}
      <Card className="p-6 bg-white border-stitch-border">
        <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
          <Scale className="w-4 h-4 text-stitch-gold-700" />
          <span>Board Governance Dockets & Strategic Sub-consoles</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
          {[
            { title: 'Fee Billing & Collection', href: '/board/fiduciary', desc: 'Invoiced, collected, outstanding', icon: DollarSign, badge: fiscalSolvency },
            { title: 'Academic Benchmarks', href: '/board/academics', desc: 'Live academic indicators', icon: Award, badge: academicQuality },
            { title: 'Resolutions & Minutes', href: '/board/governance', desc: 'Recorded governance decisions', icon: FileText, badge: `${recordedDecisionsCount} Recorded` },
            { title: 'Policy Ratification', href: '/board/policies', desc: 'Recorded policy approvals', icon: CheckCircle, badge: `${policyApprovalsCount} Approved` },
            { title: 'Expulsion Ratifications', href: '/board/expulsions', desc: 'Major and Severe case reviews', icon: ShieldAlert, badge: `${pendingExpulsionsCount} Pending` },
            { title: 'Capital Projects', href: '/board/strategic', desc: 'Not tracked by the system yet', icon: Building, badge: `${projects.length} Projects` },
            { title: 'Accreditation Standing', href: '/board/accreditation', desc: 'MoE accreditation certificate', icon: Shield, badge: accreditationStanding },
            { title: 'Keleme Board Copilot', href: '/board/keleme', desc: 'AI scenario & fiscal forecasts', icon: Sparkles, badge: 'MOD-16' },
            { title: 'Profile', href: '/profile', desc: 'Personal details, settings and security', icon: User, badge: 'Account' },
          ].map((m) => {
            const Icon = m.icon;
            return (
              <Link
                key={m.href}
                href={m.href}
                className="group p-3.5 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-slate-50 hover:border-slate-300 transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <Icon className="w-4 h-4 text-slate-600 group-hover:text-stitch-primary transition-colors" />
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                      {m.badge}
                    </span>
                  </div>
                  <h4 className="text-xs font-bold text-slate-900 group-hover:text-stitch-primary transition-colors">
                    {m.title}
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-tight">{m.desc}</p>
                </div>
                <div className="mt-2.5 pt-2 border-t border-slate-200/60 flex items-center justify-end text-[10px] font-bold text-stitch-primary group-hover:translate-x-0.5 transition-transform">
                  <ArrowRight className="w-3 h-3" />
                </div>
              </Link>
            );
          })}
        </div>
      </Card>

      {/* Strategic Report Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Fiduciary Performance */}
        <Card className="p-6 bg-white border-stitch-border">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-stitch-gold-700" />
                Fee Billing & Collection{currentFiduciary?.label ? ` (${currentFiduciary.label})` : ''}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Student fee invoicing and collection as computed by the finance ledger
              </p>
            </div>
            <Link href="/board/fiduciary" className="text-xs font-bold text-stitch-primary hover:underline">
              Details →
            </Link>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50">
              <span className="text-slate-600 font-medium">Total Invoiced</span>
              <span className="font-bold text-slate-900 font-mono">{etb(currentFiduciary?.totalInvoicedEtb)}</span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50">
              <span className="text-slate-600 font-medium">Total Collected</span>
              <span className="font-bold text-slate-900 font-mono">{etb(currentFiduciary?.totalCollectedEtb)}</span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50">
              <span className="text-slate-600 font-medium">Outstanding</span>
              <span className="font-bold text-slate-900 font-mono">{etb(currentFiduciary?.totalOutstandingEtb)}</span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-emerald-50 border border-emerald-100">
              <span className="text-emerald-900 font-bold">Collection Rate</span>
              <span className="font-bold text-emerald-700 font-mono">
                {currentFiduciary ? `${currentFiduciary.collectionRatePercent}%` : '—'}
              </span>
            </div>
          </div>
        </Card>

        {/* Academic Benchmark & Stream Breakdown */}
        <Card className="p-6 bg-white border-stitch-border">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Award className="w-4 h-4 text-stitch-gold-700" />
                Academic Stream Standing & Accreditation
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Enrollment distribution, STEM faculty ratio, and national examination readiness
              </p>
            </div>
            <Link href="/board/academics" className="text-xs font-bold text-stitch-primary hover:underline">
              All Benchmarks →
            </Link>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50">
              <div>
                <span className="font-bold text-slate-800">Natural Sciences STEM Stream</span>
                <span className="block text-[10px] text-slate-400">Physics, Chemistry, Biology, Advanced Math</span>
              </div>
              <span className="font-bold text-slate-400 font-mono">— awaiting live enrollment data</span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50">
              <div>
                <span className="font-bold text-slate-800">Social Sciences Stream</span>
                <span className="block text-[10px] text-slate-400">Economics, Geography, History, English</span>
              </div>
              <span className="font-bold text-slate-400 font-mono">— awaiting live enrollment data</span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50">
              <div>
                <span className="font-bold text-slate-800">Foundation Secondary (Grades 9 & 10)</span>
                <span className="block text-[10px] text-slate-400">National standard general secondary curriculum</span>
              </div>
              <span className="font-bold text-slate-400 font-mono">— awaiting live enrollment data</span>
            </div>

            <div className="p-3 rounded-lg bg-stitch-surface border border-stitch-border flex items-center gap-2 text-slate-700">
              <Shield className="w-4 h-4 text-stitch-gold shrink-0" />
              <span className="text-[11px] font-semibold">
                Accreditation: {accreditation.regulatoryBody || 'No verified accreditation record on file'}
              </span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
