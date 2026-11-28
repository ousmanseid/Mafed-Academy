'use client';

import React, { useState, useEffect } from 'react';
import { useTeacherStore } from '@/lib/use-teacher-store';
import {
  BookOpen,
  Plus,
  Send,
  CheckCircle2,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TeacherLessonsPage() {
  const {
    teacherAssignments,
    lessonPlans,
    loading,
    error,
    createLessonPlan,
    submitLessonPlan,
  } = useTeacherStore();

  const [isCreating, setIsCreating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [teacherAssignmentId, setTeacherAssignmentId] = useState('');
  const [weekNumber, setWeekNumber] = useState(1);
  const [title, setTitle] = useState('');
  const [objectives, setObjectives] = useState('');
  const [materialsSummary, setMaterialsSummary] = useState('');

  useEffect(() => {
    if (!teacherAssignmentId && teacherAssignments.length > 0) {
      setTeacherAssignmentId(teacherAssignments[0]!.id);
    }
  }, [teacherAssignments, teacherAssignmentId]);

  const handleCreate = async (e: React.FormEvent, submitNow = false) => {
    e.preventDefault();
    if (!teacherAssignmentId || !title.trim() || !objectives.trim()) return;

    setSubmitting(true);
    setFormError(null);
    try {
      await createLessonPlan({
        teacherAssignmentId,
        weekNumber: Number(weekNumber),
        title: title.trim(),
        objectives: objectives.trim(),
        materialsSummary: materialsSummary.trim(),
        submitNow,
      });
      setFeedback(
        submitNow
          ? 'Lesson plan saved and submitted for Department Head review.'
          : 'Lesson plan saved as Draft in PostgreSQL.',
      );
      setIsCreating(false);
      setTitle('');
      setObjectives('');
      setMaterialsSummary('');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save lesson plan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitDraft = async (id: string) => {
    setFormError(null);
    try {
      await submitLessonPlan(id);
      setFeedback('Lesson plan submitted for Department Head approval.');
      setTimeout(() => setFeedback(null), 3000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit lesson plan.');
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Curriculum Pacing · MOD-07
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Lesson Plans &amp; Syllabus Delivery
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Author weekly instructional plans and submit them to your Department Head for curriculum review.
          </p>
        </div>

        <Button
          onClick={() => setIsCreating((prev) => !prev)}
          className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4 text-[#D99B26]" />
          <span>{isCreating ? 'Cancel' : 'Author Lesson Plan'}</span>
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
          <form onSubmit={(e) => handleCreate(e, false)} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Class &amp; Subject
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
                Week Number
              </label>
              <Input
                type="number"
                min={1}
                max={42}
                value={weekNumber}
                onChange={(e) => setWeekNumber(Number(e.target.value))}
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Lesson Title
              </label>
              <Input
                placeholder="e.g., Trigonometric Identities & Proofs"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Learning Objectives &amp; Methodology
              </label>
              <textarea
                value={objectives}
                onChange={(e) => setObjectives(e.target.value)}
                rows={3}
                required
                placeholder="Curriculum competencies, formative checks, and classroom activities..."
                className="w-full p-3 rounded-lg border border-slate-200 text-xs"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Teaching Aids / References
              </label>
              <Input
                placeholder="Textbook chapters, lab apparatus, worksheets..."
                value={materialsSummary}
                onChange={(e) => setMaterialsSummary(e.target.value)}
              />
            </div>
            <div className="md:col-span-3 flex justify-end gap-2">
              <Button
                type="submit"
                disabled={submitting || !teacherAssignmentId}
                variant="outline"
                className="text-xs font-bold cursor-pointer"
              >
                Save as Draft
              </Button>
              <Button
                type="button"
                disabled={submitting || !teacherAssignmentId}
                onClick={(e) => handleCreate(e, true)}
                className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 mr-1.5" /> Save &amp; Submit to Dept Head
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading && lessonPlans.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
          <span>Loading lesson plans...</span>
        </Card>
      ) : lessonPlans.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No lesson plans created yet.
        </Card>
      ) : (
        <div className="space-y-4">
          {lessonPlans.map((lp) => (
            <Card key={lp.id} className="p-5 bg-white border-slate-200 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      Week {lp.weekNumber}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-[#0C3B2E] border border-emerald-200">
                      {lp.subjectName} · {lp.sectionName}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        lp.status === 'Approved'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : lp.status === 'RevisionRequested'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {lp.status}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 mt-2 flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[#0C3B2E]" />
                    <span>{lp.title}</span>
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">{lp.objectives}</p>
                  {lp.reviewComment && (
                    <p className="text-xs text-red-700 mt-2 bg-red-50 border border-red-100 rounded-lg px-3 py-1.5">
                      <strong>Department Head Feedback:</strong> {lp.reviewComment}
                    </p>
                  )}
                </div>

                {(lp.status === 'Draft' || lp.status === 'RevisionRequested') && (
                  <Button
                    onClick={() => handleSubmitDraft(lp.id)}
                    size="sm"
                    className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold shrink-0 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5 mr-1.5" /> Submit for Review
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
