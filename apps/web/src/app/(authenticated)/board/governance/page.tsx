'use client';

import React from 'react';
import Link from 'next/link';
import {
  FileText,
  ArrowLeft,
  CheckCircle,
  AlertTriangle,
  Vote,
  Users,
  Calendar,
  Download,
  Scale,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useBoardStore } from '@/lib/use-board-store';

export default function BoardGovernancePage() {
  const { resolutions, voteResolution, exportBoardPack, feedbackNotice, setFeedbackNotice } = useBoardStore();

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Link href="/board" className="hover:underline flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>School Board Executive Review</span>
            </Link>
            <span>/</span>
            <span>Governance & Trustees</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Board Resolutions & Formal Meeting Minutes
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Statutory governance resolutions, trustee voting tallies, quorum validation, and official minutes register
          </p>
        </div>

        <button
          type="button"
          onClick={() => exportBoardPack()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 transition-colors shadow-2xs self-start md:self-center"
        >
          <Download className="w-4 h-4 text-stitch-gold" />
          <span>Export Minutes Archive</span>
        </button>
      </div>

      {feedbackNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{feedbackNotice}</span>
          <button onClick={() => setFeedbackNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Quorum & Trustee Panel Status */}
      <Card className="p-5 bg-stitch-surface border border-stitch-border flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-stitch-gold" />
            <span className="font-bold text-slate-900 text-sm">Board of Trustees Quorum: Awaiting live attendance data</span>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold text-[10px]">
              NO LIVE QUORUM DATA
            </span>
          </div>
          <p className="text-slate-600">
            The presiding officer is awaiting assignment. Minimum 5 votes required to adopt ordinary resolutions; 6 votes for capital allocations.
          </p>
        </div>
        <span className="text-slate-400 font-mono text-[11px] shrink-0">Meeting Schedule: Bi-Monthly Ordinary Session</span>
      </Card>

      {/* Resolutions Docket */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Vote className="w-4 h-4 text-stitch-gold-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Board Resolutions & Legislative Docket ({resolutions.length} Items)
            </h3>
          </div>
          <span className="text-xs text-slate-500">Charter Year 2017 E.C.</span>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {resolutions.map((r) => (
            <div key={r.id} className="py-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-slate-800 text-xs px-2 py-0.5 rounded bg-slate-100">
                    {r.id}
                  </span>
                  <h4 className="font-bold text-slate-900 text-sm">{r.title}</h4>
                  <span
                    className={
                      r.status === 'RATIFIED'
                        ? 'px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200'
                        : 'px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-bold border border-amber-200'
                    }
                  >
                    {r.status}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-mono">
                    {r.category}
                  </span>
                </div>

                <div className="text-xs font-bold text-slate-700">
                  <span className="text-emerald-700">{r.votesInFavor} For</span> ·{' '}
                  <span className="text-red-700">{r.votesAgainst} Against</span> ·{' '}
                  <span className="text-slate-500">{r.abstentions} Abstain</span>
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">{r.summary}</p>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-50 text-[11px] text-slate-500">
                <div className="flex items-center gap-3">
                  <span>Sponsor: <strong className="text-slate-700">{r.sponsor}</strong></span>
                  <span>•</span>
                  <span>Proposed: <span className="text-slate-600">{r.dateProposed}</span></span>
                  <span>•</span>
                  <span>Effective: <strong className="text-slate-700">{r.effectiveDate}</strong></span>
                </div>

                {r.status !== 'RATIFIED' && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => voteResolution(r.id, 'FOR')}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 font-bold text-xs"
                    >
                      Vote For
                    </button>
                    <button
                      type="button"
                      onClick={() => voteResolution(r.id, 'AGAINST')}
                      className="px-2.5 py-1 rounded-lg bg-red-600 text-white hover:bg-red-700 font-bold text-xs"
                    >
                      Vote Against
                    </button>
                    <button
                      type="button"
                      onClick={() => voteResolution(r.id, 'ABSTAIN')}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-bold text-xs"
                    >
                      Abstain
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
