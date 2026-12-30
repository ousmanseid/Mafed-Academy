'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Receipt, ShieldCheck, Printer, Loader2, AlertCircle, Search } from 'lucide-react';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { SchoolStamp } from '@/components/signatures/school-stamp';

interface VerifiedReceipt {
  valid: boolean;
  receiptNumber?: string;
  issuedToName?: string;
  detailsWithheld?: boolean;
  amountEtb?: number;
  issuedAt?: string;
  paymentStatus?: string;
  institution?: string;
  message?: string;
}

type VerificationState = 'idle' | 'loading' | 'valid' | 'invalid' | 'error';

function formatEtb(value?: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `${new Intl.NumberFormat('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)} ETB`;
}

function formatDate(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Addis_Ababa',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export default function ReceiptVerificationPage({
  params,
}: {
  params: { receiptNumber: string };
}) {
  const [searchNumber, setSearchNumber] = useState(params?.receiptNumber || '');
  const [receipt, setReceipt] = useState<VerifiedReceipt | null>(null);
  const [state, setState] = useState<VerificationState>('idle');

  const verify = useCallback(async (number: string) => {
    const clean = number.trim();
    if (!clean) {
      setState('invalid');
      setReceipt({ valid: false, message: 'Enter a receipt number to verify.' });
      return;
    }
    setState('loading');
    setReceipt(null);
    try {
      const vfy =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('vfy') || '' : '';
      const response = await fetch(
        `/api/v1/finance/receipts/verify/${encodeURIComponent(clean)}${vfy ? `?vfy=${encodeURIComponent(vfy)}` : ''}`,
        { cache: 'no-store' }
      );
      const data: VerifiedReceipt = await response.json();
      setReceipt(data);
      setState(data.valid ? 'valid' : response.status === 503 ? 'error' : 'invalid');
    } catch {
      setState('error');
      setReceipt({
        valid: false,
        message: 'Verification service is unavailable. Please try again later.',
      });
    }
  }, []);

  useEffect(() => {
    const initial = params?.receiptNumber;
    if (initial) void verify(initial);
  }, [params?.receiptNumber, verify]);

  const handlePrint = () => {
    if (typeof window !== 'undefined') window.print();
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="text-center space-y-2">
        <Badge variant="gold" size="sm">Receipt check</Badge>
        <Heading level="h1" className="text-2xl sm:text-3xl lg:text-3xl font-bold leading-snug">Official ETB Electronic Receipt</Heading>
        <Text variant="muted">
          Real-time institutional verification against the verified payment ledger.
        </Text>
      </div>

      <div className="flex gap-2 max-w-md mx-auto">
        <Input
          placeholder="Receipt Number (RCT-YYYY-NNNNNN)"
          value={searchNumber}
          onChange={(e) => setSearchNumber(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void verify(searchNumber);
          }}
          leftIcon={<Receipt className="w-4 h-4" />}
        />
        <Button
          variant="primary"
          size="md"
          disabled={state === 'loading'}
          onClick={() => void verify(searchNumber)}
          leftIcon={state === 'loading' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
        >
          Verify
        </Button>
      </div>

      {state === 'loading' && (
        <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Verifying receipt">
          <div className="h-40 rounded-2xl bg-slate-100" />
          <div className="h-24 rounded-2xl bg-slate-100" />
        </div>
      )}

      {state === 'error' && (
        <Card
          state="error"
          errorMessage={receipt?.message || 'Verification service is currently unavailable.'}
        />
      )}

      {state === 'invalid' && (
        <Card
          state="error"
          errorMessage={receipt?.message || 'Receipt not found. Check the number or contact the Finance Office.'}
        />
      )}

      {state === 'valid' && receipt?.valid && (
        <div className="space-y-6 animate-fadeIn">
          <div className="relative bg-white rounded-2xl border-2 border-stitch-border shadow-xl overflow-hidden p-6 sm:p-10 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-stitch-border pb-6 gap-4">
              <div>
                <span className="text-xl font-extrabold text-stitch-primary font-heading block">
                  {receipt.institution || 'MAFED Academy'}
                </span>
                <span className="text-xs text-stitch-gold-700 font-semibold uppercase tracking-wider block">
                  Official Institutional Receipt • ይፋዊ ደረሰኝ
                </span>
                <span className="text-[11px] text-stitch-slate-muted block mt-1">
                  Bole Bulbula Campus, Addis Ababa, Ethiopia
                </span>
              </div>

              <div className="text-left sm:text-right">
                <span className="text-xs text-stitch-slate-muted block">Receipt Number:</span>
                <span className="font-mono text-lg font-black text-stitch-primary block">
                  {receipt.receiptNumber}
                </span>
                <div className="mt-1">
                  <Badge variant="active" size="sm" dot>
                    Status: {receipt.paymentStatus}
                  </Badge>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs bg-stitch-surface p-5 rounded-xl border border-stitch-border">
              <div className="space-y-2">
                <div>
                  <span className="text-stitch-slate-muted block">Received From (Payer):</span>
                  <span className="font-bold text-stitch-slate-dark text-sm block">
                    {receipt.detailsWithheld ? 'Withheld — scan the receipt QR code' : receipt.issuedToName}
                  </span>
                </div>
              </div>
              <div className="space-y-2">
                <div>
                  <span className="text-stitch-slate-muted block">Issued At:</span>
                  <span className="font-medium text-stitch-slate-dark block">
                    {formatDate(receipt.issuedAt)}
                  </span>
                </div>
                <div>
                  <span className="text-stitch-slate-muted block">Verified Amount:</span>
                  <span className="font-mono font-bold text-stitch-primary block text-sm">
                    {receipt.detailsWithheld ? 'Withheld' : formatEtb(receipt.amountEtb)}
                  </span>
                </div>
              </div>
            </div>

            <SchoolStamp on="card" />
            <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between text-[11px] text-stitch-slate-muted gap-4">
              <span className="flex items-center gap-1.5 font-semibold text-emerald-700">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                Verified against the MAFED Academy payment ledger
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={handlePrint}
                leftIcon={<Printer className="w-3.5 h-3.5" />}
              >
                Print Receipt
              </Button>
            </div>
          </div>
        </div>
      )}

      {state === 'idle' && (
        <Card
          state="empty"
          emptyTitle="Ready to verify"
          emptyDescription="Enter a receipt number to verify it against the official payment ledger."
        />
      )}
    </div>
  );
}
