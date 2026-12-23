'use client';

import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';

/**
 * Payment branding shown on every payment screen.
 *
 * Only methods Chapa reports as enabled for this merchant (GET /finance/chapa/methods) are listed, each with the
 * logo Chapa's own API supplies for it. Telebirr, CBE Birr and the rest are processed through Chapa's hosted
 * checkout: they are never advertised as separate, directly integrated gateways.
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
  test: 'Test',
};

export function paymentMethodLabel(slug: string, name?: string): string {
  return FRIENDLY[slug?.toLowerCase()] ?? name ?? slug;
}

function SafeImg({ src, alt, className, fallback }: { src: string | null | undefined; alt: string; className: string; fallback: React.ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed || !/^https:\/\//i.test(src)) return <>{fallback}</>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={className} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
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
export function SecuredByChapa({ test = true }: { test?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500" data-testid="secured-by-chapa">
      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
      <span>Secure checkout by</span>
      <ChapaLogo className="h-4" />
      {test && <span className="rounded border border-amber-300 bg-amber-50 px-1.5 text-[10px] font-bold uppercase text-amber-800">Test mode</span>}
    </div>
  );
}

export function PaymentMethodLogo({ slug, name, logo, size = 'md' }: { slug: string; name?: string; logo?: string | null; size?: 'sm' | 'md' }) {
  const label = paymentMethodLabel(slug, name);
  const h = size === 'sm' ? 'h-5' : 'h-7';
  return (
    <span className={`inline-flex ${h} min-w-[2.5rem] items-center justify-center`}>
      <SafeImg
        src={logo}
        alt={label}
        className={`${h} max-w-[5.5rem] object-contain`}
        fallback={
          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-700">{label}</span>
        }
      />
    </span>
  );
}

export interface PaymentMethodOption {
  slug: string;
  name: string;
  logo?: string | null;
}

/** Radio list of the methods Chapa offers, each with its logo; the selected one is highlighted. */
export function PaymentMethodPicker({
  methods,
  value,
  onChange,
  name = 'chapa-method',
}: {
  methods: PaymentMethodOption[];
  value: string;
  onChange: (slug: string) => void;
  name?: string;
}) {
  if (!methods.length) {
    return <p className="text-xs text-slate-500">You choose how to pay (telebirr, CBE Birr, card…) on Chapa's secure page.</p>;
  }
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup">
      {methods.map((m) => {
        const active = value === m.slug;
        return (
          <label
            key={m.slug}
            data-testid={`pay-method-${m.slug}`}
            className={`flex cursor-pointer items-center gap-3 rounded-xl border p-2.5 text-xs transition ${
              active ? 'border-stitch-primary bg-stitch-primary/5 ring-2 ring-stitch-primary/30' : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <input type="radio" className="sr-only" name={name} value={m.slug} checked={active} onChange={() => onChange(m.slug)} />
            <PaymentMethodLogo slug={m.slug} name={m.name} logo={m.logo} />
            <span className="flex-1">
              <span className="block font-semibold text-slate-800">{paymentMethodLabel(m.slug, m.name)}</span>
              <span className="block text-[10px] text-slate-500">via Chapa</span>
            </span>
            <span className={`h-4 w-4 rounded-full border-2 ${active ? 'border-stitch-primary bg-stitch-primary' : 'border-slate-300'}`} aria-hidden />
          </label>
        );
      })}
    </div>
  );
}
