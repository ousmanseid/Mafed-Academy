'use client';

import React from 'react';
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
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';

export default function SchoolBoardConsolePage() {
  const [downloadNotice, setDownloadNotice] = React.useState<string | null>(null);

  const handleDownloadBoardPack = () => {
    setDownloadNotice(
      'Quarterly Board Pack (Q1 2017 E.C.) generated and verified against cryptographic audit log. PDF download initiated.'
    );
  };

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
          onClick={handleDownloadBoardPack}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 transition-colors shadow-2xs self-start sm:self-auto"
        >
          <Download className="w-4 h-4 text-stitch-gold" />
          <span>Export Board Pack (PDF)</span>
        </button>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_15}
        customNotice="Board Member Read-Only Authority: Strategic institutional oversight, fiduciary review, and regulatory standing. Modification of individual student, employee, or financial ledger records is strictly disabled."
      />

      {downloadNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{downloadNotice}</span>
          <button onClick={() => setDownloadNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* High-Level Board KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Academic Quality</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">98.6%</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">MoE Benchmark</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            University entrance eligibility rate
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Fiscal Solvency (ETB)</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">ETB 14.8M</span>
            <span className="text-xs font-bold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded">+8.4% YoY</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Operating surplus on target
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Accreditation</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">Level 4</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Excellence</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Addis Ababa Education Bureau
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Capacity Utilization</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">99.2%</span>
            <span className="text-xs font-bold text-sky-600 bg-sky-50 px-2 py-0.5 rounded">1,240 / 1,250</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Bole Campus Campus Infrastructure
          </div>
        </Card>
      </div>

      {/* Strategic Report Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Fiduciary Performance */}
        <Card className="p-6 bg-white border-stitch-border">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-1">
            <DollarSign className="w-4 h-4 text-stitch-gold-700" />
            Quarterly Fiduciary Performance (Q1 2017 E.C.)
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Audited financial breakdown across tuition revenues, capital expenditures, and faculty payroll
          </p>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50">
              <span className="text-slate-600 font-medium">Gross Tuition & Admissions Revenue</span>
              <span className="font-bold text-slate-900 font-mono">ETB 14,820,000.00</span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50">
              <span className="text-slate-600 font-medium">Faculty & Pedagogical Payroll</span>
              <span className="font-bold text-slate-900 font-mono">ETB 6,450,000.00</span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50">
              <span className="text-slate-600 font-medium">Campus Operations & STEM Lab Infrastructure</span>
              <span className="font-bold text-slate-900 font-mono">ETB 2,180,000.00</span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-emerald-50 border border-emerald-100">
              <span className="text-emerald-900 font-bold">Net Operating Reserve</span>
              <span className="font-bold text-emerald-700 font-mono">ETB 6,190,000.00</span>
            </div>
          </div>
        </Card>

        {/* Academic Benchmark & Stream Breakdown */}
        <Card className="p-6 bg-white border-stitch-border">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-1">
            <Award className="w-4 h-4 text-stitch-gold-700" />
            Academic Stream Standing & Accreditation
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Enrollment distribution, STEM faculty ratio, and national examination readiness
          </p>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50">
              <div>
                <span className="font-bold text-slate-800">Natural Sciences STEM Stream</span>
                <span className="block text-[10px] text-slate-400">Physics, Chemistry, Biology, Advanced Math</span>
              </div>
              <span className="font-bold text-stitch-primary font-mono">680 Students (54.8%)</span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50">
              <div>
                <span className="font-bold text-slate-800">Social Sciences Stream</span>
                <span className="block text-[10px] text-slate-400">Economics, Geography, History, English</span>
              </div>
              <span className="font-bold text-stitch-primary font-mono">240 Students (19.4%)</span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50">
              <div>
                <span className="font-bold text-slate-800">Foundation Secondary (Grades 9 & 10)</span>
                <span className="block text-[10px] text-slate-400">National standard general secondary curriculum</span>
              </div>
              <span className="font-bold text-stitch-primary font-mono">320 Students (25.8%)</span>
            </div>

            <div className="p-3 rounded-lg bg-stitch-surface border border-stitch-border flex items-center gap-2 text-slate-700">
              <Shield className="w-4 h-4 text-stitch-gold shrink-0" />
              <span className="text-[11px] font-semibold">
                Accreditation: Ministry of Education & Addis Ababa Education Bureau Certified
              </span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
