'use client';

import React, { useState } from 'react';
import { useAdmissionsStore } from '@/lib/use-admissions-store';
import {
  Calendar,
  CheckCircle2,
  Lock,
  Plus,
  Users,
  Building,
  ShieldCheck,
  AlertCircle,
  Clock,
  Award,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export default function AdmissionsCampaignsPage() {
  const { campaigns, updateCampaignStatus } = useAdmissionsStore();
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleToggleStatus = (campaignId: string, currentStatus: string) => {
    const nextStatus = currentStatus === 'Active' ? 'Closed' : 'Active';
    updateCampaignStatus(campaignId, nextStatus);
    setFeedback(`Campaign: this action is not connected to a live service. No status was changed.`);
    setTimeout(() => setFeedback(null), 3500);
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Campaign Governance · REQ-ADM-01 / C-23 / BR-001
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Admission Campaign Operations & Seat Capacity
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Configure, monitor, and operate dated institutional admission cycles approved by the School Director.
          </p>
        </div>
      </div>

      {feedback && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Director Policy Approval Notice (C-23) */}
      <Card className="p-5 bg-gradient-to-r from-emerald-50 to-amber-50/50 border border-emerald-200/80 rounded-3xl text-xs text-slate-800 space-y-2">
        <div className="flex items-center gap-2 font-bold text-[#0C3B2E]">
          <ShieldCheck className="w-4 h-4 text-emerald-700" />
          <span>Governance Rule C-23: Director Policy Approval & Officer Operation</span>
        </div>
        <p className="text-slate-600 leading-relaxed text-[11px]">
          Under institutional regulation C-23, admission campaign dates, eligibility criteria, and maximum
          seat capacities are chartered and sealed by the <strong>School Director (ACT-03)</strong>. The{' '}
          <strong>Admission Officer (ACT-05)</strong> maintains daily campaign operations, applicant intake triage,
          and offer dispatch.
        </p>
      </Card>

      {/* Campaigns List */}
      <div className="space-y-6">
        {campaigns.map((camp) => (
          <Card
            key={camp.id}
            className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded">
                    {camp.campaignCode}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      camp.status === 'Active'
                        ? 'bg-emerald-100 text-emerald-800'
                        : camp.status === 'Closed'
                        ? 'bg-slate-100 text-slate-600'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {camp.status.toUpperCase()}
                  </span>
                  <span className="text-[11px] font-bold text-slate-500 bg-slate-50 px-2 py-0.5 rounded border border-slate-100">
                    AY {camp.academicYear}
                  </span>
                </div>
                <h2 className="text-lg font-serif font-black text-slate-900 mt-2">
                  {camp.title}
                </h2>
              </div>

              <div className="flex items-center gap-3">
                <Button
                  onClick={() => handleToggleStatus(camp.id, camp.status)}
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
            </div>

            {/* Campaign Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Total Seat Capacity
                </span>
                <span className="text-xl font-bold font-serif text-slate-900 mt-1 block">
                  {camp.totalSeatCapacity} Seats
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Applications Received
                </span>
                <span className="text-xl font-bold font-serif text-slate-900 mt-1 block">
                  {camp.totalApplicationsCount} Dossiers
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Offers Extended
                </span>
                <span className="text-xl font-bold font-serif text-emerald-700 mt-1 block">
                  {camp.allocatedOffersCount} Offers
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Capacity Realized
                </span>
                <span className="text-xl font-bold font-serif text-slate-900 mt-1 block">
                  {((camp.allocatedOffersCount / camp.totalSeatCapacity) * 100).toFixed(1)}%
                </span>
              </div>
            </div>

            {/* Target Grades & Policy Sign-off Footer */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs text-slate-500">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-semibold text-slate-700">Covered Cohorts:</span>
                {camp.targetGrades.map((g, idx) => (
                  <span
                    key={idx}
                    className="bg-slate-100 px-2 py-0.5 rounded text-[11px] font-semibold text-slate-700"
                  >
                    {g}
                  </span>
                ))}
              </div>

              <div className="text-right text-[11px]">
                <span>Director Policy Clearance: <strong>{camp.directorApprovedBy}</strong></span>
                <span className="block text-slate-400">Approved Date: {camp.directorApprovedDate}</span>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
