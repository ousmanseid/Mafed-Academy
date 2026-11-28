'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';
import { Activity, Plus, ArrowLeft, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TeacherGradeProbationPage() {
  const { probation, loading, error, createProbationCase, updateProbationStatus } = useGradeHeadStore();
  const [isAdding, setIsAdding] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [studentEnrollmentId, setStudentEnrollmentId] = useState('');
  const [triggerReason, setTriggerReason] = useState('');
  const [interventionPlan, setInterventionPlan] = useState('');
  const [averageScore, setAverageScore] = useState('');

  useEffect(() => {
    if (!studentEnrollmentId && probation.students.length > 0) {
      setStudentEnrollmentId(probation.students[0]!.studentEnrollmentId);
    }
  }, [probation.students, studentEnrollmentId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentEnrollmentId || !triggerReason.trim() || !interventionPlan.trim()) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await createProbationCase({
        studentEnrollmentId,
        triggerReason: triggerReason.trim(),
        interventionPlan: interventionPlan.trim(),
        ...(averageScore ? { averageScore: Number(averageScore) } : {}),
      });
      setFeedback('Academic probation case recorded in PostgreSQL.');
      setIsAdding(false);
      setTriggerReason('');
      setInterventionPlan('');
      setAverageScore('');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save probation case.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusUpdate = async (caseId: string, status: string) => {
    setFormError(null);
    try {
      await updateProbationStatus(caseId, status);
      setFeedback(`Probation status updated to ${status}.`);
      setTimeout(() => setFeedback(null), 3000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to update probation status.');
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <Link href="/teacher/grade" className="text-xs font-bold text-[#0C3B2E] hover:underline inline-flex items-center gap-1 mb-2">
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
          className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#D99B26]" />
          {isAdding ? 'Cancel' : 'Open Probation Plan'}
        </Button>
      </div>

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-[#0C3B2E]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {(error || formError) && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{formError || error}</span>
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
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Current Average (Optional)</label>
              <Input
                type="number"
                min={0}
                max={100}
                step="0.1"
                value={averageScore}
                onChange={(e) => setAverageScore(e.target.value)}
                placeholder="e.g., 44.5"
              />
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
              <Button type="submit" disabled={submitting || !studentEnrollmentId} className="bg-[#0C3B2E] text-white text-xs font-bold px-6 cursor-pointer">
                {submitting ? 'Saving...' : 'Save Probation Case'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading && probation.cases.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
          <span>Loading academic probation docket...</span>
        </Card>
      ) : probation.cases.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No students are currently on academic probation in this grade.
        </Card>
      ) : (
        <div className="space-y-4">
          {probation.cases.map((c) => (
            <Card key={c.id} className="p-5 bg-white border-slate-200 shadow-sm">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-slate-500">{c.studentCode}</span>
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                      <Activity className="w-4 h-4 text-[#0C3B2E]" />
                      <span>{c.studentName}</span>
                    </h3>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                      {c.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 mt-1">
                    <strong>Trigger:</strong> {c.triggerReason}
                  </p>
                  <p className="text-xs text-slate-600 mt-1">
                    <strong>Plan:</strong> {c.interventionPlan}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 mt-1">
                    {c.averageScore !== null ? `Avg: ${c.averageScore}% · ` : ''}
                    {c.absencePercent !== null ? `Absence Rate: ${c.absencePercent}%` : ''}
                  </p>
                </div>

                {c.status !== 'Cleared' && (
                  <div className="flex gap-2 shrink-0">
                    {c.status === 'Active' && (
                      <Button size="sm" variant="outline" onClick={() => handleStatusUpdate(c.id, 'Monitoring')} className="text-xs font-bold cursor-pointer">
                        Move to Monitoring
                      </Button>
                    )}
                    <Button size="sm" onClick={() => handleStatusUpdate(c.id, 'Cleared')} className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">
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
