'use client';

import React from 'react';
import Link from '@/components/ui/link';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';
import {
  ShieldCheck,
  GraduationCap,
  Activity,
  ClipboardCheck,
  Users,
  Award,
  HeartHandshake,
  AlertTriangle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GradeCare, GradeSections, gradeSectionRows } from '@/components/dashboards/leadership-desks';
import { Panel, QuickLinks } from '@/components/dashboards/parts';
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
        actions={
          <Link href="/teacher/grade/academics">
            <Button className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer">
              <GraduationCap className="w-4 h-4 mr-1.5 text-[#D9A574]" />
              Mark approvals ({metrics?.pendingGradeMarkApprovals ?? '…'})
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

      <GradeSections rows={gradeSectionRows(academics.sectionSummaries, attendance.sections, sectionsState.sections)} loading={loading} />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <GradeCare metrics={metrics ?? null} />
        <Panel title="Work areas">
          <QuickLinks
            links={[
              { label: 'Student Cases', href: '/teacher/grade/cases', icon: ShieldCheck },
              { label: 'Grade Results', href: '/teacher/grade/academics', icon: GraduationCap },
              { label: 'Grade Timetable Builder', href: '/teacher/grade/timetable', icon: ClipboardCheck },
              { label: 'Academic Probation & At-Risk', href: '/teacher/grade/probation', icon: Activity },
              { label: 'Cross-Section Attendance', href: '/teacher/grade/attendance', icon: ClipboardCheck },
              { label: 'Section Balancing Roster', href: '/teacher/grade/sections', icon: Users },
              { label: 'House Points & Prefects', href: '/teacher/grade/houses', icon: Award },
              { label: 'Parent Conferences', href: '/teacher/grade/conferences', icon: HeartHandshake },
            ]}
          />
        </Panel>
      </div>
    </div>
  );
}
