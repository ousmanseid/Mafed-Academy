'use client';

import React from 'react';
import Link from 'next/link';
import {
  ShieldAlert,
  ArrowLeft,
  CheckCircle,
  AlertTriangle,
  Scale,
  UserX,
  FileText,
  Gavel,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useBoardStore } from '@/lib/use-board-store';

export default function BoardExpulsionsPage() {
  const { expulsions, ratifyExpulsionCase, feedbackNotice, setFeedbackNotice } = useBoardStore();

  const pendingCount = expulsions.filter((e) => e.boardDecision === 'PENDING_RATIFICATION').length;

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
            <span>Statutory Disciplinary Oversight</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Disciplinary Expulsion Ratification Panel
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Quorum review of Level 3 disciplinary recommendations escalated by School Director (ACT-03) pursuant to Institutional Code
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span>{pendingCount} Awaiting Board Determination</span>
          </span>
        </div>
      </div>

      {feedbackNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{feedbackNotice}</span>
          <button onClick={() => setFeedbackNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Statutory Requirement Warning */}
      <Card className="p-5 bg-amber-50/70 border border-amber-200 text-amber-900 rounded-xl space-y-2">
        <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-amber-800">
          <Scale className="w-4 h-4 text-amber-700" />
          <span>Statutory Authority: Permanent Student Expulsion Mandate</span>
        </div>
        <p className="text-xs text-amber-800/90 leading-relaxed">
          Pursuant to MAFED Academy Institutional Bylaws Article 19 and Addis Ababa Regional Education Bureau Disciplinary Directives,
          neither teachers nor the School Director may execute a final, permanent student expulsion. The Board of Trustees holds the sole
          statutory authority to ratify permanent expulsions after verifying that fair-hearing due process was fully accorded.
        </p>
      </Card>

      {/* Escalation Cases List */}
      <div className="space-y-4">
        {expulsions.map((c) => (
          <Card key={c.caseId} className="p-6 bg-white border-stitch-border space-y-4 hover:shadow-md transition-shadow">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono font-bold text-slate-800 text-xs px-2 py-0.5 rounded bg-slate-100">
                  {c.caseId}
                </span>
                <h3 className="font-bold text-slate-900 text-sm">{c.studentName}</h3>
                <span className="font-mono text-xs text-slate-500">({c.studentId})</span>
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                  {c.gradeLevel}
                </span>
              </div>

              <span
                className={
                  c.boardDecision === 'PENDING_RATIFICATION'
                    ? 'px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200'
                    : c.boardDecision === 'RATIFIED_EXPULSION'
                    ? 'px-2.5 py-1 rounded-full text-xs font-bold bg-red-100 text-red-800 border border-red-200'
                    : 'px-2.5 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800 border border-blue-200'
                }
              >
                {c.boardDecision}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs text-slate-700">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Incident Finding & Severity:</span>
              <p className="leading-relaxed font-medium">{c.incidentSummary}</p>
            </div>

            <div className="space-y-1 text-xs">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Director Recommendation:</span>
              <p className="text-slate-700 leading-relaxed">{c.directorRecommendation}</p>
            </div>

            <div className="p-3 rounded-lg bg-stitch-surface border border-stitch-border text-xs text-slate-700 space-y-1">
              <span className="font-bold text-slate-900 flex items-center gap-1.5">
                <Gavel className="w-3.5 h-3.5 text-stitch-gold" />
                <span>Legal Counsel Due Process Review:</span>
              </span>
              <p className="text-slate-600">{c.legalCounselReview}</p>
            </div>

            {c.boardDecision === 'PENDING_RATIFICATION' ? (
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-500">Formal Hearing Date: {c.hearingDate}</span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => ratifyExpulsionCase(c.caseId, 'COMMUTED_TO_SUSPENSION')}
                    className="px-3.5 py-1.5 rounded-lg border border-amber-300 text-amber-800 hover:bg-amber-50 text-xs font-bold transition-colors"
                  >
                    Commute to 2-Week Suspension
                  </button>
                  <button
                    type="button"
                    onClick={() => ratifyExpulsionCase(c.caseId, 'RATIFIED_EXPULSION')}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-red-700 text-white hover:bg-red-800 text-xs font-bold transition-colors shadow-2xs"
                  >
                    <Gavel className="w-3.5 h-3.5" />
                    <span>Ratify Expulsion</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>Ratified by: <strong className="text-slate-800">{c.ratifiedBy}</strong></span>
                <span>Date of Determination: <strong className="text-slate-800">{c.ratificationDate}</strong></span>
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
