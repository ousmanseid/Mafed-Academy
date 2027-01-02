'use client';

import { readable } from '@/lib/display-text';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { showThenRefresh } from '@/lib/client-cache';
import { usePagedRows } from '@/lib/use-paged-rows';
import Link from '@/components/ui/link';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { toast } from '@/lib/toast';
import { DecisionBadge, approvalLabel, type ResultOutcome } from '@/components/academics/outcome-badge';
import { BulkProgressionDialog } from '@/components/registrar/bulk-progression-dialog';

type ProgressionTab = 'ELIGIBLE' | 'FAILED' | 'PENDING';

interface SupplementaryRecordRow {
  id: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  attemptNo: number;
  status: string;
  originalAnnualAverage: number;
  supplementaryScore: number | null;
  maxMarks: number;
  passingMarkRequired: number | null;
  examDate: string | null;
  remarks: string | null;
  gradedAt: string | null;
  recalculatedAt: string | null;
}

interface CalculationSubjectRow {
  subjectId: string;
  code: string;
  name: string;
  semester1: number | null;
  semester2: number | null;
  effectiveAnnualAverage: number | null;
  passed: boolean | null;
  isMath: boolean;
}

interface ProgressionDecisionRow {
  id: string;
  studentEnrollmentId: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  lifecycleStatus: string;
  /** Transfer, Withdrawal or Graduation waiting for the Director. */
  awaitingApproval: string | null;
  enrollmentStatus: string;
  admissionSemester: number;
  streamId: string | null;
  /** The stream chosen for the next grade; null while the student has not chosen. */
  streamChoice: { streamId: string; byStudent: boolean; academicYearId: string } | null;
  /** Can sign in, so chooses the stream in the student portal. */
  hasAccount: boolean;
  academicYearId: string;
  academicYearName: string;
  gradeId: string;
  gradeNumber: number;
  gradeName: string;
  sectionId: string | null;
  sectionName: string | null;
  status: string;
  decisionOutcome: string;
  progressionStatus: string;
  mathAnnualAverage: number | null;
  mathPassed: boolean | null;
  overallAnnualAverage: number | null;
  overallPassed: boolean | null;
  passingThresholdUsed: number;
  supplementaryApplied: boolean;
  failedSubjects: Array<{ subjectId: string; code: string; name: string; annualAverage: number | null }>;
  blockingReasons: string[];
  evaluatedAt: string | null;
  progressionEnrollmentId: string | null;
  targetAcademicYearName: string | null;
  targetGradeName: string | null;
  targetSectionName: string | null;
  progressedAt: string | null;
  progressionNotes: string | null;
  supplementaryExams: SupplementaryRecordRow[];
}

interface ProgressionWorkspaceData {
  academicYears: Array<{ id: string; code: string; name: string; status: string; isCurrent: boolean }>;
  selectedAcademicYearId?: string;
  targetAcademicYears: Array<{ id: string; code: string; name: string; status: string }>;
  grades: Array<{ id: string; name: string; gradeNumber: number; requiresStream: boolean }>;
  selectedGradeId?: string;
  nextGrade: { id: string; name: string; gradeNumber: number; requiresStream: boolean } | null;
  streams: Array<{ id: string; name: string; code?: string }>;
  sourceSections: Array<{ id: string; name: string; capacity: number; streamId: string | null }>;
  targetSections: Array<{
    id: string;
    name: string;
    academicYearId: string;
    gradeId: string;
    streamId: string | null;
    capacity: number;
    occupied: number;
  }>;
  policy: {
    passingThreshold: number;
    supplementaryPolicy: {
      configured: boolean;
      passingMark: number;
      maxAttempts: number;
      maxFailedSubjectsAllowed: number;
      scoreCalculationRule: string;
      notes: string;
    };
  };
  summary: {
    eligibleCount: number;
    failedCount: number;
    pendingCount: number;
    totalCount: number;
  };
  eligibleForPromotion: ProgressionDecisionRow[];
  failedNotEligible: ProgressionDecisionRow[];
  pendingResults: ProgressionDecisionRow[];
}

function fmt(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  return Number.isInteger(n) ? `${n}%` : `${n.toFixed(2)}%`;
}

export default function RegistrarProgressionPage() {
  const [tab, setTab] = useState<ProgressionTab>('ELIGIBLE');
  const [academicYearId, setAcademicYearId] = useState('');
  const [gradeId, setGradeId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  // The workspace is a whole-grade read: ask the server once the typing pauses, not on every key.
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);
  const [workspace, setWorkspace] = useState<ProgressionWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Detail modal
  const [detailRow, setDetailRow] = useState<ProgressionDecisionRow | null>(null);
  const [detailSubjects, setDetailSubjects] = useState<CalculationSubjectRow[] | null>(null);
  const openDetail = async (row: ProgressionDecisionRow) => {
    setDetailRow(row);
    setDetailSubjects(null);
    const res = await fetch(`/api/v1/registrar/progression/decisions/${encodeURIComponent(row.id)}`, { credentials: 'include' }).catch(() => null);
    const body = await res?.json().catch(() => null);
    const list = body?.data?.calculationDetailsJson ?? body?.data?.decision?.calculationDetailsJson;
    if (!res?.ok) toast.error(body?.error?.message || 'The subject results could not be loaded.');
    setDetailSubjects(Array.isArray(list) ? list : []);
  };

  // Promote modal
  const [promoteRow, setPromoteRow] = useState<ProgressionDecisionRow | null>(null);
  const [targetYearId, setTargetYearId] = useState('');
  const [targetSectionId, setTargetSectionId] = useState('');
  const [actionNotes, setActionNotes] = useState('');

  // Repeat modal
  const [repeatRow, setRepeatRow] = useState<ProgressionDecisionRow | null>(null);

  // Authorize supplementary modal
  const [suppAuthRow, setSuppAuthRow] = useState<ProgressionDecisionRow | null>(null);
  const [suppSelectedSubjects, setSuppSelectedSubjects] = useState<string[]>([]);
  const [suppExamDate, setSuppExamDate] = useState('');
  const [suppRemarks, setSuppRemarks] = useState('');

  // Record supplementary score modal
  const [suppScoreTarget, setSuppScoreTarget] = useState<{
    row: ProgressionDecisionRow;
    record: SupplementaryRecordRow;
  } | null>(null);
  const [suppScoreValue, setSuppScoreValue] = useState('');
  const [suppScoreRemarks, setSuppScoreRemarks] = useState('');

  const reqSeq = useRef(0);
  /** Year and grade the server picked for an unfiltered request: already loaded, so not asked for again. */
  const adoptedRef = useRef<string | null>(null);
  const autoFallbackYearTriedRef = useRef(false);
  const autoTabKeyRef = useRef<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    const mine = ++reqSeq.current;
    const params = new URLSearchParams();
    if (academicYearId) params.set('academicYearId', academicYearId);
    if (gradeId) params.set('gradeId', gradeId);
    if (sectionId) params.set('sectionId', sectionId);
    if (debouncedSearch) params.set('q', debouncedSearch);
    const show = (next: ProgressionWorkspaceData) => {
      // If the initial default year is empty (e.g., an upcoming year marked current with no enrollments yet),
      // try the previous academic year once automatically so the Registrar immediately sees active students.
      if (
        !academicYearId &&
        !autoFallbackYearTriedRef.current &&
        (next?.summary?.totalCount ?? 0) === 0 &&
        next?.selectedAcademicYearId &&
        Array.isArray(next.academicYears) &&
        next.academicYears.length > 1
      ) {
        const altYear = next.academicYears.find((y) => y.id !== next.selectedAcademicYearId);
        if (altYear) {
          autoFallbackYearTriedRef.current = true;
          setWorkspace(next);
          setAcademicYearId(altYear.id);
          if (!gradeId && next.selectedGradeId) setGradeId(next.selectedGradeId);
          setError(null);
          return;
        }
      }
      setWorkspace(next);
      if (!academicYearId || !gradeId) {
        adoptedRef.current = `${academicYearId || next?.selectedAcademicYearId || ''}|${gradeId || next?.selectedGradeId || ''}`;
      }
      if (!academicYearId && next?.selectedAcademicYearId) setAcademicYearId(next.selectedAcademicYearId);
      if (!gradeId && next?.selectedGradeId) setGradeId(next.selectedGradeId);
      const viewKey = `${next?.selectedAcademicYearId ?? ''}:${next?.selectedGradeId ?? ''}`;
      if (next?.summary && next.summary.totalCount > 0 && autoTabKeyRef.current !== viewKey) {
        autoTabKeyRef.current = viewKey;
        if (next.summary.eligibleCount > 0) setTab('ELIGIBLE');
        else if (next.summary.failedCount > 0) setTab('FAILED');
        else if (next.summary.pendingCount > 0) setTab('PENDING');
      }
      setError(null);
    };
    try {
      // The last seen workspace first, then the server's; decisions are always checked by the server.
      const res = await showThenRefresh<{ data: ProgressionWorkspaceData }>(
        `/api/v1/registrar/progression/workspace${params.size ? `?${params}` : ''}`,
        (body) => {
          if (mine !== reqSeq.current) return;
          show(body?.data);
          setLoading(false);
        },
        { fresh: true, fallbackError: 'Unable to load progression workspace.' },
      );
      if (!res.ok) throw new Error(res.error);
    } catch (err) {
      if (mine === reqSeq.current) {
        setError(err instanceof Error ? err.message : 'Unable to load progression workspace.');
      }
    } finally {
      if (mine === reqSeq.current) setLoading(false);
    }
  }, [academicYearId, gradeId, sectionId, debouncedSearch]);

  useEffect(() => {
    const adopted = adoptedRef.current;
    adoptedRef.current = null;
    if (adopted === `${academicYearId}|${gradeId}` && !sectionId && !debouncedSearch) return;
    setLoading(true);
    void loadWorkspace();
  }, [loadWorkspace, academicYearId, gradeId, sectionId, debouncedSearch]);

  useRealtimeSync(['registrar', 'results', 'academics', 'students', 'director'], () => void loadWorkspace());

  const handleEvaluate = async () => {
    const yr = academicYearId || workspace?.selectedAcademicYearId;
    const gr = gradeId || workspace?.selectedGradeId;
    if (!yr || !gr || evaluating) return;
    setEvaluating(true);
    try {
      const res = await fetch('/api/v1/registrar/progression/evaluate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ academicYearId: yr, gradeId: gr }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message || body?.message || 'Evaluation failed.');
      const d = body?.data;
      toast.success(
        `Evaluated ${d?.evaluated ?? 0} students: ${d?.passed ?? 0} promoted, ${d?.failed ?? 0} not promoted, ${d?.pending ?? 0} not decided.`,
      );
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to evaluate grade results.');
    } finally {
      setEvaluating(false);
    }
  };

  /** The stream the student goes into: the one already studied, else the student's choice. */
  const nextStreamOf = (row: ProgressionDecisionRow) => row.streamId ?? row.streamChoice?.streamId ?? null;
  const streamName = (id: string | null) => workspace?.streams.find((s) => s.id === id)?.name ?? null;

  const openPromoteModal = (row: ProgressionDecisionRow) => {
    const defaultYear = workspace?.targetAcademicYears[0]?.id || '';
    const nextGradeObj = workspace?.nextGrade;
    const defaultSec =
      defaultYear && nextGradeObj
        ? workspace?.targetSections.find(
            (s) => s.academicYearId === defaultYear && s.gradeId === nextGradeObj.id,
          )?.id || ''
        : '';
    const stream = nextStreamOf(row);
    const ownSection = stream
      ? workspace?.targetSections.find((s) => s.academicYearId === defaultYear && s.gradeId === nextGradeObj?.id && (!s.streamId || s.streamId === stream))?.id || ''
      : defaultSec;
    setPromoteRow(row);
    setTargetYearId(defaultYear);
    setTargetSectionId(ownSection);
    setActionNotes('');
  };

  const openRepeatModal = (row: ProgressionDecisionRow) => {
    const defaultYear = workspace?.targetAcademicYears[0]?.id || '';
    const defaultSec = defaultYear
      ? workspace?.targetSections.find(
          (s) => s.academicYearId === defaultYear && s.gradeId === row.gradeId,
        )?.id || ''
      : '';
    setRepeatRow(row);
    setTargetYearId(defaultYear);
    setTargetSectionId(defaultSec);
    setActionNotes('');
  };

  const availablePromoteSections = useMemo(() => {
    if (!workspace || !promoteRow || !targetYearId || !workspace.nextGrade) return [];
    return workspace.targetSections.filter(
      (s) =>
        s.academicYearId === targetYearId && s.gradeId === workspace.nextGrade!.id &&
        (!s.streamId || !workspace.nextGrade!.requiresStream || s.streamId === (promoteRow.streamId ?? promoteRow.streamChoice?.streamId)),
    );
  }, [workspace, promoteRow, targetYearId]);

  const availableRepeatSections = useMemo(() => {
    if (!workspace || !repeatRow || !targetYearId) return [];
    return workspace.targetSections.filter(
      (s) => s.academicYearId === targetYearId && s.gradeId === repeatRow.gradeId,
    );
  }, [workspace, repeatRow, targetYearId]);

  const submitPromotion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoteRow || busyAction) return;
    setBusyAction(`promote-${promoteRow.id}`);
    try {
      const res = await fetch(`/api/v1/registrar/progression/decisions/${promoteRow.id}/promote`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          targetAcademicYearId: targetYearId,
          targetGradeId: workspace?.nextGrade?.id,
          targetSectionId,
          notes: actionNotes.trim() || undefined,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message || body?.message || 'Promotion failed.');
      toast.success(`${promoteRow.studentName} promoted and enrolled for next academic year.`);
      setPromoteRow(null);
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to confirm promotion.');
    } finally {
      setBusyAction(null);
    }
  };

  const submitRepeating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repeatRow || busyAction) return;
    setBusyAction(`repeat-${repeatRow.id}`);
    try {
      const res = await fetch(`/api/v1/registrar/progression/decisions/${repeatRow.id}/repeat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          targetAcademicYearId: targetYearId,
          targetSectionId,
          targetStreamId: repeatRow.streamId || undefined,
          notes: actionNotes.trim() || undefined,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message || body?.message || 'The student could not be registered to repeat this grade.');
      toast.success(`${repeatRow.studentName} registered to repeat ${repeatRow.gradeName}.`);
      setRepeatRow(null);
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to register repeating enrollment.');
    } finally {
      setBusyAction(null);
    }
  };

  const submitAuthorizeSupp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suppAuthRow || suppSelectedSubjects.length === 0 || busyAction) return;
    setBusyAction(`auth-supp-${suppAuthRow.id}`);
    try {
      const res = await fetch(
        `/api/v1/registrar/progression/decisions/${suppAuthRow.id}/supplementary/authorize`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            subjectIds: suppSelectedSubjects,
            examDate: suppExamDate || undefined,
            remarks: suppRemarks.trim() || undefined,
          }),
        },
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message || body?.message || 'Authorization failed.');
      toast.success(`Supplementary examination authorized for ${suppAuthRow.studentName}.`);
      setSuppAuthRow(null);
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to authorize supplementary examination.');
    } finally {
      setBusyAction(null);
    }
  };

  const submitSuppScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suppScoreTarget || busyAction) return;
    setBusyAction(`score-${suppScoreTarget.record.id}`);
    try {
      const res = await fetch(
        `/api/v1/registrar/progression/supplementary/${suppScoreTarget.record.id}/score`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            score: Number(suppScoreValue),
            remarks: suppScoreRemarks.trim() || undefined,
          }),
        },
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message || body?.message || 'Recording score failed.');
      toast.success(
        `Supplementary score recorded for ${suppScoreTarget.record.subjectName}. Original published results preserved.`,
      );
      setSuppScoreTarget(null);
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to record supplementary score.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleEvaluateSupplementary = async (row: ProgressionDecisionRow) => {
    if (busyAction) return;
    setBusyAction(`eval-supp-${row.id}`);
    try {
      const res = await fetch(
        `/api/v1/registrar/progression/decisions/${row.id}/supplementary/evaluate`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({}),
        },
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body?.error?.message || body?.message || 'Unable to evaluate supplementary outcome.');
      }
      const outcome = body?.data?.decision?.decisionOutcome;
      toast.success(
        outcome === 'Pass'
          ? `${row.studentName} now meets the promotion rule after supplementary evaluation.`
          : `${row.studentName} is still not promoted after supplementary evaluation and is eligible to repeat.`,
      );
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Supplementary evaluation failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const summary = workspace?.summary ?? { eligibleCount: 0, failedCount: 0, pendingCount: 0, totalCount: 0 };
  const rowsToShow =
    tab === 'ELIGIBLE'
      ? workspace?.eligibleForPromotion ?? []
      : tab === 'FAILED'
        ? workspace?.failedNotEligible ?? []
        : workspace?.pendingResults ?? [];
  const { shown: drawnRows, pager } = usePagedRows(rowsToShow, [tab, academicYearId, gradeId, sectionId, debouncedSearch].join('|'));

  // Bulk confirmation: students whose promotion (or repeating) can be confirmed right now.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkStudents, setBulkStudents] = useState<ProgressionDecisionRow[] | null>(null);
  const canSelect = (r: ProgressionDecisionRow) =>
    !r.progressionEnrollmentId &&
    !r.awaitingApproval &&
    (tab === 'ELIGIBLE' ? r.status === 'Passed' : tab === 'FAILED' ? r.status === 'Failed' : false);
  const selectable = rowsToShow.filter(canSelect);
  const choosesStream = tab === 'ELIGIBLE' && Boolean(workspace?.nextGrade?.requiresStream);
  const notChosen = choosesStream ? selectable.filter((r) => !nextStreamOf(r)) : [];
  const canRemind = notChosen.filter((r) => r.hasAccount);
  const remindToChoose = async () => {
    setBusyAction('remind');
    try {
      const res = await fetch('/api/v1/registrar/progression/stream-reminders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ decisionIds: canRemind.map((r) => r.id) }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message || body?.message || 'The reminder could not be sent.');
      const { reminded, alreadyReminded } = body.data;
      if (reminded === 0 && alreadyReminded > 0) toast.info('These students were already reminded in the last 24 hours.');
      else toast.success(`${reminded} ${reminded === 1 ? 'student' : 'students'} reminded in Mafed.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The reminder could not be sent.');
    } finally {
      setBusyAction(null);
    }
  };
  const recordStream = async (row: ProgressionDecisionRow, streamId: string) => {
    if (!streamId) return;
    setBusyAction(`stream-${row.id}`);
    try {
      const res = await fetch(`/api/v1/registrar/progression/decisions/${row.id}/stream`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ streamId }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message || body?.message || 'The stream could not be saved.');
      toast.success(`${streamName(streamId)} saved for ${row.studentName}.`);
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The stream could not be saved.');
    } finally {
      setBusyAction(null);
    }
  };
  const chosen = selectable.filter((r) => selected.has(r.id));
  const allChosen = selectable.length > 0 && chosen.length === selectable.length;
  useEffect(() => setSelected(new Set()), [tab, academicYearId, gradeId, sectionId, debouncedSearch]);
  const sourceGrade = workspace?.grades.find((g) => g.id === (gradeId || workspace.selectedGradeId)) ?? null;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="page-head flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div className="min-w-0">
          <h1 title="A student is promoted when the Mathematics annual average and the overall annual average are both above 50, with the results of both semesters. Missing marks are never counted as zero." className="text-2xl font-extrabold text-slate-900 font-heading">
            Student Promotion and Re-registration
          </h1>
        </div>

        <div className="flex flex-wrap md:flex-nowrap items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadWorkspace()}
            disabled={loading}
            className="text-xs font-bold whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
          <Button
            size="sm"
            onClick={() => void handleEvaluate()}
            disabled={evaluating || loading}
            className="bg-[#0B1843] text-white text-xs font-bold hover:bg-[#13245f] whitespace-nowrap shrink-0"
          >
            {evaluating ? (
              <>
                <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
                <span>Evaluating...</span>
              </>
            ) : (
              <>
                <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Evaluate / Refresh Decisions</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {/* The promotion rules are set by the Director; the Registrar only applies them. */}
      {workspace && !workspace.policy?.supplementaryPolicy?.configured && (
        <p className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-950 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
          Students with a supplementary examination cannot be decided yet: the Director has not approved a rule for it.
        </p>
      )}

      {/* Filters */}
      <Card className="p-4 bg-white border-stitch-border overflow-visible">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="min-w-0">
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Academic Year</label>
            <select
              aria-label="Academic Year"
              value={academicYearId || workspace?.selectedAcademicYearId || ''}
              onChange={(e) => {
                setAcademicYearId(e.target.value);
                setSectionId('');
              }}
              className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-md bg-white text-slate-900"
            >
              {(workspace?.academicYears ?? []).length === 0 ? (
                <option value="">No academic years loaded</option>
              ) : (
                (workspace?.academicYears ?? []).map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name || y.code} {y.isCurrent ? '(Current)' : ''}
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="min-w-0">
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Grade</label>
            <select
              aria-label="Grade"
              value={gradeId || workspace?.selectedGradeId || ''}
              onChange={(e) => {
                setGradeId(e.target.value);
                setSectionId('');
              }}
              className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-md bg-white text-slate-900"
            >
              {(workspace?.grades ?? []).length === 0 ? (
                <option value="">No grades loaded</option>
              ) : (
                (workspace?.grades ?? []).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="min-w-0">
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Section</label>
            <select
              aria-label="Section"
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
              className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-md bg-white text-slate-900"
            >
              <option value="">All sections</option>
              {(workspace?.sourceSections ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Search Student</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Name or Student ID..."
                className="pl-8 h-9 text-xs"
              />
            </div>
          </div>
        </div>
      </Card>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 3 Groups Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('ELIGIBLE')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer ${
            tab === 'ELIGIBLE'
              ? 'bg-emerald-700 text-white shadow-xs'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>Eligible for Promotion ({summary.eligibleCount})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('FAILED')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer ${
            tab === 'FAILED'
              ? 'bg-rose-700 text-white shadow-xs'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <AlertTriangle className="w-4 h-4" />
          <span>Failed / Not Eligible for Promotion ({summary.failedCount})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('PENDING')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer ${
            tab === 'PENDING'
              ? 'bg-[#0B1843] text-white shadow-xs'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>Pending Results ({summary.pendingCount})</span>
        </button>
      </div>

      {selectable.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-800">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[#0B1843]"
              checked={allChosen}
              ref={(el) => { if (el) el.indeterminate = chosen.length > 0 && !allChosen; }}
              onChange={() => setSelected(allChosen ? new Set() : new Set(selectable.map((r) => r.id)))}
            />
            Select all {selectable.length} {tab === 'ELIGIBLE' ? 'eligible students' : 'students who repeat'}
          </label>
          <span className="flex items-center gap-3">
            <span role="status" className="text-slate-600">{chosen.length} selected</span>
            <Button size="sm" disabled={chosen.length === 0} onClick={() => setBulkStudents(chosen)} className="bg-[#0B1843] text-white text-xs font-bold">
              {tab === 'FAILED' ? 'Repeat this grade' : sourceGrade && sourceGrade.gradeNumber >= 12 ? 'Send for graduation approval' : 'Confirm promotion'}
            </Button>
          </span>
        </div>
      )}

      {notChosen.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <span>
            <strong>{notChosen.length} {notChosen.length === 1 ? 'student has' : 'students have'} not chosen a stream for {workspace?.nextGrade?.name} yet.</strong>{' '}
            They stay in this list until they choose.
          </span>
          {canRemind.length > 0 && (
            <Button size="sm" variant="outline" disabled={busyAction === 'remind'} onClick={() => void remindToChoose()} className="text-xs font-bold">
              Remind {canRemind.length} {canRemind.length === 1 ? 'student' : 'students'} in Mafed
            </Button>
          )}
        </div>
      )}

      {bulkStudents && sourceGrade && workspace && (
        <BulkProgressionDialog
          action={tab === 'FAILED' ? 'repeat' : 'promote'}
          students={bulkStudents}
          sourceGradeName={sourceGrade.name}
          targetGrade={tab === 'FAILED' ? sourceGrade : workspace.nextGrade}
          years={workspace.targetAcademicYears}
          sections={workspace.targetSections}
          streams={workspace.streams}
          onClose={() => { setBulkStudents(null); setSelected(new Set()); }}
          onDone={() => void loadWorkspace()}
        />
      )}

      {/* Table */}
      <Card className="bg-white border-stitch-border overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
        {loading && !workspace ? (
          <div className="p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
            <span>Loading annual progression decisions...</span>
          </div>
        ) : rowsToShow.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 space-y-2">
            {summary.totalCount > 0 ? (
              <>
                <p>No students in this category for the selected filters.</p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {summary.eligibleCount > 0 && tab !== 'ELIGIBLE' && (
                    <Button size="sm" variant="outline" onClick={() => setTab('ELIGIBLE')} className="text-xs font-bold">
                      View Eligible for Promotion ({summary.eligibleCount})
                    </Button>
                  )}
                  {summary.failedCount > 0 && tab !== 'FAILED' && (
                    <Button size="sm" variant="outline" onClick={() => setTab('FAILED')} className="text-xs font-bold">
                      View Failed / Not Eligible ({summary.failedCount})
                    </Button>
                  )}
                  {summary.pendingCount > 0 && tab !== 'PENDING' && (
                    <Button size="sm" variant="outline" onClick={() => setTab('PENDING')} className="text-xs font-bold">
                      View Pending Results ({summary.pendingCount})
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <>
                <p>No enrolled students found for the selected academic year and grade.</p>
                {(workspace?.academicYears?.length ?? 0) > 1 && (
                  <p className="text-[11px] text-slate-500">
                    Switch <strong>Academic Year</strong> above (e.g., to 2026/2027) if enrollments belong to an earlier year.
                  </p>
                )}
              </>
            )}
          </div>
        ) : (
          <table className="register-table">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500 tracking-wider">
                {selectable.length > 0 && <th className="w-8"><span className="sr-only">Select</span></th>}
                <th>Student</th>
                <th>Grade / Section</th>
                <th className="mid">Mathematics annual average</th>
                <th className="mid">Overall annual average</th>
                <th>
                  {tab === 'FAILED' ? 'Failed Subjects & Supp. Status' : tab === 'PENDING' ? 'Blocking Reasons' : 'Decision & Placement'}
                </th>
                <th className="num">Actions</th>
              </tr>
            </thead>
            <tbody>
              {drawnRows.map((row) => {
                const isAlreadyProgressed = Boolean(row.progressionEnrollmentId) || ['Promoted', 'Repeating', 'Graduated'].includes(row.progressionStatus);
                const hasAuthorizedSupp = row.supplementaryExams.some((s) => ['Authorized', 'Scheduled'].includes(s.status));
                const hasCompletedSupp = row.supplementaryExams.some((s) => s.status === 'Completed');

                return (
                  <tr key={row.id} className="hover:bg-slate-50/70 align-top">
                    {selectable.length > 0 && (
                      <td>
                        {canSelect(row) && (
                          <input
                            type="checkbox"
                            aria-label={`Select ${row.studentName}`}
                            className="h-4 w-4 accent-[#0B1843]"
                            checked={selected.has(row.id)}
                            onChange={() =>
                              setSelected((prev) => {
                                const next = new Set(prev);
                                if (!next.delete(row.id)) next.add(row.id);
                                return next;
                              })
                            }
                          />
                        )}
                      </td>
                    )}
                    <td>
                      <div className="font-bold text-slate-900">{row.studentName}</div>
                      <div className="text-[11px] font-mono text-slate-500">{row.studentCode}</div>
                    </td>
                    <td>
                      <div className="font-semibold text-slate-800">{row.gradeName}</div>
                      <div className="text-[11px] text-slate-500">
                        {row.sectionName || 'Unassigned'} · {readable(row.enrollmentStatus)}
                      </div>
                    </td>
                    <td className="mid font-bold">
                      <span className={row.mathPassed === false ? 'text-rose-700' : row.mathPassed === true ? 'text-emerald-700' : 'text-slate-500'}>
                        {fmt(row.mathAnnualAverage)}
                      </span>
                    </td>
                    <td className="mid font-bold">
                      <span className={row.overallPassed === false ? 'text-rose-700' : row.overallPassed === true ? 'text-emerald-700' : 'text-slate-500'}>
                        {fmt(row.overallAnnualAverage)}
                      </span>
                    </td>
                    <td className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <DecisionBadge outcome={row.decisionOutcome as ResultOutcome} progression={row.progressionStatus} />
                        <span className="text-[11px] text-slate-600">{approvalLabel(row.progressionStatus, row.status)}</span>
                        {row.supplementaryApplied && (
                          <span className="px-2 py-0.5 rounded-full border bg-blue-50 text-blue-900 border-blue-200 text-[10px] font-bold">
                            After Supplementary
                          </span>
                        )}
                      </div>

                      {row.targetAcademicYearName && isAlreadyProgressed && (
                        <div className="text-[11px] text-indigo-900 font-semibold">
                          Placed: {[row.targetGradeName, row.targetSectionName, row.targetAcademicYearName].filter(Boolean).join(' · ')}
                        </div>
                      )}

                      {choosesStream && !isAlreadyProgressed && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-700">
                          <span>
                            Stream: <strong>{streamName(nextStreamOf(row)) ?? 'Not chosen yet'}</strong>
                            {row.streamChoice && !row.streamId && !row.streamChoice.byStudent ? ' (recorded by the Registrar)' : ''}
                          </span>
                          {!row.hasAccount && !row.streamId && !row.streamChoice?.byStudent && (
                            <select
                              aria-label={`Stream chosen by ${row.studentName}`}
                              title="This student has no account. Record the stream the student or the family chose."
                              className="h-7 rounded border border-slate-300 bg-white px-1.5"
                              value={row.streamChoice?.streamId ?? ''}
                              disabled={busyAction === `stream-${row.id}`}
                              onChange={(e) => void recordStream(row, e.target.value)}
                            >
                              <option value="">Record the family&apos;s choice</option>
                              {workspace?.streams.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                            </select>
                          )}
                        </div>
                      )}

                      {tab === 'FAILED' && row.failedSubjects.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {row.failedSubjects.map((fs) => (
                            <span
                              key={fs.subjectId}
                              className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-800 text-[10px] font-semibold"
                            >
                              {fs.name}: {fmt(fs.annualAverage)}
                            </span>
                          ))}
                        </div>
                      )}

                      {tab === 'FAILED' && row.supplementaryExams.length > 0 && (
                        <div className="space-y-1 pt-1">
                          {row.supplementaryExams.map((sx) => (
                            <div
                              key={sx.id}
                              className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded px-2 py-1 text-[10px]"
                            >
                              <span>
                                <strong>{sx.subjectName}</strong> (attempt {sx.attemptNo}) · {readable(sx.status)}
                                {sx.supplementaryScore !== null ? ` · Score ${sx.supplementaryScore}/${sx.maxMarks}` : ''}
                              </span>
                              {['Authorized', 'Scheduled'].includes(sx.status) && !isAlreadyProgressed && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSuppScoreTarget({ row, record: sx });
                                    setSuppScoreValue('');
                                    setSuppScoreRemarks('');
                                  }}
                                  className="font-bold text-[#0B1843] underline cursor-pointer"
                                >
                                  Enter Score
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {tab === 'PENDING' && row.blockingReasons.length > 0 && (
                        <ul className="list-disc pl-4 text-[11px] text-slate-600 space-y-0.5">
                          {row.blockingReasons.slice(0, 3).map((r, idx) => (
                            <li key={idx}>{r}</li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="num space-y-1.5 whitespace-nowrap">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void openDetail(row)}
                          className="text-[11px] h-7 px-2.5 font-bold"
                        >
                          <Eye className="w-3 h-3 mr-1" />
                          Results
                        </Button>

                        {row.awaitingApproval && <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-900">{row.awaitingApproval} with the Director</span>}
                        {tab === 'ELIGIBLE' && !isAlreadyProgressed && !row.awaitingApproval && (
                          <Button
                            size="sm"
                            onClick={() => (row.gradeNumber >= 12 ? setBulkStudents([row]) : openPromoteModal(row))}
                            className="bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] h-7 px-2.5 font-bold"
                          >
                            <ArrowUpRight className="w-3 h-3 mr-1" />
                            {row.gradeNumber >= 12 ? 'Send for graduation' : 'Confirm Promotion'}
                          </Button>
                        )}

                        {tab === 'FAILED' && !isAlreadyProgressed && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSuppAuthRow(row);
                                setSuppSelectedSubjects(row.failedSubjects.map((fs) => fs.subjectId));
                                setSuppExamDate('');
                                setSuppRemarks('');
                              }}
                              className="text-[11px] h-7 px-2.5 font-bold border-amber-300 text-amber-900 hover:bg-amber-50"
                            >
                              Authorize Supp.
                            </Button>

                            {hasCompletedSupp && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busyAction === `eval-supp-${row.id}`}
                                onClick={() => void handleEvaluateSupplementary(row)}
                                className="text-[11px] h-7 px-2.5 font-bold border-blue-300 text-blue-900 hover:bg-blue-50"
                              >
                                <Award className="w-3 h-3 mr-1" />
                                Evaluate Supp.
                              </Button>
                            )}

                            {!hasAuthorizedSupp && !hasCompletedSupp && (
                              <Button
                                size="sm"
                                onClick={() => openRepeatModal(row)}
                                className="bg-rose-700 hover:bg-rose-800 text-white text-[11px] h-7 px-2.5 font-bold"
                              >
                                <RotateCcw className="w-3 h-3 mr-1" />
                                Register Repeating
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
      {pager}

      {/* Annual Results Inspection Modal */}
      {detailRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4" data-dialog role="dialog" aria-modal="true" aria-label="Annual Results &amp; Decision Breakdown">
          <Card className="max-w-3xl w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Annual Results &amp; Decision Breakdown — {detailRow.studentName}
                </h2>
                <p className="text-xs text-slate-500">
                  {detailRow.studentCode} · {detailRow.gradeName} ({detailRow.sectionName || 'N/A'}) · {detailRow.academicYearName}
                </p>
              </div>
              <button aria-label="Close" type="button" onClick={() => setDetailRow(null)} className="text-slate-500 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <span className="text-slate-500 block">Mathematics annual average (above 50)</span>
                <strong className="font-mono text-sm text-slate-900">{fmt(detailRow.mathAnnualAverage)}</strong>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <span className="text-slate-500 block">Overall annual average (above 50)</span>
                <strong className="font-mono text-sm text-slate-900">{fmt(detailRow.overallAnnualAverage)}</strong>
              </div>
            </div>

            <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
            <table className="register-table">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                  <th>Subject</th>
                  <th className="mid">Sem 1 (%)</th>
                  <th className="mid">Sem 2 (%)</th>
                  <th className="mid">Annual Avg (%)</th>
                  <th className="mid">Status</th>
                </tr>
              </thead>
              <tbody>
                {!detailSubjects && <tr><td colSpan={9} className="mid text-slate-500">Loading subject results…</td></tr>}
                {(detailSubjects ?? []).map((c) => (
                  <tr key={c.subjectId}>
                    <td className="font-semibold text-slate-900">
                      {c.name} <span className="text-[10px] font-mono text-slate-500">({c.code})</span>
                    </td>
                    <td className="mid">{c.semester1 !== null ? `${c.semester1}` : '—'}</td>
                    <td className="mid">{c.semester2 !== null ? `${c.semester2}` : '—'}</td>
                    <td className="mid font-bold">{c.effectiveAnnualAverage ?? '—'}</td>
                    <td className="mid">
                      {c.passed === true ? (
                        <span className="text-emerald-700 font-bold">Pass</span>
                      ) : c.passed === false ? (
                        <span className="text-rose-700 font-bold">Not passed</span>
                      ) : (
                        <span className="text-slate-500">Incomplete</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>

            <div className="flex justify-end">
              <Button variant="outline" size="sm" onClick={() => setDetailRow(null)}>Close</Button>
            </div>
          </Card>
        </div>
      )}

      {/* Confirm Promotion Modal */}
      {promoteRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4" data-dialog role="dialog" aria-modal="true" aria-label="Confirm Student Promotion">
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-extrabold text-slate-900">
                Confirm Student Promotion — {promoteRow.studentName}
              </h2>
              <button aria-label="Close" type="button" onClick={() => setPromoteRow(null)} className="text-slate-500 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={submitPromotion} className="space-y-3 text-xs">
              {(workspace?.targetAcademicYears?.length ?? 0) === 0 ? (
                <p className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                  No open future academic year is available yet for next-grade enrollment. Configure an active or upcoming target academic year first.
                </p>
              ) : (
                <>
                  <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950">
                    Promoting from <strong>{promoteRow.gradeName} ({promoteRow.academicYearName})</strong> into{' '}
                    <strong>{workspace?.nextGrade?.name || 'Next Grade'}</strong>. Student ID <strong>{promoteRow.studentCode}</strong> and grade history are kept.
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Next Academic Year</label>
                    <select
                      aria-label="Next Academic Year"
                      required
                      value={targetYearId}
                      onChange={(e) => {
                        const yId = e.target.value;
                        setTargetYearId(yId);
                        const firstSec = workspace?.targetSections.find(
                          (s) =>
                            s.academicYearId === yId && s.gradeId === workspace?.nextGrade?.id &&
                            (!s.streamId || !nextStreamOf(promoteRow) || s.streamId === nextStreamOf(promoteRow)),
                        );
                        setTargetSectionId(firstSec?.id || '');
                      }}
                      className="w-full h-9 px-2.5 border border-slate-200 rounded-md bg-white"
                    >
                      {(workspace?.targetAcademicYears ?? []).map((y) => (
                        <option key={y.id} value={y.id}>
                          {y.name || y.code} ({readable(y.status)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Target Section ({workspace?.nextGrade?.name})
                    </label>
                    <select aria-label="Target section"
                      required
                      value={targetSectionId}
                      onChange={(e) => setTargetSectionId(e.target.value)}
                      className="w-full h-9 px-2.5 border border-slate-200 rounded-md bg-white"
                    >
                      {availablePromoteSections.length === 0 ? (
                        <option value="">No active sections configured for target year/grade</option>
                      ) : (
                        availablePromoteSections.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.occupied}/{s.capacity} occupied)
                          </option>
                        ))
                      )}
                    </select>
                    {availablePromoteSections.length === 0 && (
                      <p className="mt-1 text-[11px] text-amber-800">
                        Create a section for {workspace?.nextGrade?.name} in the target year under{' '}
                        <Link href="/registrar/sections" className="font-bold underline">
                          Section Allocations
                        </Link>
                        .
                      </p>
                    )}
                  </div>
                  {workspace?.nextGrade?.requiresStream && (
                    <div>
                      <p className="font-bold text-slate-700">Stream</p>
                      <p>
                        {streamName(nextStreamOf(promoteRow)) ?? 'Not chosen yet'}
                        {promoteRow.streamChoice && !promoteRow.streamId ? (promoteRow.streamChoice.byStudent ? ', chosen by the student' : ', recorded by the Registrar') : ''}
                      </p>
                    </div>
                  )}
                </>
              )}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Registrar Notes (Optional)</label>
                <Input aria-label="Registrar Notes (Optional)" value={actionNotes} onChange={(e) => setActionNotes(e.target.value)} placeholder="Promotion confirmation notes..." />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setPromoteRow(null)}>Cancel</Button>
                <Button
                  type="submit"
                  disabled={
                    Boolean(busyAction) ||
                    !targetYearId || !targetSectionId || (Boolean(workspace?.nextGrade?.requiresStream) && !nextStreamOf(promoteRow))
                  }
                  className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold"
                >
                  {busyAction === `promote-${promoteRow.id}` ? 'Confirming...' : 'Confirm'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Register Repeating Modal */}
      {repeatRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4" data-dialog role="dialog" aria-modal="true" aria-label="Register Repeating Enrollment">
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-extrabold text-slate-900">
                Register Repeating Enrollment — {repeatRow.studentName}
              </h2>
              <button aria-label="Close" type="button" onClick={() => setRepeatRow(null)} className="text-slate-500 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={submitRepeating} className="space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-950">
                Registering <strong>{repeatRow.studentName}</strong> ({repeatRow.studentCode}) to repeat{' '}
                <strong>{repeatRow.gradeName}</strong> in a new academic-year enrollment. Historical marks remain intact.
              </div>
              {(workspace?.targetAcademicYears?.length ?? 0) === 0 ? (
                <p className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                  No open future academic year is available yet for repeating registration.
                </p>
              ) : (
                <>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Next Academic Year</label>
                    <select
                      aria-label="Next Academic Year"
                      required
                      value={targetYearId}
                      onChange={(e) => {
                        const yId = e.target.value;
                        setTargetYearId(yId);
                        const firstSec = workspace?.targetSections.find(
                          (s) => s.academicYearId === yId && s.gradeId === repeatRow.gradeId,
                        );
                        setTargetSectionId(firstSec?.id || '');
                      }}
                      className="w-full h-9 px-2.5 border border-slate-200 rounded-md bg-white"
                    >
                      {(workspace?.targetAcademicYears ?? []).map((y) => (
                        <option key={y.id} value={y.id}>
                          {y.name || y.code} ({readable(y.status)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Target Section ({repeatRow.gradeName})</label>
                    <select aria-label="Target section"
                      required
                      value={targetSectionId}
                      onChange={(e) => setTargetSectionId(e.target.value)}
                      className="w-full h-9 px-2.5 border border-slate-200 rounded-md bg-white"
                    >
                      {availableRepeatSections.length === 0 ? (
                        <option value="">No active sections configured for target year/grade</option>
                      ) : (
                        availableRepeatSections.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.occupied}/{s.capacity} occupied)
                          </option>
                        ))
                      )}
                    </select>
                    {availableRepeatSections.length === 0 && (
                      <p className="mt-1 text-[11px] text-amber-800">
                        Create a section for {repeatRow.gradeName} in the target year under{' '}
                        <Link href="/registrar/sections" className="font-bold underline">
                          Section Allocations
                        </Link>
                        .
                      </p>
                    )}
                  </div>
                </>
              )}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Registrar Notes (Optional)</label>
                <Input aria-label="Registrar Notes (Optional)" value={actionNotes} onChange={(e) => setActionNotes(e.target.value)} placeholder="Repeating placement notes..." />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setRepeatRow(null)}>Cancel</Button>
                <Button
                  type="submit"
                  disabled={Boolean(busyAction) || !targetYearId || !targetSectionId}
                  className="bg-rose-700 hover:bg-rose-800 text-white font-bold"
                >
                  {busyAction === `repeat-${repeatRow.id}` ? 'Registering...' : 'Repeat this grade'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Authorize Supplementary Exam Modal */}
      {suppAuthRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4" data-dialog role="dialog" aria-modal="true" aria-label="Authorize Supplementary Examination">
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-extrabold text-slate-900">
                Authorize Supplementary Examination — {suppAuthRow.studentName}
              </h2>
              <button aria-label="Close" type="button" onClick={() => setSuppAuthRow(null)} className="text-slate-500 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={submitAuthorizeSupp} className="space-y-3 text-xs">
              <div>
                <span className="block font-bold text-slate-700 mb-1.5">Select Failed Subject(s)</span>
                <div className="space-y-1.5">
                  {suppAuthRow.failedSubjects.map((fs) => {
                    const checked = suppSelectedSubjects.includes(fs.subjectId);
                    return (
                      <label
                        key={fs.subjectId}
                        className="flex items-center justify-between p-2 rounded border border-slate-200 cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2 font-semibold text-slate-800">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSuppSelectedSubjects((prev) =>
                                checked ? prev.filter((id) => id !== fs.subjectId) : [...prev, fs.subjectId],
                              )
                            }
                          />
                          <span>{fs.name} ({fs.code})</span>
                        </span>
                        <span className="font-mono text-rose-700 font-bold">{fmt(fs.annualAverage)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Scheduled Exam Date (Optional)</label>
                <Input aria-label="Scheduled Exam Date (Optional)" type="date" value={suppExamDate} onChange={(e) => setSuppExamDate(e.target.value)} />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Authorization Remarks</label>
                <Input aria-label="Authorization Remarks" value={suppRemarks} onChange={(e) => setSuppRemarks(e.target.value)} placeholder="Academic committee / registrar authorization..." />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setSuppAuthRow(null)}>Cancel</Button>
                <Button
                  type="submit"
                  disabled={Boolean(busyAction) || suppSelectedSubjects.length === 0}
                  className="bg-[#0B1843] text-white font-bold"
                >
                  {busyAction === `auth-supp-${suppAuthRow.id}` ? 'Authorizing...' : 'Authorize Supplementary Exam'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Record Supplementary Score Modal */}
      {suppScoreTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4" data-dialog role="dialog" aria-modal="true" aria-label="Record Supplementary Score">
          <Card className="max-w-md w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-extrabold text-slate-900">
                Record Supplementary Score — {suppScoreTarget.record.subjectName}
              </h2>
              <button aria-label="Close" type="button" onClick={() => setSuppScoreTarget(null)} className="text-slate-500 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={submitSuppScore} className="space-y-3 text-xs">
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                Student: <strong>{suppScoreTarget.row.studentName}</strong> · Attempt {suppScoreTarget.record.attemptNo} · Max Marks: {suppScoreTarget.record.maxMarks}
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Supplementary Exam Score (0 – {suppScoreTarget.record.maxMarks})
                </label>
                <Input
                  type="number"
                  required
                  min={0}
                  max={suppScoreTarget.record.maxMarks}
                  step="0.01"
                  value={suppScoreValue}
                  onChange={(e) => setSuppScoreValue(e.target.value)}
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Examiner Remarks</label>
                <Input aria-label="Examiner Remarks" value={suppScoreRemarks} onChange={(e) => setSuppScoreRemarks(e.target.value)} placeholder="Verified supplementary score remarks..." />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setSuppScoreTarget(null)}>Cancel</Button>
                <Button
                  type="submit"
                  disabled={Boolean(busyAction) || suppScoreValue === ''}
                  className="bg-[#0B1843] text-white font-bold"
                >
                  {busyAction === `score-${suppScoreTarget.record.id}` ? 'Saving...' : 'Save Score'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
