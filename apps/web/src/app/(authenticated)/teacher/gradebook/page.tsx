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
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TeacherGradebookPage() {
  const { loadGradebook, saveDraftMarks, submitMarks } = useTeacherStore();
  const [data, setData] = useState<TeacherGradebookData | null>(null);
  const [selectedSectionKey, setSelectedSectionKey] = useState('');
  const [selectedExamId, setSelectedExamId] = useState('');
  const [draftScores, setDraftScores] = useState<Record<string, Record<string, number>>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  const handleScoreInput = (enrollmentId: string, componentId: string, val: string) => {
    const parsed = Math.max(0, Number(val || 0));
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

  const latestSubmission = data?.submissions[0] || null;
  const isLocked =
    latestSubmission &&
    ['Submitted', 'SubjectApproved', 'GradeApproved', 'Published'].includes(latestSubmission.status);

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
            Dynamic weighted assessment entry, validation against component max scores, and Tier 1 Department Head submission.
          </p>
        </div>

        <Button
          onClick={handleSubmitForModeration}
          disabled={submitting || !data?.activeExaminationId || data.components.length === 0 || Boolean(isLocked)}
          className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer"
        >
          <Send className="w-4 h-4 text-[#D99B26]" />
          <span>{submitting ? 'Submitting...' : isLocked ? `Locked (${latestSubmission?.status})` : 'Submit for Moderation'}</span>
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
                {a.subjectName} — {a.sectionName}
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

      {/* Latest Moderation Status Banner */}
      {latestSubmission && (
        <Card className="p-4 bg-slate-50 border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div>
            <span className="font-bold text-slate-800">Submission Status: </span>
            <span className="font-mono font-bold text-[#0C3B2E]">{latestSubmission.status}</span>
          </div>
          {latestSubmission.approvals[0]?.comments && (
            <span className="text-slate-600">
              Reviewer Note: <strong>{latestSubmission.approvals[0].comments}</strong>
            </span>
          )}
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
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {data.roster.map((stu) => {
                  const computedTotal = data.components.reduce((sum, comp) => {
                    const val = draftScores[stu.studentEnrollmentId]?.[comp.id] ?? 0;
                    return comp.maxScore > 0 ? sum + (val / comp.maxScore) * comp.weightPercent : sum;
                  }, 0);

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
                              handleScoreInput(stu.studentEnrollmentId, comp.id, e.target.value)
                            }
                            className="w-24 h-8 text-xs font-mono"
                          />
                        </td>
                      ))}
                      <td className="py-3 px-5 text-right font-mono font-bold text-sm text-[#0C3B2E]">
                        {(Math.round(computedTotal * 10) / 10).toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
