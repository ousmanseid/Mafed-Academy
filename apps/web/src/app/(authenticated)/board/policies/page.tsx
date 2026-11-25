'use client';

import React from 'react';
import Link from 'next/link';
import {
  CheckCircle,
  ArrowLeft,
  Shield,
  FileText,
  AlertTriangle,
  Scale,
  Award,
  DollarSign,
  Download,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface PolicyItem {
  id: string;
  name: string;
  category: string;
  lastReviewDate: string;
  reviewCycle: string;
  status: string;
  statutoryRef: string;
  summary: string;
}

const POLICIES: PolicyItem[] = []; // ZERO-MOCK: fabricated records removed; live data hydration pending.

export default function BoardPoliciesPage() {
  const policies = POLICIES;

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
            <span>Statutory Governance</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Institutional Policy & Statutory Ratification Docket
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Official institutional bylaws, tuition tariff approvals (BR-023), safeguarding protocols, and admission quotas
          </p>
        </div>

        <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5 self-start md:self-center">
          <Shield className="w-4 h-4 text-emerald-600" />
          <span>{policies.length === 0 ? 'No verified policy records on file' : `${policies.length} Policies on record`}</span>
        </span>
      </div>

      {/* Policies List */}
      <div className="space-y-4">
        {policies.map((p) => (
          <Card key={p.id} className="p-6 bg-white border-stitch-border space-y-3 hover:shadow-md transition-shadow">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono font-bold text-slate-800 text-xs px-2 py-0.5 rounded bg-slate-100">
                  {p.id}
                </span>
                <h3 className="font-bold text-slate-900 text-sm">{p.name}</h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200">
                  {p.status}
                </span>
              </div>

              <span className="text-[11px] text-slate-400 font-mono">Cycle: {p.reviewCycle}</span>
            </div>

            <p className="text-xs text-slate-700 leading-relaxed">{p.summary}</p>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
              <div className="flex items-center gap-3">
                <span>Category: <strong className="text-slate-700">{p.category}</strong></span>
                <span>•</span>
                <span>Statutory Ref: <strong className="text-slate-700">{p.statutoryRef}</strong></span>
              </div>

              <span>Last Ratified: <strong className="text-slate-800">{p.lastReviewDate}</strong></span>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
