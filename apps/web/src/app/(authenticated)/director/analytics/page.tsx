'use client';

import React from 'react';
import { useDirectorStore } from '@/lib/use-director-store';
import { Activity, Download, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { downloadCsv } from '@/lib/export-csv';

export default function DirectorAnalyticsPage() {
  const { analytics, loading, error } = useDirectorStore();

  const handleExportCsv = () => {
    if (!analytics) return;
    const rows = [
      ...analytics.gradeDistribution.map((g) => ['GradeEnrollment', g.gradeName, String(g.enrolledCount)]),
      ...analytics.gradeDistribution.flatMap((g) => [
        ['Promoted', g.gradeName, String(g.promotedCount ?? 0)],
        ['NotPromoted', g.gradeName, String(g.notPromotedCount ?? 0)],
        ['NotDecided', g.gradeName, String(g.undecidedCount ?? 0)],
      ]),
      ...analytics.departmentMetrics.map((d) => [
        'DepartmentFaculty',
        d.name,
        `${d.assignedFacultyCount} faculty / ${d.subjectsCount} subjects`,
      ]),
    ];
    // Shared helper: BOM for Excel and a guard against cells being read as formulas.
    downloadCsv(`mafed-executive-analytics-${new Date().toISOString().split('T')[0]}.csv`, ['MetricCategory', 'Name', 'Value'], rows);
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            School Statistics
          </h1>
        </div>

        <Button
          onClick={handleExportCsv}
          disabled={!analytics}
          className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Download className="w-4 h-4 mr-1.5 text-[#8A5F38]" />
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
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Preparing the reports...</span>
        </Card>
      ) : (
        <div className="space-y-6">
          {analytics?.overview && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card className="p-5 bg-white border-slate-200 shadow-sm">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Active Students</p>
                <p className="text-2xl font-serif font-black text-[#0B1843] mt-1">
                  {analytics.overview.students?.activeCount ?? 0}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {analytics.overview.academicYear?.name || 'Current Academic Year'}
                </p>
              </Card>
              <Card className="p-5 bg-white border-slate-200 shadow-sm">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Active Faculty</p>
                <p className="text-2xl font-serif font-black text-[#0B1843] mt-1">
                  {analytics.overview.staffing?.teachersCount ?? 0}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {analytics.overview.staffing?.totalEmployees ?? 0} total active staff
                </p>
              </Card>
              <Card className="p-5 bg-white border-slate-200 shadow-sm">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">30-Day Attendance</p>
                <p className="text-2xl font-serif font-black text-emerald-700 mt-1">
                  {analytics.overview.attendance?.averageAttendanceRatePercent ?? 0}%
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {analytics.overview.attendance?.totalRecordsEvaluated ?? 0} attendance records
                </p>
              </Card>
              <Card className="p-5 bg-white border-slate-200 shadow-sm">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Year Collection Rate</p>
                <p className="text-2xl font-serif font-black text-[#8A5F38] mt-1">
                  {analytics.overview.finance?.collectionRatePercent ?? 0}%
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {(analytics.overview.finance?.totalCollectedEtb ?? 0).toLocaleString()} / {(analytics.overview.finance?.totalInvoicedEtb ?? 0).toLocaleString()} ETB
                </p>
              </Card>
            </div>
          )}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-4">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#0B1843]" />
                <span>Active Enrollment and Promotion Decisions by Grade</span>
              </h2>
              <div className="space-y-2.5">
                {(analytics?.gradeDistribution || []).map((g) => (
                  <div key={g.gradeId} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-900">{g.gradeName}</span>
                    <span className="text-right">
                      <span className="block font-mono font-bold text-[#0B1843]">{g.enrolledCount} Students</span>
                      <span className="block text-[11px] text-slate-600">
                        {g.promotedCount ?? 0} {g.gradeNumber >= 12 ? 'passed' : 'promoted'} · {g.notPromotedCount ?? 0} not promoted · {g.undecidedCount ?? 0} not decided
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-4">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#8A5F38]" />
                <span>Department Subjects &amp; Faculty Coverage</span>
              </h2>
              <div className="space-y-2.5">
                {(analytics?.departmentMetrics || []).map((d) => (
                  <div key={d.departmentId} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-slate-900">{d.name}</p>
                    </div>
                    <span className="font-mono font-bold text-slate-700">
                      {d.assignedFacultyCount} Teacher(s) · {d.subjectsCount} Subject(s)
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
