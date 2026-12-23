'use client';

import React from 'react';
import { readable } from '@/lib/display-text';
import Link from 'next/link';
import {
  Award,
  ArrowLeft,
  TrendingUp,
  CheckCircle,
  GraduationCap,
  Users,
  BookOpen,
  Shield,
  Layers,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useBoardStore } from '@/lib/use-board-store';

export default function BoardAcademicsPage() {
  const { benchmarks } = useBoardStore();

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
            <span>Academic Standards & Quality</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Strategic Academic Performance & MoE Benchmarks
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Grade 12 national university qualification standing, pedagogical faculty qualifications, and STEM focus metrics
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
            <GraduationCap className="w-4 h-4 text-emerald-600" />
            <span>No ranking data yet</span>
          </span>
        </div>
      </div>

      {/* Strategic Benchmarks Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {benchmarks.map((bm) => (
          <Card key={bm.metricId} className="p-6 bg-white border-stitch-border flex flex-col justify-between hover:shadow-md transition-shadow">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <span className="text-[11px] text-slate-500 font-semibold">{readable(bm.category)}</span>
                {bm.status && (
                  <span
                    className={
                      bm.status === 'EXCEEDED'
                        ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200'
                    }
                  >
                    {readable(bm.status)}
                  </span>
                )}
              </div>

              <h3 className="font-bold text-slate-900 text-sm mt-3">{bm.title}</h3>

              <div className="flex items-baseline gap-3 mt-3">
                <span className="text-3xl font-extrabold text-stitch-primary font-heading">
                  {bm.currentValue}
                </span>
                <span className="text-xs text-slate-500">
                  Target: <strong className="text-slate-700">{bm.targetValue || '—'}</strong>
                </span>
              </div>

              <div className="mt-3 p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-xs text-slate-600 space-y-1">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">External Benchmark:</span>
                <p className="font-medium text-slate-700">{bm.benchmarkStandard || 'No external benchmark on record'}</p>
              </div>

              <p className="text-xs text-slate-500 mt-2 leading-relaxed">{bm.notes}</p>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
              <span className="text-emerald-700 font-bold flex items-center gap-1">
                <CheckCircle className="w-3.5 h-3.5" />
                <span>Awaiting verification</span>
              </span>
            </div>
          </Card>
        ))}
      </div>

      {/* Curriculum Distribution & Faculty Quality */}
      <Card className="p-6 bg-white border-stitch-border space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-stitch-gold-700" />
          Academic Cohort Stream & Faculty Ratio Analytics
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-slate-500 font-bold uppercase text-[10px] block mb-1">Student-Faculty Ratio</span>
            <span className="text-xl font-extrabold text-slate-900">N/A</span>
            <p className="text-slate-500 text-[11px] mt-1">Not computed by the system yet</p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-slate-500 font-bold uppercase text-[10px] block mb-1">Laboratory Practical Hours</span>
            <span className="text-xl font-extrabold text-stitch-primary">N/A</span>
            <p className="text-slate-500 text-[11px] mt-1">Not computed by the system yet</p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-slate-500 font-bold uppercase text-[10px] block mb-1">English Medium Instruction</span>
            <span className="text-xl font-extrabold text-slate-500">N/A</span>
            <p className="text-slate-500 text-[11px] mt-1">Not computed by the system yet</p>
          </div>
        </div>
      </Card>
    </div>
  );
}
