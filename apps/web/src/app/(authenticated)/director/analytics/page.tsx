'use client';

import React from 'react';
import { useDirectorStore } from '@/lib/use-director-store';
import { Activity, Download, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function DirectorAnalyticsPage() {
  const { analytics, loading, error } = useDirectorStore();

  const handleExportCsv = () => {
    if (!analytics) return;
    const rows = [
      ['MetricCategory', 'Name', 'Value'],
      ...analytics.gradeDistribution.map((g) => ['GradeEnrollment', g.gradeName, String(g.enrolledCount)]),
      ...analytics.departmentMetrics.map((d) => [
        'DepartmentFaculty',
        d.name,
        `${d.assignedFacultyCount} faculty / ${d.subjectsCount} subjects`,
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mafed-executive-analytics-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Institutional Reporting · MOD-12 / UC-44
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Institutional Analytics &amp; MoE Telemetry
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Live grade distribution, departmental staffing ratios, finance collections, and exportable compliance reports.
          </p>
        </div>

        <Button
          onClick={handleExportCsv}
          disabled={!analytics}
          className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Download className="w-4 h-4 mr-1.5 text-[#D99B26]" />
          Export Summary CSV
        </Button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !analytics ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
          <span>Computing institutional telemetry from PostgreSQL...</span>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#0C3B2E]" />
              <span>Active Enrollment by Grade</span>
            </h2>
            <div className="space-y-2.5">
              {(analytics?.gradeDistribution || []).map((g) => (
                <div key={g.gradeId} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-900">{g.gradeName}</span>
                  <span className="font-mono font-bold text-[#0C3B2E]">{g.enrolledCount} Students</span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#D99B26]" />
              <span>Department Subjects &amp; Faculty Coverage</span>
            </h2>
            <div className="space-y-2.5">
              {(analytics?.departmentMetrics || []).map((d) => (
                <div key={d.departmentId} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-bold text-slate-900">{d.name}</p>
                    <p className="text-slate-500">{d.code}</p>
                  </div>
                  <span className="font-mono font-bold text-slate-700">
                    {d.assignedFacultyCount} Teacher(s) · {d.subjectsCount} Subject(s)
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
