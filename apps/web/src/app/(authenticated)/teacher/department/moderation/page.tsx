'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useDeptHeadStore } from '@/lib/use-depthead-store';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import {
  ClipboardCheck,
  CheckCircle2,
  XCircle,
  ArrowLeft,
  ShieldAlert,
  AlertTriangle,
  Loader2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TeacherDepartmentModerationPage() {
  const { moderationBatches, loading, error, reviewModerationBatch, refresh } = useDeptHeadStore();
  // Teacher submissions and later reviewers' returns appear here without a page reload.
  useRealtimeSync(['academics'], () => void refresh(true));
  const [returningId, setReturningId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [comments, setComments] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const handleApprove = async (id: string) => {
    setSubmitting(true);
    setFormError(null);
    try {
      await reviewModerationBatch(id, 'Approved', 'Verified by Department Head');
      setFeedback('Mark submission Tier 1 approved and forwarded to Head of Grade.');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to approve mark batch.');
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
      await reviewModerationBatch(returningId, 'Returned', comments.trim());
      setFeedback('Mark submission returned to teacher and unlocked for revision.');
      setReturningId(null);
      setComments('');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to return mark batch.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <Link href="/teacher/department" className="text-xs font-bold text-[#0B1843] hover:underline inline-flex items-center gap-1 mb-2">
          <ArrowLeft className="w-3.5 h-3.5" /> Department Head Overview
        </Link>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
          Tier 1 Mark Moderation Docket (BR-018 / IC-05)
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Inspect submitted student marks and assessment components before approving or returning with mandatory comments. Self-submitted marks cannot be self-approved under IC-05.
        </p>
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

      {returningId && (
        <Card className="p-6 bg-amber-50 border-amber-200 shadow-sm">
          <form onSubmit={handleReturnSubmit} className="space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Return Mark Submission with Mandatory Audit Comments</h3>
            <Input
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder="Explain discrepancy or moderation feedback for teacher..."
              className="bg-white"
              required
            />
            <div className="flex gap-2">
              <Button type="submit" disabled={submitting} className="bg-red-700 text-white text-xs font-bold cursor-pointer">
                Confirm Return to Teacher
              </Button>
              <Button type="button" variant="outline" onClick={() => setReturningId(null)} className="text-xs font-bold">
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading && moderationBatches.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Loading department mark submissions...</span>
        </Card>
      ) : moderationBatches.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No mark batches have been submitted in your department yet.
        </Card>
      ) : (
        <div className="space-y-4">
          {moderationBatches.map((batch) => {
            const isExpanded = expandedId === batch.id;
            return (
              <Card key={batch.id} className="p-5 bg-white border-slate-200 shadow-sm space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0]">
                        {batch.subjectName} · {batch.sectionName}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {batch.status} (v{batch.versionNo ?? 1})
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-2 flex items-center gap-2">
                      <ClipboardCheck className="w-4 h-4 text-[#0B1843]" />
                      <span>{batch.examinationName}</span>
                    </h3>
                    <p className="text-xs text-slate-600 mt-1">
                      Submitted by <strong>{batch.submittedByName}</strong> · {batch.studentCount} students · Batch Average:{' '}
                      <strong>{batch.averageScore}%</strong>
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setExpandedId(isExpanded ? null : batch.id)}
                      className="text-xs font-bold cursor-pointer"
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4 mr-1" /> : <ChevronDown className="w-4 h-4 mr-1" />}
                      Inspect Marks &amp; Components
                    </Button>

                    {batch.status === 'Submitted' && (
                      batch.isSelfSubmission ? (
                        <div className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl flex items-center gap-2">
                          <ShieldAlert className="w-4 h-4 shrink-0" />
                          <span>IC-05 Separation of Duties: Cannot self-approve own marks</span>
                        </div>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            disabled={submitting}
                            onClick={() => handleApprove(batch.id)}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4 mr-1" /> Approve Tier 1
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={submitting}
                            onClick={() => {
                              setReturningId(batch.id);
                              setComments('');
                            }}
                            className="text-red-700 border-red-200 hover:bg-red-50 text-xs font-bold cursor-pointer"
                          >
                            <XCircle className="w-4 h-4 mr-1" /> Return
                          </Button>
                        </>
                      )
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="pt-3 border-t border-slate-100 space-y-3 text-xs">
                    {batch.components && batch.components.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {batch.components.map((c) => (
                          <span key={c.id} className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                            {c.name}: Max {c.maxScore} ({c.weightPercent}%)
                          </span>
                        ))}
                      </div>
                    )}

                    {batch.lines && batch.lines.length > 0 && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border border-slate-200 rounded-lg">
                          <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                            <tr>
                              <th className="py-2 px-3">Student ID</th>
                              <th className="py-2 px-3">Name</th>
                              <th className="py-2 px-3">Component Breakdown</th>
                              <th className="py-2 px-3 text-right">Weighted Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {batch.lines.map((line) => (
                              <tr key={line.id}>
                                <td className="py-2 px-3 font-mono font-bold">{line.studentCode}</td>
                                <td className="py-2 px-3">{line.studentName}</td>
                                <td className="py-2 px-3 text-[11px] text-slate-600">
                                  {line.componentBreakdown
                                    ? Object.values(line.componentBreakdown)
                                        .map((b) => `${b.name || 'Comp'}: ${b.rawScore ?? 0}/${b.maxScore ?? 100}`)
                                        .join(' · ')
                                    : '-'}
                                </td>
                                <td className="py-2 px-3 text-right font-mono font-bold text-[#0B1843]">
                                  {line.totalWeightedScore}%
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {batch.approvals.length > 0 && (
                      <div className="bg-slate-50 p-3 rounded-lg space-y-1">
                        <p className="font-bold text-slate-700">Approval History:</p>
                        {batch.approvals.map((app, aIdx) => (
                          <p key={app.id || aIdx} className="text-[11px] text-slate-600">
                            <strong>{app.approvalStage}</strong> ({app.approverName || 'Reviewer'}):{' '}
                            <strong>{app.decision}</strong>
                            {app.comments ? ` — "${app.comments}"` : ''} · {new Date(app.createdAt).toLocaleString()}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
