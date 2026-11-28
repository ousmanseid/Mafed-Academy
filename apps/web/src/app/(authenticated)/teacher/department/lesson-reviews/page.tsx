'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useDeptHeadStore } from '@/lib/use-depthead-store';
import { FileSearch, CheckCircle2, XCircle, ArrowLeft, ShieldAlert, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TeacherDepartmentLessonReviewsPage() {
  const { lessonReviews, loading, error, reviewLessonPlan } = useDeptHeadStore();
  const [revisingId, setRevisingId] = useState<string | null>(null);
  const [reviewComment, setReviewComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const handleApprove = async (id: string) => {
    setSubmitting(true);
    setFormError(null);
    try {
      await reviewLessonPlan(id, 'Approved', 'Aligned with department syllabus');
      setFeedback('Lesson plan approved.');
      setTimeout(() => setFeedback(null), 3000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to approve lesson plan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevisionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revisingId || !reviewComment.trim()) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await reviewLessonPlan(revisingId, 'RevisionRequested', reviewComment.trim());
      setFeedback('Revision requested from teacher.');
      setRevisingId(null);
      setReviewComment('');
      setTimeout(() => setFeedback(null), 3000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to request revision.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <Link href="/teacher/department" className="text-xs font-bold text-[#0C3B2E] hover:underline inline-flex items-center gap-1 mb-2">
          <ArrowLeft className="w-3.5 h-3.5" /> Department Head Overview
        </Link>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
          Lesson Plan Reviews
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Inspect weekly lesson plans submitted by department faculty and verify curriculum alignment.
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

      {revisingId && (
        <Card className="p-6 bg-amber-50 border-amber-200 shadow-sm">
          <form onSubmit={handleRevisionSubmit} className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Specify Pedagogical Revision Feedback</h3>
            <Input
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="Objectives or assessment checks needing adjustment..."
              className="bg-white"
              required
            />
            <div className="flex gap-2">
              <Button type="submit" disabled={submitting} className="bg-red-700 text-white text-xs font-bold cursor-pointer">
                Request Revision
              </Button>
              <Button type="button" variant="outline" onClick={() => setRevisingId(null)} className="text-xs font-bold">
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading && lessonReviews.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
          <span>Loading department lesson plans...</span>
        </Card>
      ) : lessonReviews.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No lesson plans found for your department.
        </Card>
      ) : (
        <div className="space-y-4">
          {lessonReviews.map((lp) => (
            <Card key={lp.id} className="p-5 bg-white border-slate-200 shadow-sm">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      Week {lp.weekNumber}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-[#0C3B2E] border border-emerald-200">
                      {lp.subjectName} · {lp.sectionName}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                      {lp.status}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 mt-2 flex items-center gap-2">
                    <FileSearch className="w-4 h-4 text-[#0C3B2E]" />
                    <span>{lp.title}</span>
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Author: <strong>{lp.teacherName}</strong> ({lp.teacherEmployeeCode})
                  </p>
                  <p className="text-xs text-slate-700 mt-2">{lp.objectives}</p>
                </div>

                {lp.status === 'Submitted' && (
                  lp.isSelfPlan ? (
                    <div className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl flex items-center gap-2 shrink-0">
                      <ShieldAlert className="w-4 h-4" />
                      <span>IC-05: Cannot self-approve own plan</span>
                    </div>
                  ) : (
                    <div className="flex gap-2 shrink-0">
                      <Button
                        size="sm"
                        disabled={submitting}
                        onClick={() => handleApprove(lp.id)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4 mr-1" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={submitting}
                        onClick={() => {
                          setRevisingId(lp.id);
                          setReviewComment('');
                        }}
                        className="text-red-700 border-red-200 hover:bg-red-50 text-xs font-bold cursor-pointer"
                      >
                        <XCircle className="w-4 h-4 mr-1" /> Request Revision
                      </Button>
                    </div>
                  )
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
