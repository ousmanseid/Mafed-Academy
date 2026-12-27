'use client';

import React, { useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';

/**
 * Chapa branding shown on every payment screen. Mafed Academy never asks how the payer wants to pay: telebirr,
 * CBE Birr and the other methods are listed by Chapa on its own hosted checkout page.
 */

/** Chapa's logo as published on chapa.co. */
export const CHAPA_LOGO_URL = 'https://chapa.co/chapa-logo-new.svg';

const FRIENDLY: Record<string, string> = {
  telebirr: 'telebirr',
  cbebirr: 'CBE Birr',
  cbe: 'CBE',
  mpesa: 'M-Pesa',
  awashbirr: 'Awash Birr',
  cybersource: 'Card',
};

export function paymentMethodLabel(slug: string, name?: string): string {
  return FRIENDLY[slug?.toLowerCase()] ?? name ?? slug;
}

/** "Chapa · telebirr" for a payment made through Chapa; just "Chapa" when Chapa names no real method. */
export function paidWithChapa(method?: string | null): string {
  return method && method.toLowerCase() !== 'test' ? `Chapa · ${paymentMethodLabel(method)}` : 'Chapa';
}

function SafeImg({ src, alt, className, fallback }: { src: string | null | undefined; alt: string; className: string; fallback: React.ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed || !/^https:\/\//i.test(src)) return <>{fallback}</>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={className} referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}

export function ChapaLogo({ className = 'h-5' }: { className?: string }) {
  return (
    <SafeImg
      src={CHAPA_LOGO_URL}
      alt="Chapa"
      className={`${className} w-auto object-contain`}
      fallback={<span className="font-heading text-sm font-extrabold tracking-tight text-[#7DC400]">Chapa</span>}
    />
  );
}

/** "Secure checkout by Chapa" line used under every Pay button. */
export function SecuredByChapa() {
  return (
    <div className="space-y-1 text-[11px] text-slate-500" data-testid="secured-by-chapa">
      <p className="flex items-center gap-2">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
        <span>Secure checkout by</span>
        <ChapaLogo className="h-4" />
      </p>
      <p>You choose how to pay on Chapa&apos;s page.</p>
    </div>
  );
}

/** The one button that starts an online payment. */
export function PayWithChapaButton({
  amount,
  busy,
  resume,
  disabled,
  onClick,
}: {
  /** Exact amount, formatted. */
  amount: string;
  busy: boolean;
  /** A checkout is already open and is continued. */
  resume?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy || disabled}
      aria-busy={busy}
      data-testid="pay-with-chapa"
      className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl bg-[#0B1843] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#07102E] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B1843] disabled:cursor-not-allowed disabled:opacity-60"
    >
      {busy ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Opening Chapa…
        </>
      ) : (
        <>
          <span className="inline-flex items-center rounded-md bg-white px-2 py-1" aria-hidden>
            <ChapaLogo className="h-4" />
          </span>
          <span>
            {resume ? 'Continue with Chapa' : 'Pay with Chapa'} · <span className="tabular-nums">{amount}</span>
          </span>
        </>
      )}
    </button>
  );
}
