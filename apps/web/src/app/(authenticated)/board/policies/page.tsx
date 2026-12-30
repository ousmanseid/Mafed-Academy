'use client';

import React from 'react';
import Link from '@/components/ui/link';
import { ArrowLeft } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useBoardStore } from '@/lib/use-board-store';

/**
 * Policy ratifications are governance decisions of type PolicyApproval
 * (GET /governance/decisions, served by InstitutionalPolicyService). The system does not keep
 * a separate policy-document library, so this docket lists those recorded approvals.
 */
export default function BoardPoliciesPage() {
  const { resolutions, loadError, isLoaded } = useBoardStore();
  const policies = resolutions.filter((r) => r.decisionType === 'PolicyApproval');

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Link href="/board" className="hover:underline flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Board</span>
            </Link>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Approved policies</h1>
        </div>
      </div>

      {loadError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">{loadError}</div>
      )}

      {isLoaded && policies.length === 0 && !loadError && (
        <Card className="p-6 bg-white border-stitch-border text-xs text-slate-500">
          No policy approvals yet. Record one in the{' '}
          <Link href="/board/governance" className="font-bold text-stitch-primary hover:underline">
            decisions register
          </Link>
          .
        </Card>
      )}

      <div className="space-y-4">
        {policies.map((p) => (
          <Card key={p.id} className="p-6 bg-white border-stitch-border space-y-3">
            <div className="flex items-center gap-2 flex-wrap pb-3 border-b border-slate-100">
              <span className="font-mono font-bold text-slate-800 text-xs px-2 py-0.5 rounded bg-slate-100">{p.decisionNumber}</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200">
                Approved
              </span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">{p.summary}</p>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
              <span>{p.meetingCode ? `Meeting: ${p.meetingCode}` : 'Recorded outside a scheduled meeting'}</span>
              <span>
                Approved: <strong className="text-slate-800">{p.decidedAt || '—'}</strong>
              </span>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
} 
