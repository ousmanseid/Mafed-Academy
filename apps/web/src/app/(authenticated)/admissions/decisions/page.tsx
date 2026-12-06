'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  AlertTriangle,
  FolderOpen,
  RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, invalidateClientCache } from '@/lib/client-cache';
import {
  normalizeApplicationRecord,
  NormalizedApplicationRecord,
  getReadableAdmissionStatus,
  getAdmissionStatusBadgeClass,
} from '@/lib/admissions-normalize';

export default function AdmissionsDecisionsPage() {
  const [applicants, setApplicants] = useState<NormalizedApplicationRecord[]>(() => {
    const cached = getCachedSnapshot<{ data?: any[] }>('/api/v1/admissions/applications');
    return Array.isArray(cached?.data) ? cached.data.map(normalizeApplicationRecord) : [];
  });
  const [isLoading, setIsLoading] = useState(
    () => !getCachedSnapshot<{ data?: any[] }>('/api/v1/admissions/applications')?.data,
  );
  const [rejectingAppNumber, setRejectingAppNumber] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadApplications = useCallback(async (silent = false, force = false) => {
    if (!silent) setIsLoading(true);
    try {
      if (force) invalidateClientCache('/api/v1/admissions/applications');
      const { ok, data: json } = await cachedJsonFetch<{ data?: any[] }>(
        '/api/v1/admissions/applications',
        { ttlMs: 15_000, force },
      );
      if (ok && json?.data) {
        setApplicants((json.data as any[]).map(normalizeApplicationRecord));
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadApplications();
  }, [loadApplications]);

  useRealtimeSync(['admissions', 'finance'], () => void loadApplications(true, true));

  const submitDecision = async (appNumber: string, payload: Record<string, any>, successMsg: string) => {
    setErrorMsg(null);
    const res = await fetch(`/api/v1/admissions/applications/${encodeURIComponent(appNumber)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || json?.success === false) {
      setErrorMsg(json?.error?.message || json?.error || 'Failed to record admission decision');
      return false;
    }
    invalidateClientCache('/api/v1/admissions/');
    setFeedback(successMsg);
    await loadApplications(true, true);
    return true;
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Outcome Determinations · Formal Workflow Dispatch
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Admission Decisions &amp; Offer Issuance
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Approve eligible candidates (auto-forwarding to Finance), place candidates on waitlist, or record audited rejections.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadApplications(false, true)} className="text-xs self-start">
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {feedback && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="font-bold">✕</button>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-900 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg(null)} className="font-bold">✕</button>
        </div>
      )}

      {rejectingAppNumber && (
        <Card className="p-6 bg-white border border-red-200 rounded-3xl shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-sm font-bold text-red-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              Mandatory Admission Rejection Reason ({rejectingAppNumber})
            </h3>
            <button
              onClick={() => {
                setRejectingAppNumber(null);
                setErrorMsg(null);
              }}
              className="text-xs text-slate-400 hover:text-slate-600 font-bold"
            >
              Cancel
            </button>
          </div>
          <textarea
            rows={3}
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            placeholder="Record formal reason (minimum 5 characters)..."
            className="w-full p-3 rounded-2xl border border-slate-200 text-xs"
          />
          <div className="flex justify-end">
            <Button
              disabled={rejectionReason.trim().length < 5}
              onClick={async () => {
                const ok = await submitDecision(
                  rejectingAppNumber,
                  { action: 'REJECT', reason: rejectionReason.trim() },
                  `Application ${rejectingAppNumber} formally rejected and applicant notified.`,
                );
                if (ok) {
                  setRejectingAppNumber(null);
                  setRejectionReason('');
                }
              }}
              className="bg-red-700 hover:bg-red-800 text-white rounded-xl text-xs font-bold"
            >
              Confirm Official Rejection
            </Button>
          </div>
        </Card>
      )}

      <Card className="bg-white border border-slate-200/80 rounded-3xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-bold uppercase text-[10px]">
              <tr>
                <th className="py-3 px-6">Dossier Ref</th>
                <th className="py-3 px-4">Candidate &amp; Grade</th>
                <th className="py-3 px-4">Documents</th>
                <th className="py-3 px-4">Current Status</th>
                <th className="py-3 px-6 text-right">Decision Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-sans">
              {applicants.map((app) => {
                const canDecide = ['Submitted', 'UnderReview', 'WaitingList', 'NeedsCorrection'].includes(app.status);
                return (
                  <tr key={app.id} className="hover:bg-slate-50/80">
                    <td className="py-4 px-6 font-mono font-bold text-slate-900">
                      {app.applicationNumber}
                    </td>
                    <td className="py-4 px-4">
                      <span className="font-bold text-slate-900 block">{app.studentFullName}</span>
                      <span className="text-[11px] text-slate-500 block">
                        {app.targetGrade} · {app.streamPreference} ({app.pathway})
                      </span>
                    </td>
                    <td className="py-4 px-4 text-slate-600">
                      {app.documents.filter((d) => d.verificationStatus === 'Verified').length} / {app.documents.length} Verified
                    </td>
                    <td className="py-4 px-4">
                      <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${getAdmissionStatusBadgeClass(app.status)}`}>
                        {getReadableAdmissionStatus(app.status)}
                      </span>
                    </td>
                    <td className="py-4 px-6 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Link
                          href={`/admissions/applications/${encodeURIComponent(app.applicationNumber)}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-bold text-[11px]"
                        >
                          <FolderOpen className="w-3 h-3" /> Open
                        </Link>
                        {canDecide && (
                          <>
                            <Button
                              size="sm"
                              onClick={() =>
                                void submitDecision(
                                  app.applicationNumber,
                                  { action: 'APPROVE', notes: 'Approved by Admission Officer and forwarded to Finance.' },
                                  `Application ${app.applicationNumber} approved and forwarded to Finance.`,
                                )
                              }
                              className="bg-[#0C3B2E] text-white hover:bg-[#07241C] text-[11px] font-bold rounded-lg px-2.5 py-1"
                            >
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              onClick={() =>
                                void submitDecision(
                                  app.applicationNumber,
                                  { action: 'WAITLIST', notes: 'Placed on Admissions Waitlist.' },
                                  `Application ${app.applicationNumber} moved to Waitlist.`,
                                )
                              }
                              className="bg-amber-600 text-white hover:bg-amber-700 text-[11px] font-bold rounded-lg px-2.5 py-1"
                            >
                              Waitlist
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setRejectingAppNumber(app.applicationNumber);
                                setRejectionReason('');
                              }}
                              className="text-red-700 border-red-200 hover:bg-red-50 text-[11px] font-bold rounded-lg px-2.5 py-1"
                            >
                              Reject
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
