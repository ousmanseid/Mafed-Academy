'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  CheckCircle,
  XCircle,
  FileCheck,
  Users,
  Award,
  AlertTriangle,
  ChevronRight,
  TrendingUp,
  ArrowUpRight,
  FileSpreadsheet,
  Clock,
  Layers,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useDeptHeadStore } from '@/lib/use-depthead-store';

export default function DepartmentHeadConsolePage() {
  const {
    profile,
    metrics,
    moderationBatches,
    moderateBatch,
  } = useDeptHeadStore();

  const [notice, setNotice] = useState<string | null>(null);

  const handleModeration = (id: string, decision: 'VERIFIED' | 'RETURNED_FOR_REVISION') => {
    moderateBatch(id, decision);
    setNotice(
      `Assessment batch ${id} marked as ${decision}. Moderation status recorded in academic audit log under BR-005.`
    );
    setTimeout(() => setNotice(null), 5000);
  };

  const pendingCount = moderationBatches.filter((b) => b.status === 'PENDING_MODERATION').length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Department Head Moderation Console
            </h1>
            <Badge variant="neutral" className="bg-purple-50 text-purple-900 border-purple-200 text-xs">
              Natural Sciences Directorate
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Appointed Academic Leadership · ACT-09 · Department Head: {profile.fullName}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/department-head/moderation"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-stitch-gold text-slate-950 hover:bg-[#c98d20] shadow-sm transition-colors"
          >
            <CheckCircle className="w-4 h-4" />
            Moderation Docket ({pendingCount})
          </Link>
          <Link
            href="/department-head/curriculum"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 shadow-sm transition-colors"
          >
            <BookOpen className="w-4 h-4" />
            Curriculum Pacing
          </Link>
        </div>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_09}
        customNotice="Department Head Authority: Curriculum review, continuous assessment moderation, and departmental faculty mentorship. Grade modifications outside Natural Sciences or after final publication are restricted."
      />

      {/* Toast Notice */}
      {notice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            <span>{notice}</span>
          </div>
          <button onClick={() => setNotice(null)} className="text-slate-400 hover:text-slate-600 font-bold">
            ×
          </button>
        </div>
      )}

      {/* Key Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Pending Mark Batches</span>
            <CheckCircle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            {pendingCount} Batches
          </div>
          <p className="text-xs text-amber-700 mt-2 font-medium">
            Requires statistical moderation (BR-005)
          </p>
        </Card>

        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Curriculum Coverage</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            {metrics.curriculumCoverageAvgPct}%
          </div>
          <p className="text-xs text-slate-400 mt-2">
            Aligned with MOE Pacing Guide
          </p>
        </Card>

        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Supervised Faculty</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            {metrics.activeFacultyMembers} Instructors
          </div>
          <p className="text-xs text-slate-400 mt-2">
            Mathematics, Physics, Chemistry, Biology
          </p>
        </Card>

        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Department GPA Average</span>
            <Award className="w-4 h-4 text-stitch-gold" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            {metrics.departmentGpa} / 4.00
          </div>
          <p className="text-xs text-slate-400 mt-2">
            Across {metrics.totalDepartmentStudents} STEM Students
          </p>
        </Card>
      </div>

      {/* Department Assessment Moderation Docket Table */}
      <Card className="p-5 border-slate-200 bg-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-serif">
              Department Assessment Moderation Docket
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Continuous assessment grade submission verification and statistical outlier checks (WF-06, BR-005)
            </p>
          </div>

          <Link
            href="/department-head/moderation"
            className="inline-flex items-center gap-1 text-xs font-semibold text-stitch-primary hover:underline"
          >
            <span>View Full Docket</span>
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Batch Code</th>
                <th className="py-2.5 px-3">Subject / Course</th>
                <th className="py-2.5 px-3">Section</th>
                <th className="py-2.5 px-3">Instructor</th>
                <th className="py-2.5 px-3 text-center">Roster Size</th>
                <th className="py-2.5 px-3 text-center">Class Avg</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Moderation Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {moderationBatches.map((batch) => (
                <tr key={batch.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-slate-900">
                    {batch.batchCode}
                  </td>
                  <td className="py-3 px-3 font-semibold text-slate-800">
                    {batch.courseTitle}
                  </td>
                  <td className="py-3 px-3">{batch.gradeSection}</td>
                  <td className="py-3 px-3 text-slate-700">{batch.instructorName}</td>
                  <td className="py-3 px-3 text-center font-mono">{batch.studentCount}</td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-slate-900">
                    {batch.averageScore}%
                  </td>
                  <td className="py-3 px-3">
                    {batch.status === 'PENDING_MODERATION' && (
                      <Badge variant="neutral" className="bg-amber-50 text-amber-800 border-amber-200 text-[10px]">
                        Pending Moderation
                      </Badge>
                    )}
                    {batch.status === 'VERIFIED' && (
                      <Badge variant="neutral" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]">
                        Verified & Passed
                      </Badge>
                    )}
                    {batch.status === 'RETURNED_FOR_REVISION' && (
                      <Badge variant="neutral" className="bg-red-50 text-red-800 border-red-200 text-[10px]">
                        Returned to Teacher
                      </Badge>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right">
                    {batch.status === 'PENDING_MODERATION' ? (
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleModeration(batch.id, 'VERIFIED')}
                          className="px-2.5 py-1 bg-emerald-600 text-white rounded font-medium text-[10px] hover:bg-emerald-700 transition-colors"
                        >
                          Verify Mark
                        </button>
                        <button
                          onClick={() => handleModeration(batch.id, 'RETURNED_FOR_REVISION')}
                          className="px-2 py-1 bg-red-100 text-red-700 rounded font-medium text-[10px] hover:bg-red-200 transition-colors"
                        >
                          Return
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-400 font-mono">Sealed (IC-05)</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Navigation Quick Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          href="/department-head/lesson-reviews"
          className="p-4 rounded-xl border border-slate-200 bg-white hover:border-stitch-gold/60 hover:shadow-sm transition-all group"
        >
          <div className="flex items-center justify-between text-slate-800 font-bold text-sm mb-1">
            <span className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-stitch-gold" />
              Lesson Plan Quality Reviews
            </span>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-stitch-gold transition-colors" />
          </div>
          <p className="text-xs text-slate-500">
            Inspect weekly curriculum lesson plans across Mathematics, Physics, Chemistry and Biology (MOD-06).
          </p>
        </Link>

        <Link
          href="/department-head/faculty"
          className="p-4 rounded-xl border border-slate-200 bg-white hover:border-stitch-gold/60 hover:shadow-sm transition-all group"
        >
          <div className="flex items-center justify-between text-slate-800 font-bold text-sm mb-1">
            <span className="flex items-center gap-2">
              <Users className="w-4 h-4 text-stitch-gold" />
              Faculty Peer Observations
            </span>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-stitch-gold transition-colors" />
          </div>
          <p className="text-xs text-slate-500">
            Record classroom observation rubrics and monitor instructional workload allocations (MOD-12).
          </p>
        </Link>

        <Link
          href="/department-head/keleme"
          className="p-4 rounded-xl border border-slate-200 bg-white hover:border-stitch-gold/60 hover:shadow-sm transition-all group"
        >
          <div className="flex items-center justify-between text-slate-800 font-bold text-sm mb-1">
            <span className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-stitch-gold" />
              Keleme Curriculum Copilot
            </span>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-stitch-gold transition-colors" />
          </div>
          <p className="text-xs text-slate-500">
            AI curricular advisor for pacing discrepancy resolution, standard cross-referencing, and STEM syllabi.
          </p>
        </Link>
      </div>
    </div>
  );
}
