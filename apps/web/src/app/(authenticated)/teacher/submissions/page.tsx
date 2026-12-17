'use client';

import React, { useMemo, useState } from 'react';
import { useTeacherStore } from '@/lib/use-teacher-store';
import {
  CheckCircle2,
  Clock,
  FileCheck,
  AlertTriangle,
  Loader2,
  Download,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TeacherSubmissionsPage() {
  const { submissions, coursework, loading, error, gradeSubmission, loadSubmissions } = useTeacherStore();
  const [scores, setScores] = useState<Record<string, string>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'GRADED' | 'LATE' | 'MISSING'>('ALL');
  const [assignmentFilter, setAssignmentFilter] = useState<string>('ALL');
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const handleFilterChange = (nextStatus: 'ALL' | 'PENDING' | 'GRADED' | 'LATE' | 'MISSING') => {
    setStatusFilter(nextStatus);
    void loadSubmissions({
      assignmentId: assignmentFilter === 'ALL' ? undefined : assignmentFilter,
      includeMissing: nextStatus === 'MISSING',
    });
  };

  const filteredSubmissions = useMemo(() => {
    return submissions.filter((sub) => {
      if (assignmentFilter !== 'ALL' && sub.assignmentId !== assignmentFilter) return false;
      if (statusFilter === 'MISSING') return Boolean(sub.isMissing);
      if (sub.isMissing) return false;
      if (statusFilter === 'PENDING' && !['Pending Review', 'ResubmissionRequested'].includes(sub.status)) return false;
      if (statusFilter === 'GRADED' && sub.status !== 'Graded') return false;
      if (statusFilter === 'LATE' && !sub.isLate) return false;
      return true;
    });
  }, [submissions, assignmentFilter, statusFilter]);

  const handleGrade = async (subId: string, action: 'Graded' | 'ReturnForResubmission' = 'Graded') => {
    const comment = comments[subId]?.trim() || undefined;
    if (action === 'ReturnForResubmission') {
      if (!comment) {
        setFormError('Enter feedback comments explaining what needs to be revised before returning for resubmission.');
        return;
      }
      setSubmittingId(subId);
      setFormError(null);
      try {
        await gradeSubmission(subId, {
          score: null,
          comment,
          action: 'ReturnForResubmission',
        });
        setFeedback('Returned to student with revision request and notification.');
        setTimeout(() => setFeedback(null), 4000);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Unable to return submission.');
      } finally {
        setSubmittingId(null);
      }
      return;
    }

    const score = Number(scores[subId]);
    if (isNaN(score)) return;
    setSubmittingId(subId);
    setFormError(null);
    try {
      const res = await gradeSubmission(subId, {
        score,
        comment,
        action: 'Graded',
      });
      const synced = res?.gradebookSync?.synced;
      setFeedback(
        synced
          ? 'Submission graded, student & verified guardians notified, and Assignment gradebook mark updated.'
          : 'Submission graded and student & verified guardians notified.',
      );
      setTimeout(() => setFeedback(null), 4000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to grade submission.');
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
          Student Work Review · MOD-07 / TC-032
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          Coursework Submissions Grading Inbox
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Evaluate versioned student submissions, download authorized attachment files, track late turn-ins, and dispatch formative feedback.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['ALL', 'All Submissions'],
              ['PENDING', 'Pending Review'],
              ['GRADED', 'Graded'],
              ['LATE', 'Late Only'],
              ['MISSING', 'Not Submitted'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => handleFilterChange(val)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                statusFilter === val
                  ? 'bg-[#0B1843] text-white border-[#0B1843]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <select
          value={assignmentFilter}
          onChange={(e) => {
            const val = e.target.value;
            setAssignmentFilter(val);
            if (statusFilter === 'MISSING') {
              void loadSubmissions({ assignmentId: val === 'ALL' ? undefined : val, includeMissing: true });
            }
          }}
          className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-semibold bg-slate-50"
        >
          <option value="ALL">All Assignments</option>
          {coursework.map((cw) => (
            <option key={cw.id} value={cw.id}>
              {cw.title} ({cw.sectionName})
            </option>
          ))}
        </select>
      </div>

      {feedback && (
        <div className="bg-[#F2F4FA] border border-[#D4DCF0] rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-[#0B1843]">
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
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Loading student submissions...</span>
        </Card>
      ) : filteredSubmissions.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No student assignment submissions match the selected filters.
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredSubmissions.map((sub) => (
            <Card key={sub.id} className="p-5 bg-white border-slate-200 shadow-sm space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-slate-600">{sub.studentCode}</span>
                    <h3 className="text-base font-bold text-slate-900">{sub.studentName}</h3>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        sub.isMissing
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : sub.status === 'Graded'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : sub.status === 'ResubmissionRequested'
                              ? 'bg-purple-50 text-purple-800 border-purple-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {sub.isMissing ? 'Not Submitted Yet' : `${sub.status} (v${sub.versionNo})`}
                    </span>
                    {sub.isLate && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
                        Late Submission
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-medium text-slate-600 mt-1">
                    {sub.assignmentTitle} · {sub.subjectName} ({sub.sectionName})
                    {sub.academicYearName ? ` · ${sub.academicYearName}` : ''}
                  </p>
                  {sub.submittedAt ? (
                    <p className="text-[11px] font-mono text-slate-400 mt-1 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Submitted {new Date(sub.submittedAt).toLocaleString()}
                    </p>
                  ) : (
                    <p className="text-[11px] font-mono text-rose-600 mt-1">
                      Student has not uploaded any deliverable for this assignment yet.
                    </p>
                  )}
                  {sub.notes && (
                    <p className="text-xs text-slate-600 mt-2 italic">Student Note: &quot;{sub.notes}&quot;</p>
                  )}

                  {sub.files && sub.files.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {sub.files.map((f) => (
                        <a
                          key={f.id}
                          href={f.downloadUrl || '#'}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0B1843] bg-[#F2F4FA] border border-[#D4DCF0] px-2.5 py-1 rounded-lg hover:bg-[#E4E9F5]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{f.originalFilename}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                {sub.score !== null && (
                  <div className="text-right">
                    <span className="text-lg font-serif font-black text-[#0B1843]">
                      {sub.score} / {sub.maxScore}
                    </span>
                    {sub.comment && <p className="text-xs text-slate-500">{sub.comment}</p>}
                  </div>
                )}
              </div>

              {!sub.isMissing && (
                <div className="grid grid-cols-1 md:grid-cols-5 gap-3 pt-2 border-t border-slate-100">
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
                    onClick={() => void handleGrade(sub.id, 'Graded')}
                    className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 text-xs font-bold cursor-pointer"
                  >
                    <FileCheck className="w-4 h-4 mr-1.5" />
                    {submittingId === sub.id ? 'Saving...' : sub.status === 'Graded' ? 'Update Grade' : 'Record Grade'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={submittingId === sub.id}
                    onClick={() => void handleGrade(sub.id, 'ReturnForResubmission')}
                    className="border-amber-300 text-amber-900 hover:bg-amber-50 text-xs font-bold cursor-pointer"
                  >
                    Return for Revision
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
