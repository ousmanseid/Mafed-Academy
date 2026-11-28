'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';
import { HeartHandshake, Plus, ArrowLeft, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TeacherGradeConferencesPage() {
  const { conferencesState, loading, error, scheduleConference, updateConferenceStatus } = useGradeHeadStore();
  const [isAdding, setIsAdding] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [studentId, setStudentId] = useState('');
  const [proposedSlot, setProposedSlot] = useState('2026-12-15T10:00');

  useEffect(() => {
    if (!studentId && conferencesState.students.length > 0) {
      setStudentId(conferencesState.students[0]!.studentId);
    }
  }, [conferencesState.students, studentId]);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || !proposedSlot) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await scheduleConference({ studentId, proposedSlot: new Date(proposedSlot).toISOString() });
      setFeedback('Parent conference scheduled and guardian notified.');
      setIsAdding(false);
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to schedule conference.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatus = async (id: string, status: 'Accepted' | 'Declined' | 'Completed') => {
    setFormError(null);
    try {
      await updateConferenceStatus(id, status);
      setFeedback(`Conference marked ${status}.`);
      setTimeout(() => setFeedback(null), 3000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to update conference.');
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
            Parent Conferences Docket
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Schedule and track pastoral and academic parent conferences for students in your grade.
          </p>
        </div>

        <Button
          onClick={() => setIsAdding((prev) => !prev)}
          className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#D99B26]" />
          {isAdding ? 'Cancel' : 'Schedule Conference'}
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
          <form onSubmit={handleSchedule} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Student</label>
              <select
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
              >
                {conferencesState.students.map((s) => (
                  <option key={s.studentId} value={s.studentId}>
                    {s.studentName} ({s.studentCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Proposed Date &amp; Time</label>
              <Input type="datetime-local" value={proposedSlot} onChange={(e) => setProposedSlot(e.target.value)} required />
            </div>
            <div className="flex items-end">
              <Button type="submit" disabled={submitting || !studentId} className="w-full h-10 bg-[#0C3B2E] text-white text-xs font-bold cursor-pointer">
                {submitting ? 'Scheduling...' : 'Confirm Meeting Slot'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading && conferencesState.conferences.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
          <span>Loading parent conferences...</span>
        </Card>
      ) : conferencesState.conferences.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No parent conferences scheduled yet in this grade.
        </Card>
      ) : (
        <div className="space-y-4">
          {conferencesState.conferences.map((conf) => (
            <Card key={conf.id} className="p-5 bg-white border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <HeartHandshake className="w-4 h-4 text-[#0C3B2E]" />
                  <h3 className="text-base font-bold text-slate-900">
                    {conf.studentName} ({conf.studentCode})
                  </h3>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-[#0C3B2E] border border-emerald-200">
                    {conf.status}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Guardian: <strong>{conf.guardianName}</strong> · Slot: {new Date(conf.proposedSlot).toLocaleString()}
                </p>
              </div>

              {conf.status !== 'Completed' && (
                <div className="flex gap-2 shrink-0">
                  {conf.status === 'Pending' && (
                    <Button size="sm" variant="outline" onClick={() => handleStatus(conf.id, 'Accepted')} className="text-xs font-bold cursor-pointer">
                      Accept
                    </Button>
                  )}
                  <Button size="sm" onClick={() => handleStatus(conf.id, 'Completed')} className="bg-[#0C3B2E] text-white text-xs font-bold cursor-pointer">
                    Mark Completed
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
