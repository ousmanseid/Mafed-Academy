'use client';

import React, { useId, useState } from 'react';
import Link from '@/components/ui/link';
import { AlertCircle, Loader2, MailCheck } from 'lucide-react';
import { extractApiError } from '@/lib/api-error';
import { SCHOOL_EMAIL } from '@/lib/school-contact';
import { siteButtonClass } from './site-button';
import { SiteDialog } from './site-dialog';

/** Footer newsletter form. The popup opens only after the server has saved the request and sent the email. */
export const NewsletterForm: React.FC<{ onOpenPrivacy?: () => void }> = ({ onOpenPrivacy }) => {
  const id = useId();
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending) return;
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError('Please enter a valid email address, for example name@example.com.');
      return;
    }
    if (!consent) {
      setError('Please tick the box to agree to receive school news by email.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      const response = await fetch('/api/v1/public/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: address, consent: true }),
      });
      if (!response.ok) {
        setError(
          response.status === 429
            ? 'Too many attempts. Please wait a few minutes and try again.'
            : await extractApiError(response, `We could not save your request. Please try again, or write to ${SCHOOL_EMAIL}.`),
        );
        return;
      }
      const data = await response.json().catch(() => null);
      if (data?.success !== true) {
        setError(`We could not save your request. Please try again, or write to ${SCHOOL_EMAIL}.`);
        return;
      }
      setSentTo(address);
      setEmail('');
      setConsent(false);
    } catch {
      setError('We could not reach the server. Please check your connection and try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <form onSubmit={submit} noValidate className="space-y-3">
        <label htmlFor={`${id}-email`} className="block text-xs font-normal text-slate-200">
          Email address
        </label>
        <input
          id={`${id}-email`}
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          maxLength={254}
          placeholder="name@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="h-11 w-full rounded-lg border border-white/25 bg-white/10 px-3 text-sm text-white placeholder:text-slate-400 focus:border-[#DFB478] focus:outline-none focus:ring-1 focus:ring-[#DFB478]"
        />
        <div className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-300">
          <input
            id={`${id}-consent`}
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[#DFB478]"
          />
          <span>
            <label htmlFor={`${id}-consent`}>I agree to receive school news by email. I can unsubscribe at any time.</label>{' '}
            <Link
              href="/privacy"
              onClick={(e) => {
                if (!onOpenPrivacy) return;
                e.preventDefault();
                onOpenPrivacy();
              }}
              className="text-[#DFB478] underline underline-offset-2 hover:text-white"
            >
              Privacy Policy
            </Link>
          </span>
        </div>
        {error && (
          <p id={`${id}-error`} role="alert" className="flex items-start gap-1.5 text-xs leading-relaxed text-amber-300">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}
        <button
          type="submit"
          aria-disabled={sending}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#DFB478] px-4 text-sm font-bold text-[#0B1843] transition-colors hover:bg-[#caa065] focus:outline-none focus-visible:ring-2 focus-visible:ring-white aria-disabled:opacity-70"
        >
          {sending && <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />}
          {sending ? 'Sending…' : 'Subscribe'}
        </button>
      </form>

      {sentTo && (
        <SiteDialog
          eyebrow="School newsletter"
          title="Check your inbox"
          onClose={() => setSentTo(null)}
          footer={
            <button type="button" onClick={() => setSentTo(null)} className={`${siteButtonClass} w-full`}>
              Done
            </button>
          }
        >
          <div className="space-y-4 text-sm leading-relaxed">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#F5ECE0] text-[#540518]">
              <MailCheck className="h-6 w-6" aria-hidden="true" />
            </span>
            <p>
              Your request is saved. We sent an email to{' '}
              <strong className="break-words text-[#0B1843]">{sentTo}</strong>.
            </p>
            <p>
              Open it and press <strong className="text-[#0B1843]">Confirm Subscription</strong> within 48 hours. You will not
              receive the newsletter until you confirm. If this address is already subscribed, the email will say so.
            </p>
            <p className="text-slate-500">No email after a few minutes? Look in your spam folder.</p>
          </div>
        </SiteDialog>
      )}
    </>
  );
};
