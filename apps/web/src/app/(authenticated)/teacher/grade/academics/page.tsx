'use client';

import React, { useCallback, useState } from 'react';
import Link from 'next/link';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';
import { ConsolidatedResultsView } from '@/components/academics/consolidated-results-view';
import { ResultRegister } from '@/components/academics/result-register';
import { ClassYearResults } from '@/components/academics/year-results-table';
import {
  GraduationCap,
  CheckCircle2,
  XCircle,
  ShieldAlert,
  ArrowLeft,
  AlertTriangle,
  Loader2,
  ChevronDown,
  ChevronUp,
  History,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/lib/toast';

interface SubmissionLine {
  id: string;
  studentCode: string;
  studentName: string;
  totalWeightedScore: number;
  componentBreakdown?: Record<string, { name?: string; rawScore?: number; maxScore?: number }>;
}
type LineState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; lines: SubmissionLine[] };
const readyLines = (st: LineState | undefined): SubmissionLine[] => (st?.status === 'ready' ? st.lines : []);

export default function TeacherGradeAcademicsPage() {
  const { academics, loading, error, reviewGradeSubmission } = useGradeHeadStore();
  const [activeTab, setActiveTab] = useState<'year' | 'register' | 'consolidated' | 'submissions'>('year');
  const [returningId, setReturningId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // Student lines are loaded when a submission is expanded, not with the page (they made it 0.5 MB).
  const [linesById, setLinesById] = useState<Record<string, LineState>>({});
  const loadLines = useCallback(async (id: string) => {
    setLinesById((prev) => ({ ...prev, [id]: { status: 'loading' } }));
    try {
      const res = await fetch(`/api/v1/gradehead/academics/submissions/${encodeURIComponent(id)}/lines`, { cache: 'no-store' });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message || 'The student marks could not be loaded.');
      const data = body?.data ?? body;
      setLinesById((prev) => ({ ...prev, [id]: { status: 'ready', lines: Array.isArray(data?.lines) ? data.lines : [] } }));
    } catch (err) {
      setLinesById((prev) => ({ ...prev, [id]: { status: 'error', message: (err as Error).message } }));
    }
  }, []);
  const toggleExpanded = (id: string) => {
    const opening = expandedId !== id;
    setExpandedId(opening ? id : null);
    if (opening && linesById[id]?.status !== 'ready') void loadLines(id);
  };
  const [comments, setComments] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleApprove = async (id: string) => {
    setSubmitting(true);
    try {
      await reviewGradeSubmission(id, 'Approved', 'Approved by the Head of Grade');
      toast.success('Approved and forwarded to the Registrar.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to approve grade marks.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returningId || !comments.trim()) return;
    setSubmitting(true);
    try {
      await reviewGradeSubmission(returningId, 'Returned', comments.trim());
      toast.success('Returned to the Department Head.');
      setReturningId(null);
      setComments('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to return grade batch.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <Link href="/teacher/grade" className="text-xs font-bold text-[#0B1843] hover:underline inline-flex items-center gap-1 mb-2">
          <ArrowLeft className="w-3.5 h-3.5" /> Grade Cohort Overview
        </Link>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
          Grade Results Review
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Choose a year, semester and section to see every student's marks in every course, find missing or unapproved courses, check totals and the semester ranking, then approve and forward the section to the Registrar. Individual course sheets can still be returned below.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { key: 'year', label: 'Review and approve' },
          { key: 'register', label: 'Result register (all years)' },
          { key: 'consolidated', label: 'Test, assignment and final marks' },
          { key: 'submissions', label: `Submitted mark sheets (${academics.submissions?.length ?? 0})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key as 'consolidated' | 'year' | 'submissions' | 'register')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${activeTab === tab.key
              ? 'bg-[#0B1843] text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Lazy-mounted tabs avoid firing Year Results and Consolidated View requests simultaneously on page load. */}
      {activeTab === 'register' && <ResultRegister mode="gradehead" />}

      {activeTab === 'year' && <ClassYearResults mode="gradehead" />}

      {activeTab === 'consolidated' && <ConsolidatedResultsView mode="gradehead" />}

      {/* Teacher Assignment Coverage & Exam Packages */}
      {activeTab === 'submissions' && (
        <div className="space-y-6">
          {academics.teacherCoverage && (
            <Card className="p-5 bg-white border-slate-200 shadow-sm space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Grade Teacher Assignment Coverage</h2>
                  <p className="text-xs text-slate-500">
                    {academics.teacherCoverage.coveredSlotsCount} / {academics.teacherCoverage.totalExpectedSlots} section-subject slots covered
                  </p>
                </div>
                <span className="text-lg font-serif font-black text-[#0B1843]">
                  {academics.teacherCoverage.coveragePercent}%
                </span>
              </div>
              {academics.teacherCoverage.uncoveredSlots.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {academics.teacherCoverage.uncoveredSlots.slice(0, 10).map((slot, i) => (
                    <span key={i} className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                      Missing: {slot.sectionName} · {slot.subjectName}
                    </span>
                  ))}
                </div>
              )}
            </Card>
          )}

          {academics.gradePackages && academics.gradePackages.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {academics.gradePackages.map((pkg) => (
                <Card key={pkg.examinationId} className="p-5 bg-white border-slate-200 shadow-sm space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">{pkg.examinationName}</h3>
                    {pkg.latestPublicationVersion && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0]">
                        Published v{pkg.latestPublicationVersion}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">
                    Dept Pending: <strong>{pkg.submittedCount}</strong> · Ready for Grade Head:{' '}
                    <strong className="text-amber-700">{pkg.subjectApprovedCount}</strong> · Grade Approved:{' '}
                    <strong className="text-[#0B1843]">{pkg.gradeApprovedCount}</strong> · Published:{' '}
                    <strong>{pkg.publishedCount}</strong>
                  </p>
                </Card>
              ))}
            </div>
          )}

          {/* Section Consensus Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {academics.sectionSummaries.map((sec) => (
              <Card key={sec.sectionId} className="p-5 bg-white border-slate-200 shadow-sm">
                <p className="text-xs font-bold text-slate-900">{sec.sectionName}</p>
                <p className="text-2xl font-serif font-black text-[#0B1843] mt-1">{sec.averageScore}%</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {sec.gradeApprovedCount} / {sec.submissionCount} batch(es) GradeApproved ·{' '}
                  {sec.subjectApprovedCount ?? 0} awaiting review
                </p>
              </Card>
            ))}
          </div>
        </div>
      )}

      {(activeTab === 'submissions' ||
        (activeTab === 'year' && academics.submissions.some((s) => s.status === 'SubjectApproved'))) && (
        <div className="space-y-4">
          {activeTab === 'year' && (
            <div className="flex items-center justify-between pt-2">
              <h2 className="text-sm font-bold text-slate-900">
                Pending Tier 2 Sheet Audits ({academics.submissions.filter((s) => s.status === 'SubjectApproved').length})
              </h2>
              <span className="text-[11px] text-slate-500">
                Marks approved by Department Heads auto-populate the unified table above.
              </span>
            </div>
          )}

          {returningId && (
            <Card className="p-6 bg-amber-50 border-amber-200 shadow-sm">
              <form onSubmit={handleReturnSubmit} className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Return Batch to Department Head with Mandatory Rationale</h3>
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
              <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
              <span>Loading grade submissions...</span>
            </Card>
          ) : academics.submissions.length === 0 ? (
            <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
              No examination mark batches found for this grade yet.
            </Card>
          ) : (
            <div className="space-y-4">
              {(activeTab === 'submissions'
                ? academics.submissions
                : academics.submissions.filter((s) => s.status === 'SubjectApproved')
              ).map((sub) => {
                const isExpanded = expandedId === sub.id;
                return (
                  <Card key={sub.id} className="p-5 bg-white border-slate-200 shadow-sm space-y-3">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0]">
                            {sub.subjectName} · {sub.sectionName}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                            {sub.status} (v{sub.versionNo ?? 1})
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-slate-900 mt-2 flex items-center gap-2">
                          <GraduationCap className="w-4 h-4 text-[#0B1843]" />
                          <span>{sub.examinationName}</span>
                        </h3>
                        <p className="text-xs text-slate-600 mt-1">
                          Submitted by <strong>{sub.submittedByName || 'Teacher'}</strong> · {sub.studentCount} students · Average:{' '}
                          <strong>{sub.averageScore}%</strong>
                        </p>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => toggleExpanded(sub.id)}
                          className="text-xs font-bold cursor-pointer"
                        >
                          {isExpanded ? <ChevronUp className="w-4 h-4 mr-1" /> : <ChevronDown className="w-4 h-4 mr-1" />}
                          Inspect Marks
                        </Button>

                        {sub.status === 'SubjectApproved' && (
                          sub.isSelfSubmission ? (
                            <div className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl flex items-center gap-2">
                              <ShieldAlert className="w-4 h-4" />
                              <span>You cannot approve marks you entered yourself</span>
                            </div>
                          ) : (
                            <>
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
                            </>
                          )
                        )}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="pt-3 border-t border-slate-100 space-y-3 text-xs">
                        {linesById[sub.id]?.status === 'loading' && (
                          <p className="text-slate-500 flex items-center gap-1">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading student marks…
                          </p>
                        )}
                        {linesById[sub.id]?.status === 'error' && (
                          <p className="text-red-700" role="alert">
                            {linesById[sub.id]?.status === 'error' ? (linesById[sub.id] as { message: string }).message : ''}{' '}
                            <button type="button" className="underline font-semibold" onClick={() => void loadLines(sub.id)}>
                              Try again
                            </button>
                          </p>
                        )}
                        {readyLines(linesById[sub.id]).length > 0 && (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left border border-slate-200 rounded-lg">
                              <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                                <tr>
                                  <th className="py-2 px-3">Student ID</th>
                                  <th className="py-2 px-3">Student Name</th>
                                  <th className="py-2 px-3">Components (Test / Assignment / Final)</th>
                                  <th className="py-2 px-3 text-right">Weighted Score</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {readyLines(linesById[sub.id]).map((line) => (
                                  <tr key={line.id}>
                                    <td className="py-2 px-3 font-mono font-bold">{line.studentCode}</td>
                                    <td className="py-2 px-3">{line.studentName}</td>
                                    <td className="py-2 px-3 text-[11px] text-slate-600">
                                      {line.componentBreakdown
                                        ? Object.values(line.componentBreakdown)
                                          .map((b) => `${b.name || 'Comp'}: ${b.rawScore ?? 0}/${b.maxScore ?? 100}`)
                                          .join(' · ')
                                        : '—'}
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
                        {sub.approvals && sub.approvals.length > 0 && (
                          <div className="space-y-1 bg-slate-50 p-3 rounded-lg">
                            <p className="font-bold text-slate-700">Submission Approval History:</p>
                            {sub.approvals.map((app) => (
                              <p key={app.id} className="text-[11px] text-slate-600">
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

          {academics.approvalHistory && academics.approvalHistory.length > 0 && (
            <Card className="p-5 bg-white border-slate-200 shadow-sm space-y-3">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <History className="w-4 h-4 text-[#0B1843]" />
                <span>Grade Approval History ({academics.approvalHistory.length})</span>
              </h2>
              <div className="space-y-2 text-xs">
                {academics.approvalHistory.slice(0, 15).map((item) => (
                  <div key={item.id} className="flex items-center justify-between border-b border-slate-100 pb-2 gap-2">
                    <div>
                      <span className="font-bold text-slate-900">
                        {item.subjectName} · {item.sectionName}
                      </span>{' '}
                      <span className="text-slate-500">({item.examinationName})</span> —{' '}
                      <strong>{item.approvalStage}</strong>:{' '}
                      <span className={item.decision === 'Returned' ? 'text-red-700 font-bold' : 'text-emerald-700 font-bold'}>
                        {item.decision}
                      </span>
                      {item.comments ? ` · "${item.comments}"` : ''}
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
