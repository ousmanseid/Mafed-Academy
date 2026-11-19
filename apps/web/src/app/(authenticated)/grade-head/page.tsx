'use client';

import React, { useState } from 'react';
import {
  Users,
  ShieldAlert,
  AlertTriangle,
  CheckCircle,
  TrendingDown,
  Clock,
  Layers,
  ChevronRight,
  UserX,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';

interface DisciplinaryCase {
  id: string;
  studentName: string;
  studentId: string;
  section: string;
  incidentType: string;
  severity: 'LEVEL_1_WARNING' | 'LEVEL_2_PARENT_CONFERENCE' | 'LEVEL_3_SUSPENSION_REVIEW';
  status: 'OPEN' | 'INVESTIGATING' | 'ESCALATED_TO_DIRECTOR' | 'RESOLVED';
  reportedAt: string;
}

const INITIAL_CASES: DisciplinaryCase[] = [
  {
    id: 'DISC-2026-012',
    studentName: 'Dawit Alemu Haile',
    studentId: 'STD-2024-0019',
    section: '11-A',
    incidentType: 'Repeated unexcused lab absences & safety non-compliance',
    severity: 'LEVEL_3_SUSPENSION_REVIEW',
    status: 'ESCALATED_TO_DIRECTOR',
    reportedAt: 'Today, 08:30 AM',
  },
  {
    id: 'DISC-2026-013',
    studentName: 'Yared Getachew Bekele',
    studentId: 'STD-2024-0088',
    section: '11-C',
    incidentType: 'Classroom disturbance during midterm mock session',
    severity: 'LEVEL_1_WARNING',
    status: 'INVESTIGATING',
    reportedAt: 'Yesterday, 02:00 PM',
  },
];

export default function HeadOfGradeConsolePage() {
  const [cases, setCases] = useState<DisciplinaryCase[]>(INITIAL_CASES);
  const [notice, setNotice] = useState<string | null>(null);

  const handleResolve = (id: string) => {
    setCases((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status: 'RESOLVED' } : c))
    );
    setNotice(`Disciplinary case ${id} marked as resolved. Counseling log saved.`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Users className="w-4 h-4" />
          <span>Cohort Pastoral Care & Grade Level Oversight · ACT-10</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Head of Grade 11 Console
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Cohort academic standing, cross-section balancing, pastoral interventions, and disciplinary hearings
        </p>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_10}
        customNotice="Head of Grade Authority: Grade cohort pastoral care, section balancing, at-risk interventions, and disciplinary hearings. Major suspensions require escalation to the School Director."
      />

      {/* Cohort Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Cohort Enrollment</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">152 Students</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">4 Sections</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-slate-400" />
            <span>11-A, 11-B (STEM) · 11-C, 11-D (Social)</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Cohort Attendance</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">97.1%</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Good</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Daily cohort average
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">At-Risk Interventions</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">6 Students</span>
            <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded">Monitor</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <TrendingDown className="w-3.5 h-3.5 text-amber-600" />
            <span>GPA &lt; 2.5 or Attendance &lt; 85%</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Active Disciplinary</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              {cases.filter((c) => c.status !== 'RESOLVED').length} Cases
            </span>
            <span className="text-xs font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded">Action</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <ShieldAlert className="w-3.5 h-3.5 text-red-600" />
            <span>WF-17 Disciplinary Protocol</span>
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

      {/* Disciplinary Cases Docket */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-stitch-gold-700" />
              Cohort Disciplinary & Pastoral Interventions (MOD-11, WF-17)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Structured incident management with guardian notification and restorative intervention
            </p>
          </div>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {cases.map((c) => (
            <div key={c.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">{c.studentName}</span>
                  <span className="font-mono text-slate-500">({c.studentId})</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                    Section {c.section}
                  </span>
                  <span
                    className={
                      c.severity === 'LEVEL_3_SUSPENSION_REVIEW'
                        ? 'px-1.5 py-0.5 rounded bg-red-100 text-red-800 font-bold text-[10px]'
                        : 'px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]'
                    }
                  >
                    {c.severity}
                  </span>
                </div>
                <p className="text-slate-600 text-xs">{c.incidentType}</p>
                <div className="text-[11px] text-slate-400 flex items-center gap-2">
                  <span>Reported: <strong className="text-slate-600 font-mono">{c.reportedAt}</strong></span>
                  <span>•</span>
                  <span>Status: <strong className="text-slate-700">{c.status}</strong></span>
                </div>
              </div>

              {c.status !== 'RESOLVED' ? (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleResolve(c.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-2xs"
                  >
                    <CheckCircle className="w-3.5 h-3.5" />
                    <span>Conclude Hearing</span>
                  </button>
                </div>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold shrink-0">
                  <CheckCircle className="w-3.5 h-3.5" />
                  Resolved
                </span>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
