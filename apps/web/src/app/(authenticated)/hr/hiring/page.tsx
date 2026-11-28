'use client';

import React from 'react';
import { useHrStore } from '@/lib/use-hr-store';
import {
  Award,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  Building,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';

export default function HrHiringDocketPage() {
  const { hiringDocket, loading, error } = useHrStore();

  const offeredCount = hiringDocket.filter((c) => c.status === 'Offered').length;
  const pendingCount = hiringDocket.filter((c) => c.status === 'SelectedForDirector').length;

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Director Approval Tracking · BR-021 Governance
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Hiring Docket &amp; Executive Approvals
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Live recruitment submissions awaiting or resolved by the School Director. HR cannot self-approve final hiring decisions.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl text-xs font-bold text-amber-800 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#D99B26]" />
            <span>BR-021 Enforced: Director Sole Sign-Off</span>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Director Queue Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-5 bg-white border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Pending Director Review</p>
            <p className="text-2xl font-serif font-black text-slate-900 mt-1">{pendingCount}</p>
          </div>
          <Clock className="w-6 h-6 text-[#D99B26]" />
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Director Approved Offers</p>
            <p className="text-2xl font-serif font-black text-emerald-700 mt-1">{offeredCount}</p>
          </div>
          <CheckCircle2 className="w-6 h-6 text-emerald-600" />
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Submitted Dossiers</p>
            <p className="text-2xl font-serif font-black text-slate-900 mt-1">{hiringDocket.length}</p>
          </div>
          <Award className="w-6 h-6 text-[#0C3B2E]" />
        </Card>
      </div>

      {/* Director Queue Items */}
      <div className="space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 flex items-center gap-2">
          <Award className="w-4 h-4 text-[#0C3B2E]" />
          <span>Submitted Hiring Dossiers</span>
        </h2>

        {loading && hiringDocket.length === 0 ? (
          <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
            <span>Loading Director hiring docket from database...</span>
          </Card>
        ) : hiringDocket.length === 0 ? (
          <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
            No candidates are currently queued in the Director Hiring Docket. Shortlist and submit an evaluated applicant first.
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {hiringDocket.map((item) => (
              <Card key={item.id} className="p-5 bg-white border-slate-200 shadow-sm">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-[#0C3B2E] text-white flex items-center justify-center font-serif font-black text-lg shrink-0">
                      {item.candidateName.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-bold text-slate-900">{item.candidateName}</h3>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${item.status === 'Offered'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : item.status === 'Rejected'
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                        >
                          {item.status === 'Offered'
                            ? 'Approved & Offered by Director'
                            : item.status === 'Rejected'
                              ? 'Rejected by Director'
                              : 'Pending Director Approval'}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-slate-600 mt-1">
                        Applied Role: <strong className="text-slate-900">{item.vacancyTitle}</strong> · Evaluation Score:{' '}
                        {item.interviewScore !== undefined ? `${item.interviewScore}/100` : 'Evaluated'}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 mt-2">
                        <span className="flex items-center gap-1">
                          <Building className="w-3.5 h-3.5 text-slate-400" /> {item.department || 'Academic Department'}
                        </span>
                        {item.decidedAt && (
                          <span className="flex items-center gap-1 text-slate-600">
                            <Clock className="w-3.5 h-3.5" /> Decided {new Date(item.decidedAt).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                      {item.decisionReason && (
                        <p className="text-xs text-slate-600 mt-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                          <strong>Director Decision Note:</strong> {item.decisionReason}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {item.status === 'Offered' ? (
                      <div className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Authorized for Onboarding</span>
                      </div>
                    ) : item.status === 'Rejected' ? (
                      <div className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-xl flex items-center gap-1.5">
                        <XCircle className="w-4 h-4" />
                        <span>Declined by Director</span>
                      </div>
                    ) : (
                      <div className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl flex items-center gap-1.5">
                        <Clock className="w-4 h-4" />
                        <span>Awaiting Director Action (/director)</span>
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
