'use client';

import React, { useState, useEffect } from 'react';
import { readable } from '@/lib/display-text';
import Link from 'next/link';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';
import { ShieldCheck, Plus, ArrowLeft, AlertTriangle, Loader2 } from 'lucide-react';
import { FilterBar, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/lib/toast';

const STATUS_TRANSITIONS: Record<string, string[]> = {
  Open: ['Investigating', 'HearingScheduled', 'Closed'],
  Investigating: ['HearingScheduled', 'DecisionMade', 'Closed'],
  HearingScheduled: ['DecisionMade', 'Closed'],
  DecisionMade: ['Closed', 'Appealed'],
  Appealed: ['DecisionMade', 'Closed'],
};

export default function TeacherGradeCasesPage() {
  const { cases, caseStudents, loading, error, createCase, transitionCase } = useGradeHeadStore();
  const [isAdding, setIsAdding] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [studentId, setStudentId] = useState('');
  const [severity, setSeverity] = useState('Moderate');
  const [summary, setSummary] = useState('');

  useEffect(() => {
    if (!studentId && caseStudents.length > 0) {
      setStudentId(caseStudents[0]!.studentId);
    }
  }, [caseStudents, studentId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || summary.trim().length < 10) return;
    setSubmitting(true);
    try {
      await createCase({ studentId, severity, summary: summary.trim() });
      toast.success('Disciplinary case logged.');
      setIsAdding(false);
      setSummary('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create case.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransition = async (caseId: string, newStatus: string) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await transitionCase(caseId, newStatus, `Updated by Head of Grade to ${newStatus}`);
      toast.success(`Case status updated to ${newStatus}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to transition case.');
    } finally {
      setSubmitting(false);
    }
  };

  const filters = useFilters({ search: '', severity: '', status: '' });
  const visible = cases.filter(
    (c) =>
      matchesSearch(filters.applied.search, c.studentName, c.studentCode, c.summary) &&
      (!filters.applied.severity || c.severity === filters.applied.severity) &&
      (!filters.applied.status || c.status === filters.applied.status),
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <Link href="/teacher/grade" className="text-xs font-bold text-[#0B1843] hover:underline inline-flex items-center gap-1 mb-2">
            <ArrowLeft className="w-3.5 h-3.5" /> Grade Cohort Overview
          </Link>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
            Disciplinary &amp; Pastoral Cases
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Scoped strictly to students enrolled in your appointed grade cohort.
          </p>
        </div>

        <Button
          onClick={() => setIsAdding((prev) => !prev)}
          className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#B07D4F]" />
          {isAdding ? 'Cancel' : 'Log Incident Case'}
        </Button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isAdding && (
        <Card className="p-6 bg-white border-emerald-200 shadow-sm">
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Student</label>
              <select
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
              >
                {caseStudents.map((s) => (
                  <option key={s.studentId} value={s.studentId}>
                    {s.studentName} ({s.studentCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Severity</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
              >
                <option value="Minor">Minor</option>
                <option value="Moderate">Moderate</option>
                <option value="Major">Major</option>
                <option value="Severe">Severe</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Incident Summary (min 10 chars)
              </label>
              <Input
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Objective summary of reported conduct incident..."
                required
              />
            </div>
            <div className="md:col-span-2 flex justify-end">
              <Button type="submit" disabled={submitting || !studentId} className="bg-[#0B1843] text-white text-xs font-bold px-6 cursor-pointer">
                {submitting ? 'Saving...' : 'Create Disciplinary Case'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {cases.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={visible.length}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Student or summary' },
            { id: 'severity', type: 'select', label: 'Severity', allLabel: 'All severities', options: optionsFrom(cases, (r) => r.severity, readable) },
            { id: 'status', type: 'select', label: 'Status', allLabel: 'All statuses', options: optionsFrom(cases, (r) => r.status, readable) },
          ]}
        />
      )}

      {loading && cases.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Loading grade disciplinary cases...</span>
        </Card>
      ) : cases.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No disciplinary cases logged in your grade cohort.
        </Card>
      ) : (
        <div className="space-y-4">
          {visible.map((c) => {
            const nextStates = STATUS_TRANSITIONS[c.status] || [];
            return (
              <Card key={c.id} className="p-5 bg-white border-slate-200 shadow-sm">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-slate-500">{c.studentCode}</span>
                      <h3 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[#0B1843]" />
                        <span>{c.studentName}</span>
                      </h3>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                        {c.severity}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0]">
                        {readable(c.status)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 mt-2">{c.summary}</p>
                    <p className="text-[11px] font-mono text-slate-400 mt-1">
                      Recorded {new Date(c.createdAt).toLocaleDateString()}
                    </p>
                  </div>

                  {nextStates.length > 0 && (
                    <div className="flex flex-wrap gap-2 shrink-0">
                      {nextStates.map((st) => (
                        <Button
                          key={st}
                          size="sm"
                          variant="outline"
                          disabled={submitting}
                          onClick={() => handleTransition(c.id, st)}
                          className="text-xs font-bold cursor-pointer"
                        >
                          Move → {st}
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
