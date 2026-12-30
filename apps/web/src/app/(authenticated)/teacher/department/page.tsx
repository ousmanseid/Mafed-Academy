'use client';

import React from 'react';
import Link from '@/components/ui/link';
import { useDeptHeadStore } from '@/lib/use-depthead-store';
import {
  Users,
  ClipboardCheck,
  BookOpen,
  FileSearch,
  Activity,
  Shield,
  AlertTriangle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DepartmentSheets, DepartmentTeaching } from '@/components/dashboards/leadership-desks';
import { QuickLinks } from '@/components/dashboards/parts';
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
        actions={
          <Link href="/teacher/department/moderation">
            <Button className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer">
              <ClipboardCheck className="w-4 h-4 mr-1.5 text-[#D9A574]" />
              Mark moderation ({metrics?.pendingModerationCount ?? '…'})
            </Button>
          </Link>
        }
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

      <QuickLinks
        links={[
          { label: 'Mark Moderation', href: '/teacher/department/moderation', icon: ClipboardCheck },
          { label: 'Lesson Plan Reviews', href: '/teacher/department/lesson-reviews', icon: FileSearch },
          { label: 'Curriculum & Syllabi', href: '/teacher/department/curriculum', icon: BookOpen },
          { label: 'Department Faculty', href: '/teacher/department/faculty', icon: Users },
          { label: 'Assessment Analytics', href: '/teacher/department/analytics', icon: Activity },
          { label: 'Academic Discrepancies', href: '/teacher/department/discrepancies', icon: Shield },
        ]}
      />
    </div>
  );
}
