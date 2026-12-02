'use client';

import React, { Suspense, useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  Send,
  ShieldCheck,
  XCircle,
  AlertTriangle,
  Search,
  RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { extractApiError } from '@/lib/api-error';

interface TrackedApplication {
  applicationId: string;
  applicationCode: string;
  applicantName: string;
  email: string;
  vacancyTitle: string;
  vacancyCode?: string;
  departmentName: string;
  hrContactEmail?: string;
  status: string;
  submittedAt: string;
  lastUpdatedAt?: string;
  rejectionReason?: string | null;
  interview?: {
    scheduledAt: string;
    locationOrLink?: string | null;
    status: string;
  } | null;
  offer?: {
    salaryEtb?: number | null;
    contractType?: string | null;
    startDate?: string | null;
    issuedAt?: string | null;
    expiresAt?: string | null;
    respondedAt?: string | null;
    responseNote?: string | null;
  } | null;
  timeline: Array<{
    fromStatus?: string | null;
    toStatus: string;
    comment?: string | null;
    at: string;
  }>;
}

const PROGRESS_STAGES = [
  { key: 'Submitted', label: 'Submitted' },
  { key: 'UnderReview', label: 'Under Review' },
  { key: 'Shortlisted', label: 'Shortlisted' },
  { key: 'InterviewScheduled', label: 'Interview Scheduled' },
  { key: 'InterviewCompleted', label: 'Interview Completed' },
  { key: 'Selected', label: 'Selected' },
  { key: 'OfferIssued', label: 'Offer / Onboarding' },
] as const;

function getProgressIndex(status: string): number {
  switch (status) {
    case 'Submitted':
      return 0;
    case 'UnderReview':
      return 1;
    case 'Shortlisted':
      return 2;
    case 'InterviewScheduled':
      return 3;
    case 'InterviewCompleted':
      return 4;
    case 'Selected':
    case 'RecommendedForHiring':
    case 'AwaitingDirectorApproval':
    case 'Approved':
      return 5;
    case 'OfferIssued':
    case 'OfferAccepted':
    case 'Hired':
      return 6;
    default:
      return -1;
  }
}

function ApplicationTrackerContent() {
  const searchParams = useSearchParams();
  const initialToken = searchParams.get('token') || '';
  const initialRef = searchParams.get('ref') || '';

  const [token, setToken] = useState(initialToken);
  const [tracked, setTracked] = useState<TrackedApplication | null>(null);
  const [authMethod, setAuthMethod] = useState<'token' | 'credentials' | null>(null);
  const [loading, setLoading] = useState(Boolean(initialToken));
  const [trackError, setTrackError] = useState<string | null>(null);

  const [lookupEmail, setLookupEmail] = useState('');
  const [lookupCode, setLookupCode] = useState(initialRef);
  const [lookupBusy, setLookupBusy] = useState(false);

  const [reqFeedback, setReqFeedback] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);

  const [offerNote, setOfferNote] = useState('');
  const [respondingOffer, setRespondingOffer] = useState(false);
  const [offerFeedback, setOfferFeedback] = useState<string | null>(null);

  const loadTrackedByToken = useCallback(async (tok: string) => {
    if (!tok.trim()) return;
    setLoading(true);
    setTrackError(null);
    try {
      const res = await fetch(`/api/v1/public/vacancies/track?token=${encodeURIComponent(tok.trim())}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Application tracking token was not recognized.'));
      }
      setTracked(await res.json());
      setAuthMethod('token');
    } catch (err) {
      setTracked(null);
      setTrackError(err instanceof Error ? err.message : 'Unable to retrieve application status.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadTrackedByCredentials = useCallback(async (emailInput: string, codeInput: string) => {
    setLookupBusy(true);
    setTrackError(null);
    setReqFeedback(null);
    try {
      const res = await fetch('/api/v1/public/vacancies/track/lookup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: emailInput.trim().toLowerCase(),
          applicationCode: codeInput.trim().toUpperCase(),
        }),
      });
      if (!res.ok) {
        throw new Error(
          await extractApiError(
            res,
            'No application matched the email address and reference ID provided.',
          ),
        );
      }
      const data: TrackedApplication = await res.json();
      setTracked(data);
      setAuthMethod('credentials');
    } catch (err) {
      setTracked(null);
      setTrackError(err instanceof Error ? err.message : 'Unable to retrieve application status.');
    } finally {
      setLookupBusy(false);
    }
  }, []);

  useEffect(() => {
    if (initialToken) {
      setToken(initialToken);
      void loadTrackedByToken(initialToken);
    }
  }, [initialToken, loadTrackedByToken]);

  const handleCredentialLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    await loadTrackedByCredentials(lookupEmail, lookupCode);
  };

  const handleRequestLink = async () => {
    if (!lookupEmail.trim() || !lookupCode.trim()) {
      setTrackError('Please enter both your email address and Application Reference ID.');
      return;
    }
    setRequesting(true);
    setReqFeedback(null);
    setTrackError(null);
    try {
      const res = await fetch('/api/v1/public/vacancies/track/request-link', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: lookupEmail.trim().toLowerCase(),
          applicationCode: lookupCode.trim().toUpperCase(),
        }),
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Unable to process link request.'));
      }
      const data = await res.json();
      const missing = data.emailDelivery?.missingConfig?.join(', ');
      setReqFeedback(
        data.dispatched
          ? data.message
          : `${data.message}${missing ? ` Missing SMTP config: ${missing}.` : ''}`,
      );
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Unable to send link.');
    } finally {
      setRequesting(false);
    }
  };

  const handleOfferDecision = async (decision: 'Accept' | 'Decline') => {
    setRespondingOffer(true);
    setTrackError(null);
    setOfferFeedback(null);
    try {
      const res = await fetch('/api/v1/public/vacancies/track/offer-response', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          authMethod === 'token' && token
            ? { token, decision, note: offerNote }
            : {
                email: lookupEmail.trim().toLowerCase(),
                applicationCode: tracked?.applicationCode || lookupCode.trim().toUpperCase(),
                decision,
                note: offerNote,
              },
        ),
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Unable to submit offer decision.'));
      }
      setOfferFeedback(
        decision === 'Accept'
          ? 'Employment offer accepted! HR has been notified to proceed with onboarding and account activation.'
          : 'Employment offer declined. HR has been notified.',
      );
      if (authMethod === 'token' && token) {
        await loadTrackedByToken(token);
      } else if (lookupEmail && (tracked?.applicationCode || lookupCode)) {
        await loadTrackedByCredentials(lookupEmail, tracked?.applicationCode || lookupCode);
      }
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Offer decision failed.');
    } finally {
      setRespondingOffer(false);
    }
  };

  const progressIdx = tracked ? getProgressIndex(tracked.status) : -1;
  const hrEmail = tracked?.hrContactEmail || 'mafedacademysupport@gmail.com';

  return (
    <div className="max-w-3xl mx-auto px-4 py-12 space-y-8">
      <div className="flex items-center justify-between">
        <Link
          href="/#announcements"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0C3B2E] hover:text-[#D99B26]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Public Announcements</span>
        </Link>

        {tracked && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (authMethod === 'token' && token) {
                void loadTrackedByToken(token);
              } else if (lookupEmail && (tracked.applicationCode || lookupCode)) {
                void loadTrackedByCredentials(lookupEmail, tracked.applicationCode || lookupCode);
              }
            }}
            className="text-xs font-bold rounded-xl gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh Status</span>
          </Button>
        )}
      </div>

      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
          Application Tracking Portal
        </h1>
        <p className="text-xs sm:text-sm text-slate-600">
          Secure single-applicant status portal. Sign in with your registered email address and unique Application Reference ID (e.g. REC-2026-0001) to view real-time recruitment updates.
        </p>
      </div>

      {trackError && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{trackError}</span>
        </div>
      )}

      {offerFeedback && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{offerFeedback}</span>
        </div>
      )}

      {loading ? (
        <Card className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-[#0C3B2E]" />
          <span>Verifying application access...</span>
        </Card>
      ) : tracked ? (
        <div className="space-y-6">
          <Card className="p-6 bg-white border border-slate-200 rounded-3xl shadow-sm space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded">
                    {tracked.applicationCode}
                  </span>
                  {tracked.vacancyCode && (
                    <span className="font-mono text-[11px] text-slate-500">
                      {tracked.vacancyCode}
                    </span>
                  )}
                </div>
                <h2 className="text-xl font-serif font-black text-slate-900 mt-2">
                  {tracked.vacancyTitle}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Applicant: <strong>{tracked.applicantName}</strong> ({tracked.email}) · {tracked.departmentName}
                </p>
              </div>
              <span className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#0C3B2E] text-white">
                {tracked.status}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-100 text-xs">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Submitted Date</span>
                <span className="font-semibold text-slate-900">
                  {new Date(tracked.submittedAt).toLocaleString()}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Last Updated</span>
                <span className="font-semibold text-slate-900">
                  {new Date(tracked.lastUpdatedAt || tracked.submittedAt).toLocaleString()}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">HR Support Contact</span>
                <a
                  href={`mailto:${hrEmail}?subject=${encodeURIComponent(`Application ${tracked.applicationCode} Inquiry`)}`}
                  className="font-semibold text-[#0C3B2E] hover:underline break-all"
                >
                  {hrEmail}
                </a>
              </div>
            </div>

            {tracked.status === 'OnHold' && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <strong>Application On Hold:</strong> Your application remains under active consideration while HR finalizes staffing schedules. You will receive an email notification as soon as there is a change.
              </div>
            )}

            {/* Recruitment Stage Progress Stepper */}
            {!['Rejected', 'Closed', 'OfferDeclined'].includes(tracked.status) && (
              <div className="space-y-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                  Recruitment Progress
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-7 gap-2">
                  {PROGRESS_STAGES.map((stage, index) => {
                    const completed = progressIdx >= index;
                    const active = progressIdx === index;
                    return (
                      <div
                        key={stage.key}
                        className={`p-2 rounded-xl border text-[10px] font-semibold text-center ${
                          active
                            ? 'bg-[#0C3B2E] text-white border-[#0C3B2E]'
                            : completed
                              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                              : 'bg-slate-50 text-slate-400 border-slate-100'
                        }`}
                      >
                        {stage.label}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {tracked.interview && (
              <div className="p-4 rounded-2xl bg-sky-50 border border-sky-200 text-xs text-sky-900 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Calendar className="w-4 h-4" />
                  <span>Interview Details ({tracked.interview.status})</span>
                </div>
                <p>
                  <strong>Date &amp; Time:</strong>{' '}
                  {new Date(tracked.interview.scheduledAt).toLocaleString()}
                </p>
                {tracked.interview.locationOrLink && (
                  <p>
                    <strong>Location / Meeting Link:</strong> {tracked.interview.locationOrLink}
                  </p>
                )}
              </div>
            )}

            {tracked.rejectionReason && (
              <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-900">
                <strong>Outcome Remarks:</strong> {tracked.rejectionReason}
              </div>
            )}

            {tracked.offer && (
              <div className="p-5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-3 text-xs text-slate-800">
                <div className="font-bold text-[#0C3B2E] flex items-center gap-1.5 text-sm">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  <span>Official Employment Offer</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>Contract Type: <strong>{tracked.offer.contractType}</strong></div>
                  <div>Monthly Salary: <strong>{tracked.offer.salaryEtb?.toLocaleString()} ETB</strong></div>
                  <div>Proposed Start Date: <strong>{tracked.offer.startDate}</strong></div>
                </div>

                {tracked.status === 'OfferIssued' ? (
                  <div className="space-y-3 pt-2 border-t border-emerald-200">
                    <Input
                      value={offerNote}
                      onChange={(e) => setOfferNote(e.target.value)}
                      placeholder="Optional note regarding acceptance or decline..."
                      className="bg-white text-xs rounded-xl"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        disabled={respondingOffer}
                        onClick={() => void handleOfferDecision('Accept')}
                        className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold rounded-xl"
                      >
                        <CheckCircle2 className="w-4 h-4 mr-1.5" />
                        Accept Employment Offer
                      </Button>
                      <Button
                        disabled={respondingOffer}
                        variant="outline"
                        onClick={() => void handleOfferDecision('Decline')}
                        className="text-red-700 border-red-200 hover:bg-red-50 text-xs font-bold rounded-xl"
                      >
                        <XCircle className="w-4 h-4 mr-1.5" />
                        Decline Offer
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-600">
                    Offer response status: <strong>{tracked.status}</strong>
                    {tracked.offer.respondedAt
                      ? ` (${new Date(tracked.offer.respondedAt).toLocaleString()})`
                      : ''}
                  </p>
                )}
              </div>
            )}

            <div className="space-y-2 pt-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>Application Status History</span>
              </h3>
              <div className="divide-y divide-slate-100 border border-slate-100 rounded-2xl bg-slate-50 px-4">
                {tracked.timeline.map((step, idx) => (
                  <div key={idx} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                    <div>
                      <span className="font-bold text-slate-900">
                        {step.fromStatus ? `${step.fromStatus} → ${step.toStatus}` : step.toStatus}
                      </span>
                      {step.comment && <p className="text-slate-600 text-[11px] mt-0.5">{step.comment}</p>}
                    </div>
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {new Date(step.at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </div>
      ) : null}

      <Card className="p-6 bg-white border border-slate-200 rounded-3xl shadow-sm space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-base font-serif font-black text-slate-900 flex items-center gap-2">
            <Search className="w-4 h-4 text-[#0C3B2E]" />
            <span>{tracked ? 'Check Another Application' : 'Access Your Application Status'}</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Enter your registered email address and Application Reference ID (e.g. REC-2026-0001). Only your own application record will be shown.
          </p>
        </div>

        {reqFeedback && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {reqFeedback}
          </div>
        )}

        <form onSubmit={handleCredentialLookup} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              type="email"
              required
              value={lookupEmail}
              onChange={(e) => setLookupEmail(e.target.value)}
              placeholder="Registered Email Address"
              className="text-xs rounded-xl"
            />
            <Input
              required
              value={lookupCode}
              onChange={(e) => setLookupCode(e.target.value)}
              placeholder="Reference ID (e.g. REC-2026-0001)"
              className="text-xs rounded-xl font-mono"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              disabled={lookupBusy}
              className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold rounded-xl"
            >
              {lookupBusy ? (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              ) : (
                <Search className="w-3.5 h-3.5 mr-1.5" />
              )}
              <span>{lookupBusy ? 'Verifying...' : 'Track Application Status'}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              disabled={requesting}
              onClick={() => void handleRequestLink()}
              className="text-xs font-bold rounded-xl border-slate-200 text-slate-700"
            >
              <Mail className="w-3.5 h-3.5 mr-1.5" />
              <span>{requesting ? 'Sending...' : 'Email Secure Link Instead'}</span>
            </Button>
          </div>
        </form>

        <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex items-center gap-1.5">
          <Send className="w-3.5 h-3.5 text-[#0C3B2E] shrink-0" />
          <span>
            Need HR assistance? Contact{' '}
            <a
              href="mailto:mafedacademysupport@gmail.com"
              className="font-bold text-[#0C3B2E] hover:underline"
            >
              mafedacademysupport@gmail.com
            </a>
            .
          </span>
        </div>
      </Card>
    </div>
  );
}

export default function PublicVacancyTrackPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-3xl mx-auto px-4 py-12 text-center text-sm text-slate-500">
          Loading application tracker...
        </div>
      }
    >
      <ApplicationTrackerContent />
    </Suspense>
  );
}
