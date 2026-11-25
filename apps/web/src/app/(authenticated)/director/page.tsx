'use client';

import React, { useState } from 'react';
import Link from 'next/link';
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
  Shield,
  UserCheck,
  Megaphone,
  Sparkles,
  AlertTriangle,
  FileText,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useDirectorStore } from '@/lib/use-director-store';
import { ExecutiveAppealItem } from '@/lib/director-data';

export default function SchoolDirectorConsolePage() {
  const { profile, appeals, appointments, metrics, resolveAppeal } = useDirectorStore();

  const [selectedAppeal, setSelectedAppeal] = useState<ExecutiveAppealItem | null>(null);
  const [decisionNotes, setDecisionNotes] = useState('');
  const [actionNotice, setActionNotice] = useState<string | null>(null);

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
            <span>Executive Leadership & Institutional Oversight · ACT-03</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            School Director Executive Console
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Executive Head: <strong className="text-slate-800">{profile.fullName}</strong> • Institutional Mandate:{' '}
            <span className="text-stitch-primary font-semibold">{profile.officeLocation}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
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

      {/* Boundary of Authority Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_03}
        customNotice="Executive Oversight Mode: Policy sign-off, disciplinary appeals, and faculty tenure. Operational day-to-day record keeping is delegated to Department Heads, Registrars, and HR Officers."
      />

      {/* Pending Review Alert */}
      {pendingAppeals.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <div>
              <strong className="font-bold">{pendingAppeals.length} Executive Appeals Awaiting Director Review</strong>
              <div className="text-[11px] text-amber-700">
                Critical decisions regarding level-3 student suspension and post-publication mark amendments.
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

      {/* KPI Overview Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link href="/director/analytics" className="block group">
          <Card className="p-5 bg-white border-stitch-border group-hover:border-stitch-primary transition-all shadow-xs">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Enrollment</span>
            <div className="flex items-baseline justify-between mt-2">
              <span className="text-2xl font-extrabold text-slate-900 font-heading">
                {metrics.totalEnrollment.toLocaleString()}
              </span>
              <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Awaiting capacity data</span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
              <span>Bole ({metrics.boleCampusEnrollment}) • Saris ({metrics.sarisCampusEnrollment})</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-stitch-primary transition-colors" />
            </div>
          </Card>
        </Link>

        <Link href="/director/faculty" className="block group">
          <Card className="p-5 bg-white border-stitch-border group-hover:border-stitch-primary transition-all shadow-xs">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Faculty Attendance</span>
            <div className="flex items-baseline justify-between mt-2">
              <span className="text-2xl font-extrabold text-slate-900 font-heading">
                {metrics.facultyAttendanceRate}%
              </span>
              <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Optimal</span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
              <span>{metrics.totalFacultyCount} Teaching Staff Active</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-stitch-primary transition-colors" />
            </div>
          </Card>
        </Link>

        <Link href="/director/curriculum" className="block group">
          <Card className="p-5 bg-white border-stitch-border group-hover:border-stitch-primary transition-all shadow-xs">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Academic Performance</span>
            <div className="flex items-baseline justify-between mt-2">
              <span className="text-2xl font-extrabold text-slate-900 font-heading">
                {metrics.studentAverageGpa} GPA
              </span>
              <span className="text-xs font-bold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded">Semester I</span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
              <span>{metrics.stemScholarsPct}% Natural Science STEM</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-stitch-primary transition-colors" />
            </div>
          </Card>
        </Link>

        <Link href="/director/analytics" className="block group">
          <Card className="p-5 bg-white border-stitch-border group-hover:border-stitch-primary transition-all shadow-xs">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Fiscal Collection (ETB)</span>
            <div className="flex items-baseline justify-between mt-2">
              <span className="text-2xl font-extrabold text-slate-900 font-heading">
                {metrics.collectionProgressPct}%
              </span>
              <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">On Target</span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
              <span>Awaiting live budget data</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-stitch-primary transition-colors" />
            </div>
          </Card>
        </Link>
      </div>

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
              <span>Executive Appeals & Governance Docket (WF-14)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Escalated appeals requiring final institutional approval and executive signature
            </p>
          </div>

          <Link href="/director/appeals">
            <Button variant="outline" size="sm" className="text-xs">
              View All Appeals ({appeals.length})
            </Button>
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Appeal Ref</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Title & Summary</th>
                <th className="py-2.5 px-3">Subject / Scholar</th>
                <th className="py-2.5 px-3">Submitted By</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Director Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {appeals.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                    {item.ticketNumber}
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        item.type === 'DISCIPLINARY'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : item.type === 'MARK_CHANGE'
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'bg-purple-50 text-purple-700 border border-purple-200'
                      }`}
                    >
                      {item.type}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-900">{item.title}</div>
                    <div className="text-[10px] text-slate-500">{item.submittedAt}</div>
                  </td>
                  <td className="py-3 px-3 font-medium text-slate-700">{item.applicantOrSubject}</td>
                  <td className="py-3 px-3 text-slate-600">
                    <div>{item.submittedBy}</div>
                    <div className="text-[10px] text-slate-400">{item.submittedByRole}</div>
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        item.status === 'APPROVED'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : item.status === 'REJECTED'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200 animate-pulse'
                      }`}
                    >
                      {item.status === 'PENDING_DIRECTOR_REVIEW'
                        ? 'Pending Director Review'
                        : item.status}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    {item.status === 'PENDING_DIRECTOR_REVIEW' ? (
                      <Button
                        size="sm"
                        onClick={() => setSelectedAppeal(item)}
                        className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-[10px] font-bold px-3 py-1 rounded"
                      >
                        Inspect & Sign
                      </Button>
                    ) : (
                      <span className="text-[11px] text-slate-500 font-semibold">
                        Decided by Director
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Decision Modal */}
      {selectedAppeal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                <Shield className="w-5 h-5 text-stitch-primary" />
                <span>Executive Appeal Hearing: {selectedAppeal.ticketNumber}</span>
              </h3>
              <button
                onClick={() => setSelectedAppeal(null)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-1">
                <div><strong>Appeal Type:</strong> {selectedAppeal.type}</div>
                <div><strong>Subject:</strong> {selectedAppeal.applicantOrSubject}</div>
                <div><strong>Submitted By:</strong> {selectedAppeal.submittedBy} ({selectedAppeal.submittedByRole})</div>
                <div className="pt-1 text-slate-700">{selectedAppeal.description}</div>
                {selectedAppeal.justificationAttachment && (
                  <div className="pt-1.5 border-t border-slate-200 text-stitch-gold-700 font-mono text-[11px]">
                    Attached Evidence: {selectedAppeal.justificationAttachment}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Executive Ruling Rationale / Institutional Conditions
                </label>
                <textarea
                  rows={3}
                  value={decisionNotes}
                  onChange={(e) => setDecisionNotes(e.target.value)}
                  placeholder="State the executive grounds for approval or rejection..."
                  className="w-full p-3 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-stitch-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-between gap-2 border-t border-slate-100">
              <Button
                variant="outline"
                onClick={() => setSelectedAppeal(null)}
                className="text-xs"
              >
                Cancel
              </Button>
              <div className="flex gap-2">
                <Button
                  onClick={() => handleDecision(selectedAppeal.id, 'REJECTED')}
                  className="bg-rose-600 hover:bg-rose-700 text-white text-xs px-4"
                >
                  Reject Appeal
                </Button>
                <Button
                  onClick={() => handleDecision(selectedAppeal.id, 'APPROVED')}
                  className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-xs px-5"
                >
                  Approve Executive Order
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
