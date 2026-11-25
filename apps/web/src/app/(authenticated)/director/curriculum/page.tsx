'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { BookOpen, RefreshCw, ShieldCheck } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';

export default function DirectorCurriculumPage() {
  const [overview, setOverview] = useState<any | null>(null);
  const [curricula, setCurricula] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const [ovRes, curRes] = await Promise.all([
        fetch('/api/v1/director/overview', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('/api/v1/academics/curriculum', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);
      if (ovRes) setOverview(ovRes);
      if (Array.isArray(curRes)) setCurricula(curRes);
      else if (Array.isArray(curRes?.data)) setCurricula(curRes.data);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useRealtimeSync(['academics', 'registrar'], () => void loadData(true));

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Read-Only Academic Structure Oversight · ACT-03
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Academic &amp; Curriculum Standards (Read-Only)
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Executive read-only visibility into active Academic Years, Grades (1–12), Subjects, and Numerical Evaluation configuration.
          </p>
        </div>

        <Button variant="outline" size="sm" onClick={() => void loadData(false)} className="text-xs self-start">
          <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      <Card className="p-5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-700 flex items-center gap-3">
        <ShieldCheck className="w-5 h-5 text-[#0C3B2E] shrink-0" />
        <span>
          <strong>Institutional Authority Separation:</strong> The School Director inspects Academic Structure, Enrollments, and Numerical Summaries read-only. Modifications to academic structure, classes, and curriculum mappings are performed exclusively by the Registrar Office.
        </span>
      </Card>

      {/* Years & Grades */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
        <Card className="p-5 bg-white border-slate-200 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Academic Years &amp; Semesters</h2>
          {(overview?.academicYears || []).map((y: any) => (
            <div key={y.id} className="p-3 rounded-xl bg-slate-50 border flex justify-between">
              <div>
                <span className="font-bold text-slate-900 block">{y.name}</span>
                <span className="text-slate-500">
                  Terms: {(y.terms || []).map((t: any) => t.name).join(', ') || 'None'}
                </span>
              </div>
              <span className="font-bold text-[#0C3B2E]">{y.isCurrent ? 'CURRENT' : y.status}</span>
            </div>
          ))}
        </Card>

        <Card className="p-5 bg-white border-slate-200 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Grades &amp; Enrollment Counts</h2>
          <div className="grid grid-cols-2 gap-2">
            {(overview?.grades || []).map((g: any) => (
              <div key={g.id} className="p-2.5 rounded-lg bg-slate-50 border flex justify-between">
                <span className="font-semibold">{g.name}</span>
                <span className="font-mono font-bold text-[#0C3B2E]">{g.enrolledCount} enrolled</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Subjects & Curriculum Mappings */}
      <Card className="p-6 bg-white border-slate-200 space-y-4 text-xs">
        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-[#0C3B2E]" />
          Configured Subjects &amp; Numerical Max Marks ({overview?.subjects?.length ?? 0} Subjects)
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 border-b text-[10px] uppercase text-slate-500">
              <tr>
                <th className="py-2 px-3">Grade</th>
                <th className="py-2 px-3">Subject</th>
                <th className="py-2 px-3">Semester</th>
                <th className="py-2 px-3">Max / Passing Marks</th>
                <th className="py-2 px-3">Periods / Wk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {curricula.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    {(overview?.subjects || []).length > 0
                      ? 'Select individual grade filters via Registrar curriculum to view per-grade mappings.'
                      : 'No curriculum mappings configured yet.'}
                  </td>
                </tr>
              ) : (
                curricula.map((c: any) => (
                  <tr key={c.id}>
                    <td className="py-2 px-3 font-semibold">{c.grade?.name || c.gradeId}</td>
                    <td className="py-2 px-3 font-bold text-slate-900">{c.subject?.name} ({c.subject?.code})</td>
                    <td className="py-2 px-3">{c.semester || 'Both'}</td>
                    <td className="py-2 px-3 font-mono">{Number(c.maxMarks || 100)} / {Number(c.passingMark || 50)}</td>
                    <td className="py-2 px-3 font-mono">{c.weeklyPeriods}/wk</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
