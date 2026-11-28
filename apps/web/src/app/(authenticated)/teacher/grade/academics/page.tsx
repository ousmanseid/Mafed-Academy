'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';
import { GraduationCap, CheckCircle2, XCircle, ShieldAlert, ArrowLeft, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TeacherGradeAcademicsPage() {
  const { academics, loading, error, reviewGradeSubmission } = useGradeHeadStore();
  const [returningId, setReturningId] = useState<string | null>(null);
  const [comments, setComments] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const handleApprove = async (id: string) => {
    setSubmitting(true);
    setFormError(null);
    try {
      await reviewGradeSubmission(id, 'Approved', 'Tier 2 Head of Grade approval granted');
      setFeedback('Mark batch approved at Tier 2 (GradeApproved). Ready for official publication.');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to approve grade marks.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returningId || !comments.trim()) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await reviewGradeSubmission(returningId, 'Returned', comments.trim());
      setFeedback('Grade batch returned for revision.');
      setReturningId(null);
      setComments('');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to return grade batch.');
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
          Cohort Academic Consensus &amp; Tier 2 Approvals (BR-018 / IC-05)
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Section-by-section mark comparisons and sequential Tier 2 review for SubjectApproved mark batches.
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

      {/* Section Consensus Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {academics.sectionSummaries.map((sec) => (
          <Card key={sec.sectionId} className="p-5 bg-white border-slate-200 shadow-sm">
            <p className="text-xs font-bold text-slate-900">{sec.sectionName}</p>
            <p className="text-2xl font-serif font-black text-[#0C3B2E] mt-1">{sec.averageScore}%</p>
            <p className="text-[11px] text-slate-500 mt-1">
              {sec.gradeApprovedCount} / {sec.submissionCount} batch(es) GradeApproved
            </p>
          </Card>
        ))}
      </div>

      {returningId && (
        <Card className="p-6 bg-amber-50 border-amber-200 shadow-sm">
          <form onSubmit={handleReturnSubmit} className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Return Batch to Teacher with Mandatory Rationale</h3>
            <Input
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder="Explain cohort anomaly or grading feedback..."
              className="bg-white"
              required
            />
            <div className="flex gap-2">
              <Button type="submit" disabled={submitting} className="bg-red-700 text-white text-xs font-bold cursor-pointer">
                Confirm Return
              </Button>
              <Button type="button" variant="outline" onClick={() => setReturningId(null)} className="text-xs font-bold">
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading && academics.submissions.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
          <span>Loading grade submissions...</span>
        </Card>
      ) : academics.submissions.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No examination mark batches found for this grade yet.
        </Card>
      ) : (
        <div className="space-y-4">
          {academics.submissions.map((sub) => (
            <Card key={sub.id} className="p-5 bg-white border-slate-200 shadow-sm">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-[#0C3B2E] border border-emerald-200">
                      {sub.subjectName} · {sub.sectionName}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {sub.status}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 mt-2 flex items-center gap-2">
                    <GraduationCap className="w-4 h-4 text-[#0C3B2E]" />
                    <span>{sub.examinationName}</span>
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    {sub.studentCount} students · Average: <strong>{sub.averageScore}%</strong>
                  </p>
                </div>

                {sub.status === 'SubjectApproved' && (
                  sub.isSelfSubmission ? (
                    <div className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4" />
                      <span>IC-05: Cannot self-approve own marks</span>
                    </div>
                  ) : (
                    <div className="flex gap-2 shrink-0">
                      <Button
                        size="sm"
                        disabled={submitting}
                        onClick={() => handleApprove(sub.id)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4 mr-1" /> Approve Tier 2
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={submitting}
                        onClick={() => {
                          setReturningId(sub.id);
                          setComments('');
                        }}
                        className="text-red-700 border-red-200 hover:bg-red-50 text-xs font-bold cursor-pointer"
                      >
                        <XCircle className="w-4 h-4 mr-1" /> Return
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
