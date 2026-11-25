'use client';

import React from 'react';
import Link from 'next/link';
import {
  BarChart3,
  TrendingUp,
  Award,
  ArrowLeft,
  CheckCircle,
  FileSpreadsheet,
  PieChart,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useDeptHeadStore } from '@/lib/use-depthead-store';

export default function AssessmentAnalyticsPage() {
  const { metrics } = useDeptHeadStore();

  interface SubjectStat {
    name: string;
    avgScore: number;
    passRate: number;
    count: number;
  }

  const SUBJECT_STATS: SubjectStat[] = []; // ZERO-MOCK: fabricated records removed; live data hydration pending.

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/department-head" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Department Assessment Analytics
            </h1>
            <Badge variant="neutral" className="bg-purple-50 text-purple-900 border-purple-200 text-xs">
              MOD-08 Statistical Telemetry
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Continuous assessment grade distribution, subject averages, and STEM cohort pass rate analytics
          </p>
        </div>
      </div>

      {/* Analytics KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5 border-slate-200 bg-white space-y-1">
          <div className="text-xs font-semibold text-slate-500">Department STEM Average GPA</div>
          <div className="text-2xl font-bold font-mono text-slate-900">
            {metrics.departmentGpa} / 4.00
          </div>
          <div className="flex items-center gap-1 text-[11px] text-slate-500 font-semibold pt-1">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Awaiting live comparison data</span>
          </div>
        </Card>

        <Card className="p-5 border-slate-200 bg-white space-y-1">
          <div className="text-xs font-semibold text-slate-500">Continuous Assessment Compliance</div>
          <div className="text-2xl font-bold font-mono text-slate-700">—</div>
          <p className="text-[11px] text-slate-500 pt-1">
            Awaiting live validation data
          </p>
        </Card>

        <Card className="p-5 border-slate-200 bg-white space-y-1">
          <div className="text-xs font-semibold text-slate-500">Total Enrolled Department Cohort</div>
          <div className="text-2xl font-bold font-mono text-slate-900">
            {metrics.totalDepartmentStudents} Students
          </div>
          <p className="text-[11px] text-slate-500 pt-1">
            Across Grades 9, 10, 11-STEM, and 12-STEM
          </p>
        </Card>
      </div>

      {/* Subject Breakdown Card */}
      <Card className="p-5 border-slate-200 bg-white space-y-4">
        <h3 className="font-serif font-bold text-slate-900 text-sm">
          Subject Pass Rates & Score Distributions
        </h3>

        <div className="space-y-4">
          {SUBJECT_STATS.map((s, idx) => (
            <div key={idx} className="space-y-1 text-xs">
              <div className="flex items-center justify-between font-semibold text-slate-800">
                <span>{s.name} ({s.count} Students)</span>
                <span className="font-mono">Avg: {s.avgScore}% · Pass Rate: {s.passRate}%</span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                <div
                  className="bg-stitch-primary h-full rounded-full"
                  style={{ width: `${s.passRate}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
