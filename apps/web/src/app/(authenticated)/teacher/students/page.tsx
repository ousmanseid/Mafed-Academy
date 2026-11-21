'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Users,
  Search,
  ArrowLeft,
  Mail,
  Phone,
  User,
  Award,
  CheckCircle,
  Clock,
  HeartHandshake,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useTeacherStore } from '@/lib/use-teacher-store';

const ASSIGNED_STUDENTS = [
  {
    code: 'STD-2026-0019',
    name: 'Dawit Alemu Haile',
    section: 'Grade 10-A',
    guardian: 'Alemu Haile',
    phone: '+251 91 123 4567',
    attendancePct: 98,
    caScore: 88,
    pastoralNotes: 'Excellent analytical reasoning. Active contributor in group problem solving.',
  },
  {
    code: 'STD-2026-0042',
    name: 'Selamawit Tadesse Mengistu',
    section: 'Grade 10-A',
    guardian: 'Tadesse Bekele',
    phone: '+251 91 234 5678',
    attendancePct: 100,
    caScore: 95,
    pastoralNotes: 'Top mathematics student in cohort. Candidate for National Science Olympiad.',
  },
  {
    code: 'STD-2026-0088',
    name: 'Yared Getachew Bekele',
    section: 'Grade 10-A',
    guardian: 'Getachew Bekele',
    phone: '+251 91 345 6789',
    attendancePct: 88,
    caScore: 72,
    pastoralNotes: 'Needs assistance with quadratic factoring. Recommended for after-school tutoring.',
  },
  {
    code: 'STD-2026-0104',
    name: 'Bethlehem Solomon Assefa',
    section: 'Grade 10-A',
    guardian: 'Solomon Assefa',
    phone: '+251 91 456 7890',
    attendancePct: 94,
    caScore: 84,
    pastoralNotes: 'Consistent coursework submission. Good algebraic fundamentals.',
  },
];

export default function StudentPastoralNotesPage() {
  const [search, setSearch] = useState('');
  const [selectedSection, setSelectedSection] = useState('Grade 10-A');

  const filtered = ASSIGNED_STUDENTS.filter((s) => {
    const matchesSearch =
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.code.toLowerCase().includes(search.toLowerCase());
    return matchesSearch && s.section === selectedSection;
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/teacher" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Student Pastoral & Academic Profiles
            </h1>
            <Badge variant="neutral" className="bg-blue-50 text-blue-900 border-blue-200 text-xs">
              Class Cohort
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Student academic performance telemetry, attendance consistency, and pastoral care observations
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search student name or ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-stitch-primary w-56"
            />
          </div>

          <select
            value={selectedSection}
            onChange={(e) => setSelectedSection(e.target.value)}
            className="text-xs py-1.5 px-3 bg-slate-50 border border-slate-200 rounded-lg font-semibold"
          >
            <option value="Grade 10-A">Grade 10-A</option>
            <option value="Grade 10-B">Grade 10-B</option>
            <option value="Grade 11-STEM">Grade 11-STEM</option>
          </select>
        </div>
      </div>

      {/* Student Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((student) => (
          <Card key={student.code} className="p-5 border-slate-200 bg-white space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-stitch-primary/10 border border-stitch-primary/20 flex items-center justify-center text-stitch-primary font-bold text-sm">
                  {student.name.charAt(0)}
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">{student.name}</h3>
                  <div className="text-[11px] text-slate-400 font-mono">
                    {student.code} · {student.section}
                  </div>
                </div>
              </div>

              <Badge variant="neutral" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-xs font-mono font-bold">
                {student.caScore}% CA Marks
              </Badge>
            </div>

            <div className="grid grid-cols-2 gap-2 p-3 bg-slate-50 rounded-lg border border-slate-100 text-xs">
              <div>
                <span className="text-[10px] text-slate-400 block uppercase">Attendance Rate</span>
                <span className="font-bold text-slate-800">{student.attendancePct}% Present</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block uppercase">Guardian Contact</span>
                <span className="font-medium text-slate-800">{student.guardian} ({student.phone})</span>
              </div>
            </div>

            <div className="text-xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1 flex items-center gap-1">
                <HeartHandshake className="w-3.5 h-3.5 text-stitch-gold" />
                <span>Pastoral Care & Classroom Observations</span>
              </div>
              <p className="text-slate-600 leading-relaxed bg-slate-50/70 p-2.5 rounded-lg border border-slate-100">
                {student.pastoralNotes}
              </p>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
