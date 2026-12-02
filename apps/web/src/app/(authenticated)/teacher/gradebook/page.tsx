'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useTeacherStore, type TeacherGradebookData } from '@/lib/use-teacher-store';
import {
  Award,
  Save,
  Send,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  History,
  FileEdit,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TeacherGradebookPage() {
  const { loadGradebook, saveDraftMarks, submitMarks, requestCorrection } = useTeacherStore();
  const [data, setData] = useState<TeacherGradebookData | null>(null);
  const [selectedSectionKey, setSelectedSectionKey] = useState('');
  const [selectedExamId, setSelectedExamId] = useState('');
  const [draftScores, setDraftScores] = useState<Record<string, Record<string, number>>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Post-publication correction state
  const [correctingStudent, setCorrectingStudent] = useState<{
    studentEnrollmentId: string;
    studentName: string;
    currentScore: number;
  } | null>(null);
  const [proposedScore, setProposedScore] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [sendingCorrection, setSendingCorrection] = useState(false);

  const hydrateGradebook = useCallback(
    async (examinationId?: string, sectionId?: string, subjectId?: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await loadGradebook({ examinationId, sectionId, subjectId });
        setData(res);
        if (res.activeAssignment) {
          setSelectedSectionKey(`${res.activeAssignment.sectionId}::${res.activeAssignment.subjectId}`);
        }
        if (res.activeExaminationId) {
          setSelectedExamId(res.activeExaminationId);
        }
        const initial: Record<string, Record<string, number>> = {};
        for (const row of res.roster) {
          initial[row.studentEnrollmentId] = {};
          for (const comp of res.components) {
            initial[row.studentEnrollmentId]![comp.id] = row.scoresByComponent[comp.id]?.rawScore ?? 0;
          }
        }
        setDraftScores(initial);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load classroom gradebook.');
      } finally {
        setLoading(false);
      }
    },
    [loadGradebook],
  );

  useEffect(() => {
    void hydrateGradebook();
  }, [hydrateGradebook]);

  const handleAssignmentChange = (key: string) => {
    setSelectedSectionKey(key);
    const [sectionId, subjectId] = key.split('::');
    void hydrateGradebook(selectedExamId || undefined, sectionId, subjectId);
  };

  const handleExamChange = (examId: string) => {
    setSelectedExamId(examId);
    const [sectionId, subjectId] = selectedSectionKey.split('::');
    void hydrateGradebook(examId, sectionId, subjectId);
  };

  const handleScoreInput = (enrollmentId: string, componentId: string, maxScore: number, val: string) => {
    const num = Number(val || 0);
    if (Number.isNaN(num)) return;
    if (num > maxScore) {
      setError(`Entered mark (${num}) cannot exceed component maximum score (${maxScore}).`);
      return;
    }
    setError(null);
    const parsed = Math.max(0, num);
    setDraftScores((prev) => ({
      ...prev,
      [enrollmentId]: {
        ...(prev[enrollmentId] || {}),
        [componentId]: parsed,
      },
    }));
  };

  const handleSaveComponent = async (componentId: string) => {
    if (!data?.activeAssignment || !data.activeExaminationId) return;
    const comp = data.components.find((c) => c.id === componentId);
    if (comp) {
      const invalid = data.roster.find(
        (r) => (draftScores[r.studentEnrollmentId]?.[componentId] ?? 0) > comp.maxScore,
      );
      if (invalid) {
        setError(`Score for ${invalid.studentName} exceeds component maximum (${comp.maxScore}).`);
        return;
      }
    }

    setSaving(true);
    setError(null);
    try {
      const scores = data.roster.map((row) => ({
        studentEnrollmentId: row.studentEnrollmentId,
        rawScore: draftScores[row.studentEnrollmentId]?.[componentId] ?? 0,
      }));
      await saveDraftMarks({
        examinationId: data.activeExaminationId,
        sectionId: data.activeAssignment.sectionId,
        subjectId: data.activeAssignment.subjectId,
        assessmentComponentId: componentId,
        scores,
      });
      setFeedback('Draft assessment scores saved to PostgreSQL.');
      await hydrateGradebook(
        data.activeExaminationId,
        data.activeAssignment.sectionId,
        data.activeAssignment.subjectId,
      );
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save draft scores.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitForModeration = async () => {
    if (!data?.activeAssignment || !data.activeExaminationId) return;
    setSubmitting(true);
    setError(null);
    try {
      await submitMarks({
        examinationId: data.activeExaminationId,
        sectionId: data.activeAssignment.sectionId,
        subjectId: data.activeAssignment.subjectId,
      });
      setFeedback('Marks locked and submitted to Department Head for Tier 1 moderation (WF-07).');
      await hydrateGradebook(
        data.activeExaminationId,
        data.activeAssignment.sectionId,
        data.activeAssignment.subjectId,
      );
      setTimeout(() => setFeedback(null), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit marks.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitCorrectionRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctingStudent || !data?.publication || !data.activeAssignment) return;
    setSendingCorrection(true);
    setError(null);
    try {
      await requestCorrection({
        resultPublicationId: data.publication.id,
        studentEnrollmentId: correctingStudent.studentEnrollmentId,
        subjectId: data.activeAssignment.subjectId,
        proposedScore: Number(proposedScore),
        reason: correctionReason.trim(),
      });
      setFeedback(`Post-publication correction petition submitted for ${correctingStudent.studentName}.`);
      setCorrectingStudent(null);
      setCorrectionReason('');
      await hydrateGradebook(
        data.activeExaminationId || undefined,
        data.activeAssignment.sectionId,
        data.activeAssignment.subjectId,
      );
      setTimeout(() => setFeedback(null), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit post-publication correction.');
    } finally {
      setSendingCorrection(false);
    }
  };

  const latestSubmission = data?.submissions[0] || null;
  const isLocked =
    Boolean(data?.isLocked) ||
    Boolean(
      latestSubmission &&
        ['Submitted', 'SubjectApproved', 'GradeApproved', 'Published'].includes(latestSubmission.status),
    );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Examinations &amp; Weighted Gradebook · MOD-08 / WF-07
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Classroom Gradebook &amp; Mark Entry
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Weighted assessment entry, validation against component max scores, versioned moderation submissions, and post-publication correction requests.
          </p>
        </div>

        <Button
          onClick={handleSubmitForModeration}
          disabled={submitting || !data?.activeExaminationId || data.components.length === 0 || Boolean(isLocked)}
          className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer"
        >
          <Send className="w-4 h-4 text-[#D99B26]" />
          <span>
            {submitting
              ? 'Submitting...'
              : isLocked
                ? `Locked (${latestSubmission?.status})`
                : latestSubmission?.status === 'ReturnedToTeacher'
                  ? 'Resubmit Corrected Marks'
                  : 'Submit for Moderation'}
          </span>
        </Button>
      </div>

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-[#0C3B2E]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Selectors */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
            Assigned Class &amp; Subject
          </label>
          <select
            value={selectedSectionKey}
            onChange={(e) => handleAssignmentChange(e.target.value)}
            className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs font-medium bg-white"
          >
            {(data?.assignments || []).map((a) => (
              <option key={a.id} value={`${a.sectionId}::${a.subjectId}`}>
                {a.subjectName} — {a.sectionName} ({a.academicYearName})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
            Examination Window
          </label>
          <select
            value={selectedExamId}
            onChange={(e) => handleExamChange(e.target.value)}
            className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs font-medium bg-white"
          >
            {(data?.examinations || []).map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name} ({ex.status})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Latest Moderation Status & Returned Feedback Banner */}
      {latestSubmission && (
        <Card
          className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
            latestSubmission.status === 'ReturnedToTeacher'
              ? 'bg-red-50 border-red-200'
              : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div>
            <span className="font-bold text-slate-800">
              Latest Submission (v{latestSubmission.versionNo ?? data?.submissions.length ?? 1}):{' '}
            </span>
            <span className="font-mono font-bold text-[#0C3B2E]">{latestSubmission.status}</span>
          </div>
          {latestSubmission.approvals[0]?.comments && (
            <span className="text-slate-700">
              Reviewer Note ({latestSubmission.approvals[0].approverName || latestSubmission.approvals[0].approvalStage}):{' '}
              <strong>{latestSubmission.approvals[0].comments}</strong>
            </span>
          )}
        </Card>
      )}

      {/* Post-Publication Correction Request Modal/Panel */}
      {correctingStudent && data?.publication && (
        <Card className="p-5 bg-amber-50 border-amber-200 shadow-sm">
          <form onSubmit={handleSubmitCorrectionRequest} className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Request Post-Publication Correction · {correctingStudent.studentName} (Published Score:{' '}
              {correctingStudent.currentScore}%)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <Input
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={proposedScore}
                onChange={(e) => setProposedScore(e.target.value)}
                placeholder="Proposed weighted score (0-100)"
                className="bg-white text-xs"
                required
              />
              <Input
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="Institutional justification (min 10 chars)..."
                className="md:col-span-2 bg-white text-xs"
                minLength={10}
                required
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={sendingCorrection} className="bg-[#0C3B2E] text-white text-xs font-bold cursor-pointer">
                {sendingCorrection ? 'Submitting Petition...' : 'Submit Correction Petition'}
              </Button>
              <Button type="button" variant="outline" onClick={() => setCorrectingStudent(null)} className="text-xs font-bold">
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Gradebook Table */}
      <Card className="bg-white border-slate-200 shadow-sm overflow-x-auto">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
            <span>Loading assessment components and student scores...</span>
          </div>
        ) : !data || data.assignments.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No active teaching assignments exist for gradebook entry.
          </div>
        ) : data.components.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No assessment components configured for this examination and subject yet. Ask Registrar/Department Head to configure 100% weighted components.
          </div>
        ) : data.roster.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No enrolled students found in the selected section.
          </div>
        ) : (
          <div className="space-y-4">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-5">Student</th>
                  {data.components.map((comp) => (
                    <th key={comp.id} className="py-3.5 px-4">
                      <div>{comp.name}</div>
                      <div className="text-[10px] text-[#0C3B2E] font-normal">
                        Max {comp.maxScore} ({comp.weightPercent}%)
                      </div>
                      {!isLocked && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={saving}
                          onClick={() => handleSaveComponent(comp.id)}
                          className="mt-1.5 h-6 px-2 text-[10px] font-bold cursor-pointer"
                        >
                          <Save className="w-3 h-3 mr-1" /> Save Draft
                        </Button>
                      )}
                    </th>
                  ))}
                  <th className="py-3.5 px-5 text-right">Weighted Total</th>
                  {data.publication && <th className="py-3.5 px-5 text-right">Published / Correction</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {data.roster.map((stu) => {
                  const computedTotal = data.components.reduce((sum, comp) => {
                    const val = draftScores[stu.studentEnrollmentId]?.[comp.id] ?? 0;
                    return comp.maxScore > 0 ? sum + (val / comp.maxScore) * comp.weightPercent : sum;
                  }, 0);
                  const pubResult = data.publication?.resultsByEnrollment?.[stu.studentEnrollmentId];

                  return (
                    <tr key={stu.studentEnrollmentId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5">
                        <p className="font-bold text-slate-900">{stu.studentName}</p>
                        <p className="text-[11px] font-mono text-slate-500">{stu.studentCode}</p>
                      </td>
                      {data.components.map((comp) => (
                        <td key={comp.id} className="py-3 px-4">
                          <Input
                            type="number"
                            min={0}
                            max={comp.maxScore}
                            step="0.5"
                            disabled={Boolean(isLocked)}
                            value={draftScores[stu.studentEnrollmentId]?.[comp.id] ?? 0}
                            onChange={(e) =>
                              handleScoreInput(stu.studentEnrollmentId, comp.id, comp.maxScore, e.target.value)
                            }
                            className="w-24 h-8 text-xs font-mono"
                          />
                        </td>
                      ))}
                      <td className="py-3 px-5 text-right font-mono font-bold text-sm text-[#0C3B2E]">
                        {(Math.round(computedTotal * 10) / 10).toFixed(1)}%
                      </td>
                      {data.publication && (
                        <td className="py-3 px-5 text-right">
                          {pubResult ? (
                            <div className="inline-flex flex-col items-end gap-1">
                              <span className="font-mono font-bold text-slate-800">
                                {pubResult.finalScore}% ({pubResult.letterGrade || '-'})
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setCorrectingStudent({
                                    studentEnrollmentId: stu.studentEnrollmentId,
                                    studentName: stu.studentName,
                                    currentScore: pubResult.finalScore,
                                  });
                                  setProposedScore(String(pubResult.finalScore));
                                  setCorrectionReason('');
                                }}
                                className="text-[10px] font-bold text-[#0C3B2E] hover:underline inline-flex items-center gap-1 cursor-pointer"
                              >
                                <FileEdit className="w-3 h-3" /> Request Correction
                              </button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-400">Not in pub v{data.publication.versionNo}</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Submission Versions & Approval History */}
      {(data?.submissions.length ?? 0) > 0 && (
        <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <History className="w-4 h-4 text-[#0C3B2E]" />
            <span>Submission Versions &amp; Approval History ({data?.submissions.length})</span>
          </h2>
          <div className="space-y-3">
            {data?.submissions.map((sub, idx) => (
              <div key={sub.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 text-xs space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-bold text-slate-900">
                    Version {sub.versionNo ?? data.submissions.length - idx} · Status: {sub.status}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {sub.submittedAt ? new Date(sub.submittedAt).toLocaleString() : ''}
                  </span>
                </div>
                {sub.approvals.length === 0 ? (
                  <p className="text-[11px] text-slate-500">Awaiting Department Head review.</p>
                ) : (
                  <div className="space-y-1">
                    {sub.approvals.map((app, aIdx) => (
                      <p key={app.id || aIdx} className="text-[11px] text-slate-700">
                        <strong>{app.approvalStage}</strong> ({app.approverName || 'Reviewer'}):{' '}
                        <span className={app.decision === 'Returned' ? 'text-red-700 font-bold' : 'text-emerald-700 font-bold'}>
                          {app.decision}
                        </span>
                        {app.comments ? ` — "${app.comments}"` : ''}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
