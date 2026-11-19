'use client';

import React, { useState } from 'react';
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
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';

interface SubmittedMarkBatch {
  id: string;
  courseTitle: string;
  gradeSection: string;
  instructorName: string;
  studentCount: number;
  averageScore: number;
  submittedAt: string;
  status: 'PENDING_MODERATION' | 'VERIFIED' | 'RETURNED_FOR_REVISION';
}

const INITIAL_BATCHES: SubmittedMarkBatch[] = [
  {
    id: 'BATCH-2026-01',
    courseTitle: 'Grade 11 Chemistry',
    gradeSection: 'Section 11-A',
    instructorName: 'Kidanemariam Tesfaye (TCH-004)',
    studentCount: 38,
    averageScore: 82.4,
    submittedAt: 'Today, 10:00 AM',
    status: 'PENDING_MODERATION',
  },
  {
    id: 'BATCH-2026-02',
    courseTitle: 'Grade 11 Chemistry',
    gradeSection: 'Section 11-B',
    instructorName: 'Kidanemariam Tesfaye (TCH-004)',
    studentCount: 37,
    averageScore: 80.8,
    submittedAt: 'Today, 10:15 AM',
    status: 'PENDING_MODERATION',
  },
  {
    id: 'BATCH-2026-03',
    courseTitle: 'Grade 10 General Science',
    gradeSection: 'Section 10-A',
    instructorName: 'Rahel Desta (TCH-002)',
    studentCount: 40,
    averageScore: 78.5,
    submittedAt: 'Yesterday, 03:30 PM',
    status: 'VERIFIED',
  },
];

export default function DepartmentHeadConsolePage() {
  const [batches, setBatches] = useState<SubmittedMarkBatch[]>(INITIAL_BATCHES);
  const [notice, setNotice] = useState<string | null>(null);

  const handleModeration = (id: string, decision: 'VERIFIED' | 'RETURNED_FOR_REVISION') => {
    setBatches((prev) =>
      prev.map((b) => (b.id === id ? { ...b, status: decision } : b))
    );
    setNotice(
      `Assessment batch ${id} marked as ${decision}. Moderation status recorded in academic audit log.`
    );
  };

  const pendingCount = batches.filter((b) => b.status === 'PENDING_MODERATION').length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <BookOpen className="w-4 h-4" />
          <span>Appointed Academic Leadership · ACT-09</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Department Head Moderation Console
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Natural Sciences & STEM Department — curriculum moderation, continuous assessment review, and faculty guidance
        </p>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_09}
        customNotice="Department Head Authority: Curriculum review, continuous assessment moderation, and departmental faculty mentorship. Grade modifications outside Natural Sciences or after final publication are restricted."
      />

      {/* Department KPI Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Department Faculty</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">18 Teachers</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Active</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Chemistry, Physics, Biology & Math
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Batches Under Review</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{pendingCount}</span>
            <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded">Pending</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            WF-06 Mark Moderation Queue
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Dept Average GPA</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">3.52</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">+0.22 YoY</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Natural Sciences STEM Stream
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Syllabus Completion</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">94.0%</span>
            <span className="text-xs font-bold text-sky-600 bg-sky-50 px-2 py-0.5 rounded">On Schedule</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Week 9 Milestone Achieved
          </div>
        </Card>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Moderation Batches Table */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileCheck className="w-4 h-4 text-stitch-gold-700" />
              Department Assessment Moderation Docket (WF-06, IC-05)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Review class score distributions, verify grading fairness, and sign off for Registrar publishing
            </p>
          </div>
          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800">
            {pendingCount} Awaiting Sign-off
          </span>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {batches.map((b) => (
            <div key={b.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">{b.courseTitle}</span>
                  <span className="font-mono text-stitch-primary font-bold">{b.gradeSection}</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[10px]">
                    {b.id}
                  </span>
                </div>
                <div className="text-slate-500 text-[11px] flex items-center gap-2">
                  <span>Instructor: <strong className="text-slate-700">{b.instructorName}</strong></span>
                  <span>•</span>
                  <span>Cohort: <strong className="text-slate-700">{b.studentCount} Students</strong></span>
                  <span>•</span>
                  <span>Class Mean: <strong className="text-slate-900 font-mono">{b.averageScore}%</strong></span>
                  <span>•</span>
                  <span className="text-slate-400 font-mono">{b.submittedAt}</span>
                </div>
              </div>

              {b.status === 'PENDING_MODERATION' ? (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleModeration(b.id, 'VERIFIED')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-2xs"
                  >
                    <CheckCircle className="w-3.5 h-3.5" />
                    <span>Approve & Sign-off</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeration(b.id, 'RETURNED_FOR_REVISION')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-200 text-amber-800 bg-amber-50 text-xs font-bold hover:bg-amber-100"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Request Revision</span>
                  </button>
                </div>
              ) : (
                <span
                  className={
                    b.status === 'VERIFIED'
                      ? 'inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-bold'
                      : 'inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 font-bold'
                  }
                >
                  <CheckCircle className="w-3.5 h-3.5" />
                  {b.status}
                </span>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
