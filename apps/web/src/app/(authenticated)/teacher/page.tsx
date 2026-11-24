'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Calendar,
  Users,
  CheckCircle,
  Save,
  Lock,
  Clock,
  Award,
  AlertCircle,
  Plus,
  ArrowUpRight,
  TrendingUp,
  FileSpreadsheet,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useTeacherStore } from '@/lib/use-teacher-store';

export default function TeacherPortalPage() {
  const {
    profile,
    metrics,
    gradebook,
    timetable,
    attendance,
    updateScore,
    submitGradebookBatch,
  } = useTeacherStore();

  const [selectedClass, setSelectedClass] = useState('Grade 10-A');
  const [notification, setNotification] = useState<string | null>(null);

  const filteredGradebook = gradebook.filter(
    (entry) => entry.gradeSection === selectedClass
  );

  const isLocked = filteredGradebook.some(
    (e) => e.moderationStatus !== 'DRAFT'
  );

  const handleScoreChange = (
    entryId: string,
    field: 'assignmentScore' | 'midtermScore' | 'finalExamScore',
    value: number
  ) => {
    if (isLocked) return;
    updateScore(entryId, field, value);
  };

  const handleSaveDraft = () => {
    setNotification('Assessment scores draft recorded locally (not connected to a live service).');
    setTimeout(() => setNotification(null), 4000);
  };

  const handleLockSubmission = () => {
    submitGradebookBatch(selectedClass);
    setNotification(
      'Marks batch recorded locally as submitted to the Department Head for moderation (not connected to a live service). Editing is locked.'
    );
    setTimeout(() => setNotification(null), 5000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Teacher Classroom Workspace
            </h1>
            <Badge variant="neutral" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-xs">
              Academic Year 2026–2027
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Faculty Classroom & Marks Entry · ACT-08 · Senior Instructor: {profile.fullName}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/teacher/attendance"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-stitch-gold text-slate-950 hover:bg-[#c98d20] shadow-sm transition-colors"
          >
            <Clock className="w-4 h-4" />
            Period Attendance (BR-010)
          </Link>
          <Link
            href="/teacher/timetable"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 shadow-sm transition-colors"
          >
            <Calendar className="w-4 h-4" />
            Weekly Timetable
          </Link>
        </div>
      </div>

      {/* Privilege & Boundary of Authority Banner */}
      <PrivilegeBanner actorCode={ActorCode.ACT_08} />

      {/* Toast Feedback */}
      {notification && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            <span>{notification}</span>
          </div>
          <button onClick={() => setNotification(null)} className="text-slate-400 hover:text-slate-600 font-bold">
            ×
          </button>
        </div>
      )}

      {/* Quick Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Assigned Students</span>
            <Users className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            {metrics.totalAssignedStudents} Students
          </div>
          <p className="text-xs text-slate-400 mt-2">
            Across {metrics.activeSectionsCount} Secondary Sections
          </p>
        </Card>

        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Weekly Workload</span>
            <Calendar className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            {metrics.weeklyTeachingHours} Hours / Wk
          </div>
          <p className="text-xs text-blue-700 mt-2 font-medium">
            Standard MOE Secondary Full-Time Load
          </p>
        </Card>

        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Attendance Rate</span>
            <TrendingUp className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            {metrics.attendanceRatePct}%
          </div>
          <p className="text-xs text-purple-700 mt-2 font-medium">
            Roll-call compliant under BR-010
          </p>
        </Card>

        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Gradebook Completion</span>
            <Award className="w-4 h-4 text-stitch-gold" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            {metrics.gradebookCompletionPct}%
          </div>
          <p className="text-xs text-slate-400 mt-2">
            Continuous Assessment (CA) Quarter 1
          </p>
        </Card>
      </div>

      {/* Main Gradebook Assessment Table */}
      <Card className="p-5 border-slate-200 bg-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-serif">
              Continuous Assessment & Marks Gradebook
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Subject raw mark recording, weighting breakdown, and moderation workflow (MOD-08, BR-004)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none font-semibold"
            >
              <option value="Grade 10-A">Grade 10-A (Mathematics)</option>
              <option value="Grade 10-B">Grade 10-B (Mathematics)</option>
              <option value="Grade 11-STEM">Grade 11-STEM (Advanced Mathematics)</option>
            </select>

            <button
              onClick={handleSaveDraft}
              disabled={isLocked}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-200 disabled:opacity-50 transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              Save Draft
            </button>

            <button
              onClick={handleLockSubmission}
              disabled={isLocked}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-stitch-primary text-white rounded-lg text-xs font-semibold hover:bg-stitch-primary-700 disabled:opacity-50 transition-colors shadow-sm"
            >
              <Lock className="w-3.5 h-3.5" />
              {isLocked ? 'Submitted to Dept Head' : 'Submit to Dept Head'}
            </button>
          </div>
        </div>

        {isLocked && (
          <div className="p-3 my-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900 flex items-center gap-2">
            <Lock className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              This marks batch has been submitted to the Department Head (the designated moderator) for review under BR-005. Editing is locked.
            </span>
          </div>
        )}

        {/* Gradebook Table */}
        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Student ID</th>
                <th className="py-2.5 px-3">Student Full Name</th>
                <th className="py-2.5 px-3 text-center">Assignment (/20)</th>
                <th className="py-2.5 px-3 text-center">Midterm Exam (/30)</th>
                <th className="py-2.5 px-3 text-center">Final Exam (/50)</th>
                <th className="py-2.5 px-3 text-center">Total (/100)</th>
                <th className="py-2.5 px-3 text-center">Letter Grade</th>
                <th className="py-2.5 px-3 text-right">Moderation Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredGradebook.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-slate-900">
                    {row.studentCode}
                  </td>
                  <td className="py-3 px-3 font-semibold text-slate-800">
                    {row.studentName}
                  </td>
                  <td className="py-3 px-3 text-center">
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={row.assignmentScore}
                      disabled={isLocked}
                      onChange={(e) =>
                        handleScoreChange(row.id, 'assignmentScore', Number(e.target.value))
                      }
                      className="w-16 p-1 text-center font-mono text-xs border border-slate-200 rounded bg-slate-50 disabled:bg-slate-100"
                    />
                  </td>
                  <td className="py-3 px-3 text-center">
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={row.midtermScore}
                      disabled={isLocked}
                      onChange={(e) =>
                        handleScoreChange(row.id, 'midtermScore', Number(e.target.value))
                      }
                      className="w-16 p-1 text-center font-mono text-xs border border-slate-200 rounded bg-slate-50 disabled:bg-slate-100"
                    />
                  </td>
                  <td className="py-3 px-3 text-center">
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={row.finalExamScore}
                      disabled={isLocked}
                      onChange={(e) =>
                        handleScoreChange(row.id, 'finalExamScore', Number(e.target.value))
                      }
                      className="w-16 p-1 text-center font-mono text-xs border border-slate-200 rounded bg-slate-50 disabled:bg-slate-100"
                    />
                  </td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-slate-900 text-sm">
                    {row.totalScore}
                  </td>
                  <td className="py-3 px-3 text-center">
                    <span
                      className={`inline-block font-mono font-bold px-2 py-0.5 rounded text-xs ${
                        row.totalScore >= 85
                          ? 'bg-emerald-100 text-emerald-800'
                          : row.totalScore >= 70
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {row.letterGrade}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    {row.moderationStatus === 'DRAFT' && (
                      <Badge variant="neutral" className="bg-amber-50 text-amber-800 border-amber-200 text-[10px]">
                        Draft
                      </Badge>
                    )}
                    {row.moderationStatus === 'SUBMITTED_TO_DEPT_HEAD' && (
                      <Badge variant="neutral" className="bg-blue-50 text-blue-800 border-blue-200 text-[10px]">
                        Submitted to Dept
                      </Badge>
                    )}
                    {row.moderationStatus === 'MODERATED' && (
                      <Badge variant="neutral" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]">
                        Moderated
                      </Badge>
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
          href="/teacher/assignments"
          className="p-4 rounded-xl border border-slate-200 bg-white hover:border-stitch-gold/60 hover:shadow-sm transition-all group"
        >
          <div className="flex items-center justify-between text-slate-800 font-bold text-sm mb-1">
            <span className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-stitch-gold" />
              Assignments & Homework
            </span>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-stitch-gold transition-colors" />
          </div>
          <p className="text-xs text-slate-500">
            Publish problem sets, set deadlines, and grade student submissions (MOD-07).
          </p>
        </Link>

        <Link
          href="/teacher/lessons"
          className="p-4 rounded-xl border border-slate-200 bg-white hover:border-stitch-gold/60 hover:shadow-sm transition-all group"
        >
          <div className="flex items-center justify-between text-slate-800 font-bold text-sm mb-1">
            <span className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-stitch-gold" />
              Lesson Plans & Syllabus
            </span>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-stitch-gold transition-colors" />
          </div>
          <p className="text-xs text-slate-500">
            Weekly curriculum pacing guides aligned with Ethiopian MOE standards (MOD-06).
          </p>
        </Link>

        <Link
          href="/teacher/keleme"
          className="p-4 rounded-xl border border-slate-200 bg-white hover:border-stitch-gold/60 hover:shadow-sm transition-all group"
        >
          <div className="flex items-center justify-between text-slate-800 font-bold text-sm mb-1">
            <span className="flex items-center gap-2">
              <Award className="w-4 h-4 text-stitch-gold" />
              Keleme Lesson Planner
            </span>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-stitch-gold transition-colors" />
          </div>
          <p className="text-xs text-slate-500">
            AI pedagogical assistant for lesson scaffolding, quiz construction, and rubric generation.
          </p>
        </Link>
      </div>
    </div>
  );
}
