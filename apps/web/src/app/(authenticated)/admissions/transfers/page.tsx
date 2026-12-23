'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Building,
  ShieldCheck,
  FolderOpen,
  RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, invalidateClientCache, expireClientCache } from '@/lib/client-cache';
import {
  normalizeApplicationRecord,
  NormalizedApplicationRecord,
  getReadableAdmissionStatus,
  getAdmissionStatusBadgeClass,
} from '@/lib/admissions-normalize';
import { toast } from '@/lib/toast';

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
  const [busyApp, setBusyApp] = useState<string | null>(null);

  const loadTransfers = useCallback(async (silent = false, force = false) => {
    if (!silent) setIsLoading(true);
    try {
      const url = '/api/v1/admissions/applications?pathway=Transfer';
      if (force) expireClientCache(url);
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
    if (busyApp) return;
    setBusyApp(appNumber);
    try {
      const res = await fetch(`/api/v1/admissions/applications/${encodeURIComponent(appNumber)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success !== false) {
        invalidateClientCache('/api/v1/admissions/');
        toast.success(msg);
        await loadTransfers(true, true);
      } else {
        toast.error(`${json?.error?.message || json?.error || 'Action failed'}`);
      }
    } finally {
      setBusyApp(null);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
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

      <Card className="p-5 bg-gradient-to-r from-[#F2F4FA] to-blue-50/60 border border-emerald-200/80 rounded-3xl text-xs text-slate-800 space-y-2">
        <div className="flex items-center gap-2 font-bold text-[#0B1843]">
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
                    <span className="font-mono text-xs font-bold text-[#0B1843] bg-[#F2F4FA] border border-[#D4DCF0] px-2.5 py-0.5 rounded">
                      {tr.applicationNumber}
                    </span>
                    <span className="text-sm font-bold text-slate-900">{tr.studentFullName}</span>
                    <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${getAdmissionStatusBadgeClass(tr.status)}`}>
                      {getReadableAdmissionStatus(tr.status)}
                    </span>
                    {tr.transferRecord && (
                      <span
                        className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                          tr.transferRecord.verificationStatus === 'Verified'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : tr.transferRecord.verificationStatus === 'Rejected'
                            ? 'bg-rose-50 text-rose-800 border-rose-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        Clearance: {tr.transferRecord.verificationStatus}
                      </span>
                    )}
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
                  {['Submitted', 'UnderReview', 'WaitingList'].includes(tr.status) &&
                    (!tr.transferRecord ||
                      tr.transferRecord.verificationStatus !== 'Verified' ||
                      tr.documents.some((d) => d.verificationStatus !== 'Verified')) && (
                      <Button
                        disabled={busyApp === tr.applicationNumber}
                        onClick={() =>
                          void runAction(
                            tr.applicationNumber,
                            { action: 'VERIFY_DOCUMENTS', notes: 'Transfer clearance & transcripts verified.' },
                            `Transfer documents & clearance for ${tr.applicationNumber} marked Verified.`,
                          )
                        }
                        className="bg-[#0B1843] text-white hover:bg-[#07102E] text-xs font-bold rounded-xl px-3.5 py-1.5"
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
