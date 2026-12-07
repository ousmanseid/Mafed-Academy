'use client';

import React from 'react';
import Link from 'next/link';
import {
  FileText,
  TrendingUp,
  Award,
  DollarSign,
  Download,
  CheckCircle,
  Building,
  Shield,
  FileCheck,
  ShieldAlert,
  Sparkles,
  User,
  ArrowRight,
  ExternalLink,
  Layers,
  Scale,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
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
    setFeedbackNotice,
    exportBoardPack,
  } = useBoardStore();

  const currentFiduciary = fiduciary[0];
  const pendingExpulsionsCount = expulsions.filter((e) => e.boardDecision === 'PENDING_RATIFICATION').length;
  const ratifiedResolutionsCount = resolutions.filter((r) => r.status === 'RATIFIED').length;
  const fiscalSolvency = `ETB ${((currentFiduciary?.netOperatingSurplusEtb ?? 0) / 1_000_000).toFixed(1)}M`;
  const academicQuality = benchmarks[0]?.currentValue || '—';
  const accreditationStanding = accreditation.regulatoryBody
    ? accreditation.standing.replace(/_/g, ' ')
    : '—';

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Building className="w-4 h-4" />
            <span>Strategic Governance & Board Oversight · ACT-15</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            School Board Executive Review
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Quarterly institutional performance, fiduciary solvency, accreditation standing, and strategic indicators
          </p>
        </div>

        <button
          type="button"
          onClick={() => exportBoardPack()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 transition-colors shadow-2xs self-start sm:self-auto"
        >
          <Download className="w-4 h-4 text-stitch-gold" />
          <span>Export Board Pack (PDF)</span>
        </button>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_15}
        customNotice="Board Member Read-Only Authority: Strategic institutional oversight, fiduciary review, and regulatory standing. Modification of individual student, employee, or financial ledger records is strictly disabled (BR-030)."
      />

      {feedbackNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between animate-in fade-in duration-200">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            {feedbackNotice}
          </span>
          <button onClick={() => setFeedbackNotice(null)} className="text-emerald-700 font-bold hover:underline ml-4">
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
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">MoE Benchmark</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
            <span>University entrance rate</span>
            <Link href="/board/academics" className="text-stitch-primary hover:underline font-bold flex items-center gap-0.5">
              <span>View</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border hover:shadow-md transition-shadow">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Fiscal Solvency (ETB)</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{fiscalSolvency}</span>
            <span className="text-xs font-bold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded">Awaiting live data</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
            <span>Operating surplus on target</span>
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
            <span>Addis Ababa Education Bureau</span>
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
            <span>Bole Bulbula Campus Infrastructure</span>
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
          <span>Board Governance Dockets & Strategic Sub-consoles (ACT-15)</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
          {[
            { title: 'Fiduciary & Solvency', href: '/board/fiduciary', desc: 'Audited ETB balance sheets', icon: DollarSign, badge: fiscalSolvency },
            { title: 'Academic Benchmarks', href: '/board/academics', desc: 'MoE Grade 12 cutoffs', icon: Award, badge: academicQuality },
            { title: 'Resolutions & Minutes', href: '/board/governance', desc: 'Quorum votes & filings', icon: FileText, badge: `${ratifiedResolutionsCount} Ratified` },
            { title: 'Policy Ratification', href: '/board/policies', desc: 'Tuition tariff BR-023 approval', icon: CheckCircle, badge: 'BR-023' },
            { title: 'Expulsion Ratifications', href: '/board/expulsions', desc: 'Statutory Level 3 reviews', icon: ShieldAlert, badge: `${pendingExpulsionsCount} Pending` },
            { title: 'Capital Projects', href: '/board/strategic', desc: 'STEM Phase 2 & Solar Grid', icon: Building, badge: `${projects.length} Projects` },
            { title: 'Accreditation Standing', href: '/board/accreditation', desc: 'MoE accreditation certificate', icon: Shield, badge: accreditationStanding },
            { title: 'Keleme Board Copilot', href: '/board/keleme', desc: 'AI scenario & fiscal forecasts', icon: Sparkles, badge: 'MOD-16' },
            { title: 'Trustee Dossier', href: '/board/profile', desc: 'Trustee profile & statutory declarations', icon: User, badge: 'Trustee' },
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
                Quarterly Fiduciary Performance (Q1 2017 E.C.)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Audited financial breakdown across tuition revenues, capital expenditures, and faculty payroll
              </p>
            </div>
            <Link href="/board/fiduciary" className="text-xs font-bold text-stitch-primary hover:underline">
              Detailed Audit →
            </Link>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50">
              <span className="text-slate-600 font-medium">Gross Tuition & Admissions Revenue</span>
              <span className="font-bold text-slate-900 font-mono">
                ETB {(currentFiduciary?.grossTuitionRevenueEtb ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50">
              <span className="text-slate-600 font-medium">Faculty & Pedagogical Payroll</span>
              <span className="font-bold text-slate-900 font-mono">
                ETB {(currentFiduciary?.facultyPayrollEtb ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50">
              <span className="text-slate-600 font-medium">Campus Operations & STEM Lab Infrastructure</span>
              <span className="font-bold text-slate-900 font-mono">
                ETB {(currentFiduciary?.campusOperationsEtb ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-emerald-50 border border-emerald-100">
              <span className="text-emerald-900 font-bold">Net Operating Reserve</span>
              <span className="font-bold text-emerald-700 font-mono">
                ETB {(currentFiduciary?.netOperatingSurplusEtb ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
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
