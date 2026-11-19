'use client';

import React, { useState } from 'react';
import {
  Award,
  Users,
  TrendingUp,
  FileCheck,
  CheckCircle,
  XCircle,
  Clock,
  ChevronRight,
  Filter,
  DollarSign,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';

interface ExecutiveAppealItem {
  id: string;
  type: 'DISCIPLINARY' | 'MARK_CHANGE' | 'STAFF_LEAVE';
  title: string;
  applicantOrSubject: string;
  submittedBy: string;
  submittedAt: string;
  status: 'PENDING_DIRECTOR_REVIEW' | 'APPROVED' | 'REJECTED';
  priority: 'HIGH' | 'MEDIUM';
}

const INITIAL_APPEALS: ExecutiveAppealItem[] = [
  {
    id: 'APL-2026-001',
    type: 'DISCIPLINARY',
    title: 'Level-3 Suspension Appeal: Student Dawit Alemu (Grade 11-A)',
    applicantOrSubject: 'Dawit Alemu (STD-2024-0019)',
    submittedBy: 'Head of Grade (ACT-10)',
    submittedAt: 'Today, 09:30 AM',
    status: 'PENDING_DIRECTOR_REVIEW',
    priority: 'HIGH',
  },
  {
    id: 'APL-2026-002',
    type: 'MARK_CHANGE',
    title: 'Grade Amendment Appeal: Chemistry Midterm (Mark: 68 -> 84)',
    applicantOrSubject: 'Section 10-B Chemistry',
    submittedBy: 'Dept Head Science (ACT-09)',
    submittedAt: 'Yesterday, 04:15 PM',
    status: 'PENDING_DIRECTOR_REVIEW',
    priority: 'MEDIUM',
  },
  {
    id: 'APL-2026-003',
    type: 'STAFF_LEAVE',
    title: 'Senior Faculty Sabbatical / Extended Leave Request (30 Days)',
    applicantOrSubject: 'Kidanemariam Tesfaye (TCH-004)',
    submittedBy: 'HR Officer (ACT-06)',
    submittedAt: 'Nov 17, 02:00 PM',
    status: 'PENDING_DIRECTOR_REVIEW',
    priority: 'MEDIUM',
  },
];

export default function SchoolDirectorConsolePage() {
  const [appeals, setAppeals] = useState<ExecutiveAppealItem[]>(INITIAL_APPEALS);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const handleDecision = (id: string, decision: 'APPROVED' | 'REJECTED') => {
    setAppeals((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status: decision } : item))
    );
    setActionNotice(`Executive action recorded: Item ${id} marked as ${decision}. Audit log created.`);
  };

  const pendingCount = appeals.filter((a) => a.status === 'PENDING_DIRECTOR_REVIEW').length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Award className="w-4 h-4" />
          <span>Executive Leadership & Institutional Oversight · ACT-03</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          School Director Executive Console
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Institutional key performance indicators, strategic appeals sign-off, and faculty governance
        </p>
      </div>

      {/* Boundary of Authority Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_03}
        customNotice="Executive Oversight Mode: Policy sign-off, disciplinary appeals, and faculty tenure. Operational day-to-day record keeping is delegated to Department Heads, Registrars, and HR Officers."
      />

      {/* KPI Overview Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Enrollment</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">1,240</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">99.2% Cap</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Grades 9-12 (Natural & Social Science)
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Faculty Attendance</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">98.4%</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Optimal</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            78 Teaching & Academic Staff Active
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Academic Performance</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">3.48 GPA</span>
            <span className="text-xs font-bold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded">Semester I</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            87.6% Matriculation Readiness Index
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Fiscal Collection (ETB)</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">92.8%</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">On Target</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            ETB 14.8M Reconciled / 16.0M Budget
          </div>
        </Card>
      </div>

      {actionNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{actionNotice}</span>
          <button onClick={() => setActionNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Executive Appeals & Sign-Off Docket */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileCheck className="w-4 h-4 text-stitch-gold-700" />
              Executive Appeals & Governance Docket (WF-17, IC-06)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Matters escalated for final Institutional Director determination
            </p>
          </div>
          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800">
            {pendingCount} Pending Final Determination
          </span>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {appeals.map((item) => (
            <div key={item.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-900">{item.title}</span>
                  <span
                    className={
                      item.priority === 'HIGH'
                        ? 'px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold'
                        : 'px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold'
                    }
                  >
                    {item.priority}
                  </span>
                </div>
                <div className="text-xs text-slate-500 flex items-center gap-2">
                  <span>Subject: <strong className="text-slate-700">{item.applicantOrSubject}</strong></span>
                  <span>•</span>
                  <span>Escalated by: <strong className="text-slate-700">{item.submittedBy}</strong></span>
                  <span>•</span>
                  <span className="text-slate-400 font-mono text-[11px]">{item.submittedAt}</span>
                </div>
              </div>

              {item.status === 'PENDING_DIRECTOR_REVIEW' ? (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDecision(item.id, 'APPROVED')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 transition-colors shadow-2xs"
                  >
                    <CheckCircle className="w-3.5 h-3.5" />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDecision(item.id, 'REJECTED')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 bg-red-50 text-xs font-bold hover:bg-red-100 transition-colors"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Dismiss Appeal</span>
                  </button>
                </div>
              ) : (
                <div className="shrink-0">
                  <span
                    className={
                      item.status === 'APPROVED'
                        ? 'inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold'
                        : 'inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-100 text-red-800 text-xs font-bold'
                    }
                  >
                    {item.status === 'APPROVED' ? <CheckCircle className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                    {item.status}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
