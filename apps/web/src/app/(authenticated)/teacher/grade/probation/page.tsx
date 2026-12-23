'use client';

import React, { useState, useEffect } from 'react';
import { readable } from '@/lib/display-text';
import Link from 'next/link';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';
import { Activity, Plus, ArrowLeft, AlertTriangle, Loader2 } from 'lucide-react';
import { FilterBar, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/lib/toast';

export default function TeacherGradeProbationPage() {
  const { probation, loading, error, createProbationCase, updateProbationStatus } = useGradeHeadStore();
  const [isAdding, setIsAdding] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [studentEnrollmentId, setStudentEnrollmentId] = useState('');
  const [triggerReason, setTriggerReason] = useState('');
  const [interventionPlan, setInterventionPlan] = useState('');

  useEffect(() => {
    if (!studentEnrollmentId && probation.students.length > 0) {
      setStudentEnrollmentId(probation.students[0]!.studentEnrollmentId);
    }
  }, [probation.students, studentEnrollmentId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentEnrollmentId || !triggerReason.trim() || !interventionPlan.trim()) return;
    setSubmitting(true);
    try {
      await createProbationCase({
        studentEnrollmentId,
        triggerReason: triggerReason.trim(),
        interventionPlan: interventionPlan.trim(),
      });
      toast.success('Academic probation case recorded.');
      setIsAdding(false);
      setTriggerReason('');
      setInterventionPlan('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save probation case.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusUpdate = async (caseId: string, status: string) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await updateProbationStatus(caseId, status);
      toast.success(`Probation status updated to ${status}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update probation status.');
    } finally {
      setSubmitting(false);
    }
  };

  const filters = useFilters({ search: '', status: '' });
  const visible = probation.cases.filter(
    (c) =>
      matchesSearch(filters.applied.search, c.studentName, c.studentCode, c.triggerReason) &&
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
            Academic Probation &amp; At-Risk Plans
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Monitor students with failing averages or excessive absences and manage structured academic interventions.
          </p>
        </div>

        <Button
          onClick={() => setIsAdding((prev) => !prev)}
          className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#B07D4F]" />
          {isAdding ? 'Cancel' : 'Open Probation Plan'}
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
                value={studentEnrollmentId}
                onChange={(e) => setStudentEnrollmentId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
              >
                {probation.students.map((s) => (
                  <option key={s.studentEnrollmentId} value={s.studentEnrollmentId}>
                    {s.studentName} ({s.studentCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <span className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Semester Average</span>
              <p className="h-10 flex items-center px-3 rounded-lg border border-dashed border-slate-200 text-xs text-slate-500 bg-slate-50">
                Calculated automatically from the student&apos;s published results
              </p>
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Trigger Reason</label>
              <Input
                value={triggerReason}
                onChange={(e) => setTriggerReason(e.target.value)}
                placeholder="e.g., Term average below 50% in Mathematics and Physics"
                required
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Intervention Plan</label>
              <Input
                value={interventionPlan}
                onChange={(e) => setInterventionPlan(e.target.value)}
                placeholder="Weekly tutoring + parent progress check-in..."
                required
              />
            </div>
            <div className="md:col-span-2 flex justify-end">
              <Button type="submit" disabled={submitting || !studentEnrollmentId} className="bg-[#0B1843] text-white text-xs font-bold px-6 cursor-pointer">
                {submitting ? 'Saving...' : 'Save Probation Case'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {probation.cases.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={visible.length}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Student or reason' },
            { id: 'status', type: 'select', label: 'Status', allLabel: 'All statuses', options: optionsFrom(probation.cases, (r) => r.status, readable) },
          ]}
        />
      )}

      {loading && probation.cases.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Loading academic probation docket...</span>
        </Card>
      ) : probation.cases.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No students are currently on academic probation in this grade.
        </Card>
      ) : (
        <div className="space-y-4">
          {visible.map((c) => (
            <Card key={c.id} className="p-5 bg-white border-slate-200 shadow-sm">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-slate-500">{c.studentCode}</span>
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                      <Activity className="w-4 h-4 text-[#0B1843]" />
                      <span>{c.studentName}</span>
                    </h3>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                      {readable(c.status)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 mt-1">
                    <strong>Trigger:</strong> {c.triggerReason}
                  </p>
                  <p className="text-xs text-slate-600 mt-1">
                    <strong>Plan:</strong> {c.interventionPlan}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 mt-1">
                    {c.averageScore !== null ? `Semester avg: ${c.averageScore} · ` : 'Semester avg: not yet published · '}
                    {c.absencePercent !== null ? `Absence Rate: ${c.absencePercent}%` : ''}
                  </p>
                </div>

                {c.status !== 'Cleared' && (
                  <div className="flex gap-2 shrink-0">
                    {c.status === 'Active' && (
                      <Button size="sm" variant="outline" disabled={submitting} onClick={() => handleStatusUpdate(c.id, 'Monitoring')} className="text-xs font-bold cursor-pointer">
                        Move to Monitoring
                      </Button>
                    )}
                    <Button size="sm" disabled={submitting} onClick={() => handleStatusUpdate(c.id, 'Cleared')} className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">
                      Mark Cleared
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
