'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Users,
  Award,
  Calendar,
  DollarSign,
  CheckCircle,
  Clock,
  MessageSquare,
  QrCode,
  FileText,
  AlertCircle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import {
  VerifiedChildSwitcher,
  DEFAULT_LINKED_CHILDREN,
  LinkedChild,
} from '@/components/consoles/parent/verified-child-switcher';
import { ActorCode } from '@mafed/shared';

export default function ParentPortalPage() {
  const [childrenList] = useState<LinkedChild[]>(DEFAULT_LINKED_CHILDREN);
  const [selectedChildId, setSelectedChildId] = useState<string>(
    DEFAULT_LINKED_CHILDREN[0]?.id ?? 'ch-01'
  );

  const activeChild: LinkedChild =
    childrenList.find((c) => c.id === selectedChildId) ??
    childrenList[0] ??
    DEFAULT_LINKED_CHILDREN[0]!;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Users className="w-4 h-4" />
          <span>Parent & Guardian Engagement Portal · ACT-12</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Family Learning & Progress Dashboard
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Academic progress, daily attendance, tuition settlements, and direct faculty communications
        </p>
      </div>

      {/* Privilege Banner (UP-2 & IC-04) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_12}
        customNotice="Parent & Guardian Access: Authorized multi-child progress dashboard, attendance alerts, payment receipts, and teacher communications. Access strictly limited to verified, linked biological/legal wards (IC-04)."
      />

      {/* Verified Child Switcher (IC-04) */}
      <VerifiedChildSwitcher
        childrenList={childrenList}
        selectedChildId={selectedChildId}
        onSelectChild={setSelectedChildId}
      />

      {/* Active Child Overview Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Academic Term GPA</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              {activeChild.termGpa.toFixed(2)}
            </span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">High Honors</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Semester I · 2017 E.C.
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Attendance Rate</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              {activeChild.attendancePct}%
            </span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Optimal</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Zero unexcused absences
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Tuition Balance</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              ETB {activeChild.feeBalanceEtb.toFixed(2)}
            </span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Settled</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Reconciled via Telebirr (MOD-10)
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Homeroom Teacher</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-base font-extrabold text-slate-900 truncate">
              {activeChild.id === 'ch-01' ? 'Kidanemariam T.' : 'Rahel Desta'}
            </span>
            <span className="text-xs font-bold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded">Contact</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <MessageSquare className="w-3.5 h-3.5 text-stitch-gold-700" />
            <span>Consultation Available</span>
          </div>
        </Card>
      </div>

      {/* Child Marks & Report Section */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-stitch-gold-700" />
              Verified Term Progress for {activeChild.fullName}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Current performance breakdown certified by MAFED Academy Registrar
            </p>
          </div>
          <Link
            href={`/verify/id-card/MAF-2024-${activeChild.studentId.slice(-4)}`}
            target="_blank"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stitch-border bg-slate-50 text-slate-700 text-xs font-semibold hover:bg-slate-100 transition-colors shadow-2xs"
          >
            <QrCode className="w-3.5 h-3.5 text-stitch-gold-700" />
            <span>View Child Digital ID</span>
          </Link>
        </div>

        <div className="mt-4 p-4 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-700 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-800">Academic Standing:</span>
            <span className="font-semibold text-emerald-700">Excellent Standing (Eligible for National STEM Track)</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-800">Classroom Engagement:</span>
            <span>Consistent attendance, high laboratory participation, exemplary conduct.</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-800">Next Progress Review:</span>
            <span className="font-mono text-slate-500">Parent-Teacher Conference (2026-11-28)</span>
          </div>
        </div>
      </Card>
    </div>
  );
}
