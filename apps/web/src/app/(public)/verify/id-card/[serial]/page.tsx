'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, QrCode, Search, Loader2, GraduationCap, CalendarDays } from 'lucide-react';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';

interface VerifiedCard {
  valid: boolean;
  cardSerial?: string;
  status?: string;
  studentName?: string;
  studentCode?: string;
  grade?: string;
  section?: string;
  academicYear?: string;
  institution?: string;
  issuedAt?: string;
  message?: string;
}

type VerificationState = 'idle' | 'loading' | 'valid' | 'invalid' | 'error';

function formatDate(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Addis_Ababa',
    dateStyle: 'medium',
  }).format(date);
}

export default function IdCardVerificationPage({
  params,
}: {
  params: { serial: string };
}) {
  const [searchSerial, setSearchSerial] = useState(params?.serial || '');
  const [card, setCard] = useState<VerifiedCard | null>(null);
  const [state, setState] = useState<VerificationState>('idle');

  const verify = useCallback(async (serial: string) => {
    const clean = serial.trim();
    if (!clean) {
      setState('invalid');
      setCard({ valid: false, message: 'Enter a card serial number to verify.' });
      return;
    }
    setState('loading');
    setCard(null);
    try {
      const response = await fetch(
        `/api/v1/student-services/id-cards/verify/${encodeURIComponent(clean)}`,
        { cache: 'no-store' }
      );
      const data: VerifiedCard = await response.json();
      setCard(data);
      setState(data.valid ? 'valid' : response.status === 503 ? 'error' : 'invalid');
    } catch {
      setState('error');
      setCard({ valid: false, message: 'Verification service is unavailable. Please try again later.' });
    }
  }, []);

  useEffect(() => {
    const initial = params?.serial;
    if (initial) void verify(initial);
  }, [params?.serial, verify]);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="text-center space-y-2">
        <Badge variant="primary" size="sm">MOD-14 • Student Digital Credential Verification</Badge>
        <Heading level="h2">Cryptographic Student ID Verification</Heading>
        <Text variant="muted">
          Official real-time verification of MAFED Academy digital student identity cards (FR-023).
        </Text>
      </div>

      <div className="flex gap-2 max-w-md mx-auto">
        <Input
          placeholder="Card Serial Number"
          value={searchSerial}
          onChange={(e) => setSearchSerial(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void verify(searchSerial);
          }}
          leftIcon={<QrCode className="w-4 h-4" />}
        />
        <Button
          variant="primary"
          size="md"
          disabled={state === 'loading'}
          onClick={() => void verify(searchSerial)}
          leftIcon={state === 'loading' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
        >
          Verify
        </Button>
      </div>

      {state === 'loading' && (
        <div className="h-72 rounded-2xl bg-slate-100 animate-pulse" aria-busy="true" aria-label="Verifying card" />
      )}

      {state === 'error' && (
        <Card state="error" errorMessage={card?.message || 'Verification service is currently unavailable.'} />
      )}

      {state === 'invalid' && (
        <Card
          state="error"
          errorMessage={card?.message || 'Digital ID card serial not recognized or the card has been revoked.'}
        />
      )}

      {state === 'valid' && card?.valid && (
        <div className="space-y-6 animate-fadeIn">
          <div className="rounded-2xl border-2 border-stitch-primary overflow-hidden shadow-2xl bg-gradient-to-b from-stitch-primary to-stitch-primary-900 text-white p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between border-b border-stitch-primary-700 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-stitch-gold text-stitch-primary flex items-center justify-center shadow-md">
                  <GraduationCap className="w-7 h-7" />
                </div>
                <div>
                  <h3 className="text-lg font-black tracking-tight font-heading">
                    {card.institution || 'MAFED Academy'}
                  </h3>
                  <p className="text-xs text-stitch-gold font-semibold uppercase tracking-wider">
                    Official Student Identity Card • ተማሪ መታወቂያ
                  </p>
                </div>
              </div>

              <Badge variant={card.status === 'Active' ? 'active' : 'error'} size="md" dot>
                {card.status}
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 items-center">
              <div className="text-center space-y-3">
                <div className="w-32 h-40 mx-auto rounded-xl bg-stitch-surface border-2 border-stitch-gold flex flex-col items-center justify-center text-stitch-slate-muted shadow-inner">
                  <QrCode className="w-16 h-16 text-stitch-primary" />
                  <span className="text-[10px] font-bold uppercase text-stitch-primary mt-2">Valid Digital Credential</span>
                </div>
              </div>

              <div className="sm:col-span-2 space-y-3 text-sm">
                <div>
                  <span className="text-[11px] text-stitch-primary-200 uppercase block">Candidate Name / ስም</span>
                  <span className="text-xl font-extrabold text-white font-heading block">
                    {card.studentName}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs pt-1 border-t border-stitch-primary-700/60">
                  <div>
                    <span className="text-stitch-primary-200 block">Registration Number:</span>
                    <span className="font-mono font-bold text-white">{card.studentCode}</span>
                  </div>
                  <div>
                    <span className="text-stitch-primary-200 block">Grade & Section:</span>
                    <span className="font-bold text-white">
                      {card.grade} • {card.section}
                    </span>
                  </div>
                  <div>
                    <span className="text-stitch-primary-200 block">Card Serial:</span>
                    <span className="font-mono font-bold text-stitch-gold">{card.cardSerial}</span>
                  </div>
                  <div>
                    <span className="text-stitch-primary-200 block">Academic Year:</span>
                    <span className="font-bold text-white">{card.academicYear}</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-stitch-primary-700/60 flex items-center gap-1.5 text-xs text-stitch-primary-200">
                  <CalendarDays className="w-3.5 h-3.5 text-stitch-gold" />
                  <span>Issued: {formatDate(card.issuedAt)}</span>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-stitch-primary-700/80 flex items-center justify-between text-[10px] text-stitch-primary-200">
              <span className="flex items-center gap-1 font-mono">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                Validated against the institutional identity registry
              </span>
              <span>MAFED SMIS Institutional Authority</span>
            </div>
          </div>
        </div>
      )}

      {state === 'idle' && (
        <Card
          state="empty"
          emptyTitle="Ready to verify"
          emptyDescription="Enter a card serial number to check it against the student identity registry."
        />
      )}
    </div>
  );
}
