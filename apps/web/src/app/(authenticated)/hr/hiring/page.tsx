'use client';

import React, { useState } from 'react';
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
  UserCheck,
  Send,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function HrHiringDocketPage() {
  const {
    hiringDocket,
    loading,
    error,
    issueEmploymentOffer,
    onboardHiredCandidate,
  } = useHrStore();

  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [offerSalary, setOfferSalary] = useState(25000);
  const [offerStartDate, setOfferStartDate] = useState(
    new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0]!,
  );

  const approvedCount = hiringDocket.filter((c) =>
    ['Approved', 'OfferIssued', 'OfferAccepted', 'Hired', 'Offered'].includes(c.status),
  ).length;
  const pendingCount = hiringDocket.filter((c) =>
    ['AwaitingDirectorApproval', 'SelectedForDirector', 'RecommendedForHiring'].includes(c.status),
  ).length;

  const handleIssueOffer = async (appId: string) => {
    setBusyId(appId);
    setActionError(null);
    try {
      const res = await issueEmploymentOffer(appId, {
        salaryEtb: Number(offerSalary),
        contractType: 'Permanent',
        startDate: offerStartDate,
      });
      const emailMsg = res?.emailDelivery?.sent
        ? 'Offer email delivered.'
        : `Offer recorded (${res?.emailDelivery?.status || 'SMTP not configured'}).`;
      setFeedback(`Employment offer issued. ${emailMsg}`);
      setTimeout(() => setFeedback(null), 5000);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to issue offer.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOnboard = async (appId: string) => {
    setBusyId(appId);
    setActionError(null);
    try {
      const res = await onboardHiredCandidate(appId);
      setFeedback(
        `Onboarded employee ${res?.employee?.employeeCode} with PendingActivation account (${res?.username}). Email status: ${res?.emailDelivery?.status}.`,
      );
      setTimeout(() => setFeedback(null), 6000);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to onboard hired candidate.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Director Approval Tracking · BR-021 Governance
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Hiring Docket &amp; Offer Management
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Track Director hiring sign-offs, issue formal offers after approval, and onboard candidates upon acceptance.
          </p>
        </div>

        <div className="bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl text-xs font-bold text-amber-800 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#D99B26]" />
          <span>BR-021 Enforced: Director Sole Sign-Off</span>
        </div>
      </div>

      {(error || actionError) && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{actionError || error}</span>
        </div>
      )}

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-emerald-800">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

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
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Director Approved / Offers / Hired</p>
            <p className="text-2xl font-serif font-black text-emerald-700 mt-1">{approvedCount}</p>
          </div>
          <CheckCircle2 className="w-6 h-6 text-emerald-600" />
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Hiring Dossiers</p>
            <p className="text-2xl font-serif font-black text-slate-900 mt-1">{hiringDocket.length}</p>
          </div>
          <Award className="w-6 h-6 text-[#0C3B2E]" />
        </Card>
      </div>

      <div className="space-y-4">
        {loading && hiringDocket.length === 0 ? (
          <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
            <span>Loading Director hiring docket from database...</span>
          </Card>
        ) : hiringDocket.length === 0 ? (
          <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
            No candidates are currently queued in the Director Hiring Docket.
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
                        <span className="font-mono text-[10px] font-bold text-[#0C3B2E] bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                          {item.applicationCode}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 border border-slate-200">
                          {item.status}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-slate-600 mt-1">
                        Role: <strong className="text-slate-900">{item.vacancyTitle}</strong> · Evaluation Score:{' '}
                        {item.interviewScore !== undefined ? `${item.interviewScore}/100` : 'Evaluated'}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 mt-1">
                        <span className="flex items-center gap-1">
                          <Building className="w-3.5 h-3.5 text-slate-400" /> {item.department || 'Academic Department'}
                        </span>
                        {item.hiredEmployeeCode && (
                          <span className="font-mono font-bold text-emerald-700">
                            Onboarded: {item.hiredEmployeeCode}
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

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {item.status === 'Approved' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          type="number"
                          value={offerSalary}
                          onChange={(e) => setOfferSalary(Number(e.target.value))}
                          className="w-28 h-8 text-xs rounded-lg"
                          title="Offer Salary ETB"
                        />
                        <Input
                          type="date"
                          value={offerStartDate}
                          onChange={(e) => setOfferStartDate(e.target.value)}
                          className="w-36 h-8 text-xs rounded-lg"
                        />
                        <Button
                          size="sm"
                          disabled={busyId === item.id}
                          onClick={() => void handleIssueOffer(item.id)}
                          className="bg-[#0C3B2E] text-white text-xs font-bold rounded-xl"
                        >
                          <Send className="w-3.5 h-3.5 mr-1 text-[#D99B26]" />
                          Issue Offer
                        </Button>
                      </div>
                    )}
                    {item.status === 'OfferAccepted' && (
                      <Button
                        size="sm"
                        disabled={busyId === item.id}
                        onClick={() => void handleOnboard(item.id)}
                        className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl"
                      >
                        <UserCheck className="w-3.5 h-3.5 mr-1" />
                        Onboard Teacher
                      </Button>
                    )}
                    {item.status === 'OfferIssued' && (
                      <div className="text-xs font-bold text-sky-800 bg-sky-50 border border-sky-200 px-3 py-2 rounded-xl">
                        Offer Sent — Awaiting Applicant Response
                      </div>
                    )}
                    {item.status === 'Hired' && (
                      <div className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Hired &amp; Account Provisioned</span>
                      </div>
                    )}
                    {(item.status === 'Rejected' || item.status === 'OfferDeclined') && (
                      <div className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-xl flex items-center gap-1.5">
                        <XCircle className="w-4 h-4" />
                        <span>{item.status}</span>
                      </div>
                    )}
                    {['AwaitingDirectorApproval', 'SelectedForDirector', 'RecommendedForHiring'].includes(item.status) && (
                      <div className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl flex items-center gap-1.5">
                        <Clock className="w-4 h-4" />
                        <span>Awaiting Director Action (/director/appeals)</span>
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
