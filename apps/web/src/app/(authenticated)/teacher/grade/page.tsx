'use client';

import React from 'react';
import Link from 'next/link';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';
import {
  Shield,
  ShieldCheck,
  GraduationCap,
  Activity,
  ClipboardCheck,
  Users,
  Award,
  HeartHandshake,
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function TeacherGradeOverviewPage() {
  const { overview, loading, error } = useGradeHeadStore();
  const apt = overview?.appointment;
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
              Integrated Head of Grade · ACT-10 / IC-11
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            {apt?.gradeName ? `${apt.gradeName} Cohort Governance` : 'Head of Grade Cohort Desk'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            {apt ? `Appointment Active: ${apt.startDate} → ${apt.endDate} · ` : ''}
            Tier 2 mark verification, pastoral discipline, academic probation, section balancing, and parent conferences.
          </p>
        </div>

        <Link href="/teacher/grade/academics">
          <Button className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl text-xs font-bold cursor-pointer">
            <GraduationCap className="w-4 h-4 mr-1.5 text-[#D99B26]" />
            Tier 2 Mark Approvals ({metrics?.pendingGradeMarkApprovals ?? 0})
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
          <span>Loading grade cohort metrics...</span>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-5 bg-white border-slate-200 shadow-sm">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Cohort Enrollment</p>
              <p className="text-2xl font-serif font-black text-slate-900 mt-1">
                {metrics?.enrolledStudentsCount ?? 0}
              </p>
              <span className="text-[11px] text-slate-500 mt-1 inline-block">
                Across {metrics?.sectionsCount ?? 0} section(s)
              </span>
            </Card>
            <Card className="p-5 bg-white border-slate-200 shadow-sm">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Open Conduct Cases</p>
              <p className="text-2xl font-serif font-black text-amber-600 mt-1">
                {metrics?.openDisciplinaryCasesCount ?? 0}
              </p>
              <span className="text-[11px] text-slate-500 mt-1 inline-block">
                {metrics?.activeProbationCount ?? 0} on academic probation
              </span>
            </Card>
            <Card className="p-5 bg-white border-slate-200 shadow-sm">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Cohort Attendance</p>
              <p className="text-2xl font-serif font-black text-[#0C3B2E] mt-1">
                {metrics?.cohortAttendanceRate ?? 100}%
              </p>
              <span className="text-[11px] text-slate-500 mt-1 inline-block">Measured across grade</span>
            </Card>
            <Card className="p-5 bg-white border-slate-200 shadow-sm">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Pending Grade Reviews</p>
              <p className="text-2xl font-serif font-black text-slate-900 mt-1">
                {metrics?.pendingGradeMarkApprovals ?? 0}
              </p>
              <span className="text-[11px] text-slate-500 mt-1 inline-block">
                {metrics?.pendingDeptHeadStageCount ?? 0} in Dept Stage · {metrics?.assignmentCoveragePercent ?? 100}% teaching coverage
              </span>
            </Card>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              { title: 'Disciplinary & Pastoral Cases', href: '/teacher/grade/cases', icon: ShieldCheck, desc: 'Log and transition student conduct cases in grade.' },
              { title: 'Cohort Academic Consensus', href: '/teacher/grade/academics', icon: GraduationCap, desc: 'Approve or return Tier 2 subject mark batches.' },
              { title: 'Academic Probation & At-Risk', href: '/teacher/grade/probation', icon: Activity, desc: 'Track intervention plans for at-risk learners.' },
              { title: 'Cross-Section Attendance', href: '/teacher/grade/attendance', icon: ClipboardCheck, desc: 'Audit absence threshold warnings across sections.' },
              { title: 'Section Balancing Roster', href: '/teacher/grade/sections', icon: Users, desc: 'Monitor section capacity and gender balance.' },
              { title: 'House Points & Prefects', href: '/teacher/grade/houses', icon: Award, desc: 'Award conduct/house points and student prefect roles.' },
              { title: 'Parent Conferences Docket', href: '/teacher/grade/conferences', icon: HeartHandshake, desc: 'Schedule and track guardian conference meetings.' },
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
