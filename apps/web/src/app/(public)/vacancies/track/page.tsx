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
  departmentName: string;
  status: string;
  submittedAt: string;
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

function ApplicationTrackerContent() {
  const searchParams = useSearchParams();
  const initialToken = searchParams.get('token') || '';

  const [token, setToken] = useState(initialToken);
  const [tracked, setTracked] = useState<TrackedApplication | null>(null);
  const [loading, setLoading] = useState(Boolean(initialToken));
  const [trackError, setTrackError] = useState<string | null>(null);

  const [reqEmail, setReqEmail] = useState('');
  const [reqCode, setReqCode] = useState('');
  const [reqFeedback, setReqFeedback] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);

  const [offerNote, setOfferNote] = useState('');
  const [respondingOffer, setRespondingOffer] = useState(false);
  const [offerFeedback, setOfferFeedback] = useState<string | null>(null);

  const loadTracked = useCallback(async (tok: string) => {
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
    } catch (err) {
      setTracked(null);
      setTrackError(err instanceof Error ? err.message : 'Unable to retrieve application status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialToken) {
      setToken(initialToken);
      void loadTracked(initialToken);
    }
  }, [initialToken, loadTracked]);

  const handleRequestLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setRequesting(true);
    setReqFeedback(null);
    setTrackError(null);
    try {
      const res = await fetch('/api/v1/public/vacancies/track/request-link', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: reqEmail, applicationCode: reqCode }),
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
        body: JSON.stringify({ token, decision, note: offerNote }),
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Unable to submit offer decision.'));
      }
      setOfferFeedback(
        decision === 'Accept'
          ? 'Employment offer accepted! HR has been notified to proceed with onboarding and account activation.'
          : 'Employment offer declined. HR has been notified.',
      );
      await loadTracked(token);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Offer decision failed.');
    } finally {
      setRespondingOffer(false);
    }
  };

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
      </div>

      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
          Private Application Tracker
        </h1>
        <p className="text-xs sm:text-sm text-slate-600">
          Secure single-applicant status portal. Only your own recruitment progress, interview notices, and offer documents are accessible.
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
          <span>Verifying secure tracking link...</span>
        </Card>
      ) : tracked ? (
        <div className="space-y-6">
          <Card className="p-6 bg-white border border-slate-200 rounded-3xl shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div>
                <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded">
                  {tracked.applicationCode}
                </span>
                <h2 className="text-xl font-serif font-black text-slate-900 mt-2">
                  {tracked.vacancyTitle}
                </h2>
                <p className="text-xs text-slate-500">
                  Applicant: <strong>{tracked.applicantName}</strong> ({tracked.departmentName})
                </p>
              </div>
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#0C3B2E] text-white">
                {tracked.status}
              </span>
            </div>

            {tracked.interview && (
              <div className="p-4 rounded-2xl bg-sky-50 border border-sky-200 text-xs text-sky-900 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Calendar className="w-4 h-4" />
                  <span>Interview Schedule ({tracked.interview.status})</span>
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
                <span>Application Progress History</span>
              </h3>
              <div className="divide-y divide-slate-100 border border-slate-100 rounded-2xl bg-slate-50 px-4">
                {tracked.timeline.map((step, idx) => (
                  <div key={idx} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                    <div>
                      <span className="font-bold text-slate-900">{step.toStatus}</span>
                      {step.comment && <p className="text-slate-600 text-[11px]">{step.comment}</p>}
                    </div>
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {new Date(step.at).toLocaleDateString()}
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
            <Mail className="w-4 h-4 text-[#0C3B2E]" />
            <span>Request Email-Based Tracking Access</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Enter both your registered email address and application reference code (e.g. REC-2026-0001).
          </p>
        </div>

        {reqFeedback && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {reqFeedback}
          </div>
        )}

        <form onSubmit={handleRequestLink} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input
            type="email"
            required
            value={reqEmail}
            onChange={(e) => setReqEmail(e.target.value)}
            placeholder="Email address"
            className="text-xs rounded-xl"
          />
          <Input
            required
            value={reqCode}
            onChange={(e) => setReqCode(e.target.value)}
            placeholder="Reference (e.g. REC-2026-0001)"
            className="text-xs rounded-xl"
          />
          <Button
            type="submit"
            disabled={requesting}
            className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold rounded-xl"
          >
            <Send className="w-3.5 h-3.5 mr-1.5" />
            <span>{requesting ? 'Sending...' : 'Email Secure Link'}</span>
          </Button>
        </form>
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
