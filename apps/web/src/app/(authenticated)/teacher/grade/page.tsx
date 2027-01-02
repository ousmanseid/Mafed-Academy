'use client';

import React from 'react';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';
import {
  Users,
  AlertTriangle,
} from 'lucide-react';
import { GradeCare, GradeSections, gradeSectionRows } from '@/components/dashboards/leadership-desks';
import { DashboardWelcome } from '@/components/layout/dashboard-welcome';

export default function TeacherGradeOverviewPage() {
  const { overview, academics, attendance, sectionsState, loading, error } = useGradeHeadStore();
  const apt = overview?.appointment;
  const metrics = overview?.metrics;

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <DashboardWelcome
        icon={Users}
        accent="amber"
        meta={<>
          <span className="font-semibold text-slate-700" title={apt ? `Appointed ${apt.startDate} to ${apt.endDate}` : undefined}>{apt?.gradeName || 'Grade'}</span>
          {metrics && <span>{metrics.enrolledStudentsCount} students in {metrics.sectionsCount} section{metrics.sectionsCount === 1 ? '' : 's'}</span>}
        </>}
      />

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <GradeSections rows={gradeSectionRows(academics.sectionSummaries, attendance.sections, sectionsState.sections)} loading={loading} />

      <GradeCare metrics={metrics ?? null} />
    </div>
  );
}
