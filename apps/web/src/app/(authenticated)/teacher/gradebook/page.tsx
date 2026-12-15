'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useTeacherStore, type TeacherGradebookData } from '@/lib/use-teacher-store';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { parseMarkCell, fmtMark } from '@/components/teacher/mark-cell';
import {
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

type CellMap = Record<string, Record<string, string>>;

export default function TeacherGradebookPage() {
  const { loadGradebook, saveAllDraftMarks, submitMarks, requestCorrection } = useTeacherStore();
  const [data, setData] = useState<TeacherGradebookData | null>(null);
  const [selectedSectionKey, setSelectedSectionKey] = useState('');
  const [selectedExamId, setSelectedExamId] = useState('');
  const [cells, setCells] = useState<CellMap>({});
  const [savedCells, setSavedCells] = useState<CellMap>({});
  const [search, setSearch] = useState('');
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
    async (examinationId?: string, sectionId?: string, subjectId?: string, quiet = false) => {
      if (!quiet) setLoading(true);
      if (!quiet) setError(null);
      try {
        const res = await loadGradebook({ examinationId, sectionId, subjectId });
        setData(res);
        if (res.activeAssignment) {
          setSelectedSectionKey(`${res.activeAssignment.sectionId}::${res.activeAssignment.subjectId}`);
        }
        setSelectedExamId(res.activeExaminationId ?? '');
        // Blank = not entered yet; a saved 0 shows as 0.
        const initial: CellMap = {};
        for (const row of res.roster) {
          initial[row.studentEnrollmentId] = {};
          for (const comp of res.components) {
            const raw = row.scoresByComponent[comp.id]?.rawScore;
            initial[row.studentEnrollmentId]![comp.id] = raw === null || raw === undefined ? '' : fmtMark(raw);
          }
        }
        setCells(initial);
        setSavedCells(initial);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load the gradebook.');
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [loadGradebook],
  );

  useEffect(() => {
    void hydrateGradebook();
  }, [hydrateGradebook]);

  const changedEntries = useMemo(() => {
    if (!data) return [];
    const out: { studentEnrollmentId: string; assessmentComponentId: string; value: string }[] = [];
    for (const row of data.roster) {
      for (const comp of data.components) {
        const now = cells[row.studentEnrollmentId]?.[comp.id] ?? '';
        const before = savedCells[row.studentEnrollmentId]?.[comp.id] ?? '';
        if (now.trim() !== before.trim()) {
          out.push({ studentEnrollmentId: row.studentEnrollmentId, assessmentComponentId: comp.id, value: now });
        }
      }
    }
    return out;
  }, [cells, savedCells, data]);
  const dirty = changedEntries.length > 0;

  // Reviewer decisions (Department Head, Head of Grade, Registrar) reload the sheet, never over unsaved typing.
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  useRealtimeSync(['academics', 'results'], () => {
    if (dirtyRef.current || !data?.activeAssignment) return;
    void hydrateGradebook(
      data.activeExaminationId || undefined,
      data.activeAssignment.sectionId,
      data.activeAssignment.subjectId,
      true,
    );
  });

  const confirmLeave = () => !dirty || window.confirm('You have unsaved marks. Leave them without saving?');

  const handleAssignmentChange = (key: string) => {
    if (!confirmLeave()) return;
    setSelectedSectionKey(key);
    const [sectionId, subjectId] = key.split('::');
    void hydrateGradebook(selectedExamId || undefined, sectionId, subjectId);
  };

  const handleExamChange = (examId: string) => {
    if (!confirmLeave()) return;
    setSelectedExamId(examId);
    const [sectionId, subjectId] = selectedSectionKey.split('::');
    void hydrateGradebook(examId, sectionId, subjectId);
  };

  const handleCell = (enrollmentId: string, componentId: string, value: string) => {
    setCells((prev) => ({ ...prev, [enrollmentId]: { ...(prev[enrollmentId] || {}), [componentId]: value } }));
  };

  const invalidCount = useMemo(() => {
    if (!data) return 0;
    let n = 0;
    for (const row of data.roster)
      for (const comp of data.components)
        if (!parseMarkCell(cells[row.studentEnrollmentId]?.[comp.id] ?? '', comp.maxScore).ok) n += 1;
    return n;
  }, [cells, data]);

  const handleSaveAll = async () => {
    if (!data?.activeAssignment || !data.activeExaminationId || !dirty) return;
    if (invalidCount > 0) {
      setError(`${invalidCount} mark${invalidCount === 1 ? ' is' : 's are'} out of range (marked in red). Fix ${invalidCount === 1 ? 'it' : 'them'} before saving.`);
      return;
    }
    const compMax = new Map(data.components.map((c) => [c.id, c.maxScore]));
    const entries = changedEntries.map((e) => {
      const parsed = parseMarkCell(e.value, compMax.get(e.assessmentComponentId) ?? 0);
      return {
        studentEnrollmentId: e.studentEnrollmentId,
        assessmentComponentId: e.assessmentComponentId,
        rawScore: parsed.ok ? parsed.score : null,
      };
    });
    setSaving(true);
    setError(null);
    try {
      await saveAllDraftMarks({
        examinationId: data.activeExaminationId,
        sectionId: data.activeAssignment.sectionId,
        subjectId: data.activeAssignment.subjectId,
        entries,
      });
      setFeedback(`Saved ${entries.length} mark${entries.length === 1 ? '' : 's'}.`);
      await hydrateGradebook(
        data.activeExaminationId,
        data.activeAssignment.sectionId,
        data.activeAssignment.subjectId,
        true,
      );
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      // Nothing was saved; the typed marks stay on screen.
      setError(err instanceof Error ? err.message : 'Unable to save the marks.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitForModeration = async () => {
    if (!data?.activeAssignment || !data.activeExaminationId) return;
    if (dirty) {
      setError('Save your marks before submitting.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await submitMarks({
        examinationId: data.activeExaminationId,
        sectionId: data.activeAssignment.sectionId,
        subjectId: data.activeAssignment.subjectId,
      });
      setFeedback('Marks submitted to the Department Head.');
      await hydrateGradebook(
        data.activeExaminationId,
        data.activeAssignment.sectionId,
        data.activeAssignment.subjectId,
        true,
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
  const activeExam = data?.examinations.find((e) => e.id === data.activeExaminationId) ?? null;
  const marksOpen = Boolean(data?.marksOpen);
  const editable = marksOpen && !isLocked;
  const completeCount = data
    ? data.roster.filter((r) =>
        data.components.every((c) => {
          const p = parseMarkCell(cells[r.studentEnrollmentId]?.[c.id] ?? '', c.maxScore);
          return p.ok && p.score !== null;
        }),
      ).length
    : 0;
  const allComplete = Boolean(data && data.roster.length > 0 && completeCount === data.roster.length);
  const canSubmit =
    editable && !dirty && allComplete && !data?.structureProblem && (data?.components.length ?? 0) > 0;
  const submitHint = !data?.activeExaminationId
    ? null
    : isLocked
      ? null
      : !marksOpen
        ? null
        : data?.structureProblem
          ? 'The assessments are not fully set up.'
          : dirty
            ? 'Save your marks first.'
            : !allComplete
              ? `${(data?.roster.length ?? 0) - completeCount} student${(data?.roster.length ?? 0) - completeCount === 1 ? ' has' : 's have'} missing marks.`
              : null;
  const query = search.trim().toLowerCase();
  const visibleRoster = (data?.roster ?? []).filter(
    (r) => !query || r.studentName.toLowerCase().includes(query) || r.studentCode.toLowerCase().includes(query),
  );
  const statusLabel: Record<string, string> = {
    Draft: 'Draft',
    Submitted: 'With the Department Head',
    ReturnedToTeacher: 'Returned to you for correction',
    SubjectApproved: 'Approved by the Department Head — with the Head of Grade',
    ReturnedToDeptHead: 'Returned to the Department Head',
    GradeApproved: 'Approved by the Head of Grade — with the Registrar',
    Published: 'Published to students',
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">Mark Entry</h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Test + Assignment + Final Examination (60) = 100. Enter every student&apos;s marks, save, then submit to the Department Head.
          </p>
        </div>

        <div className="flex flex-col items-end gap-1">
          <div className="flex gap-2">
            {editable && (
              <Button
                onClick={handleSaveAll}
                disabled={saving || !dirty}
                variant="outline"
                className="rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>{saving ? 'Saving…' : dirty ? `Save marks (${changedEntries.length})` : 'Saved'}</span>
              </Button>
            )}
            <Button
              onClick={handleSubmitForModeration}
              disabled={submitting || !canSubmit}
              className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <Send className="w-4 h-4 text-[#B07D4F]" />
              <span>
                {submitting
                  ? 'Submitting…'
                  : isLocked
                    ? 'Submitted'
                    : latestSubmission?.status === 'ReturnedToTeacher'
                      ? 'Resubmit corrected marks'
                      : 'Submit for approval'}
              </span>
            </Button>
          </div>
          {submitHint && <span className="text-[11px] text-slate-500">{submitHint}</span>}
        </div>
      </div>

      {feedback && (
        <div role="status" className="bg-[#F2F4FA] border border-[#D4DCF0] rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-[#0B1843]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div role="alert" className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Selectors */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <label htmlFor="gb-class" className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
            Class &amp; subject
          </label>
          <select
            id="gb-class"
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
          <label htmlFor="gb-exam" className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
            Examination
          </label>
          <select
            id="gb-exam"
            value={selectedExamId}
            onChange={(e) => handleExamChange(e.target.value)}
            className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs font-medium bg-white"
          >
            {(data?.examinations || []).length === 0 && <option value="">No examination is open yet</option>}
            {(data?.examinations || []).map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name}
                {ex.semester ? ` · ${ex.semester}` : ''}
                {ex.status === 'Active' ? '' : ` (${ex.status})`}
              </option>
            ))}
          </select>
        </div>
        <div className="text-xs text-slate-700 flex flex-col justify-end gap-1">
          <span>
            <span className="font-bold text-slate-500 uppercase text-[11px]">Academic year </span>
            {data?.activeAssignment?.academicYearName ?? '—'}
          </span>
          <span>
            <span className="font-bold text-slate-500 uppercase text-[11px]">Semester </span>
            {data?.semester ?? activeExam?.semester ?? '—'}
          </span>
        </div>
      </div>

      {/* Status of this mark sheet */}
      {data?.activeExaminationId && (
        <Card
          className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
            latestSubmission?.status === 'ReturnedToTeacher' ? 'bg-red-50 border-red-200' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div>
            <span className="font-bold text-slate-800">Status: </span>
            <span className="font-bold text-[#0B1843]">
              {!marksOpen && !latestSubmission
                ? activeExam?.status === 'Active'
                  ? 'Open'
                  : `Examination ${activeExam?.status ?? ''} — view only`
                : statusLabel[latestSubmission?.status ?? 'Draft'] ?? latestSubmission?.status}
            </span>
            {!isLocked && marksOpen && data.roster.length > 0 && (
              <span className="text-slate-600"> · {completeCount} of {data.roster.length} students complete</span>
            )}
          </div>
          {latestSubmission?.approvals[0]?.comments && (
            <span className="text-slate-700">
              {latestSubmission.approvals[0].approverName || latestSubmission.approvals[0].approvalStage}:{' '}
              <strong>{latestSubmission.approvals[0].comments}</strong>
            </span>
          )}
        </Card>
      )}

      {data?.structureProblem && data.activeExaminationId && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900">{data.structureProblem}</div>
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
              <Button type="submit" disabled={sendingCorrection} className="bg-[#0B1843] text-white text-xs font-bold cursor-pointer">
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
            <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
            <span>Loading students and marks…</span>
          </div>
        ) : !data || data.assignments.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">You have no teaching assignments.</div>
        ) : !data.activeExaminationId ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No examination is open for this grade yet. The Registrar opens examinations for marks.
          </div>
        ) : data.components.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No assessments are set up for this subject in this examination yet.
          </div>
        ) : data.roster.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No students in this section are registered in this course{data.semester ? ` for ${data.semester}` : ''}.
          </div>
        ) : (
          <div>
            <div className="p-3 border-b border-slate-100 flex items-center justify-between gap-3">
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student name or ID"
                aria-label="Search students"
                className="max-w-xs h-8 text-xs"
              />
              <span className="text-[11px] text-slate-500">
                {visibleRoster.length} of {data.roster.length} students · blank = not entered
              </span>
            </div>
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4 w-10">No.</th>
                  <th className="py-3 px-4">Student</th>
                  {data.components.map((comp) => (
                    <th key={comp.id} className="py-3 px-4">
                      {comp.name} <span className="font-normal text-[#0B1843]">({fmtMark(comp.maxScore)})</span>
                    </th>
                  ))}
                  <th className="py-3 px-4 text-right">Total (100)</th>
                  {data.publication && <th className="py-3 px-4 text-right">Published</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {visibleRoster.map((stu) => {
                  let total = 0;
                  let entered = 0;
                  for (const comp of data.components) {
                    const p = parseMarkCell(cells[stu.studentEnrollmentId]?.[comp.id] ?? '', comp.maxScore);
                    if (p.ok && p.score !== null && comp.maxScore > 0) {
                      total += (p.score / comp.maxScore) * comp.weightPercent;
                      entered += 1;
                    }
                  }
                  const rowComplete = entered === data.components.length;
                  const pubResult = data.publication?.resultsByEnrollment?.[stu.studentEnrollmentId];
                  const no = data.roster.indexOf(stu) + 1;

                  return (
                    <tr key={stu.studentEnrollmentId} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 text-slate-500 font-mono">{no}</td>
                      <td className="py-2.5 px-4">
                        <p className="font-bold text-slate-900">{stu.studentName}</p>
                        <p className="text-[11px] font-mono text-slate-500">{stu.studentCode}</p>
                      </td>
                      {data.components.map((comp) => {
                        const value = cells[stu.studentEnrollmentId]?.[comp.id] ?? '';
                        const bad = !parseMarkCell(value, comp.maxScore).ok;
                        return (
                          <td key={comp.id} className="py-2.5 px-4">
                            <Input
                              type="number"
                              inputMode="decimal"
                              min={0}
                              max={comp.maxScore}
                              step="0.5"
                              disabled={!editable}
                              value={value}
                              placeholder="—"
                              aria-label={`${comp.name} for ${stu.studentName}`}
                              aria-invalid={bad || undefined}
                              onChange={(e) => handleCell(stu.studentEnrollmentId, comp.id, e.target.value)}
                              className={`w-20 h-8 text-xs font-mono ${bad ? 'border-red-500 bg-red-50 text-red-700' : ''}`}
                            />
                          </td>
                        );
                      })}
                      <td
                        className={`py-2.5 px-4 text-right font-mono font-bold text-sm ${rowComplete ? 'text-[#0B1843]' : 'text-slate-400'}`}
                      >
                        {entered === 0 ? '—' : fmtMark(Math.round(total * 100) / 100)}
                      </td>
                      {data.publication && (
                        <td className="py-2.5 px-4 text-right">
                          {pubResult ? (
                            <div className="inline-flex flex-col items-end gap-1">
                              <span className="font-mono font-bold text-slate-800">{pubResult.finalScore} / 100</span>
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
                                className="text-[10px] font-bold text-[#0B1843] hover:underline inline-flex items-center gap-1 cursor-pointer"
                              >
                                <FileEdit className="w-3 h-3" /> Request correction
                              </button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-400">—</span>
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
            <History className="w-4 h-4 text-[#0B1843]" />
            <span>Submission history ({data?.submissions.length})</span>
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
                  <p className="text-[11px] text-slate-500">Waiting for the Department Head.</p>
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
