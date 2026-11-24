'use client';

import React, { useState } from 'react';
import {
  Layers,
  Users,
  CheckCircle,
  TrendingUp,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';

export default function SectionBalancingPage() {
  const { sections } = useGradeHeadStore();
  const [balanced, setBalanced] = useState(true);

  // ZERO-MOCK: all cohort metrics derived from the live section records.
  const totalStudents = sections.reduce((sum, s) => sum + s.studentCount, 0);
  const stemStudents = sections
    .filter((s) => s.stream === 'Natural Science (STEM)')
    .reduce((sum, s) => sum + s.studentCount, 0);
  const socialStudents = totalStudents - stemStudents;
  const maleCount = sections.reduce((sum, s) => sum + s.maleCount, 0);
  const femaleCount = sections.reduce((sum, s) => sum + s.femaleCount, 0);
  const pct = (n: number) => (totalStudents ? Math.round((n / totalStudents) * 100) : 0);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Layers className="w-4 h-4" />
          <span>MOD-03 · Cohort Section Balancing & Stream Capacity</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Grade 11 Section Balancing & Class Roster Architecture
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Class-size balancing, gender parity, and academic stream distribution across active sections
        </p>
      </div>

      {/* Overview Balance Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Grade 11 Cohort</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{totalStudents} Students</span>
            <span className="text-[10px] bg-slate-50 text-slate-600 font-bold px-2 py-0.5 rounded">Live roster</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-400">{sections.length} active sections</div>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Natural Science (STEM)</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-stitch-primary font-heading">{stemStudents} Students</span>
            <span className="text-[10px] bg-blue-50 text-blue-700 font-bold px-2 py-0.5 rounded">{pct(stemStudents)}% Cohort</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-400">Natural Science sections</div>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Social Sciences</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-stitch-gold-800 font-heading">{socialStudents} Students</span>
            <span className="text-[10px] bg-amber-50 text-amber-700 font-bold px-2 py-0.5 rounded">{pct(socialStudents)}% Cohort</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-400">Social Science sections</div>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Gender Parity</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-emerald-600 font-heading">{pct(maleCount)}% M / {pct(femaleCount)}% F</span>
            <span className="text-[10px] bg-slate-50 text-slate-600 font-bold px-2 py-0.5 rounded">Live roster</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-400">{maleCount} Boys / {femaleCount} Girls</div>
        </Card>
      </div>

      {/* Sections Detailed Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {sections.map((sec) => (
          <Card key={sec.sectionCode} className="p-5 bg-white border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <span className="text-xs font-bold text-stitch-gold-700">Class Section {sec.sectionCode}</span>
                <h3 className="text-base font-bold text-slate-900">{sec.stream}</h3>
              </div>
              <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-800 font-mono text-xs font-bold">
                {sec.studentCount} / 40 Capacity
              </span>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Homeroom Advisor:</span>
                <span className="font-bold text-slate-800">{sec.homeroomTeacher}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Designated Classroom:</span>
                <span className="font-medium text-slate-700">{sec.roomNumber}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Gender Breakdown:</span>
                <span className="font-bold text-slate-700">
                  {sec.maleCount} Boys ({Math.round((sec.maleCount / sec.studentCount) * 100)}%) · {sec.femaleCount} Girls ({Math.round((sec.femaleCount / sec.studentCount) * 100)}%)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Class Cumulative GPA:</span>
                <span className="font-extrabold text-stitch-primary font-mono">{sec.averageGpa.toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Class Attendance Average:</span>
                <span className="font-extrabold text-emerald-600 font-mono">{sec.attendancePct}%</span>
              </div>

              {/* Capacity Progress Bar */}
              <div className="pt-2">
                <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                  <span>Room Capacity</span>
                  <span>{Math.round((sec.studentCount / 40) * 100)}%</span>
                </div>
                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-stitch-primary h-full rounded-full"
                    style={{ width: `${(sec.studentCount / 40) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
