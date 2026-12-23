'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { readable } from '@/lib/display-text';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { useTeacherStore, type TeacherGradebookData } from '@/lib/use-teacher-store';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { parseMarkCell, fmtMark } from '@/components/teacher/mark-cell';
import { ResultComplaintsPanel } from '@/components/teacher/result-complaints-panel';
import {
  Save,
  Send,
  Loader2,
  History,
  FileEdit,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/lib/toast';

type CellMap = Record<string, Record<string, string>>;

const WORKFLOW = ['Draft', 'Complete', 'Submitted', 'Under Review', 'Approved', 'Published'] as const;
const WORKFLOW_HELP: Record<(typeof WORKFLOW)[number], string> = {
  Draft: 'Marks saved as a draft — some are still missing',
  Complete: 'Every mark is entered — ready to submit',
  Submitted: 'With the Department Head',
  'Under Review': 'Approved by the Department Head — with the Head of Grade',
  Approved: 'Approved by the Head of Grade — with the Registrar',
  Published: 'Published to students and guardians',
};

/** Typed-but-unsaved marks survive a refresh or navigation: kept per mark sheet in this browser only. */
const unsavedKey = (examId: string, sectionId: string, subjectId: string) => `mafed.gradebook.unsaved:${examId}:${sectionId}:${subjectId}`;
function readUnsaved(key: string): CellMap {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as CellMap) : {};
  } catch {
    return {};
  }
}
function writeUnsaved(key: string, value: CellMap | null) {
  try {
    if (!value || Object.keys(value).length === 0) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: unsaved marks just are not kept */
  }
}

type RosterRow = TeacherGradebookData['roster'][number];

/** One student's marks. Memoized: typing in a cell re-renders this row, not the whole class. */
const MarkRow = React.memo(function MarkRow({
  stu,
  no,
  components,
  openColumns,
  rowCells,
  published,
  pubResult,
  onCell,
  onCorrect,
}: {
  stu: RosterRow;
  no: number;
  components: TeacherGradebookData['components'];
  openColumns: ReadonlySet<string>;
  rowCells: Record<string, string> | undefined;
  published: boolean;
  pubResult: { finalScore: number } | undefined;
  onCell: (enrollmentId: string, componentId: string, value: string) => void;
  onCorrect: (stu: RosterRow, currentScore: number) => void;
}) {
  let total = 0;
  let entered = 0;
  for (const comp of components) {
    const p = parseMarkCell(rowCells?.[comp.id] ?? '', comp.maxScore);
    if (p.ok && p.score !== null && comp.maxScore > 0) {
      total += (p.score / comp.maxScore) * comp.weightPercent;
      entered += 1;
    }
  }
  const rowComplete = entered === components.length;

  return (
    <tr className="hover:bg-slate-50/70">
      <td className="py-2.5 px-4 text-slate-500 font-mono">{no}</td>
      <td className="py-2.5 px-4">
        <p className="font-bold text-slate-900">{stu.studentName}</p>
        <p className="text-[11px] font-mono text-slate-500">{stu.studentCode}</p>
      </td>
      {components.map((comp) => {
        const value = rowCells?.[comp.id] ?? '';
        const bad = !parseMarkCell(value, comp.maxScore).ok;
        return (
          <td key={comp.id} className="py-2.5 px-4">
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              max={comp.maxScore}
              step="0.5"
              disabled={!openColumns.has(comp.id)}
              title={comp.entryOpen === false ? comp.entryClosedReason ?? undefined : undefined}
              value={value}
              placeholder="—"
              aria-label={`${comp.name} for ${stu.studentName}`}
              aria-invalid={bad || undefined}
              onChange={(e) => onCell(stu.studentEnrollmentId, comp.id, e.target.value)}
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
      {published && (
        <td className="py-2.5 px-4 text-right">
          {pubResult ? (
            <div className="inline-flex flex-col items-end gap-1">
              <span className="font-mono font-bold text-slate-800">{pubResult.finalScore} / 100</span>
              <button
                type="button"
                onClick={() => onCorrect(stu, pubResult.finalScore)}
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
});

export default function TeacherGradebookPage() {
  const { loadGradebook, peekGradebook, saveAllDraftMarks, submitMarks, requestCorrection } = useTeacherStore();
  const [data, setData] = useState<TeacherGradebookData | null>(null);
  const [selectedSectionKey, setSelectedSectionKey] = useState('');
  const [selectedExamId, setSelectedExamId] = useState('');
  const [cells, setCells] = useState<CellMap>({});
  const [savedCells, setSavedCells] = useState<CellMap>({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  /** The sheet on screen is the last one seen; marks stay locked until the server's copy replaces it. */
  const [confirming, setConfirming] = useState(false);
  const latestLoad = useRef(0);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [restored, setRestored] = useState(0);
  const [semesterFilter, setSemesterFilter] = useState('');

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
    async (examinationId?: string, sectionId?: string, subjectId?: string, quiet = false, academicYearId?: string) => {
      const request = ++latestLoad.current;
      const params = { examinationId, sectionId, subjectId, academicYearId };
      const showSheet = (res: TeacherGradebookData) => {
        setData(res);
        if (res.activeAssignment) {
          setSelectedSectionKey(`${res.activeAssignment.academicYearId ?? ''}::${res.activeAssignment.sectionId}::${res.activeAssignment.subjectId}`);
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
        // The saved baseline is its own copy: restored typing below must count as unsaved.
        setSavedCells(Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, { ...v }])));
        // Bring back marks typed but not saved before a refresh or navigation (only while the sheet is editable).
        const editableNow = Boolean(res.marksOpen) && !res.isLocked;
        let restoredCount = 0;
        if (res.activeExaminationId && res.activeAssignment && editableNow) {
          const pending = readUnsaved(unsavedKey(res.activeExaminationId, res.activeAssignment.sectionId, res.activeAssignment.subjectId));
          for (const [enrId, comps] of Object.entries(pending)) {
            if (!initial[enrId]) continue;
            for (const [compId, value] of Object.entries(comps)) {
              if (compId in initial[enrId]! && initial[enrId]![compId] !== value) {
                initial[enrId] = { ...initial[enrId]!, [compId]: value };
                restoredCount += 1;
              }
            }
          }
        }
        setRestored(restoredCount);
        setCells(initial);
        // The selection lives in the address bar, so a refresh reopens the same class and examination.
        if (res.activeAssignment) {
          const url = new URL(window.location.href);
          url.searchParams.set('year', res.activeAssignment.academicYearId ?? '');
          url.searchParams.set('section', res.activeAssignment.sectionId);
          url.searchParams.set('subject', res.activeAssignment.subjectId);
          if (res.activeExaminationId) url.searchParams.set('exam', res.activeExaminationId);
          else url.searchParams.delete('exam');
          window.history.replaceState(window.history.state, '', url.toString());
        }
        const activeSem = res.examinations.find((e) => e.id === res.activeExaminationId)?.semester ?? '';
        setSemesterFilter(activeSem ?? '');
      };
      const lastSeen = quiet ? undefined : peekGradebook?.(params);
      if (lastSeen) {
        setConfirming(true);
        showSheet(lastSeen);
        setLoading(false);
      } else if (!quiet) {
        setLoading(true);
      }
      try {
        const res = await loadGradebook(params);
        if (request !== latestLoad.current) return;
        showSheet(res);
        setConfirming(false);
      } catch (err) {
        // After a failed check the last seen sheet stays visible but locked.
        if (request === latestLoad.current) toast.error(err instanceof Error ? err.message : 'Unable to load the gradebook.');
      } finally {
        if (request === latestLoad.current) setLoading(false);
      }
    },
    [loadGradebook, peekGradebook],
  );

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    void hydrateGradebook(
      q.get('exam') || undefined,
      q.get('section') || undefined,
      q.get('subject') || undefined,
      false,
      q.get('year') || undefined,
    );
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

  // Keep unsaved typing in this browser until it is saved (debounced so typing never blocks on JSON.stringify + localStorage).
  useEffect(() => {
    // A sheet not yet confirmed by the server never touches the stored typing.
    if (confirming || !data?.activeExaminationId || !data.activeAssignment) return;
    const key = unsavedKey(data.activeExaminationId, data.activeAssignment.sectionId, data.activeAssignment.subjectId);
    const flushDraft = () => {
      const pending: CellMap = {};
      for (const e of changedEntries) {
        pending[e.studentEnrollmentId] = { ...(pending[e.studentEnrollmentId] || {}), [e.assessmentComponentId]: e.value };
      }
      writeUnsaved(key, pending);
    };
    if (changedEntries.length === 0) {
      writeUnsaved(key, null);
      return;
    }
    const timer = window.setTimeout(flushDraft, 300);
    return () => {
      window.clearTimeout(timer);
      flushDraft();
    };
  }, [changedEntries, confirming, data?.activeExaminationId, data?.activeAssignment]);
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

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
      data.activeAssignment.academicYearId,
    );
  });

  const confirmLeave = async () => {
    if (!dirty) return true;
    const leave = await confirmDialog({
      title: 'Leave without saving?',
      message: 'The marks you typed on this sheet are not saved yet and will be lost.',
      confirmLabel: 'Leave without saving',
      cancelLabel: 'Keep editing',
      tone: 'danger',
    });
    if (!leave) return false;
    if (data?.activeExaminationId && data.activeAssignment) {
      writeUnsaved(unsavedKey(data.activeExaminationId, data.activeAssignment.sectionId, data.activeAssignment.subjectId), null);
    }
    return true;
  };

  const handleAssignmentChange = async (key: string) => {
    if (!(await confirmLeave())) return;
    setSelectedSectionKey(key);
    const [academicYearId, sectionId, subjectId] = key.split('::');
    // Keep the examination only when the new class is in the same grade; otherwise the server picks that grade's.
    const next = data?.assignments.find((a) => a.sectionId === sectionId && a.subjectId === subjectId);
    const currentExam = data?.examinations.find((e) => e.id === selectedExamId);
    const keepExam = currentExam && next && currentExam.gradeId === next.gradeId ? selectedExamId : undefined;
    void hydrateGradebook(keepExam || undefined, sectionId, subjectId, false, academicYearId);
  };

  const handleSemesterChange = (sem: string) => {
    const first = data?.examinations.find((e) => (e.semester ?? '') === sem && e.status === 'Active') ?? data?.examinations.find((e) => (e.semester ?? '') === sem);
    setSemesterFilter(sem);
    if (first && first.id !== selectedExamId) {
      setSelectedExamId(first.id);
      const [academicYearId, sectionId, subjectId] = selectedSectionKey.split('::');
      void hydrateGradebook(first.id, sectionId, subjectId, false, academicYearId);
    }
  };

  const handleExamChange = async (examId: string) => {
    if (!(await confirmLeave())) return;
    setSelectedExamId(examId);
    const [academicYearId, sectionId, subjectId] = selectedSectionKey.split('::');
    void hydrateGradebook(examId, sectionId, subjectId, false, academicYearId);
  };

  const handleCell = useCallback((enrollmentId: string, componentId: string, value: string) => {
    setCells((prev) => ({ ...prev, [enrollmentId]: { ...(prev[enrollmentId] || {}), [componentId]: value } }));
  }, []);
  const openCorrection = useCallback((stu: RosterRow, currentScore: number) => {
    setCorrectingStudent({ studentEnrollmentId: stu.studentEnrollmentId, studentName: stu.studentName, currentScore });
    setProposedScore(String(currentScore));
    setCorrectionReason('');
  }, []);

  const invalidCount = useMemo(() => {
    if (!data) return 0;
    let n = 0;
    for (const row of data.roster)
      for (const comp of data.components)
        if (!parseMarkCell(cells[row.studentEnrollmentId]?.[comp.id] ?? '', comp.maxScore).ok) n += 1;
    return n;
  }, [cells, data]);

  const handleSaveAll = async (onlyComponentId?: string) => {
    if (!data?.activeAssignment || !data.activeExaminationId || !dirty) return;
    const scope = onlyComponentId ? changedEntries.filter((e) => e.assessmentComponentId === onlyComponentId) : changedEntries;
    if (scope.length === 0) return;
    const badInScope = scope.filter((e) => {
      const comp = data.components.find((c) => c.id === e.assessmentComponentId);
      return !parseMarkCell(e.value, comp?.maxScore ?? 0).ok;
    }).length;
    if (badInScope > 0) {
      toast.error(`${badInScope} mark${badInScope === 1 ? ' is' : 's are'} out of range (marked in red). Fix ${badInScope === 1 ? 'it' : 'them'} before saving.`);
      return;
    }
    const compMax = new Map(data.components.map((c) => [c.id, c.maxScore]));
    const entries = scope.map((e) => {
      const parsed = parseMarkCell(e.value, compMax.get(e.assessmentComponentId) ?? 0);
      return {
        studentEnrollmentId: e.studentEnrollmentId,
        assessmentComponentId: e.assessmentComponentId,
        rawScore: parsed.ok ? parsed.score : null,
      };
    });
    setSaving(true);
    try {
      await saveAllDraftMarks({
        examinationId: data.activeExaminationId,
        sectionId: data.activeAssignment.sectionId,
        subjectId: data.activeAssignment.subjectId,
        entries,
      });
      const compName = onlyComponentId ? data.components.find((c) => c.id === onlyComponentId)?.name : null;
      toast.success(
        `Saved ${entries.length} ${compName ? `${compName} ` : ''}mark${entries.length === 1 ? '' : 's'} as a draft. Nothing is sent to the Department Head until you submit.`,
      );
      // Saved marks are now on the server; keep only what is still unsaved (other columns) in this browser.
      const key = unsavedKey(data.activeExaminationId, data.activeAssignment.sectionId, data.activeAssignment.subjectId);
      const rest: CellMap = {};
      for (const e of changedEntries.filter((x) => !scope.includes(x))) {
        rest[e.studentEnrollmentId] = { ...(rest[e.studentEnrollmentId] || {}), [e.assessmentComponentId]: e.value };
      }
      writeUnsaved(key, rest);
      await hydrateGradebook(
        data.activeExaminationId,
        data.activeAssignment.sectionId,
        data.activeAssignment.subjectId,
        true,
        data.activeAssignment.academicYearId,
      );
    } catch (err) {
      // Nothing was saved; the typed marks stay on screen.
      toast.error(err instanceof Error ? err.message : 'Unable to save the marks.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitForModeration = async () => {
    if (!data?.activeAssignment || !data.activeExaminationId) return;
    if (dirty) {
      toast.error('Save your marks before submitting.');
      return;
    }
    const go = await confirmDialog({
      title: 'Submit these marks?',
      message: `${data.activeAssignment.subjectName} — ${data.activeAssignment.sectionName} goes to the Department Head for approval. You cannot change the marks unless they are returned to you.`,
      confirmLabel: 'Submit marks',
    });
    if (!go) return;
    setSubmitting(true);
    try {
      await submitMarks({
        examinationId: data.activeExaminationId,
        sectionId: data.activeAssignment.sectionId,
        subjectId: data.activeAssignment.subjectId,
      });
      toast.success('Marks submitted. They are now with the Department Head for approval.');
      await hydrateGradebook(
        data.activeExaminationId,
        data.activeAssignment.sectionId,
        data.activeAssignment.subjectId,
        true,
        data.activeAssignment.academicYearId,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to submit marks.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitCorrectionRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctingStudent || !data?.publication || !data.activeAssignment) return;
    setSendingCorrection(true);
    try {
      await requestCorrection({
        resultPublicationId: data.publication.id,
        studentEnrollmentId: correctingStudent.studentEnrollmentId,
        subjectId: data.activeAssignment.subjectId,
        proposedScore: Number(proposedScore),
        reason: correctionReason.trim(),
      });
      toast.success(`Post-publication correction petition submitted for ${correctingStudent.studentName}.`);
      setCorrectingStudent(null);
      setCorrectionReason('');
      await hydrateGradebook(
        data.activeExaminationId || undefined,
        data.activeAssignment.sectionId,
        data.activeAssignment.subjectId,
        false,
        data.activeAssignment.academicYearId,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to submit post-publication correction.');
    } finally {
      setSendingCorrection(false);
    }
  };

  const latestSubmission = data?.submissions[0] || null;
  const isLocked =
    Boolean(data?.isLocked) ||
    Boolean(
      latestSubmission &&
        ['Submitted', 'SubjectApproved', 'ReturnedToDeptHead', 'GradeApproved', 'Published'].includes(latestSubmission.status),
    );
  const activeExam = data?.examinations.find((e) => e.id === data.activeExaminationId) ?? null;
  const marksOpen = Boolean(data?.marksOpen);
  const editable = marksOpen && !isLocked;
  // Submitting needs the examination open (Active), not an open entry period: marks entered in time can be sent.
  const examActive = activeExam?.status === 'Active';
  const columnOpen = (comp: { entryOpen?: boolean }) => editable && comp.entryOpen !== false;
  // Same object while typing, so memoized rows are not re-rendered.
  const openColumns = useMemo(
    () => new Set((data?.components ?? []).filter((c) => editable && !confirming && c.entryOpen !== false).map((c) => c.id)),
    [data?.components, editable, confirming],
  );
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
    examActive && !confirming && !isLocked && !dirty && allComplete && !data?.structureProblem && (data?.components.length ?? 0) > 0;
  const submitHint = !data?.activeExaminationId
    ? null
    : isLocked
      ? null
      : !examActive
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
            Test + Assignment + Final Examination (60) = 100. Enter and save each assessment whenever you are ready — saving keeps a
            draft and never sends anything. When every student has all three marks, submit them for Department Head approval.
          </p>
        </div>

        <div className="flex flex-col items-end gap-1">
          <div className="flex gap-2">
            {editable && (
              <Button
                onClick={() => void handleSaveAll()}
                disabled={saving || confirming || !dirty}
                variant="outline"
                className={`rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer ${
                  dirty && invalidCount === 0
                    ? 'border-[#0B1843] bg-[#F2F4FA] text-[#0B1843] hover:bg-[#E4E9F5]'
                    : ''
                }`}
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>{saving ? 'Saving…' : dirty ? `Save draft (${changedEntries.length})` : 'All marks saved'}</span>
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
                      : 'Submit for Department Head approval'}
              </span>
            </Button>
          </div>
          {submitHint && <span className="text-[11px] text-slate-500">{submitHint}</span>}
        </div>
      </div>

      <ResultComplaintsPanel />

      {/* Selectors */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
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
              <option key={a.id} value={`${a.academicYearId ?? ''}::${a.sectionId}::${a.subjectId}`}>
                {a.subjectName} — {a.sectionName}{a.academicYearName ? ` (${a.academicYearName})` : ''}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="gb-semester" className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
            Semester
          </label>
          <select
            id="gb-semester"
            value={semesterFilter}
            onChange={(e) => {
              const next = e.target.value;
              void confirmLeave().then((leave) => leave && handleSemesterChange(next));
            }}
            className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs font-medium bg-white"
          >
            {[...new Set((data?.examinations || []).map((e) => e.semester ?? ''))].map((sem) => (
              <option key={sem || 'none'} value={sem}>
                {sem || 'Other'}
              </option>
            ))}
            {(data?.examinations || []).length === 0 && <option value="">—</option>}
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
            {(data?.examinations || [])
              .filter((ex) => !semesterFilter || (ex.semester ?? '') === semesterFilter || ex.id === selectedExamId)
              .map((ex) => (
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
            <span className="font-bold text-slate-500 uppercase text-[11px]">Grade · Section </span>
            {data?.activeAssignment ? `${data.activeAssignment.gradeName ?? ''} · ${data.activeAssignment.sectionName}` : '—'}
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
                  ? `Mark entry closed — ${(data.entryWindows ?? []).map((w) => w.reason).filter(Boolean).join(' ') || 'the Registrar has not opened a mark-entry period.'}`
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

      {data?.activeExaminationId && data.workflowStage && (
        <Card className="p-4 bg-white border-slate-200 space-y-3" data-testid="gradebook-workflow">
          <ol className="flex flex-wrap items-center gap-1.5 text-[11px]" aria-label="Mark sheet progress">
            {WORKFLOW.map((step, i) => {
              const current = WORKFLOW.indexOf(data.workflowStage!);
              const state = i < current ? 'done' : i === current ? 'current' : 'todo';
              return (
                <li key={step} className="flex items-center gap-1.5">
                  <span
                    aria-current={state === 'current' ? 'step' : undefined}
                    className={`px-2.5 py-1 rounded-full font-bold ${
                      state === 'current'
                        ? 'bg-[#0B1843] text-white'
                        : state === 'done'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {step}
                  </span>
                  {i < WORKFLOW.length - 1 && <span className="text-slate-300">→</span>}
                </li>
              );
            })}
          </ol>
          <p className="text-xs text-slate-700">
            {data.returnedForCorrection ? (
              <strong className="text-red-700">Returned to you for correction — fix the marks, save, then resubmit.</strong>
            ) : (
              WORKFLOW_HELP[data.workflowStage]
            )}
          </p>
          {(data.componentProgress?.length ?? 0) > 0 && (
            <div className="flex flex-wrap gap-2" aria-label="Assessment completion">
              {data.componentProgress!.map((cp) => (
                <span
                  key={cp.componentId}
                  className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                    cp.complete ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  {cp.name}: {cp.complete ? 'complete' : `${cp.entered} of ${cp.entered + cp.missing} entered · ${cp.missing} missing`}
                </span>
              ))}
            </div>
          )}
        </Card>
      )}

      {restored > 0 && (
        <div role="status" className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs font-bold text-amber-900">
          {restored} mark{restored === 1 ? '' : 's'} you typed earlier but did not save {restored === 1 ? 'was' : 'were'} brought back. Save them to keep them.
        </div>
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
            {(data.draftExaminationNames?.length ?? 0) > 0
              ? `Examination "${data.draftExaminationNames!.join(', ')}" is still in Draft status. Ask the Registrar to open it for mark entry.`
              : 'No examination is open for this grade yet. The Registrar opens examinations for marks.'}
          </div>
        ) : data.components.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No assessments are set up for this subject in this examination yet.
          </div>
        ) : data.roster.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            {(data.sectionEnrolledCount ?? 0) > 0
              ? `${data.sectionEnrolledCount} student${data.sectionEnrolledCount === 1 ? ' is' : 's are'} enrolled in ${data.activeAssignment?.sectionName ?? 'this section'}, but none ${data.sectionEnrolledCount === 1 ? 'is' : 'are'} registered in ${data.activeAssignment?.subjectName ?? 'this course'}${data.semester ? ` for ${data.semester}` : ''}. The Registrar adds the course to each student's enrollment.`
              : `No students are enrolled in ${data.activeAssignment?.sectionName ?? 'this section'} yet.`}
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
                  {data.components.map((comp) => {
                    const pendingHere = changedEntries.filter((e) => e.assessmentComponentId === comp.id).length;
                    return (
                      <th key={comp.id} className="py-3 px-4 align-bottom">
                        <span>
                          {comp.name} <span className="font-normal text-[#0B1843]">({fmtMark(comp.maxScore)})</span>
                        </span>
                        {comp.entryOpen === false && (
                          <span className="block mt-1 text-[10px] font-semibold normal-case tracking-normal text-rose-700" title={comp.entryClosedReason ?? undefined}>
                            🔒 {comp.entryClosedReason ?? 'Mark entry closed'}
                          </span>
                        )}
                        {columnOpen(comp) && pendingHere > 0 && (
                          <button
                            type="button"
                            disabled={saving || confirming}
                            onClick={() => void handleSaveAll(comp.id)}
                            className="block mt-1 text-[10px] font-bold normal-case tracking-normal text-[#0B1843] underline cursor-pointer"
                          >
                            Save {comp.name} ({pendingHere})
                          </button>
                        )}
                      </th>
                    );
                  })}
                  <th className="py-3 px-4 text-right">Total (100)</th>
                  {data.publication && <th className="py-3 px-4 text-right">Published</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {(() => {
                  const rosterIndexById = new Map(data.roster.map((r, i) => [r.studentEnrollmentId, i + 1]));
                  return visibleRoster.map((stu) => (
                    <MarkRow
                      key={stu.studentEnrollmentId}
                      stu={stu}
                      no={rosterIndexById.get(stu.studentEnrollmentId) ?? 0}
                      components={data.components}
                      openColumns={openColumns}
                      rowCells={cells[stu.studentEnrollmentId]}
                      published={Boolean(data.publication)}
                      pubResult={data.publication?.resultsByEnrollment?.[stu.studentEnrollmentId]}
                      onCell={handleCell}
                      onCorrect={openCorrection}
                    />
                  ));
                })()}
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
                    Version {sub.versionNo ?? data.submissions.length - idx} · Status: {readable(sub.status)}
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
