'use client';

import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import Link from '@/components/ui/link';
import {
  Building,
  FolderOpen,
  RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ApplicationFilterBar, useApplicationList } from '@/components/admission/application-filters';
import { invalidateClientCache } from '@/lib/client-cache';
import {
  getReadableAdmissionStatus,
  getAdmissionStatusBadgeClass,
} from '@/lib/admissions-normalize';
import { toast } from '@/lib/toast';

export default function AdmissionsTransfersPage() {
  const list = useApplicationList({ pathway: 'Transfer' });
  const { rows: transfers, isLoading, reload: loadTransfers } = list;
  const [busyApp, setBusyApp] = useState<string | null>(null);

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
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900" title="Grade 10–12 transfers need verified Grade 8 results, prior transcripts and transfer clearance.">
            Transfer applications
          </h1>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadTransfers(false, true)} className="text-xs self-start">
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>


      <ApplicationFilterBar list={list} show={['status', 'grade', 'from', 'to']} />

      <div className="space-y-4">
        {transfers.length === 0 ? (
          <Card className="p-8 text-center text-xs text-slate-500">
            {isLoading ? 'Loading transfer applications...' : list.filters.active ? 'No transfer applications match these filters.' : 'No transfer applications submitted yet.'}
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
                        Clearance: {readable(tr.transferRecord.verificationStatus)}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-600 pt-1 flex items-center gap-2">
                    <Building className="w-3.5 h-3.5 text-slate-500" />
                    <span>
                      From: <strong>{tr.previousSchoolName || 'Not Specified'}</strong> ({tr.lastGradeCompleted || 'Prior Grade'}) → Target: <strong>{tr.targetGrade}</strong>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/admissions/applications/${encodeURIComponent(tr.applicationNumber)}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold"
                  >
                    <FolderOpen className="w-3.5 h-3.5" /> Open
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
