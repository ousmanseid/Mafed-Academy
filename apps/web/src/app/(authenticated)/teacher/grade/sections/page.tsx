'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';
import { Users, ArrowLeft, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function TeacherGradeSectionsPage() {
  const { sectionsState, loading, error, reassignSection } = useGradeHeadStore();
  const [studentEnrollmentId, setStudentEnrollmentId] = useState('');
  const [targetSectionId, setTargetSectionId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!studentEnrollmentId && sectionsState.enrollments.length > 0) {
      setStudentEnrollmentId(sectionsState.enrollments[0]!.id);
    }
    if (!targetSectionId && sectionsState.sections.length > 0) {
      setTargetSectionId(sectionsState.sections[0]!.id);
    }
  }, [sectionsState.enrollments, sectionsState.sections, studentEnrollmentId, targetSectionId]);

  const handleBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentEnrollmentId || !targetSectionId) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await reassignSection(studentEnrollmentId, targetSectionId);
      setFeedback('Student section allocation balanced and audited.');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to reassign section.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <Link href="/teacher/grade" className="text-xs font-bold text-[#0C3B2E] hover:underline inline-flex items-center gap-1 mb-2">
          <ArrowLeft className="w-3.5 h-3.5" /> Grade Cohort Overview
        </Link>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
          Section Balancing &amp; Cohort Rosters
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Inspect live classroom capacities, gender distribution, and balance section assignments within the grade.
        </p>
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

      {loading && sectionsState.sections.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
          <span>Loading grade section distributions...</span>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {sectionsState.sections.map((s) => (
              <Card key={s.id} className="p-5 bg-white border-slate-200 shadow-sm space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-slate-900">{s.name}</h3>
                  <Users className="w-4 h-4 text-[#0C3B2E]" />
                </div>
                <p className="text-2xl font-serif font-black text-[#0C3B2E]">
                  {s.enrolledCount} / {s.capacity}
                </p>
                <p className="text-[11px] text-slate-500">
                  {s.streamName} · Room {s.roomCode} · M: {s.maleCount} / F: {s.femaleCount}
                </p>
              </Card>
            ))}
          </div>

          {sectionsState.enrollments.length > 0 && sectionsState.sections.length > 1 && (
            <Card className="p-6 bg-white border-slate-200 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900 mb-4">Reassign Student Section (Capacity Guarded)</h2>
              <form onSubmit={handleBalance} className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <select
                  value={studentEnrollmentId}
                  onChange={(e) => setStudentEnrollmentId(e.target.value)}
                  className="h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
                >
                  {sectionsState.enrollments.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.studentName} ({e.studentCode})
                    </option>
                  ))}
                </select>
                <select
                  value={targetSectionId}
                  onChange={(e) => setTargetSectionId(e.target.value)}
                  className="h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
                >
                  {sectionsState.sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.enrolledCount}/{s.capacity})
                    </option>
                  ))}
                </select>
                <Button type="submit" disabled={submitting} className="bg-[#0C3B2E] text-white text-xs font-bold cursor-pointer">
                  {submitting ? 'Transferring...' : 'Move Student to Section'}
                </Button>
              </form>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
