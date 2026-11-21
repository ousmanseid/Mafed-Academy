'use client';

import React from 'react';
import Link from 'next/link';
import {
  Users,
  ArrowLeft,
  Award,
  Calendar,
  CheckCircle,
  Eye,
  BookOpen,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useDeptHeadStore } from '@/lib/use-depthead-store';

export default function DepartmentFacultyPage() {
  const { faculty } = useDeptHeadStore();

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/department-head" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Department Faculty & Peer Observations
            </h1>
            <Badge variant="neutral" className="bg-emerald-50 text-emerald-900 border-emerald-200 text-xs">
              MOD-12 Supervision
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Faculty staffing roster, teaching assignments, and pedagogical observation evaluations
          </p>
        </div>

        <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 px-3 py-2 rounded-lg font-mono">
          Supervised Faculty: {faculty.length} Senior Instructors
        </div>
      </div>

      {/* Faculty Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {faculty.map((f) => (
          <Card key={f.id} className="p-5 border-slate-200 bg-white space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-stitch-primary/10 border border-stitch-primary/20 flex items-center justify-center text-stitch-primary font-bold text-base font-serif">
                  {f.fullName.charAt(0)}
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">{f.fullName}</h3>
                  <div className="text-xs text-slate-500">{f.subjectSpecialty}</div>
                  <div className="text-[11px] text-slate-400 font-mono mt-0.5">Code: {f.staffCode}</div>
                </div>
              </div>

              <div className="text-right">
                <div className="text-[10px] text-slate-400 uppercase font-semibold">Observation Score</div>
                <div className="text-base font-bold font-mono text-emerald-700">
                  {f.observationScore} / 100
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 p-3 bg-slate-50 rounded-lg border border-slate-100 text-xs">
              <div>
                <span className="text-[10px] text-slate-400 block uppercase">Weekly Load</span>
                <span className="font-semibold text-slate-800">{f.weeklyTeachingLoad} Teaching Periods</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block uppercase">Faculty Status</span>
                <span className="font-semibold text-emerald-700 flex items-center gap-1">
                  <CheckCircle className="w-3 h-3 text-emerald-600" />
                  Active Faculty
                </span>
              </div>
            </div>

            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                Assigned Class Sections
              </div>
              <div className="flex flex-wrap gap-1.5">
                {f.assignedSections.map((sec, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200"
                  >
                    {sec}
                  </span>
                ))}
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
