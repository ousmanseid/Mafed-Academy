'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from '@/components/ui/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileSignature,
  Loader2,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { extractApiError } from '@/lib/api-error';
import { SCHOOL_EMAIL } from '@/lib/school-contact';

interface ContractTerms {
  versionNo: number;
  positionTitle?: string | null;
  departmentName?: string | null;
  contractType?: string | null;
  salaryEtb?: number | null;
  benefits?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  workingHours?: string | null;
  otherTerms?: string | null;
  issuedAt?: string | null;
  expiresAt?: string | null;
}

interface ContractView {
  applicationCode: string;
  candidateName: string;
  candidateEmail: string;
  contract: ContractTerms;
  contractStatus: string;
  canRespond: boolean;
  expired: boolean;
  respondedAt: string | null;
  acceptedVersion: number | null;
  hrContactEmail: string;
}

const CONTRACT_TYPE_LABELS: Record<string, string> = {
  Permanent: 'Permanent',
  FixedTerm: 'Fixed term',
  Probation: 'Probation',
  PartTime: 'Part time',
};

function formatDate(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString();
}

function TermRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 py-2.5 text-xs">
      <dt className="font-bold text-slate-500 uppercase tracking-wider text-[10px] sm:pt-0.5">{label}</dt>
      <dd className="sm:col-span-2 text-slate-900 whitespace-pre-line">{value}</dd>
    </div>
  );
}

function ContractPageInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';
  const requestedAction = (searchParams.get('action') || '').trim().toLowerCase();
  const initialDecision: 'Accept' | 'Decline' | null =
    requestedAction === 'accept'
      ? 'Accept'
      : requestedAction === 'decline' || requestedAction === 'reject'
        ? 'Decline'
        : null;

  const [view, setView] = useState<ContractView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState<'Accept' | 'Decline' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ decision: 'Accept' | 'Decline'; emailSent: boolean } | null>(null);

  const load = useCallback(async () => {
    if (!token) {
      setLoading(false);
      setError('This contract link is incomplete. Please open the full link from your email.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/public/vacancies/contract?token=${encodeURIComponent(token)}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      if (res.status === 404) {
        throw new Error('This contract link is invalid or has been replaced by a newer link.');
      }
      if (!res.ok) {
        throw new Error(
          await extractApiError(res, 'This contract link is invalid or has been replaced by a newer link.'),
        );
      }
      const data: ContractView = await res.json();
      setView(data);
      if (data.canRespond && initialDecision) {
        setConfirming((prev) => prev ?? initialDecision);
      } else if (!data.canRespond) {
        setConfirming(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load the contract.');
    } finally {
      setLoading(false);
    }
  }, [token, initialDecision]);

  useEffect(() => {
    void load();
  }, [load]);

  const respond = async (decision: 'Accept' | 'Decline') => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/public/vacancies/contract/respond', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token, decision, note: note.trim() || undefined }),
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Your response could not be recorded.'));
      }
      const body = await res.json().catch(() => ({}));
      setResult({ decision, emailSent: !!body?.emailDelivery?.sent });
      setConfirming(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Your response could not be recorded.');
    } finally {
      setSubmitting(false);
    }
  };

  const terms = view?.contract;
  const hrEmail = view?.hrContactEmail || SCHOOL_EMAIL;

  return (
    <div className="max-w-3xl mx-auto px-4 py-12 space-y-6">
      <Link
        href="/vacancies/track"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1843] hover:underline"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to careers
      </Link>

      <div className="space-y-1">
        <h1 className="text-2xl font-serif font-black text-slate-900 flex items-center gap-2">
          <FileSignature className="w-6 h-6 text-[#0B1843]" />
          Employment Contract
        </h1>
        <p className="text-xs text-slate-500">
          Mafed Academy · This page is personal to you. Do not share the link.
        </p>
      </div>

      {loading ? (
        <Card className="p-10 flex items-center justify-center bg-white border border-slate-200 rounded-3xl">
          <Loader2 className="w-6 h-6 animate-spin text-[#0B1843]" />
        </Card>
      ) : null}

      {error && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">{error}</p>
            <p>
              If you need a new link, contact HR at{' '}
              <a className="underline font-bold" href={`mailto:${hrEmail}`}>
                {hrEmail}
              </a>
              .
            </p>
          </div>
        </div>
      )}

      {result && (
        <div
          className={`p-4 rounded-2xl border text-xs flex items-start gap-2 ${
            result.decision === 'Accept'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-slate-50 border-slate-200 text-slate-800'
          }`}
        >
          {result.decision === 'Accept' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <p className="font-bold">
              {result.decision === 'Accept'
                ? 'You have accepted the contract. Welcome to Mafed Academy!'
                : 'You have declined the contract.'}
            </p>
            <p>
              {result.decision === 'Accept'
                ? 'HR has been notified and will register your teacher account and send your username and one-time temporary password.'
                : 'HR has been notified. No teacher account will be created.'}
              {result.emailSent
                ? ' A confirmation email was accepted by the mail server for your address.'
                : ' Your decision is saved, though the confirmation email could not be sent automatically right now.'}
            </p>
          </div>
        </div>
      )}

      {view && terms && (
        <Card className="p-6 bg-white border border-slate-200 rounded-3xl shadow-sm space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Prepared for</p>
              <p className="text-base font-bold text-slate-900">{view.candidateName}</p>
              <p className="text-[11px] text-slate-500">
                {view.candidateEmail} · Ref {view.applicationCode}
              </p>
            </div>
            <div className="text-right">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                  view.contractStatus === 'ACCEPTED'
                    ? 'bg-emerald-100 text-emerald-800'
                    : view.contractStatus === 'DECLINED' || view.contractStatus === 'REJECTED'
                      ? 'bg-red-100 text-red-800'
                      : view.expired
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-sky-100 text-sky-800'
                }`}
              >
                {view.contractStatus === 'ACCEPTED'
                  ? 'Accepted'
                  : view.contractStatus === 'DECLINED' || view.contractStatus === 'REJECTED'
                    ? 'Declined'
                    : view.expired
                      ? 'Expired'
                      : 'Awaiting your response'}
              </span>
              <p className="text-[10px] text-slate-500 mt-1">Contract version {terms.versionNo}</p>
            </div>
          </div>

          {view.canRespond && confirming ? (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-2.5">
              <p className="font-bold text-sm">
                {confirming === 'Accept'
                  ? `Confirm that you accept this employment contract (version ${terms.versionNo}).`
                  : 'Confirm that you decline this employment contract. This action cannot be undone.'}
              </p>
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={1000}
                placeholder="Optional note or comment to HR..."
                className="bg-white text-xs rounded-xl"
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={submitting}
                  onClick={() => void respond(confirming)}
                  className={`text-xs font-bold rounded-xl text-white ${
                    confirming === 'Accept'
                      ? 'bg-[#0B1843] hover:bg-[#0B1843]/90'
                      : 'bg-red-700 hover:bg-red-700/90'
                  }`}
                >
                  {submitting ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
                  {confirming === 'Accept' ? 'Yes, Accept Contract' : 'Yes, Decline Contract'}
                </Button>
                <Button
                  variant="outline"
                  disabled={submitting}
                  onClick={() => setConfirming(null)}
                  className="text-xs font-bold rounded-xl bg-white"
                >
                  Review Full Contract First
                </Button>
              </div>
            </div>
          ) : null}

          <dl className="divide-y divide-slate-100">
            <TermRow label="Position" value={terms.positionTitle || '—'} />
            <TermRow label="Department" value={terms.departmentName || '—'} />
            <TermRow
              label="Employment type"
              value={terms.contractType ? CONTRACT_TYPE_LABELS[terms.contractType] || terms.contractType : '—'}
            />
            <TermRow
              label="Monthly salary"
              value={typeof terms.salaryEtb === 'number' ? `${terms.salaryEtb.toLocaleString()} ETB` : '—'}
            />
            <TermRow label="Start date" value={formatDate(terms.startDate)} />
            <TermRow label="End date" value={terms.endDate ? formatDate(terms.endDate) : 'Not applicable'} />
            {terms.workingHours ? <TermRow label="Working hours" value={terms.workingHours} /> : null}
            <TermRow label="Benefits" value={terms.benefits || 'As per Mafed Academy staff policy'} />
            {terms.otherTerms ? <TermRow label="Other terms" value={terms.otherTerms} /> : null}
            <TermRow
              label="Respond by"
              value={terms.expiresAt ? new Date(terms.expiresAt).toLocaleString() : '—'}
            />
          </dl>

          {view.canRespond ? (
            !confirming ? (
              <div className="space-y-3 pt-3 border-t border-slate-100">
                <Input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={1000}
                  placeholder="Optional note to HR..."
                  className="bg-white text-xs rounded-xl"
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    onClick={() => setConfirming('Accept')}
                    className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 text-xs font-bold rounded-xl"
                  >
                    <CheckCircle2 className="w-4 h-4 mr-1.5" />
                    Accept Contract
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setConfirming('Decline')}
                    className="text-red-700 border-red-200 hover:bg-red-50 text-xs font-bold rounded-xl"
                  >
                    <XCircle className="w-4 h-4 mr-1.5" />
                    Decline Contract
                  </Button>
                </div>
              </div>
            ) : null
          ) : (
            <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0B1843] shrink-0 mt-0.5" />
              <p>
                {view.contractStatus === 'ACCEPTED'
                  ? `You accepted contract version ${view.acceptedVersion ?? terms.versionNo}${
                      view.respondedAt ? ` on ${new Date(view.respondedAt).toLocaleString()}` : ''
                    }. HR will register your teacher account and email your sign-in credentials.`
                  : view.contractStatus === 'DECLINED' || view.contractStatus === 'REJECTED'
                    ? `You declined this contract${
                        view.respondedAt ? ` on ${new Date(view.respondedAt).toLocaleString()}` : ''
                      }.`
                    : view.expired
                      ? `This contract link expired. Contact HR at ${hrEmail} to receive a new link.`
                      : 'This contract can no longer be answered from this link.'}
              </p>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

export default function ContractPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-3xl mx-auto px-4 py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#0B1843]" />
        </div>
      }
    >
      <ContractPageInner />
    </Suspense>
  );
}
