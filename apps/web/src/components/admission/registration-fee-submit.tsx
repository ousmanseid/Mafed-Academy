'use client';

import React, { useState } from 'react';
import { CheckCircle2, Loader2, Lock, Send, ShieldAlert } from 'lucide-react';
import { ApplicantFeePayment, APPLICANT_PAY_EMAIL_KEY, REGISTRATION_FEE_POLICY } from './applicant-fee-payment';
import type { GuardianInvitationResult } from './guardian-invitation-panel';

/**
 * Last step of the application: the application is saved on the server (status Draft) with its documents. The
 * applicant pays the non-refundable registration fee with Chapa; only once the school's server has verified the
 * payment can the application be submitted to the Admissions Office. Everything is kept on the server, so closing
 * the browser loses nothing: the applicant comes back with the application number and email and continues here,
 * without paying again.
 */
export function RegistrationFeeSubmit({
  applicationNumber,
  email,
  onEmailConfirmed,
  onSubmitted,
  onDiscarded,
}: {
  applicationNumber: string;
  email: string;
  onEmailConfirmed: (email: string) => void;
  onSubmitted: (status: string, guardianInvitation?: GuardianInvitationResult | null) => void;
  onDiscarded: () => void;
}) {
  const [emailInput, setEmailInput] = useState('');
  const [feePaid, setFeePaid] = useState(false);
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const headers = { 'content-type': 'application/json', 'x-applicant-email': email };

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/admissions/applications/${encodeURIComponent(applicationNumber)}/submit`, {
        method: 'POST',
        headers,
        credentials: 'include',
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || body?.success === false) {
        throw new Error(body?.error?.message || body?.message || 'The application could not be submitted.');
      }
      const out = body?.data && !body.applicationNumber ? body.data : body;
      onSubmitted(out?.status || 'Submitted', out?.guardianInvitation ?? null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const discard = async () => {
    if (!window.confirm(`Discard application ${applicationNumber}? Its details and documents are not submitted and you start a new application.`)) return;
    setError(null);
    try {
      const res = await fetch(`/api/v1/admissions/applications/${encodeURIComponent(applicationNumber)}/discard`, {
        method: 'POST',
        headers,
        credentials: 'include',
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || body?.success === false) throw new Error(body?.error?.message || body?.message || 'The application could not be discarded.');
      onDiscarded();
    } catch (e: any) {
      setError(e.message);
    }
  };

  if (!email) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-sm">
        <h3 className="font-bold text-slate-900 flex items-center gap-2">
          <Lock className="w-4 h-4 text-indigo-600" /> Continue application {applicationNumber}
        </h3>
        <p className="text-xs text-slate-600">Enter the student email address used on this application to pay the registration fee and submit it.</p>
        <form
          className="flex flex-col sm:flex-row gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const v = emailInput.trim().toLowerCase();
            if (!v) return;
            try {
              sessionStorage.setItem(APPLICANT_PAY_EMAIL_KEY, v);
            } catch {
              /* storage unavailable */
            }
            onEmailConfirmed(v);
          }}
        >
          <input
            type="email"
            required
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="student@example.com"
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            aria-label="Application email"
          />
          <button type="submit" className="px-4 py-2 rounded-lg bg-[#0B1843] text-white text-xs font-bold">
            Continue
          </button>
        </form>
      </section>
    );
  }

  return (
    <section className="space-y-4" data-testid="registration-fee-submit">
      <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-950 space-y-1">
        <p className="font-bold">Your application {applicationNumber} is saved but not submitted yet.</p>
        <p className="text-xs">
          1. Pay the registration fee online with Chapa. 2. Once the payment is verified, submit the application to the Admissions Office.
          If you close this page, come back to <strong>Apply</strong> or the <strong>application status</strong> page with your application
          number and email: a fee already paid is never charged again.
        </p>
      </div>

      <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 flex gap-2">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
        <p>
          <strong>Registration fee policy:</strong> {REGISTRATION_FEE_POLICY}
        </p>
      </div>

      <ApplicantFeePayment
        applicationNumber={applicationNumber}
        email={email}
        onSummary={(s) => {
          setFeePaid(s.registrationFeePaid);
          if (s.applicationStatus && s.applicationStatus !== 'Draft') onSubmitted(s.applicationStatus);
        }}
      />

      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
          <Send className="w-4 h-4 text-indigo-600" /> Submit the application
        </h3>
        {feePaid ? (
          <>
            <p className="text-xs text-emerald-700 flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4" /> Registration fee verified. You can submit your application now.
            </p>
            <label className="flex items-start gap-2 text-xs text-slate-700">
              <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
              <span>I confirm the information and documents in this application are true and complete.</span>
            </label>
          </>
        ) : (
          <p className="text-xs text-slate-600">
            The Submit button is enabled once the registration fee is paid and verified by the school. A payment that is still waiting for
            confirmation, failed or was cancelled does not count.
          </p>
        )}
        {error && (
          <p className="text-xs text-rose-700" role="alert">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!feePaid || !checked || submitting}
            className="px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-xs font-bold disabled:opacity-50 flex items-center gap-1.5"
            data-testid="final-submit-application"
          >
            {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Submit application
          </button>
          {!feePaid && (
            <button type="button" onClick={() => void discard()} className="text-xs text-slate-500 underline">
              Discard and start a new application
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
