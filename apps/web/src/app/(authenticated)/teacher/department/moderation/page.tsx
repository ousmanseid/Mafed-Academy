'use client';

import React, { useMemo, useState } from 'react';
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
import { FilterBar, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/lib/toast';

const STATUS_TEXT: Record<string, string> = {
  Submitted: 'Awaiting your review',
  ReturnedToDeptHead: 'Sent back to you',
  ReturnedToTeacher: 'Returned to the teacher',
  SubjectApproved: 'Approved — with the Head of Grade',
  GradeApproved: 'Approved by the Head of Grade — with the Registrar',
  Published: 'Published',
};

type Batch = ReturnType<typeof useDeptHeadStore>['moderationBatches'][number];

function componentRank(name: string): number {
  const n = name.toLowerCase();
  return n.includes('final') ? 2 : n.includes('assign') ? 1 : n.includes('test') ? 0 : 3;
}

/** Test, Assignment, Final Examination — from the sheet's components, else from the first line's breakdown. */
function sortedComponents(batch: Batch): { id: string; name: string; maxScore: number }[] {
  const fromSetup = batch.components ?? [];
  const fromLine = Object.entries(batch.lines?.[0]?.componentBreakdown ?? {}).map(([id, b]) => ({
    id,
    name: b.name ?? 'Component',
    maxScore: Number(b.maxScore ?? 0),
  }));
  const list = fromLine.length > 0 ? fromLine : fromSetup;
  return [...list].sort((a, b) => componentRank(a.name) - componentRank(b.name));
}

function cellFor(line: NonNullable<Batch['lines']>[number], componentId: string, name: string): number | null {
  const b = line.componentBreakdown?.[componentId] ?? Object.values(line.componentBreakdown ?? {}).find((x) => x.name === name);
  return b && b.rawScore !== undefined && b.rawScore !== null ? Number(b.rawScore) : null;
}

export default function TeacherDepartmentModerationPage() {
  const { moderationBatches, loading, error, reviewModerationBatch } = useDeptHeadStore();
  // DeptHeadStoreProvider already subscribes to 'academics' and 'results' live updates quietly.
  const [returningId, setReturningId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [comments, setComments] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const filters = useFilters({ search: '', subject: '', section: '', status: '' });
  const visible = useMemo(() => {
    const { search, subject, section, status } = filters.applied;
    return moderationBatches.filter(
      (b) =>
        matchesSearch(search, b.examinationName, b.submittedByName) &&
        (!subject || b.subjectName === subject) &&
        (!section || b.sectionName === section) &&
        (!status || b.status === status),
    );
  }, [moderationBatches, filters.applied]);
  const preparedBatches = useMemo(() => {
    const all = visible.map((batch) => {
      const comps = sortedComponents(batch);
      const lines = [...(batch.lines ?? [])].sort((a, b) => a.studentName.localeCompare(b.studentName));
      const incomplete = lines.filter((l) => comps.some((c) => cellFor(l, c.id, c.name) === null)).length;
      return { batch, comps, lines, incomplete };
    });
    return {
      pending: all.filter((item) => ['Submitted', 'ReturnedToDeptHead'].includes(item.batch.status)),
      reviewed: all.filter((item) => !['Submitted', 'ReturnedToDeptHead'].includes(item.batch.status)),
    };
  }, [visible]);
  const { pending, reviewed } = preparedBatches;

  const handleApprove = async (id: string) => {
    setSubmitting(true);
    try {
      await reviewModerationBatch(id, 'Approved');
      toast.success('Approved. The marks are now with the Head of Grade.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to approve mark batch.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returningId || !comments.trim()) return;
    setSubmitting(true);
    try {
      await reviewModerationBatch(returningId, 'Returned', comments.trim());
      toast.success('Returned to the teacher, who can now correct and resubmit the marks.');
      setReturningId(null);
      setComments('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to return mark batch.');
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
          Mark Sheet Review
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Check each submitted mark sheet: every student needs Test, Assignment and Final Examination. Approve to send it to the Head of Grade, or return it to the teacher with a correction comment.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {returningId && (
        <Card className="p-6 bg-amber-50 border-amber-200 shadow-sm">
          <form onSubmit={handleReturnSubmit} className="space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Return to the teacher — say what must be corrected</h3>
            <Input
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder="Explain discrepancy or moderation feedback for teacher..."
              className="bg-white"
              required
            />
            <div className="flex gap-2">
              <Button type="submit" disabled={submitting} className="bg-red-700 text-white text-xs font-bold cursor-pointer">
                Return to teacher
              </Button>
              <Button type="button" variant="outline" onClick={() => setReturningId(null)} className="text-xs font-bold">
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {moderationBatches.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={visible.length}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Examination or teacher' },
            { id: 'subject', type: 'select', label: 'Subject', allLabel: 'All subjects', options: optionsFrom(moderationBatches, (r) => r.subjectName) },
            { id: 'section', type: 'select', label: 'Section', allLabel: 'All sections', options: optionsFrom(moderationBatches, (r) => r.sectionName) },
            { id: 'status', type: 'select', label: 'Status', allLabel: 'All statuses', options: optionsFrom(moderationBatches, (r) => r.status, (s) => STATUS_TEXT[s] ?? s) },
          ]}
        />
      )}

      {loading && moderationBatches.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Loading department mark submissions...</span>
        </Card>
      ) : moderationBatches.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No mark sheets have been submitted in your department yet.
        </Card>
      ) : (
        <div className="space-y-6">
          {[
            { title: `Awaiting your review (${pending.length})`, list: pending, empty: 'Nothing is waiting for your review.' },
            { title: `Reviewed (${reviewed.length})`, list: reviewed, empty: 'No reviewed mark sheets yet.' },
          ].map((group) => (
            <section key={group.title} className="space-y-3">
              <h2 className="text-sm font-bold text-slate-900">{group.title}</h2>
              {group.list.length === 0 ? (
                <p className="text-xs text-slate-500">{group.empty}</p>
              ) : (
                group.list.map(({ batch, comps, lines, incomplete }) => {
                  const isPending = ['Submitted', 'ReturnedToDeptHead'].includes(batch.status);
                  const isExpanded = isPending ? expandedId !== `closed:${batch.id}` : expandedId === batch.id;
                  return (
                    <Card key={batch.id} className="p-5 bg-white border-slate-200 shadow-sm space-y-3">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0]">
                              {batch.subjectName} · {batch.sectionName}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                              {STATUS_TEXT[batch.status] ?? batch.status}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded ${incomplete === 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'
                                }`}
                            >
                              {incomplete === 0 ? 'All components complete' : `${incomplete} student(s) with missing components`}
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-slate-900 mt-2 flex items-center gap-2">
                            <ClipboardCheck className="w-4 h-4 text-[#0B1843]" />
                            <span>{batch.examinationName}</span>
                          </h3>
                          <p className="text-xs text-slate-600 mt-1">
                            Submitted by <strong>{batch.submittedByName}</strong>
                            {batch.submittedAt ? ` on ${new Date(batch.submittedAt).toLocaleString()}` : ''} · {batch.studentCount} students ·
                            Class average <strong>{batch.averageScore} / 100</strong>
                          </p>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap shrink-0">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setExpandedId(isExpanded ? (isPending ? `closed:${batch.id}` : null) : batch.id)}
                            className="text-xs font-bold cursor-pointer"
                          >
                            {isExpanded ? <ChevronUp className="w-4 h-4 mr-1" /> : <ChevronDown className="w-4 h-4 mr-1" />}
                            {isExpanded ? 'Hide marks' : 'View marks'}
                          </Button>

                          {isPending &&
                            (batch.isSelfSubmission ? (
                              <div className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl flex items-center gap-2">
                                <ShieldAlert className="w-4 h-4 shrink-0" />
                                <span>You submitted these marks, so another reviewer must approve them.</span>
                              </div>
                            ) : (
                              <>
                                {batch.status === 'ReturnedToDeptHead' && (
                                  <span className="text-[11px] font-bold text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                                    Sent back by the Head of Grade or Registrar
                                  </span>
                                )}
                                <Button
                                  size="sm"
                                  disabled={submitting || incomplete > 0}
                                  title={incomplete > 0 ? 'Every student needs all three components before approval.' : undefined}
                                  onClick={() => handleApprove(batch.id)}
                                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                                >
                                  <CheckCircle2 className="w-4 h-4 mr-1" /> Approve and send to Head of Grade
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
                                  <XCircle className="w-4 h-4 mr-1" /> Return to teacher
                                </Button>
                              </>
                            ))}
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="pt-3 border-t border-slate-100 space-y-3 text-xs">
                          {lines.length > 0 ? (
                            <div className="overflow-x-auto">
                              <table className="w-full text-left border border-slate-200 rounded-lg">
                                <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                                  <tr>
                                    <th className="py-2 px-3">Student ID</th>
                                    <th className="py-2 px-3">Name</th>
                                    {comps.map((c) => (
                                      <th key={c.id} className="py-2 px-3 text-right">
                                        {c.name} ({c.maxScore})
                                      </th>
                                    ))}
                                    <th className="py-2 px-3 text-right">Total (100)</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {lines.map((line) => (
                                    <tr key={line.id}>
                                      <td className="py-2 px-3 font-mono font-bold">{line.studentCode}</td>
                                      <td className="py-2 px-3">{line.studentName}</td>
                                      {comps.map((c) => {
                                        const v = cellFor(line, c.id, c.name);
                                        return (
                                          <td key={c.id} className={`py-2 px-3 text-right font-mono ${v === null ? 'text-red-600 font-bold' : ''}`}>
                                            {v === null ? 'missing' : v}
                                          </td>
                                        );
                                      })}
                                      <td className="py-2 px-3 text-right font-mono font-bold text-[#0B1843]">{line.totalWeightedScore}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ) : (
                            <p className="text-slate-500">This sheet has no student marks.</p>
                          )}

                          {batch.approvals.length > 0 && (
                            <div className="bg-slate-50 p-3 rounded-lg space-y-1">
                              <p className="font-bold text-slate-700">Review history</p>
                              {batch.approvals.map((app, aIdx) => (
                                <p key={app.id || aIdx} className="text-[11px] text-slate-600">
                                  <strong>{app.approvalStage}</strong> ({app.approverName || 'Reviewer'}): <strong>{app.decision}</strong>
                                  {app.comments ? ` — "${app.comments}"` : ''} · {new Date(app.createdAt).toLocaleString()}
                                </p>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </Card>
                  );
                })
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
