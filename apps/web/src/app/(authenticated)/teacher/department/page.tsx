'use client';

import React from 'react';
import { useDeptHeadStore } from '@/lib/use-depthead-store';
import {
  ClipboardCheck,
  AlertTriangle,
} from 'lucide-react';
import { DepartmentSheets, DepartmentTeaching } from '@/components/dashboards/leadership-desks';
import { DashboardWelcome } from '@/components/layout/dashboard-welcome';

export default function TeacherDepartmentOverviewPage() {
  const { overview, moderationBatches, loading, error } = useDeptHeadStore();
  const dept = overview?.appointment;
  const metrics = overview?.metrics;

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <DashboardWelcome
        icon={ClipboardCheck}
        accent="rose"
        meta={<>
          <span className="font-semibold text-slate-700" title={dept ? `Appointed ${dept.startDate} to ${dept.endDate}` : undefined}>{dept?.departmentName || 'Department'}</span>
        </>}
      />

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <DepartmentSheets batches={moderationBatches} waiting={metrics?.pendingModerationCount ?? null} loading={loading} />
        </div>
        <div className="min-w-0 space-y-6">
          <DepartmentTeaching metrics={metrics ?? null} />
        </div>
      </div>
    </div>
  );
}
