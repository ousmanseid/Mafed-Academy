'use client';

import React from 'react';
import Link from 'next/link';
import { useDeptHeadStore } from '@/lib/use-depthead-store';
import {
  Users,
  ClipboardCheck,
  BookOpen,
  FileSearch,
  Activity,
  Shield,
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function TeacherDepartmentOverviewPage() {
  const { overview, loading, error } = useDeptHeadStore();
  const dept = overview?.appointment;
  const metrics = overview?.metrics;

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/teacher" className="text-xs font-bold text-[#0C3B2E] hover:underline flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" /> Teacher Overview
            </Link>
            <span className="text-slate-300">|</span>
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-200">
              Integrated Department Head · ACT-09 / IC-11
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            {dept?.departmentName || 'Department Head Oversight'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            {dept ? `Appointment Active: ${dept.startDate} → ${dept.endDate} · ` : ''}
            Tier 1 mark moderation, syllabus oversight, lesson plan approvals, and faculty load balancing.
          </p>
        </div>

        <Link href="/teacher/department/moderation">
          <Button className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl text-xs font-bold cursor-pointer">
            <ClipboardCheck className="w-4 h-4 mr-1.5 text-[#D99B26]" />
            Moderation Docket ({metrics?.pendingModerationCount ?? 0})
          </Button>
        </Link>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !overview ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
          <span>Loading department appointment metrics...</span>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-5 bg-white border-slate-200 shadow-sm">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Pending Marks Review</p>
              <p className="text-2xl font-serif font-black text-amber-600 mt-1">
                {metrics?.pendingModerationCount ?? 0}
              </p>
              <span className="text-[11px] text-slate-500 mt-1 inline-block">
                {metrics?.approvedModerationCount ?? 0} approved this cycle
              </span>
            </Card>
            <Card className="p-5 bg-white border-slate-200 shadow-sm">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Pending Lesson Plans</p>
              <p className="text-2xl font-serif font-black text-[#0C3B2E] mt-1">
                {metrics?.pendingLessonReviewsCount ?? 0}
              </p>
              <span className="text-[11px] text-slate-500 mt-1 inline-block">
                {metrics?.totalLessonPlansCount ?? 0} total department plans
              </span>
            </Card>
            <Card className="p-5 bg-white border-slate-200 shadow-sm">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Subject Coverage &amp; Faculty</p>
              <p className="text-2xl font-serif font-black text-slate-900 mt-1">
                {metrics?.subjectCoveragePercent ?? 100}%
              </p>
              <span className="text-[11px] text-slate-500 mt-1 inline-block">
                {metrics?.facultyCount ?? 0} teachers · {metrics?.unassignedFacultyCount ?? 0} unassigned · {metrics?.uncoveredSlotsCount ?? 0} gap(s)
              </span>
            </Card>
            <Card className="p-5 bg-white border-slate-200 shadow-sm">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Department Mark Avg</p>
              <p className="text-2xl font-serif font-black text-slate-900 mt-1">
                {metrics?.averageScorePercent ?? 0}%
              </p>
              <span className="text-[11px] text-slate-500 mt-1 inline-block">From assessed marks</span>
            </Card>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              { title: 'Mark Moderation Docket', href: '/teacher/department/moderation', icon: ClipboardCheck, desc: 'Approve or return Tier 1 subject marks (IC-05).' },
              { title: 'Lesson Plan Reviews', href: '/teacher/department/lesson-reviews', icon: FileSearch, desc: 'Evaluate department lesson plans and pacing.' },
              { title: 'Curriculum & Syllabi', href: '/teacher/department/curriculum', icon: BookOpen, desc: 'Configure department subjects and weekly periods.' },
              { title: 'Department Faculty', href: '/teacher/department/faculty', icon: Users, desc: 'Active teachers and section loads in department.' },
              { title: 'Assessment Analytics', href: '/teacher/department/analytics', icon: Activity, desc: 'Subject averages and pass rates from DB.' },
              { title: 'Academic Discrepancies', href: '/teacher/department/discrepancies', icon: Shield, desc: 'Track returned batches and score corrections.' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.href} href={item.href}>
                  <Card className="p-5 bg-white border-slate-200 hover:border-[#0C3B2E] transition-colors h-full flex flex-col justify-between cursor-pointer">
                    <div>
                      <Icon className="w-5 h-5 text-[#0C3B2E]" />
                      <h3 className="text-sm font-bold text-slate-900 mt-3">{item.title}</h3>
                      <p className="text-xs text-slate-500 mt-1">{item.desc}</p>
                    </div>
                    <span className="text-xs font-bold text-[#0C3B2E] mt-4 inline-flex items-center gap-1">
                      Open <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </Card>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
