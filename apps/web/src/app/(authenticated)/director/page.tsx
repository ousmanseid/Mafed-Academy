'use client';

import React from 'react';
import Link from 'next/link';
import { useDirectorStore } from '@/lib/use-director-store';
import {
  Award,
  Users,
  Shield,
  ClipboardCheck,
  Activity,
  Wallet,
  ArrowRight,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function SchoolDirectorOverviewPage() {
  const { overview, loading, error } = useDirectorStore();

  const metrics = overview?.institutionalMetrics;
  const dockets = overview?.dockets;

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Executive Leadership &amp; Institutional Oversight · ACT-03
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            School Director Executive Console
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            {overview?.director?.fullName ? `${overview.director.fullName} · ` : ''}
            Institutional telemetry, statutory BR-021 hiring sign-off, leadership appointments, and executive appeals.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link href="/director/appeals">
            <Button className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer">
              <Shield className="w-4 h-4 mr-1.5 text-[#B07D4F]" />
              Review Appeals &amp; Approvals ({dockets?.totalPendingApprovals ?? 0})
            </Button>
          </Link>
          <Link href="/director/appointments">
            <Button variant="outline" className="rounded-xl text-xs font-bold border-slate-200 cursor-pointer">
              <Award className="w-4 h-4 mr-1.5 text-[#0B1843]" />
              Leadership Appointments
            </Button>
          </Link>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Executive KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Enrolled Students</p>
          <p className="text-2xl font-serif font-black text-slate-900 mt-1">
            {loading && !overview ? '...' : metrics?.students?.totalEnrolled ?? 0}
          </p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">
            Attendance: {metrics?.attendance?.averageAttendanceRatePercent ?? metrics?.attendance?.attendanceRatePercent ?? 100}%
          </span>
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Pending Director Approvals</p>
          <p className="text-2xl font-serif font-black text-amber-600 mt-1">
            {loading && !overview ? '...' : dockets?.totalPendingApprovals ?? 0}
          </p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">
            {dockets?.pendingHiringCount ?? 0} hiring · {dockets?.pendingCorrectionsCount ?? 0} marks
          </span>
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Active Leadership</p>
          <p className="text-2xl font-serif font-black text-[#0B1843] mt-1">
            {loading && !overview ? '...' : dockets?.activeAppointmentsCount ?? 0}
          </p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">
            Time-bounded (IC-11)
          </span>
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Revenue Collected</p>
          <p className="text-2xl font-serif font-black text-slate-900 mt-1">
            {loading && !overview
              ? '...'
              : `${Number(metrics?.finance?.totalCollectedEtb ?? metrics?.finance?.totalPaidEtb ?? 0).toLocaleString()} ETB`}
          </p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">
            Collection Rate: {metrics?.finance?.collectionRatePercent ?? 0}%
          </span>
        </Card>
      </div>

      {/* Executive Appeals & Governance Docket Preview */}
      <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-serif font-black text-slate-900">
              Executive Appeals &amp; Governance Docket
            </h2>
            <p className="text-xs text-slate-500">
              Statutory approvals requiring exclusive ACT-03 School Director authorization (BR-021, WF-13, WF-16).
            </p>
          </div>
          <Link href="/director/appeals" className="text-xs font-bold text-[#0B1843] hover:underline flex items-center gap-1">
            Open Full Docket <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loading && !overview ? (
          <div className="py-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
            <span>Loading Director executive docket...</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0B1843]" />
                <span>HR Hiring Recommendations (BR-021)</span>
              </h3>
              {(overview?.pendingHiringPreview || []).length === 0 ? (
                <p className="text-xs text-slate-500 bg-slate-50 p-4 rounded-xl border border-slate-100">
                  No candidate hiring dossiers awaiting Director approval.
                </p>
              ) : (
                overview!.pendingHiringPreview.map((item) => (
                  <div key={item.id} className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-slate-900">{item.candidateName}</p>
                      <p className="text-slate-500">
                        {item.vacancyTitle} · {item.department}
                      </p>
                    </div>
                    <Link href="/director/appeals">
                      <Button size="sm" variant="outline" className="text-xs font-bold cursor-pointer">
                        Review
                      </Button>
                    </Link>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-[#B07D4F]" />
                <span>Post-Publication Mark Corrections (WF-16)</span>
              </h3>
              {(overview?.pendingCorrectionsPreview || []).length === 0 ? (
                <p className="text-xs text-slate-500 bg-slate-50 p-4 rounded-xl border border-slate-100">
                  No mark correction petitions currently pending review.
                </p>
              ) : (
                overview!.pendingCorrectionsPreview.map((item) => (
                  <div key={item.id} className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-slate-900">
                        {item.studentName} ({item.studentCode})
                      </p>
                      <p className="text-slate-500">
                        Proposed Score: {item.proposedScore} · {item.reason}
                      </p>
                    </div>
                    <Link href="/director/appeals">
                      <Button size="sm" variant="outline" className="text-xs font-bold cursor-pointer">
                        Review
                      </Button>
                    </Link>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </Card>

      {/* Quick Navigation */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link href="/director/analytics">
          <Card className="p-4 bg-white border-slate-200 hover:border-[#0B1843] transition-colors flex items-center justify-between cursor-pointer">
            <div className="flex items-center gap-3">
              <Activity className="w-5 h-5 text-[#0B1843]" />
              <div>
                <p className="text-xs font-bold text-slate-900">Institutional Analytics</p>
                <p className="text-[11px] text-slate-500">Enrollment, pass rates &amp; MoE exports</p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400" />
          </Card>
        </Link>
        <Link href="/director/circulars">
          <Card className="p-4 bg-white border-slate-200 hover:border-[#0B1843] transition-colors flex items-center justify-between cursor-pointer">
            <div className="flex items-center gap-3">
              <ClipboardCheck className="w-5 h-5 text-[#B07D4F]" />
              <div>
                <p className="text-xs font-bold text-slate-900">Official Circulars</p>
                <p className="text-[11px] text-slate-500">Publish school-wide directives</p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400" />
          </Card>
        </Link>
        <Link href="/director/faculty">
          <Card className="p-4 bg-white border-slate-200 hover:border-[#0B1843] transition-colors flex items-center justify-between cursor-pointer">
            <div className="flex items-center gap-3">
              <Wallet className="w-5 h-5 text-[#0B1843]" />
              <div>
                <p className="text-xs font-bold text-slate-900">Faculty Governance</p>
                <p className="text-[11px] text-slate-500">Staff headcount &amp; contracts overview</p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400" />
          </Card>
        </Link>
      </div>
    </div>
  );
}
