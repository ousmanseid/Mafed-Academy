'use client';

import React from 'react';
import { readable } from '@/lib/display-text';
import Link from 'next/link';
import { useDeptHeadStore } from '@/lib/use-depthead-store';
import { Shield, ArrowLeft, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';

export default function TeacherDepartmentDiscrepanciesPage() {
  const { discrepancies, loading, error } = useDeptHeadStore();

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <Link href="/teacher/department" className="text-xs font-bold text-[#0B1843] hover:underline inline-flex items-center gap-1 mb-2">
          <ArrowLeft className="w-3.5 h-3.5" /> Department Head Overview
        </Link>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
          Academic Discrepancies &amp; Corrections
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Returned grade batches and post-publication score correction petitions in your department.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && discrepancies.corrections.length === 0 && discrepancies.returnedSubmissions.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Loading discrepancy audit records...</span>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#0B1843]" />
              <span>Returned Mark Submissions</span>
            </h2>
            {discrepancies.returnedSubmissions.length === 0 ? (
              <p className="text-xs text-slate-500">No returned mark batches in your department.</p>
            ) : (
              <div className="space-y-3">
                {discrepancies.returnedSubmissions.map((item) => (
                  <div key={item.id} className="p-3.5 rounded-xl border border-red-100 bg-red-50/40 text-xs">
                    <p className="font-bold text-slate-900">
                      {item.subjectName} — {item.examinationName}
                    </p>
                    <p className="text-red-700 font-medium mt-0.5">{readable(item.status)}</p>
                    {item.latestComment && <p className="text-slate-600 mt-1">{item.latestComment}</p>}
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#B07D4F]" />
              <span>Post-Publication Correction Petitions</span>
            </h2>
            {discrepancies.corrections.length === 0 ? (
              <p className="text-xs text-slate-500">No correction petitions logged for your department subjects.</p>
            ) : (
              <div className="space-y-3">
                {discrepancies.corrections.map((c) => (
                  <div key={c.id} className="p-3.5 rounded-xl border border-slate-200 text-xs">
                    <div className="flex justify-between font-bold text-slate-900">
                      <span>{c.studentName} ({c.studentCode})</span>
                      <span className="text-[#0B1843]">{readable(c.status)}</span>
                    </div>
                    <p className="text-slate-600 mt-1">
                      {c.subjectName} · Proposed Score: <strong>{c.proposedScore}</strong>
                    </p>
                    <p className="text-slate-500 italic mt-1">"{c.reason}"</p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
