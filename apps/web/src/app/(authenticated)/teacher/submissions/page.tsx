'use client';

import React, { useState } from 'react';
import { useTeacherStore } from '@/lib/use-teacher-store';
import {
  CheckCircle2,
  Clock,
  FileCheck,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TeacherSubmissionsPage() {
  const { submissions, loading, error, gradeSubmission } = useTeacherStore();
  const [scores, setScores] = useState<Record<string, string>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const handleGrade = async (subId: string) => {
    const score = Number(scores[subId]);
    if (isNaN(score)) return;
    setSubmittingId(subId);
    setFormError(null);
    try {
      await gradeSubmission(subId, {
        score,
        comment: comments[subId]?.trim() || undefined,
      });
      setFeedback('Submission graded and student notified.');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to grade submission.');
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
          Student Work Review · MOD-07 / TC-032
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          Coursework Submissions Grading Inbox
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Evaluate versioned student submissions, record scores, and dispatch formative feedback.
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

      {loading && submissions.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
          <span>Loading student submissions...</span>
        </Card>
      ) : submissions.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No student assignment submissions have been uploaded yet.
        </Card>
      ) : (
        <div className="space-y-4">
          {submissions.map((sub) => (
            <Card key={sub.id} className="p-5 bg-white border-slate-200 shadow-sm space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-slate-600">{sub.studentCode}</span>
                    <h3 className="text-base font-bold text-slate-900">{sub.studentName}</h3>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        sub.status === 'Graded'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {sub.status} (v{sub.versionNo})
                    </span>
                    {sub.isLate && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
                        Late Submission
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-medium text-slate-600 mt-1">
                    {sub.assignmentTitle} · {sub.subjectName} ({sub.sectionName})
                  </p>
                  <p className="text-[11px] font-mono text-slate-400 mt-1 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Submitted {new Date(sub.submittedAt).toLocaleString()}
                  </p>
                  {sub.notes && (
                    <p className="text-xs text-slate-600 mt-2 italic">Student Note: "{sub.notes}"</p>
                  )}
                </div>

                {sub.score !== null && (
                  <div className="text-right">
                    <span className="text-lg font-serif font-black text-[#0C3B2E]">
                      {sub.score} / {sub.maxScore}
                    </span>
                    {sub.comment && <p className="text-xs text-slate-500">{sub.comment}</p>}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
                <Input
                  type="number"
                  min={0}
                  max={sub.maxScore}
                  step="0.5"
                  placeholder={`Score (0-${sub.maxScore})`}
                  value={scores[sub.id] ?? (sub.score !== null ? String(sub.score) : '')}
                  onChange={(e) => setScores((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                  className="text-xs"
                />
                <Input
                  placeholder="Formative feedback comment..."
                  value={comments[sub.id] ?? (sub.comment || '')}
                  onChange={(e) => setComments((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                  className="md:col-span-2 text-xs"
                />
                <Button
                  disabled={submittingId === sub.id}
                  onClick={() => handleGrade(sub.id)}
                  className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold cursor-pointer"
                >
                  <FileCheck className="w-4 h-4 mr-1.5" />
                  {submittingId === sub.id ? 'Saving...' : sub.status === 'Graded' ? 'Update Grade' : 'Record Grade'}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
