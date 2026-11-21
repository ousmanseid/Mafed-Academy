'use client';

import React from 'react';
import Link from 'next/link';
import {
  Building,
  ArrowLeft,
  CheckCircle,
  Clock,
  TrendingUp,
  DollarSign,
  Layers,
  Zap,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useBoardStore } from '@/lib/use-board-store';

export default function BoardStrategicProjectsPage() {
  const { projects, updateProjectProgress, feedbackNotice, setFeedbackNotice } = useBoardStore();

  const totalBudget = projects.reduce((acc, p) => acc + p.allocatedBudgetEtb, 0);
  const totalExpended = projects.reduce((acc, p) => acc + p.expendedEtb, 0);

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
            <span>Capital Infrastructure</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Campus Capital Expansion & Strategic Infrastructure
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Trustee-funded Phase 2 STEM Innovation Wing, solar clean microgrid, and architectural milestones
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-stitch-surface text-slate-800 border border-stitch-border flex items-center gap-1.5">
            <Building className="w-4 h-4 text-stitch-gold" />
            <span>Total Capital Commitment: ETB {(totalBudget / 1000000).toFixed(1)}M</span>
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

      {/* Capital Projects Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {projects.map((p) => (
          <Card key={p.projectId} className="p-6 bg-white border-stitch-border flex flex-col justify-between hover:shadow-md transition-shadow">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <span className="font-mono text-xs font-bold text-slate-400">{p.projectId}</span>
                <span
                  className={
                    p.milestoneStatus === 'COMPLETED'
                      ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200'
                  }
                >
                  {p.milestoneStatus}
                </span>
              </div>

              <h3 className="font-bold text-slate-900 text-sm mt-3">{p.projectName}</h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">{p.description}</p>

              {/* Progress Bar */}
              <div className="mt-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-medium">Construction Progress</span>
                  <span className="font-bold text-slate-900">{p.completionPercent}%</span>
                </div>
                <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                  <div
                    className="bg-stitch-primary h-full rounded-full transition-all duration-300"
                    style={{ width: `${p.completionPercent}%` }}
                  />
                </div>
              </div>

              <div className="mt-4 p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Allocated Budget:</span>
                  <span className="font-mono font-bold text-slate-900">ETB {p.allocatedBudgetEtb.toLocaleString()}.00</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Expended to Date:</span>
                  <span className="font-mono text-stitch-primary font-bold">ETB {p.expendedEtb.toLocaleString()}.00</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Lead Architectural Firm:</span>
                  <span className="text-slate-700 font-medium">{p.leadArchitect}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Target Handover Date:</span>
                  <span className="font-mono text-emerald-700 font-bold">{p.targetHandoverDate}</span>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
              <span className="text-[11px] text-slate-400">Trustee Capital Oversight</span>
              {p.completionPercent < 100 && (
                <button
                  type="button"
                  onClick={() => updateProjectProgress(p.projectId, p.completionPercent + 5, 'ON_SCHEDULE')}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-bold transition-colors"
                >
                  Log Milestone (+5%)
                </button>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
