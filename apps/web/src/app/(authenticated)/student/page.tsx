'use client';

import React from 'react';
import Link from 'next/link';
import {
  GraduationCap,
  Calendar,
  BookOpen,
  Award,
  Clock,
  QrCode,
  DollarSign,
  CheckCircle,
  FileText,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';

interface SubjectMark {
  subject: string;
  teacher: string;
  assignment: number;
  midterm: number;
  finalExam: number;
  total: number;
  gradeLetter: string;
}

const PUBLISHED_MARKS: SubjectMark[] = [
  {
    subject: 'Chemistry (STEM)',
    teacher: 'Kidanemariam Tesfaye',
    assignment: 18,
    midterm: 26,
    finalExam: 44,
    total: 88,
    gradeLetter: 'A',
  },
  {
    subject: 'Physics (STEM)',
    teacher: 'Rahel Desta',
    assignment: 19,
    midterm: 28,
    finalExam: 45,
    total: 92,
    gradeLetter: 'A+',
  },
  {
    subject: 'Advanced Mathematics',
    teacher: 'Alemayehu Hailemariam',
    assignment: 17,
    midterm: 24,
    finalExam: 41,
    total: 82,
    gradeLetter: 'B+',
  },
  {
    subject: 'English Language',
    teacher: 'Kassahun Wolde',
    assignment: 18,
    midterm: 27,
    finalExam: 45,
    total: 90,
    gradeLetter: 'A',
  },
];

export default function StudentPortalPage() {
  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <GraduationCap className="w-4 h-4" />
            <span>Student Academic Profile & Learning Portal · ACT-11</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Welcome, Dawit Alemu
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Grade 11-A · Natural Science STEM Stream · ID: STD-2024-0019
          </p>
        </div>

        <Link
          href="/verify/id-card/MAF-2024-0019"
          target="_blank"
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 transition-colors shadow-2xs self-start sm:self-auto"
        >
          <QrCode className="w-4 h-4 text-stitch-gold" />
          <span>My Digital ID Card</span>
        </Link>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_11}
        customNotice="Student Portal: Personal timetable, verified term marks, attendance history, and fee invoice viewer. Modification of academic or financial records is strictly restricted."
      />

      {/* Academic Highlights */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Current Term GPA</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">3.80</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">High Honors</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Semester I · 2017 E.C.
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Attendance Rate</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">96.5%</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Present</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            82 / 85 Periods Attended
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Tuition Balance</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">ETB 0.00</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Settled</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Receipt: RCT-2026-000412
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Cohort Standing</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">Top 5%</span>
            <span className="text-xs font-bold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded">Rank #2</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Section 11-A (38 Students)
          </div>
        </Card>
      </div>

      {/* Published Marks & Report Card */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-stitch-gold-700" />
              Published Academic Report Card (MOD-09, IC-05)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Dual-certified continuous assessment marks sealed by Department Head and Registrar
            </p>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
            <CheckCircle className="w-3.5 h-3.5" />
            Official & Published
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Subject</th>
                <th className="py-2.5 px-3">Instructor</th>
                <th className="py-2.5 px-3">Assign (20)</th>
                <th className="py-2.5 px-3">Midterm (30)</th>
                <th className="py-2.5 px-3">Final (50)</th>
                <th className="py-2.5 px-3 font-bold text-slate-900">Total (100)</th>
                <th className="py-2.5 px-3 text-right">Grade</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {PUBLISHED_MARKS.map((m, idx) => (
                <tr key={idx} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 font-bold text-slate-800">{m.subject}</td>
                  <td className="py-3 px-3 text-slate-600">{m.teacher}</td>
                  <td className="py-3 px-3 font-mono">{m.assignment}</td>
                  <td className="py-3 px-3 font-mono">{m.midterm}</td>
                  <td className="py-3 px-3 font-mono">{m.finalExam}</td>
                  <td className="py-3 px-3 font-bold font-mono text-slate-900 text-sm">{m.total}</td>
                  <td className="py-3 px-3 text-right">
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold text-xs">
                      {m.gradeLetter}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
