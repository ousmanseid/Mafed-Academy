'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  Lock,
  Power,
  Plus,
  RefreshCw,
  ShieldCheck,
  Unlock,
  XCircle,
  Calendar,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { useAdmissionStatus } from '@/lib/admissions';
import { cachedJsonFetch, invalidateClientCache } from '@/lib/client-cache';

interface LiveCampaign {
  id: string;
  name: string;
  academicYearId?: string;
  academicYear?: string;
  status: 'Draft' | 'Active' | 'Closed' | string;
  opensAt?: string;
  closesAt?: string;
  startsAt?: string;
  endsAt?: string;
  applicationCount?: number;
  seatQuotaJson?: Record<string, any>;
}

interface AcademicYearOption {
  id: string;
  code: string;
  name: string;
  status: string;
  isCurrent: boolean;
}

export default function AdmissionsCampaignsPage() {
  const { isOpen: isAdmissionOpen, refresh: refreshGlobalStatus } = useAdmissionStatus();
  const [campaigns, setCampaigns] = useState<LiveCampaign[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYearOption[]>([]);
  const [appCount, setAppCount] = useState(0);
  const [approvedCount, setApprovedCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('2026/2027 Student Admissions');
  const [newYearId, setNewYearId] = useState('');
  const [newOpensAt, setNewOpensAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [newClosesAt, setNewClosesAt] = useState(() =>
    new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  );
  const [activateOnCreate, setActivateOnCreate] = useState(true);

  const loadCampaigns = useCallback(async (silent = false, force = false) => {
    if (!silent) setIsLoading(true);
    try {
      if (force) invalidateClientCache('/api/v1/admissions/');
      const [statusOut, campOut, appsOut, yearsOut] = await Promise.all([
        cachedJsonFetch<any>('/api/v1/admissions/status', { ttlMs: 15_000, force }).catch(() => null),
        cachedJsonFetch<any>('/api/v1/admissions/campaigns', { ttlMs: 15_000, force }).catch(() => null),
        cachedJsonFetch<any>('/api/v1/admissions/applications', { ttlMs: 15_000, force }).catch(() => null),
        cachedJsonFetch<any>('/api/v1/academics/years', { ttlMs: 60_000, force }).catch(() => null),
      ]);
      const statusRes = statusOut?.ok ? statusOut.data : null;
      const campRes = campOut?.ok ? campOut.data : null;
      const appsRes = appsOut?.ok ? appsOut.data : null;
      const yearsRes = yearsOut?.ok ? yearsOut.data : null;

      const rawList = Array.isArray(campRes?.data)
        ? campRes.data
        : Array.isArray(campRes)
          ? campRes
          : statusRes?.latestCampaign
            ? [statusRes.latestCampaign]
            : statusRes?.campaign
              ? [statusRes.campaign]
              : [];
      setCampaigns(rawList);

      const yearsList: AcademicYearOption[] = Array.isArray(yearsRes?.data)
        ? yearsRes.data
        : Array.isArray(yearsRes)
          ? yearsRes
          : [];
      setAcademicYears(yearsList);
      setNewYearId((prev) => {
        if (prev && yearsList.some((y) => y.id === prev)) return prev;
        const curr = yearsList.find((y) => y.isCurrent) || yearsList[0];
        return curr?.id || '';
      });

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

  useRealtimeSync(['admissions'], () => {
    void loadCampaigns(true, true);
    void refreshGlobalStatus();
  });

  const handleGlobalSwitch = async (nextOpen: boolean) => {
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/v1/admissions/campaigns/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ open: nextOpen }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success !== false) {
        setFeedback({
          type: 'success',
          text:
            json?.message ||
            (nextOpen
              ? 'Public admissions intake is now ON.'
              : 'Public admissions intake has been turned OFF.'),
        });
        invalidateClientCache('/api/v1/admissions/');
        await Promise.all([loadCampaigns(true, true), refreshGlobalStatus()]);
      } else {
        setFeedback({
          type: 'error',
          text: json?.error?.message || json?.error || json?.message || 'Unable to toggle admissions intake.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (camp: LiveCampaign) => {
    setIsSubmitting(true);
    setFeedback(null);
    const isCurrentlyActive = camp.status === 'Active';
    const endpoint = isCurrentlyActive
      ? `/api/v1/admissions/campaigns/${encodeURIComponent(camp.id)}/close`
      : `/api/v1/admissions/campaigns/${encodeURIComponent(camp.id)}/activate`;

    try {
      const res = await fetch(endpoint, { method: 'POST', credentials: 'include' });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success !== false) {
        setFeedback({
          type: 'success',
          text: isCurrentlyActive
            ? `Admission campaign "${camp.name}" turned OFF (Closed) in PostgreSQL.`
            : `Admission campaign "${camp.name}" turned ON and opened for public intake.`,
        });
        invalidateClientCache('/api/v1/admissions/');
        await Promise.all([loadCampaigns(true, true), refreshGlobalStatus()]);
      } else {
        setFeedback({
          type: 'error',
          text: json?.error?.message || json?.error || 'Could not toggle campaign status.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newOpensAt || !newClosesAt) {
      setFeedback({ type: 'error', text: 'Please fill in Campaign Name, Open Date, and Close Date.' });
      return;
    }

    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/v1/admissions/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          academicYearId: newYearId || undefined,
          name: newName.trim(),
          opensAt: `${newOpensAt}T00:00:00.000Z`,
          closesAt: `${newClosesAt}T23:59:59.999Z`,
          activateImmediately: activateOnCreate,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success !== false) {
        setFeedback({
          type: 'success',
          text: activateOnCreate
            ? `Campaign "${newName.trim()}" created and turned ON immediately.`
            : `Campaign "${newName.trim()}" created in Draft state.`,
        });
        setShowCreateForm(false);
        invalidateClientCache('/api/v1/admissions/');
        await Promise.all([loadCampaigns(true, true), refreshGlobalStatus()]);
      } else {
        setFeedback({
          type: 'error',
          text: json?.error?.message || json?.error || 'Failed to create admission campaign.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Campaign Governance · Live Cycle Control
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Admission Campaign Operations &amp; Intake Control
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Create admission cycles and switch public online student applications ON or OFF anytime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowCreateForm((v) => !v)}
            className="text-xs border-[#0C3B2E] text-[#0C3B2E]"
          >
            <Plus className="w-3.5 h-3.5 mr-1" /> New Campaign
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void loadCampaigns(false, true);
              void refreshGlobalStatus();
            }}
            className="text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-2xl text-xs flex items-center justify-between border ${feedback.type === 'error'
            ? 'bg-rose-50 border-rose-200 text-rose-900'
            : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {feedback.type === 'error' ? (
              <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="font-bold ml-4">
            ✕
          </button>
        </div>
      )}

      {/* One-Click Master ON / OFF Switch */}
      <Card
        className={`p-5 rounded-3xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${isAdmissionOpen
          ? 'bg-gradient-to-r from-emerald-50 to-amber-50/40 border-emerald-300'
          : 'bg-slate-50 border-slate-300'
          }`}
      >
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <ShieldCheck
              className={`w-4 h-4 ${isAdmissionOpen ? 'text-emerald-700' : 'text-slate-600'}`}
            />
            <span className="text-sm font-bold text-slate-900">
              Public Application Portal Status:{' '}
              <span className={isAdmissionOpen ? 'text-emerald-700' : 'text-rose-700'}>
                {isAdmissionOpen ? 'ON (OPEN — Accepting Applications)' : 'OFF (CLOSED)'}
              </span>
            </span>
          </div>
          <p className="text-slate-600 text-[11px] leading-relaxed max-w-2xl">
            Turning admissions <strong>ON</strong> opens the public Apply portal and re-activates the
            most recent campaign (or creates one for the active Academic Year). Turning admissions{' '}
            <strong>OFF</strong> pauses new submissions without affecting existing applicant dossiers.
          </p>
        </div>

        <Button
          type="button"
          disabled={isSubmitting}
          onClick={() => void handleGlobalSwitch(!isAdmissionOpen)}
          className={`rounded-xl px-5 py-2.5 text-xs font-bold flex items-center gap-2 shrink-0 cursor-pointer shadow-xs ${isAdmissionOpen
            ? 'bg-rose-700 hover:bg-rose-800 text-white'
            : 'bg-[#0C3B2E] hover:bg-[#0C3B2E]/90 text-white'
            }`}
        >
          <Power className="w-4 h-4 text-[#D99B26]" />
          <span>
            {isSubmitting
              ? 'Updating...'
              : isAdmissionOpen
                ? 'Turn Admissions OFF'
                : 'Turn Admissions ON'}
          </span>
        </Button>
      </Card>

      {/* Create Campaign Form */}
      {showCreateForm && (
        <Card className="p-6 bg-white border border-slate-200 rounded-3xl shadow-xs">
          <h2 className="text-sm font-bold text-[#0C3B2E] mb-4 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#D99B26]" />
            <span>Create New Admission Campaign</span>
          </h2>
          <form onSubmit={(e) => void handleCreateCampaign(e)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="space-y-1">
              <label className="font-bold text-slate-700">Campaign Name</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full p-2 rounded-lg border border-slate-300"
                placeholder="e.g., 2026/2027 Regular Admissions"
              />
            </div>

            <div className="space-y-1">
              <label className="font-bold text-slate-700">Academic Year</label>
              <select
                value={newYearId}
                onChange={(e) => setNewYearId(e.target.value)}
                className="w-full p-2 rounded-lg border border-slate-300 bg-white"
              >
                {academicYears.length === 0 ? (
                  <option value="">Active Academic Year (Auto)</option>
                ) : (
                  academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name} ({y.code}){y.isCurrent ? ' · Current' : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-bold text-slate-700">Opens At</label>
              <input
                type="date"
                required
                value={newOpensAt}
                onChange={(e) => setNewOpensAt(e.target.value)}
                className="w-full p-2 rounded-lg border border-slate-300"
              />
            </div>

            <div className="space-y-1">
              <label className="font-bold text-slate-700">Closes At</label>
              <input
                type="date"
                required
                value={newClosesAt}
                onChange={(e) => setNewClosesAt(e.target.value)}
                className="w-full p-2 rounded-lg border border-slate-300"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={activateOnCreate}
                  onChange={(e) => setActivateOnCreate(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span className="font-semibold">Turn ON immediately after creation</span>
              </label>

              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowCreateForm(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isSubmitting}
                  className="bg-[#0C3B2E] hover:bg-[#0C3B2E]/90 text-white text-xs"
                >
                  {isSubmitting ? 'Saving...' : 'Create Campaign'}
                </Button>
              </div>
            </div>
          </form>
        </Card>
      )}

      {/* Campaigns List */}
      <div className="space-y-5">
        {campaigns.length === 0 ? (
          <Card className="p-8 text-center text-xs text-slate-500 space-y-3">
            <p>
              {isLoading
                ? 'Loading campaigns from database...'
                : 'No admission campaigns exist yet. Click "Turn Admissions ON" or "New Campaign" above to open intake.'}
            </p>
          </Card>
        ) : (
          campaigns.map((camp) => {
            const seatQuotaTotal = camp.seatQuotaJson
              ? Object.values(camp.seatQuotaJson).reduce(
                (acc: number, v: any) => acc + Number(v || 0),
                0,
              )
              : 0;
            const openDate = camp.opensAt || camp.startsAt;
            const closeDate = camp.closesAt || camp.endsAt;

            return (
              <Card
                key={camp.id}
                className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded">
                        {camp.id.slice(0, 8)}
                      </span>
                      {camp.academicYear && (
                        <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                          {camp.academicYear}
                        </span>
                      )}
                      <span
                        className={`text-[10px] font-bold px-2.5 py-0.5 rounded ${camp.status === 'Active'
                          ? 'bg-emerald-100 text-emerald-800'
                          : camp.status === 'Closed'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                          }`}
                      >
                        {camp.status.toUpperCase()}
                      </span>
                    </div>
                    <h2 className="text-lg font-serif font-black text-slate-900 mt-2">{camp.name}</h2>
                    {openDate && closeDate && (
                      <p className="text-[11px] text-slate-500 mt-1">
                        Window: {new Date(openDate).toLocaleDateString()} &mdash;{' '}
                        {new Date(closeDate).toLocaleDateString()}
                      </p>
                    )}
                  </div>

                  <Button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void handleToggleStatus(camp)}
                    className={`rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer shadow-xs ${camp.status === 'Active'
                      ? 'bg-rose-700 hover:bg-rose-800 text-white'
                      : 'bg-[#0C3B2E] hover:bg-[#0C3B2E]/90 text-white'
                      }`}
                  >
                    {camp.status === 'Active' ? (
                      <>
                        <Lock className="w-3.5 h-3.5 text-[#D99B26]" />
                        <span>Turn OFF (Close Campaign)</span>
                      </>
                    ) : (
                      <>
                        <Unlock className="w-3.5 h-3.5 text-[#D99B26]" />
                        <span>Turn ON (Open Campaign)</span>
                      </>
                    )}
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
                      {camp.applicationCount ?? appCount} Dossiers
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
