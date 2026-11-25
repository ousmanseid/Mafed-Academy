'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Award,
  CheckCircle,
  ChevronRight,
  UserCheck,
  Megaphone,
  AlertTriangle,
  RefreshCw,
  Shield,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useDirectorStore } from '@/lib/use-director-store';
import { ExecutiveAppealItem } from '@/lib/director-data';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';

export default function SchoolDirectorConsolePage() {
  const { profile, appeals, appointments, resolveAppeal } = useDirectorStore();
  const [overview, setOverview] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const [selectedAppeal, setSelectedAppeal] = useState<ExecutiveAppealItem | null>(null);
  const [decisionNotes, setDecisionNotes] = useState('');
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const loadOverview = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const res = await fetch('/api/v1/director/overview', { credentials: 'include' });
      const data = await res.json().catch(() => null);
      if (res.ok && data) {
        setOverview(data);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useRealtimeSync(['registrar', 'academics', 'results', 'finance', 'students'], () => {
    void loadOverview(true);
  });

  const pendingAppeals = appeals.filter((a) => a.status === 'PENDING_DIRECTOR_REVIEW');
  const activeAppointments = appointments.filter((a) => a.status === 'Active');

  const handleDecision = (id: string, decision: 'APPROVED' | 'REJECTED') => {
    resolveAppeal(id, decision, decisionNotes || 'Executive sign-off recorded by School Director.');
    setActionNotice(`Executive action recorded: Appeal marked as ${decision}. Institutional audit log updated.`);
    setSelectedAppeal(null);
    setDecisionNotes('');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Award className="w-4 h-4" />
            <span>Executive Leadership &amp; Institutional Oversight · ACT-03</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            School Director Executive Console
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Executive Head: <strong className="text-slate-800">{profile.fullName}</strong> • Read-Only Academic Oversight
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadOverview(false)} className="text-xs">
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoading ? 'animate-spin' : ''}`} /> Refresh Telemetry
          </Button>
          <Link href="/director/appointments">
            <Button className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-xs font-semibold px-4 py-2 rounded-xl flex items-center gap-1.5 shadow-sm">
              <UserCheck className="w-4 h-4" />
              <span>Leadership Appointments ({activeAppointments.length})</span>
            </Button>
          </Link>
          <Link href="/director/circulars">
            <Button variant="outline" className="border-stitch-border text-xs font-semibold px-3 py-2 rounded-xl flex items-center gap-1.5">
              <Megaphone className="w-4 h-4 text-stitch-gold-700" />
              <span>Issue Circular</span>
            </Button>
          </Link>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_03}
        customNotice="Executive Oversight Mode (Read-Only on Academic Structure, Enrollments, and Numerical Results): Direct edits remain exclusively with authorized Registrar and Department Leads."
      />

      {pendingAppeals.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <div>
              <strong className="font-bold">{pendingAppeals.length} Executive Appeals Awaiting Director Review</strong>
              <div className="text-[11px] text-amber-700">
                Critical decisions requiring executive sign-off.
              </div>
            </div>
          </div>
          <Link
            href="/director/appeals"
            className="px-3.5 py-1.5 bg-amber-600 text-white font-bold rounded-lg hover:bg-amber-700 transition-colors shadow-xs"
          >
            Review Docket
          </Link>
        </div>
      )}

      {/* Live PostgreSQL KPI Overview Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link href="/director/analytics" className="block group">
          <Card className="p-5 bg-white border-stitch-border group-hover:border-stitch-primary transition-all shadow-xs">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Enrollment</span>
            <div className="flex items-baseline justify-between mt-2">
              <span className="text-2xl font-extrabold text-slate-900 font-heading">
                {(overview?.students?.totalEnrolled ?? 0).toLocaleString()}
              </span>
              <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">
                {overview?.academicYear?.name || 'Active Cycle'}
              </span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
              <span>
                Active: {overview?.students?.activeCount ?? 0} · M: {overview?.students?.genderDistribution?.male ?? 0} / F: {overview?.students?.genderDistribution?.female ?? 0}
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-stitch-primary" />
            </div>
          </Card>
        </Link>

        <Link href="/director/faculty" className="block group">
          <Card className="p-5 bg-white border-stitch-border group-hover:border-stitch-primary transition-all shadow-xs">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Attendance &amp; Staffing</span>
            <div className="flex items-baseline justify-between mt-2">
              <span className="text-2xl font-extrabold text-slate-900 font-heading">
                {overview?.attendance?.averageAttendanceRatePercent ?? 0}%
              </span>
              <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Live Rate</span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
              <span>{overview?.staffing?.teachersCount ?? 0} Teaching Staff · {overview?.staffing?.totalEmployees ?? 0} Employees</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-stitch-primary" />
            </div>
          </Card>
        </Link>

        <Link href="/director/curriculum" className="block group">
          <Card className="p-5 bg-white border-stitch-border group-hover:border-stitch-primary transition-all shadow-xs">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Academic Performance</span>
            <div className="flex items-baseline justify-between mt-2">
              <span className="text-2xl font-extrabold text-slate-900 font-heading">
                {overview?.resultsSummary?.averageNumericalPercentage ?? 0}%
              </span>
              <span className="text-xs font-bold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded">
                Numerical Avg
              </span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
              <span>Pass Rate: {overview?.resultsSummary?.passRatePercent ?? 0}% ({overview?.resultsSummary?.totalEvaluations ?? 0} evals)</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-stitch-primary" />
            </div>
          </Card>
        </Link>

        <Link href="/director/analytics" className="block group">
          <Card className="p-5 bg-white border-stitch-border group-hover:border-stitch-primary transition-all shadow-xs">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Fiscal Collection (ETB)</span>
            <div className="flex items-baseline justify-between mt-2">
              <span className="text-2xl font-extrabold text-slate-900 font-heading">
                {overview?.finance?.collectionRatePercent ?? 0}%
              </span>
              <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Live Ledger</span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
              <span>Collected: {(overview?.finance?.totalCollectedEtb ?? 0).toLocaleString()} ETB</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-stitch-primary" />
            </div>
          </Card>
        </Link>
      </div>

      {/* Read-Only Grade & Section Enrollment Summary */}
      {overview?.grades && overview.grades.length > 0 && (
        <Card className="p-6 bg-white border-stitch-border space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Institutional Academic Structure &amp; Enrollment Overview (Read-Only)
              </h2>
              <p className="text-xs text-slate-500">
                Live database view of configured Grades, Sections, and active enrollments.
              </p>
            </div>
            <Link href="/director/curriculum" className="text-xs font-bold text-[#0C3B2E] hover:underline">
              Inspect Structure →
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            {(overview.grades as any[]).map((g) => (
              <div key={g.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <span className="font-bold text-slate-900 block">{g.name}</span>
                <span className="text-[11px] text-slate-500">Enrolled: {g.enrolledCount}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {actionNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between shadow-xs">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            {actionNotice}
          </span>
          <button onClick={() => setActionNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Executive Appeals & Governance Docket */}
      <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Shield className="w-4 h-4 text-stitch-gold-700" />
              <span>Executive Appeals &amp; Governance Docket (WF-14)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Escalated appeals requiring executive review and oversight
            </p>
          </div>
          <Link href="/director/appeals" className="text-xs font-bold text-stitch-primary hover:underline">
            View Full Docket →
          </Link>
        </div>

        {appeals.length === 0 ? (
          <p className="text-xs text-slate-400 italic py-4">No pending executive appeals at this time.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 uppercase text-[10px]">
                  <th className="py-2 px-3">Ticket</th>
                  <th className="py-2 px-3">Subject</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {appeals.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3 px-3 font-mono font-bold">{item.ticketNumber}</td>
                    <td className="py-3 px-3">{item.applicantOrSubject}</td>
                    <td className="py-3 px-3">{item.status}</td>
                    <td className="py-3 px-3 text-right">
                      {item.status === 'PENDING_DIRECTOR_REVIEW' ? (
                        <Button size="sm" onClick={() => setSelectedAppeal(item)}>
                          Inspect &amp; Sign
                        </Button>
                      ) : (
                        <span className="text-slate-500">Decided</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {selectedAppeal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">
                Executive Appeal Hearing: {selectedAppeal.ticketNumber}
              </h3>
              <button onClick={() => setSelectedAppeal(null)} className="text-slate-400 font-bold">✕</button>
            </div>
            <textarea
              rows={3}
              value={decisionNotes}
              onChange={(e) => setDecisionNotes(e.target.value)}
              placeholder="Executive ruling rationale..."
              className="w-full p-3 border border-slate-200 rounded-xl text-xs"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setSelectedAppeal(null)}>Cancel</Button>
              <Button onClick={() => handleDecision(selectedAppeal.id, 'REJECTED')} className="bg-rose-600 text-white">
                Reject Appeal
              </Button>
              <Button onClick={() => handleDecision(selectedAppeal.id, 'APPROVED')} className="bg-stitch-primary text-white">
                Approve Executive Order
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
