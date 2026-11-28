'use client';

import React, { useState, useEffect } from 'react';
import { useTeacherStore } from '@/lib/use-teacher-store';
import {
  Plus,
  FileText,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TeacherAssignmentsPage() {
  const { teacherAssignments, coursework, loading, error, createAssignment } = useTeacherStore();
  const [isCreating, setIsCreating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [teacherAssignmentId, setTeacherAssignmentId] = useState('');
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [maxScore, setMaxScore] = useState(20);
  const [dueAt, setDueAt] = useState('2026-12-20');
  const [allowLate, setAllowLate] = useState(false);

  useEffect(() => {
    if (!teacherAssignmentId && teacherAssignments.length > 0) {
      setTeacherAssignmentId(teacherAssignments[0]!.id);
    }
  }, [teacherAssignments, teacherAssignmentId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherAssignmentId || !title.trim() || !instructions.trim()) return;

    setSubmitting(true);
    setFormError(null);
    try {
      await createAssignment({
        teacherAssignmentId,
        title: title.trim(),
        instructions: instructions.trim(),
        maxScore: Number(maxScore),
        dueAt,
        allowLate,
      });
      setFeedback('Coursework assignment published to assigned class students.');
      setIsCreating(false);
      setTitle('');
      setInstructions('');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create assignment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Classroom Coursework · MOD-07
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Assignments &amp; Tasks
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Publish homework, projects, and lab tasks scoped strictly to your assigned sections.
          </p>
        </div>

        <Button
          onClick={() => setIsCreating((prev) => !prev)}
          className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4 text-[#D99B26]" />
          <span>{isCreating ? 'Cancel' : 'Create Assignment'}</span>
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

      {isCreating && (
        <Card className="p-6 bg-white border-emerald-200 shadow-sm">
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Target Section &amp; Subject
              </label>
              <select
                value={teacherAssignmentId}
                onChange={(e) => setTeacherAssignmentId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs font-medium bg-white"
              >
                {teacherAssignments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.subjectName} — {a.sectionName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Assignment Title
              </label>
              <Input
                placeholder="e.g., Unit 3 Calculus Problem Set"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Maximum Score
              </label>
              <Input
                type="number"
                min={1}
                value={maxScore}
                onChange={(e) => setMaxScore(Number(e.target.value))}
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Due Date
              </label>
              <Input
                type="date"
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
                required
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Instructions
              </label>
              <textarea
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                rows={3}
                required
                placeholder="Detailed expectations and submission guidelines..."
                className="w-full p-3 rounded-lg border border-slate-200 text-xs"
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                id="allow-late"
                type="checkbox"
                checked={allowLate}
                onChange={(e) => setAllowLate(e.target.checked)}
              />
              <label htmlFor="allow-late" className="text-xs text-slate-700 font-medium">
                Allow late submissions
              </label>
            </div>
            <div className="flex justify-end">
              <Button
                type="submit"
                disabled={submitting || !teacherAssignmentId}
                className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold px-6 cursor-pointer"
              >
                {submitting ? 'Publishing...' : 'Publish Assignment'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading && coursework.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
          <span>Loading published assignments...</span>
        </Card>
      ) : coursework.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No assignments published yet. Click Create Assignment to issue coursework to your classes.
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {coursework.map((item) => (
            <Card key={item.id} className="p-5 bg-white border-slate-200 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-[#0C3B2E] border border-emerald-200">
                      {item.subjectName} · {item.sectionName}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      Max {item.maxScore} pts
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 mt-2 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#0C3B2E]" />
                    <span>{item.title}</span>
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">{item.instructions}</p>
                  <p className="text-[11px] font-mono text-slate-500 mt-2 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    Due: {new Date(item.dueAt).toLocaleDateString()} · Late Allowed: {item.allowLate ? 'Yes' : 'No'}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-bold text-slate-900">
                    {item.gradedCount} / {item.submissionsCount} Graded
                  </p>
                  <p className="text-[11px] text-amber-700 font-medium">
                    {item.pendingCount} pending review
                  </p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
