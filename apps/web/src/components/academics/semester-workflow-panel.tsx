'use client';

import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Send, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { confirmDialog, promptDialog } from '@/components/ui/confirm-dialog';
import { toast } from '@/lib/toast';
import { fmt } from './year-results-table';

interface CourseSheetWorkflowItem {
  sectionId: string;
  sectionName: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  teacherName: string | null;
  examinationId: string | null;
  examinationName: string | null;
  markSubmissionId: string | null;
  status: string;
  expectedStudents: number;
  submittedLines: number;
  averageScore: number | null;
  lastReturnComment: string | null;
  withDirector?: boolean;
}

export interface SemesterWorkflowBlock {
  semester: 'Semester 1' | 'Semester 2';
  examinations: Array<{ id: string; name: string; status: string }>;
  primaryExaminationId: string | null;
  totalCourses: number;
  publishedCount: number;
  gradeApprovedCount: number;
  deptApprovedCount: number;
  withDirectorCount?: number;
  awaitingDeptCount: number;
  withTeacherCount: number;
  notSubmittedCount: number;
  returnedCount: number;
  completeStudents: number;
  totalStudents: number;
  readyToForward: boolean;
  readyToPublish: boolean;
  publicationStatus: string;
  blockingReasons: string[];
  sheets: CourseSheetWorkflowItem[];
}

const WORKFLOW_BADGE: Record<string, { label: string; style: string }> = {
  Published: { label: 'Published', style: 'bg-[#0B1843] text-white' },
  GradeApproved: { label: 'With Registrar', style: 'bg-emerald-100 text-emerald-900 border border-emerald-200' },
  SubjectApproved: { label: 'Approved by Department Head', style: 'bg-indigo-100 text-indigo-900 border border-indigo-200' },
  Submitted: { label: 'With Department Head', style: 'bg-sky-100 text-sky-900 border border-sky-200' },
  ReturnedToDeptHead: { label: 'Returned to Department Head', style: 'bg-amber-100 text-amber-900 border border-amber-200' },
  ReturnedToTeacher: { label: 'Returned to teacher', style: 'bg-rose-100 text-rose-900 border border-rose-200' },
  Draft: { label: 'With teacher', style: 'bg-slate-100 text-slate-700' },
  NotSubmitted: { label: 'Not submitted', style: 'bg-slate-100 text-slate-500' },
};

async function postJson<T>(url: string, payload: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || body?.success === false) {
    throw new Error(body?.error?.message || body?.message || 'Request failed.');
  }
  return (body && typeof body === 'object' && 'data' in body ? body.data : body) as T;
}

/**
 * How far one semester's marks are in the approval chain, and the reader's own step in it: the Head of Grade sends a
 * complete section to the Registrar, the Registrar publishes it. Either can return a subject to the Department Head.
 */
export function SemesterWorkflowPanel({
  mode,
  block,
  gradeId,
  sectionId,
  onChanged,
}: {
  mode: 'registrar' | 'gradehead';
  block: SemesterWorkflowBlock;
  gradeId: string;
  /** Results are sent and published one section at a time. */
  sectionId: string;
  onChanged: () => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);
  const [forwardComment, setForwardComment] = useState('');

  const act = async (work: () => Promise<string>, failed: string) => {
    setBusy(true);
    try {
      toast.success(await work());
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : failed);
    } finally {
      setBusy(false);
    }
  };

  const handleForwardSemester = (b: SemesterWorkflowBlock) =>
    act(async () => {
      const res = await postJson<{ forwarded: number; leftForDirector?: string[] }>('/api/v1/gradehead/consolidated/forward', {
        examinationId: b.primaryExaminationId,
        sectionId,
        gradeId,
        comments: forwardComment.trim() || undefined,
      });
      setForwardComment('');
      return `${b.semester} results approved: ${res.forwarded} subject(s) sent to the Registrar.${res.leftForDirector?.length ? ` The Director approves: ${res.leftForDirector.join(', ')}.` : ''}`;
    }, 'The results could not be sent.');

  const handlePublishSemester = async (b: SemesterWorkflowBlock) => {
    if (!(await confirmDialog({ title: `Publish ${b.semester} results?`, message: 'Students of this section and their verified guardians will see them immediately.', confirmLabel: 'Publish results' }))) return;
    await act(async () => {
      await postJson('/api/v1/registrar/transcripts/publish', { examinationId: b.primaryExaminationId, gradeId, sectionId });
      return `${b.semester} results published to students and guardians.`;
    }, 'The results could not be published.');
  };

  const handleReturnSheet = async (sheet: CourseSheetWorkflowItem) => {
    const reason = (
      await promptDialog({
        title: `Return ${sheet.subjectName}?`,
        message: `The marks of ${sheet.sectionName} go back to the Department Head.`,
        label: 'Reason',
        required: true,
        minLength: 5,
        confirmLabel: 'Return marks',
      })
    )?.trim();
    if (!reason || reason.length < 5) return;
    await act(async () => {
      if (mode === 'gradehead') await postJson('/api/v1/gradehead/academics', { markSubmissionId: sheet.markSubmissionId, decision: 'Returned', comments: reason });
      else await postJson('/api/v1/registrar/results/return', { markSubmissionId: sheet.markSubmissionId, comments: reason });
      return `${sheet.subjectName} returned to the Department Head.`;
    }, 'The marks could not be returned.');
  };

  return (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3" data-print-hide data-testid="semester-readiness-panel">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-900">{block.semester}</span>
                <span className="text-[11px] font-mono font-bold text-[#0B1843]">
                  {block.deptApprovedCount + block.gradeApprovedCount + block.publishedCount} / {block.totalCourses} subjects received
                </span>
                <span className="text-[11px] text-slate-600">
                  · Students with complete results: <strong>{block.completeStudents} / {block.totalStudents}</strong>
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {block.publishedCount > 0 && <span className="px-2 py-0.5 rounded bg-[#0B1843] text-white font-bold">{block.publishedCount} published</span>}
                {block.gradeApprovedCount > 0 && <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 font-bold">{block.gradeApprovedCount} with Registrar</span>}
                {block.deptApprovedCount > 0 && <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 font-bold">{block.deptApprovedCount} with Head of Grade</span>}
                {block.awaitingDeptCount > 0 && <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-900 font-bold">{block.awaitingDeptCount} with Department Head</span>}
                {Boolean(block.withDirectorCount) && <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">{block.withDirectorCount} of these waiting for the Director</span>}
                {block.withTeacherCount > 0 && <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-900 font-bold">{block.withTeacherCount} with teacher</span>}
                {block.notSubmittedCount > 0 && <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 font-bold">{block.notSubmittedCount} not submitted</span>}
              </div>
            </div>

            {!sectionId && <p className="text-[11px] font-semibold text-slate-600">Choose a section to {mode === 'gradehead' ? 'send its results to the Registrar' : 'publish its results'}.</p>}

            {sectionId && mode === 'gradehead' && (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={forwardComment}
                  onChange={(e) => setForwardComment(e.target.value)}
                  placeholder="Optional note to Registrar"
                  className="h-8 w-44 text-xs bg-white"
                />
                <Button
                  size="sm"
                  disabled={busy || !block.primaryExaminationId || !block.readyToForward}
                  onClick={() => void handleForwardSemester(block)}
                  title={block.readyToForward ? `Forward completed ${block.semester} results to Registrar` : 'All required subjects must be Department-Head approved first'}
                  className="bg-[#0B1843] text-white text-xs font-bold disabled:opacity-50"
                  data-testid="forward-semester-btn"
                >
                  <Send className="w-3.5 h-3.5 mr-1.5" />
                  Approve and send to Registrar
                </Button>
              </div>
            )}

            {sectionId && mode === 'registrar' && (
              <Button
                size="sm"
                disabled={busy || !block.primaryExaminationId || !block.readyToPublish}
                onClick={() => void handlePublishSemester(block)}
                title={block.readyToPublish ? `Publish ${block.semester} results to students` : 'All courses must be Head-of-Grade approved before publishing'}
                className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50"
                data-testid="publish-semester-btn"
              >
                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                Publish results
              </Button>
            )}
          </div>

          {/* Progress Bar */}
          {block.totalCourses > 0 && (
            <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden flex">
              <div className="bg-[#0B1843] h-full" style={{ width: `${(block.publishedCount / block.totalCourses) * 100}%` }} />
              <div className="bg-emerald-600 h-full" style={{ width: `${(block.gradeApprovedCount / block.totalCourses) * 100}%` }} />
              <div className="bg-indigo-600 h-full" style={{ width: `${(block.deptApprovedCount / block.totalCourses) * 100}%` }} />
              <div className="bg-sky-400 h-full" style={{ width: `${(block.awaitingDeptCount / block.totalCourses) * 100}%` }} />
            </div>
          )}

          {/* Incomplete / Blocking Subjects Indicator */}
          {block.blockingReasons.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Still needed: </span>
                <span>{block.blockingReasons.join(' · ')}</span>
              </div>
            </div>
          )}

          {/* Per-Course Sheet Tracker (never duplicates students — maps strictly 1:1 to section courses) */}
          {block.sheets.length > 0 && (
            <details className="rounded-lg border border-slate-200 bg-white">
              <summary className="cursor-pointer px-3 py-2 text-[11px] font-bold text-slate-700 flex items-center justify-between">
                <span>Subjects and teachers ({block.sheets.length})</span>
              </summary>
              <div className="overflow-x-auto border-t border-slate-100" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
                <table className="register-table">
                  <thead>
                    <tr>
                      <th>Section</th>
                      <th>Subject</th>
                      <th>Teacher</th>
                      <th className="num">Students</th>
                      <th className="num">Average</th>
                      <th>Status</th>
                      <th className="num">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {block.sheets.map((sh) => {
                      const badge = sh.withDirector ? { label: 'With the Director', style: 'bg-amber-100 text-amber-900 border border-amber-200' } : WORKFLOW_BADGE[sh.status] ?? { label: sh.status, style: 'bg-slate-100 text-slate-700' };
                      const canReturn =
                        sh.markSubmissionId &&
                        ((mode === 'gradehead' && sh.status === 'SubjectApproved' && !sh.withDirector) ||
                          (mode === 'registrar' && sh.status === 'GradeApproved'));
                      return (
                        <tr key={`${sh.sectionId}|${sh.subjectId}`}>
                          <td>{sh.sectionName}</td>
                          <td className="font-semibold text-slate-900">{sh.subjectName}</td>
                          <td className="text-slate-600">{sh.teacherName || 'Unassigned'}</td>
                          <td className="num">{sh.submittedLines}/{sh.expectedStudents}</td>
                          <td className="num">{fmt(sh.averageScore) ?? '—'}</td>
                          <td>
                            <span className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${badge.style}`}>{badge.label}</span>
                            {sh.lastReturnComment && sh.status.startsWith('Returned') && (
                              <span className="block text-[11px] text-amber-800 mt-0.5">“{sh.lastReturnComment}”</span>
                            )}
                          </td>
                          <td className="num">
                            {canReturn ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleReturnSheet(sh)}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 hover:underline disabled:opacity-50"
                              >
                                <Undo2 className="w-3 h-3" /> Return
                              </button>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </div>
  );
}
