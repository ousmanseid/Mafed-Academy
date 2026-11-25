'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Shield,
  CheckCircle,
  XCircle,
  Clock,
  AlertTriangle,
  FileText,
  Filter,
  Search,
  Lock,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useDirectorStore } from '@/lib/use-director-store';
import { ExecutiveAppealItem } from '@/lib/director-data';

export default function DirectorAppealsPage() {
  const { appeals, resolveAppeal, profile } = useDirectorStore();

  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedAppeal, setSelectedAppeal] = useState<ExecutiveAppealItem | null>(null);
  const [decisionNotes, setDecisionNotes] = useState('');
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  const filteredAppeals = appeals.filter((a) => {
    const matchesType = typeFilter === 'ALL' || a.type === typeFilter;
    const matchesStatus = statusFilter === 'ALL' || a.status === statusFilter;
    return matchesType && matchesStatus;
  });

  const handleExecuteDecision = (appealId: string, decision: 'APPROVED' | 'REJECTED') => {
    resolveAppeal(appealId, decision, decisionNotes || 'Executive determination recorded.');
    setFeedbackNotice(`Appeal ${appealId} officially ${decision.toLowerCase()} by School Director.`);
    setSelectedAppeal(null);
    setDecisionNotes('');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Shield className="w-4 h-4" />
            <span>Executive Governance & Appellate Authority · WF-14</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Executive Appeals & Institutional Sign-Off
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Statutory appellate jurisdiction for level-3 student suspensions, post-publication mark revisions, and faculty leaves
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900">
            {appeals.filter((a) => a.status === 'PENDING_DIRECTOR_REVIEW').length} Awaiting Determination
          </span>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_03}
        customNotice="Director Authority: Final appellate review. Post-publication mark amendments require formal Director sign-off before re-sealing (IC-06)."
      />

      {feedbackNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between shadow-xs">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            {feedbackNotice}
          </span>
          <button onClick={() => setFeedbackNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Main Appeals Card */}
      <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4">
        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Appeal Categories</option>
              <option value="DISCIPLINARY">Disciplinary Suspensions</option>
              <option value="MARK_CHANGE">Grade Amendments (MOD-09)</option>
              <option value="STAFF_LEAVE">Faculty Sabbaticals / Leaves</option>
              <option value="TUITION_WAIVER">Merit / Hardship Waivers</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Determination Statuses</option>
              <option value="PENDING_DIRECTOR_REVIEW">Pending Review</option>
              <option value="APPROVED">Approved by Director</option>
              <option value="REJECTED">Rejected by Director</option>
            </select>
          </div>

          <div className="text-xs text-slate-500 font-medium">
            Showing {filteredAppeals.length} of {appeals.length} Cases
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Docket #</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Case Title & Subject</th>
                <th className="py-2.5 px-3">Escalated By</th>
                <th className="py-2.5 px-3">Priority</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAppeals.map((apl) => (
                <tr key={apl.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                    {apl.ticketNumber}
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        apl.type === 'DISCIPLINARY'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : apl.type === 'MARK_CHANGE'
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'bg-purple-50 text-purple-700 border border-purple-200'
                      }`}
                    >
                      {apl.type}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-900">{apl.title}</div>
                    <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                      Subject: {apl.applicantOrSubject}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-slate-700">
                    <div>{apl.submittedBy}</div>
                    <div className="text-[10px] text-slate-400">{apl.submittedByRole}</div>
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        apl.priority === 'HIGH' ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {apl.priority}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        apl.status === 'APPROVED'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : apl.status === 'REJECTED'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200 animate-pulse'
                      }`}
                    >
                      {apl.status === 'PENDING_DIRECTOR_REVIEW'
                        ? 'Pending Review'
                        : apl.status}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    <Button
                      size="sm"
                      onClick={() => setSelectedAppeal(apl)}
                      className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-[11px] font-bold px-3 py-1 rounded"
                    >
                      {apl.status === 'PENDING_DIRECTOR_REVIEW' ? 'Review & Sign' : 'Inspect Record'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Hearing & Decision Modal */}
      {selectedAppeal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                <Shield className="w-5 h-5 text-stitch-primary" />
                <span>Executive Case Review: {selectedAppeal.ticketNumber}</span>
              </h3>
              <button
                onClick={() => setSelectedAppeal(null)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                <div className="flex justify-between items-start">
                  <span className="font-bold text-slate-900 text-sm">{selectedAppeal.title}</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-800">
                    {selectedAppeal.type}
                  </span>
                </div>
                <div className="text-slate-600 leading-relaxed">{selectedAppeal.description}</div>
                <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-200">
                  Escalated by: <strong>{selectedAppeal.submittedBy}</strong> ({selectedAppeal.submittedByRole}) • {selectedAppeal.submittedAt}
                </div>
                {selectedAppeal.justificationAttachment && (
                  <div className="text-stitch-gold-700 font-mono text-[11px]">
                    Attached Document: {selectedAppeal.justificationAttachment}
                  </div>
                )}
              </div>

              {selectedAppeal.status !== 'PENDING_DIRECTOR_REVIEW' && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1">
                  <div className="font-bold text-emerald-900">Recorded Executive Determination: {selectedAppeal.status}</div>
                  <div className="text-slate-700">{selectedAppeal.decisionRationale}</div>
                  <div className="text-[10px] text-slate-400">Signed: {selectedAppeal.decidedByDirector} on {selectedAppeal.decisionDate}</div>
                </div>
              )}

              {selectedAppeal.status === 'PENDING_DIRECTOR_REVIEW' && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Director Determination Rationale (Mandatory for Institutional Record)
                  </label>
                  <textarea
                    rows={3}
                    value={decisionNotes}
                    onChange={(e) => setDecisionNotes(e.target.value)}
                    placeholder="Enter formal executive reasoning and conditions..."
                    className="w-full p-3 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-stitch-primary focus:outline-none"
                  />
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-between gap-2 border-t border-slate-100">
              <Button
                variant="outline"
                onClick={() => setSelectedAppeal(null)}
                className="text-xs"
              >
                Close
              </Button>
              {selectedAppeal.status === 'PENDING_DIRECTOR_REVIEW' && (
                <div className="flex gap-2">
                  <Button
                    onClick={() => handleExecuteDecision(selectedAppeal.id, 'REJECTED')}
                    className="bg-rose-600 hover:bg-rose-700 text-white text-xs px-4"
                  >
                    Reject Appeal
                  </Button>
                  <Button
                    onClick={() => handleExecuteDecision(selectedAppeal.id, 'APPROVED')}
                    className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-xs px-5"
                  >
                    Approve Executive Order
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
