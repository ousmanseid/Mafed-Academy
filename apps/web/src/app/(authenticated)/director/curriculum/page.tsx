'use client';

import React, { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Lock,
  Layers,
  GraduationCap,
  Calendar,
  ShieldCheck,
  Award,
  AlertCircle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

interface DepartmentCurriculum {
  id: string;
  name: string;
  head: string;
  coursesCount: number;
  continuousAssessmentPct: number;
  midtermPct: number;
  finalExamPct: number;
  syllabusStatus: 'Approved' | 'Under Review' | 'Revision Required';
  standardsCompliance: 'National MoE & Cambridge' | 'National MoE Compliant';
}

const DEPARTMENTS: DepartmentCurriculum[] = [
  {
    id: 'dept-sci',
    name: 'Natural Sciences Directorate',
    head: 'Samuel Mengistu Wolde',
    coursesCount: 14,
    continuousAssessmentPct: 40,
    midtermPct: 20,
    finalExamPct: 40,
    syllabusStatus: 'Approved',
    standardsCompliance: 'National MoE & Cambridge',
  },
  {
    id: 'dept-math',
    name: 'Mathematics & Computer Studies',
    head: 'Mulugeta Bekele',
    coursesCount: 10,
    continuousAssessmentPct: 40,
    midtermPct: 20,
    finalExamPct: 40,
    syllabusStatus: 'Approved',
    standardsCompliance: 'National MoE & Cambridge',
  },
  {
    id: 'dept-lang',
    name: 'Languages & Social Humanities',
    head: 'Aster Desta',
    coursesCount: 16,
    continuousAssessmentPct: 40,
    midtermPct: 20,
    finalExamPct: 40,
    syllabusStatus: 'Approved',
    standardsCompliance: 'National MoE Compliant',
  },
  {
    id: 'dept-prim',
    name: 'Primary & Foundation Learning',
    head: 'Tigist Hailu',
    coursesCount: 12,
    continuousAssessmentPct: 50,
    midtermPct: 20,
    finalExamPct: 30,
    syllabusStatus: 'Approved',
    standardsCompliance: 'National MoE Compliant',
  },
];

export default function DirectorCurriculumPage() {
  const [departments, setDepartments] = useState<DepartmentCurriculum[]>(DEPARTMENTS);
  const [examLockdownActive, setExamLockdownActive] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const toggleLockdown = () => {
    setExamLockdownActive((prev) => !prev);
    setSaveFeedback(
      !examLockdownActive
        ? 'Midterm Examination Lockdown Enforced across all student gradebooks.'
        : 'Examination Lockdown Lifted. Normal mark updates restored.'
    );
    setTimeout(() => setSaveFeedback(null), 3500);
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Curriculum Governance · MOD-03 / MOD-09 / FR-009
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Academic & Curriculum Standards
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Institutional oversight of curriculum compliance, syllabus certifications, and grading weightings.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            onClick={toggleLockdown}
            className={`rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 shadow-sm cursor-pointer transition-colors ${
              examLockdownActive
                ? 'bg-red-700 hover:bg-red-800 text-white'
                : 'bg-[#0C3B2E] hover:bg-[#0C3B2E]/90 text-white'
            }`}
          >
            <Lock className="w-4 h-4 text-[#D99B26]" />
            <span>
              {examLockdownActive ? 'Lift Exam Lockdown' : 'Enforce Exam Lockdown'}
            </span>
          </Button>
        </div>
      </div>

      {saveFeedback && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{saveFeedback}</span>
        </div>
      )}

      {/* Institutional Assessment Standards Card (MOD-09) */}
      <Card className="p-6 bg-gradient-to-br from-slate-900 to-[#0C3B2E] text-white rounded-3xl shadow-lg space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#D99B26]">
              Statutory Grading Policy
            </span>
            <h2 className="text-xl font-serif font-bold text-white">
              Institutional Mark Distribution Standard (40 / 20 / 40)
            </h2>
            <p className="text-xs text-slate-300 max-w-2xl">
              In accordance with MoE directive 2026/A-4, secondary grades evaluate scholars via 40%
              Continuous Assessment (quizzes, labs, homework), 20% Midterm Assessment, and 40% Final
              Comprehensive Examination.
            </p>
          </div>
          <div className="flex items-center gap-3 bg-white/10 p-3 rounded-2xl backdrop-blur-xs">
            <Award className="w-8 h-8 text-[#D99B26]" />
            <div className="text-right">
              <span className="block text-xs font-bold text-slate-200">MoE Clearance</span>
              <span className="text-sm font-black text-white">Certified Valid</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-white/10 text-xs">
          <div className="bg-white/5 p-3 rounded-xl border border-white/10">
            <span className="text-slate-400 block text-[11px] font-semibold">Continuous Assessment</span>
            <span className="text-lg font-bold text-[#D99B26]">40% Weight</span>
            <p className="text-[11px] text-slate-300 mt-1">Assignments, Practical Labs & Unit Tests</p>
          </div>
          <div className="bg-white/5 p-3 rounded-xl border border-white/10">
            <span className="text-slate-400 block text-[11px] font-semibold">Midterm Examination</span>
            <span className="text-lg font-bold text-[#D99B26]">20% Weight</span>
            <p className="text-[11px] text-slate-300 mt-1">Supervised Hall Mid-Semester Assessment</p>
          </div>
          <div className="bg-white/5 p-3 rounded-xl border border-white/10">
            <span className="text-slate-400 block text-[11px] font-semibold">Final Examination</span>
            <span className="text-lg font-bold text-[#D99B26]">40% Weight</span>
            <p className="text-[11px] text-slate-300 mt-1">Comprehensive Summative Examination</p>
          </div>
        </div>
      </Card>

      {/* Department Syllabi & Standards Directory */}
      <div className="space-y-4">
        <h2 className="text-lg font-serif font-bold text-slate-900">
          Departmental Syllabi Clearance
        </h2>

        <div className="grid grid-cols-1 gap-4">
          {departments.map((dept) => (
            <Card
              key={dept.id}
              className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900">{dept.name}</h3>
                  <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                    {dept.syllabusStatus}
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Head of Department: <span className="font-semibold text-slate-800">{dept.head}</span> ·{' '}
                  {dept.coursesCount} Active Accredited Courses
                </p>
                <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                  <span>{dept.standardsCompliance}</span>
                </div>
              </div>

              <div className="flex items-center gap-4 text-xs font-semibold text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-100">
                <div>
                  <span className="block text-[10px] text-slate-400">CA</span>
                  <span>{dept.continuousAssessmentPct}%</span>
                </div>
                <div className="h-4 w-px bg-slate-200" />
                <div>
                  <span className="block text-[10px] text-slate-400">Mid</span>
                  <span>{dept.midtermPct}%</span>
                </div>
                <div className="h-4 w-px bg-slate-200" />
                <div>
                  <span className="block text-[10px] text-slate-400">Final</span>
                  <span>{dept.finalExamPct}%</span>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
