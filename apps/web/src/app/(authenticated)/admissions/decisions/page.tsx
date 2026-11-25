'use client';

import React, { useState } from 'react';
import { useAdmissionsStore } from '@/lib/use-admissions-store';
import {
  Award,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Send,
  Users,
  Search,
  Filter,
  ShieldCheck,
  Building,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function AdmissionsDecisionsPage() {
  const { applicants, decideAdmissionOutcome, issueOffer } = useAdmissionsStore();
  const [rejectingAppId, setRejectingAppId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleAccept = (appId: string) => {
    decideAdmissionOutcome(appId, 'Accepted', 'Academic eligibility, entrance score, and capacity confirmed.');
    issueOffer(appId);
    setFeedback(`Candidate ${appId}: this action is not connected to a live service. No offer was issued.`);
    setTimeout(() => setFeedback(null), 3500);
  };

  const handleWaitlist = (appId: string) => {
    decideAdmissionOutcome(appId, 'WaitingList', 'Candidate placed on official waiting list pending seat opening.');
    setFeedback(`Candidate ${appId}: this action is not connected to a live service. No waitlist record was created.`);
    setTimeout(() => setFeedback(null), 3500);
  };

  const handleRejectSubmit = (appId: string) => {
    // Mandated Rejection Reason (UAT-01)
    if (!rejectionReason.trim()) {
      setErrorMsg('Mandatory Rule UAT-01: An official rejection reason must be recorded.');
      return;
    }

    decideAdmissionOutcome(appId, 'Rejected', rejectionReason);
    setFeedback(`Candidate ${appId}: this action is not connected to a live service. No rejection was recorded.`);
    setRejectingAppId(null);
    setRejectionReason('');
    setErrorMsg(null);
    setTimeout(() => setFeedback(null), 3500);
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Outcome Determinations · UC-08 / UAT-01 / IC-10
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Admission Decisions & Offer Issuance
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Render formal admission determinations, extend offers with seat reservations, and audit decision rationales.
          </p>
        </div>
      </div>

      {feedback && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-900 flex items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Decision Modal / Prompt for Rejection */}
      {rejectingAppId && (
        <Card className="p-6 bg-white border border-red-200 rounded-3xl shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-sm font-bold text-red-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              Mandatory Admission Rejection Reason (UAT-01 / UC-08)
            </h3>
            <button
              onClick={() => {
                setRejectingAppId(null);
                setErrorMsg(null);
              }}
              className="text-xs text-slate-400 hover:text-slate-600 font-bold"
            >
              Cancel
            </button>
          </div>

          <p className="text-xs text-slate-600">
            Per institutional requirement UAT-01, an admission rejection requires an authoritative,
            audited rationale (e.g. entrance exam score below statutory cutoff, missing verified transcripts, or seat capacity exhausted).
          </p>

          <textarea
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            rows={3}
            placeholder="Specify official rationale for admission rejection..."
            className="w-full p-3 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-hidden"
          />

          <div className="flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setRejectingAppId(null);
                setErrorMsg(null);
              }}
              className="text-xs rounded-xl"
            >
              Cancel
            </Button>
            <Button
              onClick={() => handleRejectSubmit(rejectingAppId)}
              className="bg-red-700 hover:bg-red-800 text-white rounded-xl text-xs font-bold"
            >
              Confirm Official Rejection
            </Button>
          </div>
        </Card>
      )}

      {/* Candidate Decisions Table */}
      <Card className="bg-white border border-slate-200/80 rounded-3xl overflow-hidden shadow-xs">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-bold uppercase text-[10px]">
            <tr>
              <th className="py-3 px-6">Dossier Ref</th>
              <th className="py-3 px-4">Candidate & Cohort</th>
              <th className="py-3 px-4">Evaluation Scores</th>
              <th className="py-3 px-4">Current Status</th>
              <th className="py-3 px-6 text-right">Decision Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-sans">
            {applicants.map((app) => (
              <tr key={app.id} className="hover:bg-slate-50/80">
                <td className="py-4 px-6 font-mono font-bold text-slate-900">
                  {app.applicationNumber}
                </td>

                <td className="py-4 px-4">
                  <span className="font-bold text-slate-900 block">{app.fullName}</span>
                  <span className="text-[11px] text-slate-500 block">
                    {app.gradeTarget} · {app.streamTarget}
                  </span>
                </td>

                <td className="py-4 px-4">
                  <span className="block text-[11px] text-slate-700">
                    Exam: <strong>{app.entranceExamScore !== undefined ? `${app.entranceExamScore}%` : 'N/A'}</strong>
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    Interview: <strong>{app.interviewScore !== undefined ? `${app.interviewScore}/50` : 'N/A'}</strong>
                  </span>
                </td>

                <td className="py-4 px-4">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      app.status === 'OfferExtended'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : app.status === 'WaitingList'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : app.status === 'Rejected'
                        ? 'bg-red-50 text-red-800 border border-red-200'
                        : 'bg-blue-50 text-blue-800 border border-blue-200'
                    }`}
                  >
                    {app.status}
                  </span>
                  {app.decisionReason && (
                    <span className="text-[10px] text-slate-500 block mt-1 italic max-w-xs truncate" title={app.decisionReason}>
                      {app.decisionReason}
                    </span>
                  )}
                </td>

                <td className="py-4 px-6 text-right">
                  {app.status !== 'OfferExtended' && app.status !== 'Rejected' ? (
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        onClick={() => handleAccept(app.id)}
                        className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-[11px] font-bold rounded-lg px-2.5 py-1"
                      >
                        Accept & Offer
                      </Button>
                      <Button
                        onClick={() => handleWaitlist(app.id)}
                        className="bg-amber-600 text-white hover:bg-amber-700 text-[11px] font-bold rounded-lg px-2.5 py-1"
                      >
                        Waitlist
                      </Button>
                      <Button
                        onClick={() => setRejectingAppId(app.id)}
                        variant="outline"
                        className="text-red-700 border-red-200 hover:bg-red-50 text-[11px] font-bold rounded-lg px-2.5 py-1"
                      >
                        Reject
                      </Button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-400 font-semibold">Decision Rendered</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
