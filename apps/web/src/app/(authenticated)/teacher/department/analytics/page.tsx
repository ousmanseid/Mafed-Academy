'use client';

import React from 'react';
import Link from 'next/link';
import { useDeptHeadStore } from '@/lib/use-depthead-store';
import { Activity, ArrowLeft, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { ClassYearResults } from '@/components/academics/year-results-table';

export default function TeacherDepartmentAnalyticsPage() {
  const { analytics, loading, error } = useDeptHeadStore();

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <Link href="/teacher/department" className="text-xs font-bold text-[#0B1843] hover:underline inline-flex items-center gap-1 mb-2">
          <ArrowLeft className="w-3.5 h-3.5" /> Department Head Overview
        </Link>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
          Department Assessment Analytics
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Real pass rates and mean percentage scores aggregated from live examination marks.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && analytics.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Calculating subject assessment metrics...</span>
        </Card>
      ) : analytics.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No department subjects configured yet.
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {analytics.map((item) => (
            <Card key={item.subjectId} className="p-5 bg-white border-slate-200 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-[#0B1843]">{item.subjectCode}</span>
                <Activity className="w-4 h-4 text-[#B07D4F]" />
              </div>
              <h3 className="text-base font-bold text-slate-900">{item.subjectName}</h3>
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-500">Mean Score</p>
                  <p className="text-xl font-serif font-black text-slate-900">{item.averagePercent}%</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-500">Pass Rate (≥50%)</p>
                  <p className="text-xl font-serif font-black text-[#0B1843]">{item.passRatePercent}%</p>
                </div>
              </div>
              <p className="text-[11px] text-slate-500">{item.assessedCount} scored entries</p>
            </Card>
          ))}
        </div>
      )}

      {/* Year results of the sections where the department's subjects are taught. */}
      <ClassYearResults mode="teacher" />
    </div>
  );
}
