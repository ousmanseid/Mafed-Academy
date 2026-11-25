'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  Lock,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';

interface LiveCampaign {
  id: string;
  name: string;
  academicYear?: string;
  status: string;
  startsAt?: string;
  endsAt?: string;
  seatQuotaJson?: Record<string, any>;
}

export default function AdmissionsCampaignsPage() {
  const [campaigns, setCampaigns] = useState<LiveCampaign[]>([]);
  const [appCount, setAppCount] = useState(0);
  const [approvedCount, setApprovedCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadCampaigns = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const [statusRes, campRes, appsRes] = await Promise.all([
        fetch('/api/v1/admissions/status', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('/api/v1/admissions/campaigns', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('/api/v1/admissions/applications', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);

      const rawList = Array.isArray(campRes?.data)
        ? campRes.data
        : Array.isArray(campRes)
        ? campRes
        : statusRes?.campaign
        ? [statusRes.campaign]
        : [];
      setCampaigns(rawList);

      const apps = Array.isArray(appsRes?.data) ? appsRes.data : [];
      setAppCount(apps.length);
      setApprovedCount(
        apps.filter((a: any) =>
          ['ApprovedByAdmissions', 'PaymentVerified', 'Enrolled'].includes(a.status),
        ).length,
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCampaigns();
  }, [loadCampaigns]);

  useRealtimeSync(['admissions'], () => void loadCampaigns(true));

  const handleToggleStatus = async (camp: LiveCampaign) => {
    const endpoint =
      camp.status === 'Active'
        ? `/api/v1/admissions/campaigns/${encodeURIComponent(camp.id)}/close`
        : `/api/v1/admissions/campaigns/${encodeURIComponent(camp.id)}/activate`;

    const res = await fetch(endpoint, { method: 'POST', credentials: 'include' });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success !== false) {
      setFeedback(
        camp.status === 'Active'
          ? `Admission campaign "${camp.name}" closed in PostgreSQL.`
          : `Admission campaign "${camp.name}" activated and opened for public intake.`,
      );
      await loadCampaigns(true);
    } else {
      setFeedback(`Error: ${json?.error?.message || json?.error || 'Could not toggle campaign status'}`);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Campaign Governance · Live Cycle Control
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Admission Campaign Operations &amp; Seat Capacity
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Monitor active institutional admission cycles and manage intake campaign open/close status.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadCampaigns(false)} className="text-xs self-start">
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

      <Card className="p-5 bg-gradient-to-r from-emerald-50 to-amber-50/50 border border-emerald-200/80 rounded-3xl text-xs text-slate-800 space-y-2">
        <div className="flex items-center gap-2 font-bold text-[#0C3B2E]">
          <ShieldCheck className="w-4 h-4 text-emerald-700" />
          <span>Institutional Admission Cycle Policy</span>
        </div>
        <p className="text-slate-600 leading-relaxed text-[11px]">
          Activating an admission campaign opens the public online application wizard for new and transfer students. Closing the campaign pauses new intake while existing applications continue processing.
        </p>
      </Card>

      <div className="space-y-6">
        {campaigns.length === 0 ? (
          <Card className="p-8 text-center text-xs text-slate-500">
            {isLoading ? 'Loading campaigns from database...' : 'No admission campaigns found.'}
          </Card>
        ) : (
          campaigns.map((camp) => {
            const seatQuotaTotal = camp.seatQuotaJson
              ? Object.values(camp.seatQuotaJson).reduce((acc: number, v: any) => acc + Number(v || 0), 0)
              : 0;
            return (
              <Card key={camp.id} className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded">
                        {camp.id.slice(0, 8)}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          camp.status === 'Active'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {camp.status.toUpperCase()}
                      </span>
                    </div>
                    <h2 className="text-lg font-serif font-black text-slate-900 mt-2">{camp.name}</h2>
                  </div>

                  <Button
                    onClick={() => void handleToggleStatus(camp)}
                    className={`rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer shadow-xs ${
                      camp.status === 'Active'
                        ? 'bg-red-700 hover:bg-red-800 text-white'
                        : 'bg-[#0C3B2E] hover:bg-[#0C3B2E]/90 text-white'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5 text-[#D99B26]" />
                    <span>{camp.status === 'Active' ? 'Close Campaign' : 'Open Campaign'}</span>
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Configured Seat Quota
                    </span>
                    <span className="text-xl font-bold font-serif text-slate-900 mt-1 block">
                      {seatQuotaTotal > 0 ? `${seatQuotaTotal} Seats` : 'Dynamic Section Capacity'}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Applications Received
                    </span>
                    <span className="text-xl font-bold font-serif text-slate-900 mt-1 block">
                      {appCount} Dossiers
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Approved / Verified / Enrolled
                    </span>
                    <span className="text-xl font-bold font-serif text-emerald-700 mt-1 block">
                      {approvedCount} Applicants
                    </span>
                  </div>
                </div>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
