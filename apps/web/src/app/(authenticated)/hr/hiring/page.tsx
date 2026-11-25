'use client';

import React, { useState } from 'react';
import { useHrStore } from '@/lib/use-hr-store';
import {
  Shield,
  Send,
  Award,
  CheckCircle2,
  Clock,
  UserCheck,
  AlertTriangle,
  Building,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function HrHiringDocketPage() {
  const { candidates } = useHrStore();

  const directorQueue = candidates.filter(
    (c) => c.status === 'SelectedForDirector' || c.directorApprovalStatus !== 'PENDING'
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Hiring Governance · UC-40 / BR-021
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Director Hiring Approval Docket
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Transmittal ledger of recommended faculty candidates submitted to the School Director (the designated approving officer) for statutory sign-off.
          </p>
        </div>
      </div>

      {/* Statutory Mandate Notice (BR-021, TC-025) */}
      <Card className="p-5 bg-gradient-to-r from-emerald-50 to-amber-50/60 border border-emerald-200/80 rounded-3xl text-xs text-slate-800 space-y-2">
        <div className="flex items-center gap-2 font-bold text-[#0C3B2E]">
          <Shield className="w-4 h-4 text-emerald-700" />
          <span>Statutory Rule BR-021 / TC-025: Director Exclusive Hiring Prerogative</span>
        </div>
        <p className="text-slate-600 leading-relaxed text-[11px]">
          Under rule BR-021, no teaching appointment contract or user account may be provisioned without
          the explicit recorded authorization of the School Director. The HR Officer prepares candidate dossiers,
          interview scores, and panel notes; the Director confirms final approval.
        </p>
      </Card>

      {/* Docket List */}
      <div className="space-y-4">
        {directorQueue.map((item) => (
          <Card
            key={item.id}
            className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded">
                    {item.applicationCode}
                  </span>
                  <span className="text-sm font-bold text-slate-900">{item.candidateName}</span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      item.directorApprovalStatus === 'APPROVED'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : item.directorApprovalStatus === 'REJECTED'
                        ? 'bg-red-50 text-red-800 border border-red-200'
                        : 'bg-blue-50 text-blue-800 border border-blue-200'
                    }`}
                  >
                    Director Status: {item.directorApprovalStatus}
                  </span>
                </div>

                <p className="text-xs text-slate-600 pt-1">
                  Requisition: <strong>{item.vacancyTitle}</strong> ({item.vacancyCode})
                </p>
              </div>

              <div className="text-right text-xs text-slate-500">
                <span>Interview Score: <strong className="text-[#0C3B2E]">{item.interviewScore}%</strong></span>
                <span className="block text-[11px] text-slate-400">Experience: {item.yearsExperience} Years</span>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 text-xs text-slate-700 flex items-center justify-between">
              <span>Candidate Degree: <strong>{item.degree}</strong></span>
              <span className="text-emerald-800 font-semibold">
                Transmitted by the responsible HR Officer (Awaiting assignment)
              </span>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
