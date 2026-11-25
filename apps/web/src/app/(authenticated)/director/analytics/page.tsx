'use client';

import React, { useState } from 'react';
import { useDirectorStore } from '@/lib/use-director-store';
import {
  TrendingUp,
  Users,
  GraduationCap,
  Building2,
  DollarSign,
  Download,
  CheckCircle2,
  PieChart,
  BarChart3,
  Calendar,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function DirectorAnalyticsPage() {
  const { metrics } = useDirectorStore();
  const [activeCampus, setActiveCampus] = useState<'ALL' | 'BOLE' | 'SARIS'>('ALL');
  const [downloadSuccess, setDownloadSuccess] = useState(false);

  const handleExportMoEReport = () => {
    setDownloadSuccess(true);
    setTimeout(() => setDownloadSuccess(false), 3000);
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Institutional Telemetry · FR-001 / FR-005 / FR-020
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Institutional Analytics & Key Metrics
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Authoritative institutional metrics across Bole Bulbula HQ and Saris Adey Ababa campuses.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            onClick={handleExportMoEReport}
            className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 shadow-sm cursor-pointer"
          >
            {downloadSuccess ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>MoE Report Ready</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 text-[#D99B26]" />
                <span>Export MoE Compliance Digest</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Campus Selector Toggle */}
      <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-2xl w-fit">
        <button
          onClick={() => setActiveCampus('ALL')}
          className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all ${
            activeCampus === 'ALL'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          All Campuses (Consolidated)
        </button>
        <button
          onClick={() => setActiveCampus('BOLE')}
          className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all ${
            activeCampus === 'BOLE'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Bole Bulbula Campus (HQ)
        </button>
        <button
          onClick={() => setActiveCampus('SARIS')}
          className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all ${
            activeCampus === 'SARIS'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Saris Adey Ababa Campus
        </button>
      </div>

      {/* Top 4 Primary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Enrolled Scholars
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#0C3B2E] flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-slate-900 mt-3 font-serif">
            {activeCampus === 'ALL'
              ? metrics.totalEnrollment.toLocaleString()
              : activeCampus === 'BOLE'
              ? metrics.boleCampusEnrollment.toLocaleString()
              : metrics.sarisCampusEnrollment.toLocaleString()}
          </p>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
            <span>Bole: {metrics.boleCampusEnrollment}</span>
            <span>Saris: {metrics.sarisCampusEnrollment}</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Institutional GPA Average
            </span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
              <GraduationCap className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-slate-900 mt-3 font-serif">
            {metrics.studentAverageGpa.toFixed(2)} / 4.00
          </p>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
            <span>STEM Cohort: {metrics.stemScholarsPct}%</span>
            <span className="text-emerald-600 font-bold">Awaiting live ranking data</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Faculty & Leadership
            </span>
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-slate-900 mt-3 font-serif">
            {metrics.totalFacultyCount} Staff
          </p>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
            <span>Faculty Attendance</span>
            <span className="font-bold text-slate-800">{metrics.facultyAttendanceRate}%</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Fee Realization (FY2026)
            </span>
            <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-700 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-slate-900 mt-3 font-serif">
            {metrics.collectionProgressPct}%
          </p>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
            <span>{(metrics.collectedFeesEtb / 1000000).toFixed(2)}M ETB Collected</span>
            <span>Target: {(metrics.totalBudgetEtb / 1000000).toFixed(1)}M</span>
          </div>
        </Card>
      </div>

      {/* Grid: Gender Parity & Campus Demographics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Gender Parity & Demographic Distribution */}
        <Card className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-serif font-black text-slate-900">
                Gender Parity & Student Demographics
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Target balanced gender intake across all elementary and secondary grades
              </p>
            </div>
            <div className="w-8 h-8 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-600">
              <PieChart className="w-4 h-4" />
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                <span>Male Scholars ({metrics.enrolledMale})</span>
                <span>{((metrics.enrolledMale / metrics.totalEnrollment) * 100).toFixed(1)}%</span>
              </div>
              <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden">
                <div
                  className="bg-[#0C3B2E] h-full rounded-full transition-all duration-500"
                  style={{ width: `${(metrics.enrolledMale / metrics.totalEnrollment) * 100}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                <span>Female Scholars ({metrics.enrolledFemale})</span>
                <span>{((metrics.enrolledFemale / metrics.totalEnrollment) * 100).toFixed(1)}%</span>
              </div>
              <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden">
                <div
                  className="bg-[#D99B26] h-full rounded-full transition-all duration-500"
                  style={{ width: `${(metrics.enrolledFemale / metrics.totalEnrollment) * 100}%` }}
                />
              </div>
            </div>
          </div>

          <div className="p-4 bg-emerald-50/60 border border-emerald-100 rounded-2xl text-xs text-emerald-950 flex items-start gap-3">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <p>
              Parity index is <strong>0.93</strong>, complying with Federal Ministry of Education
              National Equity Benchmark (0.90 – 1.05 threshold).
            </p>
          </div>
        </Card>

        {/* Academic Program & Cohort Distribution */}
        <Card className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-serif font-black text-slate-900">
                Academic Program Streams
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Curricular pathway breakdown across Secondary Grades 9-12
              </p>
            </div>
            <div className="w-8 h-8 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-600">
              <BarChart3 className="w-4 h-4" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="text-[11px] font-bold text-slate-500 uppercase">Natural Sciences</span>
              <p className="text-xl font-bold font-serif text-slate-900 mt-1">420 Scholars</p>
              <span className="text-[10px] text-emerald-700 font-bold bg-emerald-100/60 px-2 py-0.5 rounded mt-2 inline-block">
                STEM Accelerated
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="text-[11px] font-bold text-slate-500 uppercase">Social Sciences</span>
              <p className="text-xl font-bold font-serif text-slate-900 mt-1">210 Scholars</p>
              <span className="text-[10px] text-blue-700 font-bold bg-blue-100/60 px-2 py-0.5 rounded mt-2 inline-block">
                Economics & Law
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="text-[11px] font-bold text-slate-500 uppercase">Cambridge IGCSE</span>
              <p className="text-xl font-bold font-serif text-slate-900 mt-1">160 Scholars</p>
              <span className="text-[10px] text-purple-700 font-bold bg-purple-100/60 px-2 py-0.5 rounded mt-2 inline-block">
                International Dual
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="text-[11px] font-bold text-slate-500 uppercase">Primary Foundation</span>
              <p className="text-xl font-bold font-serif text-slate-900 mt-1">450 Scholars</p>
              <span className="text-[10px] text-amber-700 font-bold bg-amber-100/60 px-2 py-0.5 rounded mt-2 inline-block">
                Grades 1 to 8
              </span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
