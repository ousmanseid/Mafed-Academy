'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  GraduationCap,
  Building2,
  DollarSign,
  PieChart,
  RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';

export default function DirectorAnalyticsPage() {
  const [overview, setOverview] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadAnalytics = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const res = await fetch('/api/v1/director/overview', { credentials: 'include' });
      const data = await res.json().catch(() => null);
      if (res.ok && data) setOverview(data);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  useRealtimeSync(['registrar', 'academics', 'results', 'finance', 'students'], () => {
    void loadAnalytics(true);
  });

  const male = overview?.students?.genderDistribution?.male ?? 0;
  const female = overview?.students?.genderDistribution?.female ?? 0;

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Institutional Telemetry · Live PostgreSQL Analytics
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Institutional Analytics &amp; Key Metrics
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Read-only executive metrics aggregated live across enrollments, numerical assessments, attendance, and finance.
          </p>
        </div>

        <Button variant="outline" size="sm" onClick={() => void loadAnalytics(false)} className="text-xs self-start">
          <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {/* Top 4 Primary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Enrolled Scholars</span>
            <Users className="w-4 h-4 text-[#0C3B2E]" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-3 font-serif">
            {(overview?.students?.totalEnrolled ?? 0).toLocaleString()}
          </p>
          <span className="text-[11px] text-slate-500 block mt-2">
            Active: {overview?.students?.activeCount ?? 0}
          </span>
        </Card>

        <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Institutional Numerical Average
            </span>
            <GraduationCap className="w-4 h-4 text-amber-700" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-3 font-serif">
            {overview?.resultsSummary?.averageNumericalPercentage ?? 0}%
          </p>
          <span className="text-[11px] text-emerald-700 font-bold block mt-2">
            Pass Rate: {overview?.resultsSummary?.passRatePercent ?? 0}%
          </span>
        </Card>

        <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Faculty &amp; Staffing</span>
            <Building2 className="w-4 h-4 text-blue-700" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-3 font-serif">
            {overview?.staffing?.totalEmployees ?? 0} Staff
          </p>
          <span className="text-[11px] text-slate-500 block mt-2">
            Teachers: {overview?.staffing?.teachersCount ?? 0} · Attendance: {overview?.attendance?.averageAttendanceRatePercent ?? 0}%
          </span>
        </Card>

        <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Fee Realization (ETB)</span>
            <DollarSign className="w-4 h-4 text-purple-700" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-3 font-serif">
            {overview?.finance?.collectionRatePercent ?? 0}%
          </p>
          <span className="text-[11px] text-slate-500 block mt-2">
            {(overview?.finance?.totalCollectedEtb ?? 0).toLocaleString()} ETB Collected
          </span>
        </Card>
      </div>

      {/* Demographics & Section Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-serif font-black text-slate-900">Gender &amp; Grade Distribution</h2>
            <PieChart className="w-4 h-4 text-slate-600" />
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border">
              <span className="text-slate-500 block">Male Students</span>
              <strong className="text-lg font-mono">{male}</strong>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border">
              <span className="text-slate-500 block">Female Students</span>
              <strong className="text-lg font-mono">{female}</strong>
            </div>
          </div>
          <div className="space-y-1.5 text-xs">
            {(overview?.students?.gradeDistribution || []).map((g: any) => (
              <div key={g.gradeName} className="flex justify-between p-2 rounded bg-slate-50 border">
                <span className="font-semibold">{g.gradeName}</span>
                <span className="font-mono font-bold">{g.count} students</span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-4">
          <h2 className="text-base font-serif font-black text-slate-900">Section Capacity Distribution (Read-Only)</h2>
          <div className="space-y-2 text-xs">
            {(overview?.sectionDistribution || []).map((s: any, idx: number) => (
              <div key={idx} className="flex justify-between p-2.5 rounded-xl bg-slate-50 border">
                <span className="font-semibold text-slate-800">
                  {s.gradeName} — {s.sectionName}
                </span>
                <span className="font-mono font-bold text-[#0C3B2E]">
                  {s.occupied} / {s.capacity}
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
