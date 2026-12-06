'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Building,
  CheckCircle2,
  ShieldCheck,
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

export default function AdmissionsTransfersPage() {
  const [transfers, setTransfers] = useState<NormalizedApplicationRecord[]>(() => {
    const cached = getCachedSnapshot<{ data?: any[] }>('/api/v1/admissions/applications?pathway=Transfer');
    return Array.isArray(cached?.data)
      ? cached.data.map(normalizeApplicationRecord).filter((a) => a.pathway.toLowerCase() === 'transfer')
      : [];
  });
  const [isLoading, setIsLoading] = useState(
    () => !getCachedSnapshot<{ data?: any[] }>('/api/v1/admissions/applications?pathway=Transfer')?.data,
  );
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadTransfers = useCallback(async (silent = false, force = false) => {
    if (!silent) setIsLoading(true);
    try {
      const url = '/api/v1/admissions/applications?pathway=Transfer';
      if (force) invalidateClientCache(url);
      const { ok, data: json } = await cachedJsonFetch<{ data?: any[] }>(url, {
        ttlMs: 15_000,
        force,
      });
      if (ok && json?.data) {
        const list = (json.data as any[])
          .map(normalizeApplicationRecord)
          .filter((a) => a.pathway.toLowerCase() === 'transfer');
        setTransfers(list);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTransfers();
  }, [loadTransfers]);

  useRealtimeSync(['admissions'], () => void loadTransfers(true, true));

  const runAction = async (appNumber: string, payload: Record<string, any>, msg: string) => {
    const res = await fetch(`/api/v1/admissions/applications/${encodeURIComponent(appNumber)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success !== false) {
      invalidateClientCache('/api/v1/admissions/');
      setFeedback(msg);
      await loadTransfers(true, true);
    } else {
      setFeedback(`Error: ${json?.error?.message || json?.error || 'Action failed'}`);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Transfer Governance · Grade 10+ Intake
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Transfer Admissions &amp; Prior School Clearance
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Inspect Grade 8 Ministry certificates, prior secondary transcripts, and inter-school transfer clearance documents.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadTransfers(false, true)} className="text-xs self-start">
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

      <Card className="p-5 bg-gradient-to-r from-emerald-50 to-blue-50/60 border border-emerald-200/80 rounded-3xl text-xs text-slate-800 space-y-2">
        <div className="flex items-center gap-2 font-bold text-[#0C3B2E]">
          <ShieldCheck className="w-4 h-4 text-emerald-700" />
          <span>Transfer Verification Rule</span>
        </div>
        <p className="text-slate-600 leading-relaxed text-[11px]">
          Transfer students entering Grade 10, 11, or 12 require verified Grade 8 Ministry results, prior school transcripts, and transfer clearance before Registrar matriculates and enters historical Semester 1 &amp; 2 numerical records.
        </p>
      </Card>

      <div className="space-y-4">
        {transfers.length === 0 ? (
          <Card className="p-8 text-center text-xs text-slate-500">
            {isLoading ? 'Loading transfer applications...' : 'No transfer applications submitted yet.'}
          </Card>
        ) : (
          transfers.map((tr) => (
            <Card key={tr.id} className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded">
                      {tr.applicationNumber}
                    </span>
                    <span className="text-sm font-bold text-slate-900">{tr.studentFullName}</span>
                    <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${getAdmissionStatusBadgeClass(tr.status)}`}>
                      {getReadableAdmissionStatus(tr.status)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 pt-1 flex items-center gap-2">
                    <Building className="w-3.5 h-3.5 text-slate-400" />
                    <span>
                      Originating School: <strong>{tr.previousSchoolName || 'Not Specified'}</strong> ({tr.lastGradeCompleted || 'Prior Grade'}) → Target: <strong>{tr.targetGrade}</strong>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/admissions/applications/${encodeURIComponent(tr.applicationNumber)}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold"
                  >
                    <FolderOpen className="w-3.5 h-3.5" /> Open Dossier
                  </Link>
                  {['Submitted', 'UnderReview'].includes(tr.status) && (
                    <Button
                      onClick={() =>
                        void runAction(
                          tr.applicationNumber,
                          { action: 'VERIFY_DOCUMENTS', notes: 'Transfer clearance & transcripts verified.' },
                          `Transfer documents for ${tr.applicationNumber} marked Verified.`,
                        )
                      }
                      className="bg-[#0C3B2E] text-white hover:bg-[#07241C] text-xs font-bold rounded-xl px-3.5 py-1.5"
                    >
                      Verify Transfer Docs
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
