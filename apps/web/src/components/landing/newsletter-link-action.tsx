'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from '@/components/ui/link';
import { CheckCircle2, Loader2, Mail, XCircle } from 'lucide-react';
import { extractApiError } from '@/lib/api-error';
import { SCHOOL_EMAIL, SCHOOL_EMAIL_MAILTO } from '@/lib/school-contact';
import { siteButtonClass } from './site-button';

const TEXT = {
  confirm: {
    title: 'Confirm your subscription',
    intro: 'Press the button to start receiving school news from Mafed Academy by email.',
    button: 'Confirm Subscription',
    doneTitle: 'You are subscribed',
    done: 'Thank you. Your email address is confirmed. To stop at any time, use the unsubscribe link in our email.',
  },
  unsubscribe: {
    title: 'Unsubscribe from the newsletter',
    intro: 'Press the button and we will stop sending the Mafed Academy newsletter to this address.',
    button: 'Unsubscribe',
    doneTitle: 'You are unsubscribed',
    done: 'We will not send you the newsletter any more. You can subscribe again at any time at the bottom of our website.',
  },
} as const;

/**
 * The page behind a link in a newsletter email. Nothing changes until the reader presses the button, because
 * mail programs often open links by themselves to check them.
 */
export const NewsletterLinkAction: React.FC<{ action: 'confirm' | 'unsubscribe'; token: string }> = ({ action, token }) => {
  const text = TEXT[action];
  const [state, setState] = useState<'ready' | 'sending' | 'done'>('ready');
  const [error, setError] = useState<string | null>(
    token ? null : 'This link is not complete. Please open it again from the email.',
  );
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (state === 'done') titleRef.current?.focus();
  }, [state]);

  const run = async () => {
    setState('sending');
    setError(null);
    try {
      const response = await fetch(`/api/v1/public/newsletter/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      if (!response.ok) {
        setError(await extractApiError(response, 'This did not work. Please try again.'));
        setState('ready');
        return;
      }
      setState('done');
    } catch {
      setError('We could not reach the server. Please check your connection and try again.');
      setState('ready');
    }
  };

  const done = state === 'done';
  const Icon = done ? CheckCircle2 : Mail;
  return (
    <div className="flex min-h-[60vh] items-center justify-center bg-[#FAF9F6] px-4 py-16">
      <div className="w-full max-w-lg rounded-2xl border border-[#D4DCF0] border-t-4 border-t-[#540518] bg-white p-7 shadow-sm sm:p-10">
        <Icon className="h-9 w-9 text-[#8A5F38]" aria-hidden="true" />
        <h1 ref={titleRef} tabIndex={-1} className="mt-4 font-serif text-2xl font-bold text-[#0B1843] focus:outline-none sm:text-3xl">
          {done ? text.doneTitle : text.title}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">{done ? text.done : text.intro}</p>
        {error && (
          <p role="alert" className="mt-5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}
        <div className="mt-7 flex flex-wrap items-center gap-4">
          {!done && token && (
            <button type="button" onClick={run} disabled={state === 'sending'} className={`${siteButtonClass} gap-2 disabled:opacity-70`}>
              {state === 'sending' && <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />}
              {state === 'sending' ? 'Please wait…' : text.button}
            </button>
          )}
          <Link href="/" className="text-sm font-semibold text-[#0B1843] underline underline-offset-4 hover:text-[#540518]">
            Go to the home page
          </Link>
        </div>
        <p className="mt-8 border-t border-slate-100 pt-5 text-xs leading-relaxed text-slate-500">
          Need help? Write to{' '}
          <a href={SCHOOL_EMAIL_MAILTO} className="font-semibold text-[#0B1843] underline underline-offset-2">
            {SCHOOL_EMAIL}
          </a>
          .
        </p>
      </div>
    </div>
  );
};
