'use client';

import { useT } from '@/lib/i18n';
import { DecisionBadge, approvalLabel, type ResultOutcome } from './outcome-badge';
import { useFirstAnswer } from '@/lib/first-answers';
import { readable, sectionLabel } from '@/lib/display-text';
import { ResultSignatureBlock, useSignatures, type ResultSignatures } from '@/components/signatures/signature-block';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { showThenRefresh } from '@/lib/client-cache';
import { Loader2 } from 'lucide-react';
import { PhoneResults } from './phone-results';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';

/**
 * The academic-year results of one student, the same for every role: subjects as rows, Semester 1, Semester 2 and
 * Average as columns, then total and rank. All numbers are calculated by the API (YearResultsService).
 */

type CellState =
  | 'published'
  | 'grade_approved'
  | 'pending_approval'
  | 'awaiting_department'
  | 'with_teacher'
  | 'not_submitted'
  | 'previous_school'
  | 'missing'
  | 'not_registered';

interface YearCellComponents {
  test: number | null;
  assignment: number | null;
  finalExam: number | null;
  finalExamMax: number | null;
}

export interface YearCell {
  value: number | null;
  state: CellState;
  origin: 'mafed' | 'previous_school' | null;
  workflowStage?: string | null;
  examinationId?: string | null;
  markSubmissionId?: string | null;
  teacherName?: string | null;
  components?: YearCellComponents | null;
  source?: {
    score: number;
    maxMarks: number;
    schoolName: string | null;
    sourceType?: string | null;
    readOnly?: boolean;
  } | null;
}

export interface SemesterSummary {
  total: number | null;
  rawTotal?: number | null;
  rawMaxTotal?: number | null;
  average: number | null;
  subjects: number;
  entered: number;
  complete: boolean;
  gradeRank: number | null;
  sectionRank: number | null;
  rankedGradeCount?: number | null;
  rankedSectionCount?: number | null;
  includesPreviousSchool: boolean;
  /** The semester as the previous school reported it: its own total, average and rank, never recalculated. */
  previousSchool?: { schoolName: string | null; total: number | null; maxTotal: number | null; average: number | null; rank: string | null } | null;
  publicationStatus?: 'Published' | 'GradeApproved' | 'DepartmentApproved' | 'InProgress' | 'NotStarted' | 'PreviousSchool';
}

export interface YearStudentRow {
  enrollmentId: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  sectionId: string | null;
  sectionName: string | null;
  admissionSemester?: number | null;
  subjects: Array<{ subjectId: string; s1: YearCell; s2: YearCell; average: number | null }>;
  semester1: SemesterSummary;
  semester2: SemesterSummary;
  yearly: {
    total: number | null;
    average: number | null;
    complete: boolean;
    gradeRank: number | null;
    sectionRank: number | null;
    rankedGradeCount?: number | null;
    rankedSectionCount?: number | null;
    /** Whether a previous school's semester is in the annual average, or still has to be entered. */
    averageBasis?: 'both' | 'with_previous_school' | 'awaiting_previous_school';
  };
}

export interface SubjectMeta {
  subjectId: string;
  code: string;
  name: string;
}

export const fmt = (n: number | null | undefined) => (n === null || n === undefined ? null : Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, ''));
const dash = <span className="text-slate-500">–</span>;

const PUB_LABEL: Record<NonNullable<SemesterSummary['publicationStatus']>, { text: string; style: string }> = {
  Published: { text: 'Published', style: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  GradeApproved: { text: 'With Registrar', style: 'bg-teal-50 text-teal-800 border-teal-200' },
  DepartmentApproved: { text: 'With Head of Grade', style: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  InProgress: { text: 'In progress', style: 'bg-amber-50 text-amber-900 border-amber-200' },
  PreviousSchool: { text: 'Previous school', style: 'bg-amber-100 text-amber-950 border-amber-300' },
  NotStarted: { text: 'Pending', style: 'bg-slate-100 text-slate-600 border-slate-200' },
};

const WAITING: Partial<Record<CellState, string>> = {
  awaiting_department: 'With Department Head',
  with_teacher: 'With teacher',
  not_submitted: 'Not submitted',
  not_registered: 'Not registered',
};
const UNPUBLISHED: Partial<Record<CellState, string>> = {
  pending_approval: 'With Head of Grade',
  grade_approved: 'With Registrar',
};

/** One semester's mark of a subject. `detailed` writes out why a mark is missing or not final; otherwise it is a tooltip. */
export function MarkValue({ cell, detailed = false }: { cell: YearCell; detailed?: boolean }) {
  const tr = useT();
  if (cell.value === null) {
    const why = WAITING[cell.state] ?? 'Pending';
    return detailed ? <span className="text-[11px] font-normal text-slate-500">{tr(why)}</span> : <span className="text-slate-500" title={tr(why)}>–</span>;
  }
  if (cell.state === 'previous_school' && cell.source) {
    const school = `Previous school${cell.source.schoolName ? `: ${cell.source.schoolName}` : ''}`;
    return (
      <span title={tr(school)} className="text-amber-900">
        {cell.source.maxMarks === 100 ? fmt(cell.source.score) : `${fmt(cell.source.score)} / ${fmt(cell.source.maxMarks)}`}
        {detailed && <span className="block text-[11px] font-normal">{tr(school)}</span>}
      </span>
    );
  }
  const note = UNPUBLISHED[cell.state];
  return (
    <span title={tr(note)}>
      {fmt(cell.value)}
      {detailed && note && <span className="block text-[11px] font-normal text-slate-500">{tr(note)}</span>}
    </span>
  );
}

function rankText(rank: number | null, of: number | null) {
  if (rank === null) return null;
  return of ? `${rank} / ${of}` : String(rank);
}

/** The subject lines above the summary rows, plus these four, make one student's results. */
export const SUMMARY_ROWS = 4;

/** How a transferred student's annual average is made, in one line; null for everyone else. */
export function averageNote(row: YearStudentRow): string | null {
  const { averageBasis } = row.yearly;
  if (averageBasis === 'awaiting_previous_school') return 'No annual average yet: the Semester 1 marks from the previous school are not entered.';
  if (averageBasis !== 'with_previous_school') return null;
  const [n, other] = row.semester1.includesPreviousSchool ? [1, row.semester1] as const : [2, row.semester2] as const;
  return `Semester ${n} was completed at ${other.previousSchool?.schoolName || 'the previous school'}; its marks, total and rank are shown as reported. The annual average uses both semesters.`;
}

/** TOTAL, AVERAGE and RANK of one student under the subject lines: the same rows in every results table. */
export function ResultSummaryRows({
  row,
  span = 1,
  showS1 = true,
  showS2 = true,
  showYear = true,
  sectionSize = null,
  gradeSize = null,
  allSubjects = false,
  lead,
  tail,
  rowProps,
}: {
  row: YearStudentRow;
  /** Columns of one semester (4 when test, assignment and final marks are shown). */
  span?: number;
  showS1?: boolean;
  showS2?: boolean;
  showYear?: boolean;
  sectionSize?: number | null;
  gradeSize?: number | null;
  /** The reader sees only some of the subjects; the totals still cover all of them, and the label says so. */
  allSubjects?: boolean;
  lead?: React.ReactNode;
  /** Extra last cell of each line. */
  tail?: (line: 'total' | 'average' | 'section' | 'grade') => React.ReactNode;
  rowProps?: Record<string, string>;
}) {
  const tr = useT();
  const semesters = [showS1 ? row.semester1 : null, showS2 ? row.semester2 : null].filter((x): x is SemesterSummary => x !== null);
  const waiting = (sum: SemesterSummary) =>
    sum.entered > 0 ? <span className="text-[11px] font-normal text-slate-600">{tr('{0} of {1} subjects', [sum.entered, sum.subjects])}</span> : dash;
  const total = (sum: SemesterSummary) => {
    const prev = sum.previousSchool;
    if (prev && prev.total !== null) return prev.maxTotal !== null && prev.maxTotal !== sum.subjects * 100 ? `${fmt(prev.total)} / ${fmt(prev.maxTotal)}` : fmt(prev.total);
    if (!sum.complete) return waiting(sum);
    if (sum.includesPreviousSchool && sum.rawTotal != null && sum.rawMaxTotal != null && sum.rawMaxTotal !== sum.subjects * 100) return `${fmt(sum.rawTotal)} / ${fmt(sum.rawMaxTotal)}`;
    return fmt(sum.total);
  };
  const average = (sum: SemesterSummary) => fmt(sum.previousSchool?.average ?? (sum.complete ? sum.average : null)) ?? dash;
  const sectionRank = (sum: SemesterSummary) =>
    sum.includesPreviousSchool
      ? sum.previousSchool?.rank
        ? <>{sum.previousSchool.rank}<span className="block text-[11px] font-normal text-amber-900">{tr('Previous school')}</span></>
        : dash
      : rankText(sum.sectionRank, sum.rankedSectionCount ?? sectionSize) ?? dash;
  const gradeRank = (sum: SemesterSummary) => (sum.includesPreviousSchool ? dash : rankText(sum.gradeRank, sum.rankedGradeCount ?? gradeSize) ?? dash);
  const lines = [
    { key: 'total' as const, label: allSubjects ? tr('TOTAL (all subjects)') : tr('TOTAL'), of: total, year: row.yearly.complete ? fmt(row.yearly.total) : dash },
    { key: 'average' as const, label: tr('AVERAGE'), of: average, year: row.yearly.complete ? fmt(row.yearly.average) : dash },
    { key: 'section' as const, label: tr('RANK in section'), of: sectionRank, year: rankText(row.yearly.sectionRank, row.yearly.rankedSectionCount ?? sectionSize) ?? dash },
    { key: 'grade' as const, label: tr('RANK in grade'), of: gradeRank, year: rankText(row.yearly.gradeRank, row.yearly.rankedGradeCount ?? gradeSize) ?? dash },
  ];
  return (
    <>
      {lines.map((l, i) => (
        <tr key={l.key} {...rowProps} data-total={l.key} {...(i === 0 ? { 'data-first': '' } : {})}>
          {i === 0 && lead}
          <th scope="row">{tr(l.label)}</th>
          {semesters.map((sum, n) => <td key={n} colSpan={span} className="num sem">{l.of(sum)}</td>)}
          {showYear && <td className="num avg">{l.year}</td>}
          {tail?.(l.key)}
        </tr>
      ))}
    </>
  );
}

/** One student, one grade, one academic year: subjects by Semester 1, Semester 2 and Annual Average, then total and rank. */
export function StudentYearTable({
  row,
  subjects,
  sectionSize,
  gradeSize,
  showComponents = false,
  allSubjects = false,
}: {
  row: YearStudentRow;
  subjects: SubjectMeta[];
  sectionSize: number | null;
  gradeSize: number | null;
  showComponents?: boolean;
  allSubjects?: boolean;
}) {
  const tr = useT();
  const names = new Map(subjects.map((s) => [s.subjectId, s.name]));
  const withParts = showComponents && row.subjects.some((s) => s.s1.components || s.s2.components);
  const span = withParts ? 4 : 1;
  const note = averageNote(row);
  return (
    <div className="space-y-1.5">
      <div className="overflow-x-auto" tabIndex={0} role="group" aria-label={tr('Table, scrolls sideways')}>
        <table className="register-table min-w-[560px]" data-testid="year-results-table">
          <thead>
            <tr>
              <th rowSpan={withParts ? 2 : 1}>{tr('Subject')}</th>
              <th colSpan={span} className="mid sem">{tr('Semester 1')}</th>
              <th colSpan={span} className="mid sem">{tr('Semester 2')}</th>
              <th rowSpan={withParts ? 2 : 1} className="mid avg">{tr('Annual Average')}</th>
            </tr>
            {withParts && (
              <tr>
                {[1, 2].map((n) => (
                  <React.Fragment key={n}>
                    <th className="num sem">{tr('Test')}</th>
                    <th className="num">{tr('Assignment')}</th>
                    <th className="num">{tr('Final')}</th>
                    <th className="num">{tr('Marks')}</th>
                  </React.Fragment>
                ))}
              </tr>
            )}
          </thead>
          <tbody>
            {row.subjects.map((s) => (
              <tr key={s.subjectId}>
                <th scope="row">{tr(names.get(s.subjectId)) ?? tr('Subject')}</th>
                {[s.s1, s.s2].map((cell, i) => (
                  <React.Fragment key={i}>
                    {withParts && (
                      <>
                        <td className="num sem">{fmt(cell.components?.test) ?? dash}</td>
                        <td className="num">{fmt(cell.components?.assignment) ?? dash}</td>
                        <td className="num">{fmt(cell.components?.finalExam) ?? dash}</td>
                      </>
                    )}
                    <td className={withParts ? 'num font-semibold' : 'num sem'}><MarkValue cell={cell} detailed /></td>
                  </React.Fragment>
                ))}
                <td className="num avg">{fmt(s.average) ?? dash}</td>
              </tr>
            ))}
            <ResultSummaryRows row={row} span={span} sectionSize={sectionSize} gradeSize={gradeSize} allSubjects={allSubjects} />
          </tbody>
        </table>
      </div>
      {note && <p className="text-xs text-amber-900">{tr(note)}</p>}
    </div>
  );
}

export interface AnnualDecisionView {
  id: string;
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
  progressedAt: string | null;
  progressionEnrollmentId: string | null;
  targetAcademicYear?: { id: string; name: string | null; code: string | null } | null;
  targetGrade?: { id: string; name: string; gradeNumber: number } | null;
  targetSection?: { id: string; name: string } | null;
  supplementaryExams: Array<{
    id: string;
    subjectId: string;
    subjectCode: string;
    subjectName: string;
    attemptNo: number;
    originalAnnualAverage: number | null;
    supplementaryScore: number | null;
    maxMarks: number;
    effectiveAnnualAverage: number | null;
    passed: boolean | null;
    status: string;
    examDate: string | null;
    remarks: string | null;
  }>;
}

export function AnnualStandingCard({ decision }: { decision: AnnualDecisionView | null | undefined }) {
  const tr = useT();
  if (!decision) return null;
  const isFinalOutcome = decision.decisionOutcome === 'Pass' || decision.decisionOutcome === 'Fail';
  const targetLabel = [
    decision.targetGrade?.name,
    decision.targetSection?.name ? `${tr(sectionLabel(decision.targetSection.name))}` : null,
    decision.targetAcademicYear?.name || decision.targetAcademicYear?.code,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
      data-testid="annual-standing-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {tr('Annual result')}
          </p>
          {targetLabel && (decision.progressionStatus === 'Promoted' || decision.progressionStatus === 'Repeating') && (
            <p className="text-xs font-semibold text-slate-800 mt-0.5">
              {tr('Next academic year:')}{' '}<strong className="text-[#0B1843]">{tr(targetLabel)}</strong>
            </p>
          )}
        </div>
        <dl className="flex flex-wrap items-start gap-x-6 gap-y-2 text-xs">
          <div>
            <dt className="text-[11px] text-slate-500">{tr('Academic decision')}</dt>
            <dd className="mt-0.5"><DecisionBadge outcome={decision.decisionOutcome as ResultOutcome} progression={decision.progressionStatus} /></dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">{tr('Approval')}</dt>
            <dd className="mt-1 font-semibold text-slate-800">{tr(approvalLabel(decision.progressionStatus, decision.status))}</dd>
          </div>
        </dl>
      </div>

      {isFinalOutcome ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <div className="p-2.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between">
            <span className="text-slate-600">{tr('Mathematics annual average (above 50)')}</span>
            <span
              className={`font-mono font-bold ${
                decision.mathPassed === true
                  ? 'text-emerald-700'
                  : decision.mathPassed === false
                    ? 'text-rose-700'
                    : 'text-slate-500'
              }`}
            >
              {decision.mathAnnualAverage !== null ? `${fmt(decision.mathAnnualAverage)}%` : 'N/A'}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between">
            <span className="text-slate-600">{tr('Overall annual average (above 50)')}</span>
            <span
              className={`font-mono font-bold ${
                decision.overallPassed === true
                  ? 'text-emerald-700'
                  : decision.overallPassed === false
                    ? 'text-rose-700'
                    : 'text-slate-500'
              }`}
            >
              {decision.overallAnnualAverage !== null ? `${fmt(decision.overallAnnualAverage)}%` : 'N/A'}
            </span>
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-600">
          {decision.blockingReasons[0] ||
            tr('Decided after both semesters are published.')}
        </p>
      )}

      {decision.decisionOutcome === 'Fail' && decision.failedSubjects.length > 0 && (
        <div className="text-xs text-rose-800 bg-rose-50/70 border border-rose-200 rounded-lg p-2.5">
          <span className="font-bold">{tr('Subjects not passed:')}{' '}</span>
          {decision.failedSubjects
            .map((fs) => `${tr(fs.name)} (${fs.annualAverage !== null ? `${fmt(fs.annualAverage)}%` : tr('Pending')})`)
            .join(', ')}
        </div>
      )}

      {decision.supplementaryExams.length > 0 && (
        <div className="space-y-1.5 text-xs">
          <p className="font-bold text-slate-700">{tr('Supplementary examinations')}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {decision.supplementaryExams.map((sx) => (
              <div
                key={sx.id}
                className="p-2 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2"
              >
                <div>
                  <span className="font-bold text-slate-900 block">
                    {tr('{0} (Attempt {1})', [sx.subjectName, sx.attemptNo])}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {tr('Original: {0}{1}', [sx.originalAnnualAverage !== null ? `${fmt(sx.originalAnnualAverage)}%` : '—', sx.supplementaryScore !== null ? tr(' · Supplementary: {0}/{1}', [fmt(sx.supplementaryScore), sx.maxMarks]) : ''])}
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    sx.passed === true
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : sx.passed === false
                        ? 'bg-rose-50 text-rose-800 border-rose-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {tr(readable(sx.status))}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Fetches and renders only the verified Annual Standing banner (used on Guardian Dashboard overview). */
export function StudentProgressionSummaryWidget({ studentId }: { studentId?: string }) {
  const [decision, setDecision] = useState<AnnualDecisionView | null>(null);

  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current;
    const q = studentId ? `?studentId=${encodeURIComponent(studentId)}` : '';
    // A failed read leaves the dashboard as it is.
    await showThenRefresh<any>(
      `/api/v1/students/me/progression${q}`,
      (body) => {
        if (mine === seq.current && body?.data) setDecision(body.data.decision ?? null);
      },
      { fresh: true },
    );
  }, [studentId]);

  useEffect(() => {
    void load();
  }, [load]);
  useRealtimeSync(['results', 'academics', 'registrar', 'students', 'parents'], () => void load());

  return <AnnualStandingCard decision={decision} />;
}

interface YearTable {
  academicYearName: string | null;
  gradeName: string | null;
  subjects: SubjectMeta[];
  student: YearStudentRow | null;
  sectionSize: number;
  gradeCohortSize: number;
}
/** The results register of one grade and academic year the student attended. */
interface GradeRegister {
  enrollmentId: string;
  enrollmentStatus?: string;
  isCurrent?: boolean;
  table: YearTable | null;
  annualDecision?: AnnualDecisionView | null;
}

/** Results registers of the signed-in student (or of the student a guardian or staff member chose), kept up to date. */
export function useStudentYearResults(studentId?: string) {
  const tr = useT();
  const url = `/api/v1/students/me/year-results?all=1${studentId ? `&studentId=${encodeURIComponent(studentId)}` : ''}`;
  const first = useFirstAnswer<any>(url);
  const known = Boolean(first);
  const [data, setData] = useState<{
    years: Array<{ id: string; name: string | null; isCurrent: boolean; enrollmentId?: string }>;
    /** The latest year. */
    table: YearTable | null;
    annualDecision?: AnnualDecisionView | null;
    /** One per grade attended, oldest first. */
    registers?: GradeRegister[];
  } | null>(first?.data ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!known);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const res = await showThenRefresh<any>(
        url,
        (body) => {
          if (mine !== seq.current) return;
          setData(body?.data ?? null);
          setError(null);
        },
        { fresh: true, fallbackError: 'Results could not be loaded.' },
      );
      if (mine !== seq.current) return;
      if (!res.ok) throw new Error(res.error);
    } catch (err) {
      if (mine === seq.current) setError(tr((err as Error).message));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    if (!known) setLoading(true);
    void load();
  }, [load, known]);
  // A Registrar publication or previous-school entry updates the registers immediately without page refresh.
  useRealtimeSync(['results', 'academics', 'registrar', 'students', 'parents'], () => void load());

  return { data, error, loading, reload: load };
}

/** The student's results registers. Pass `results` when the page already reads them. */
export function StudentYearResults({ studentId }: { studentId?: string }) {
  return <StudentYearResultsView studentId={studentId} results={useStudentYearResults(studentId)} />;
}

/** One separate table for every grade and academic year the student attended, Grade 9 first. */
export function StudentYearResultsView({ results, studentId }: { results: ReturnType<typeof useStudentYearResults>; studentId?: string }) {
  const tr = useT();
  const signatures = useSignatures<Record<string, ResultSignatures>>(`results${studentId ? `?studentId=${encodeURIComponent(studentId)}` : ''}`);
  const { data, error, loading, reload } = results;
  // A phone shows one grade at a time, the newest first; wider screens and print show them all.
  const [chosen, setChosen] = useState<string | null>(null);
  if (loading && !data) return <p key="waiting" role="status" className="min-h-[80vh] text-xs text-slate-600 py-3 flex items-start gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" />{' '}{tr('Loading results…')}</p>;
  if (error && !data) {
    return (
      <p className="text-xs text-rose-700 flex items-center gap-2">
        {tr(error)}
        <button type="button" className="underline" onClick={() => void reload()}>{tr('Retry')}</button>
      </p>
    );
  }
  const registers = data?.registers ?? (data?.table ? [{ enrollmentId: data.table.student?.enrollmentId ?? 'latest', table: data.table, annualDecision: data.annualDecision }] : []);
  const shown = registers.find((r) => r.enrollmentId === chosen) ?? registers.at(-1);
  return (
    <div className="space-y-8" data-testid="student-year-results">
      {registers.length > 1 && (
        <div role="group" aria-label={tr('Grade')} className="flex flex-wrap gap-2 sm:hidden print:hidden">
          {[...registers].reverse().map((r) => (
            <button key={r.enrollmentId} type="button" aria-pressed={r === shown} onClick={() => setChosen(r.enrollmentId)} className={`min-h-10 rounded-full border px-4 text-sm ${r === shown ? 'border-stitch-primary bg-stitch-primary font-bold text-white' : 'border-slate-300 bg-white font-medium text-slate-700'}`}>
              {tr(r.table?.gradeName) ?? tr('Grade')}
            </button>
          ))}
        </div>
      )}
      {registers.length === 0 && <p className="text-xs text-slate-500">{tr('No enrollment found.')}</p>}
      {registers.map((r) => <GradeRegisterView key={r.enrollmentId} register={r} onPhone={r === shown} signatures={signatures.data?.[r.enrollmentId]} signaturesFailed={signatures.failed} />)}
    </div>
  );
}

const LEFT_DURING_YEAR: Record<string, string> = { Withdrawn: 'Left the school during this year', TransferredOut: 'Transferred to another school during this year' };

function GradeRegisterView({ register, onPhone, signatures, signaturesFailed }: { register: GradeRegister; onPhone: boolean; signatures?: ResultSignatures; signaturesFailed: boolean }) {
  const tr = useT();
  const t = register.table;
  if (!t) return null;
  const st = t.student;
  const left = LEFT_DURING_YEAR[register.enrollmentStatus ?? ''];
  return (
    <section className={`space-y-3 break-inside-avoid ${onPhone ? '' : 'max-sm:hidden print:block'}`} data-testid="grade-register" aria-label={tr('{0} results, {1}', [t.gradeName, t.academicYearName])}>
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <h3 className="text-sm font-bold text-slate-900">{tr('{0} results', [t.gradeName])}</h3>
        <span>{tr(t.academicYearName)}{st?.sectionName ? ` · ${tr(sectionLabel(st.sectionName))}` : ''}</span>
        {([st?.semester1, st?.semester2] as const).map((s, i) => {
          const status = s?.publicationStatus ? PUB_LABEL[s.publicationStatus] : null;
          return status && <span key={i} className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${status.style}`}>{tr('Semester {0}: {1}', [i + 1, tr(status.text)])}</span>;
        })}
        {left && <span className="px-2 py-0.5 rounded-full border border-slate-300 bg-slate-100 text-[11px] font-bold text-slate-700">{tr(left)}</span>}
      </div>
      {st && st.subjects.length > 0 && (
        <div className="sm:hidden print:hidden">
          <PhoneResults row={st} subjects={t.subjects} sectionSize={t.sectionSize} gradeSize={t.gradeCohortSize} decision={register.annualDecision} />
        </div>
      )}
      <AnnualStandingCard decision={register.annualDecision} />
      {st && st.subjects.length > 0 ? (
        <div className="max-sm:hidden print:block">
          <StudentYearTable row={st} subjects={t.subjects} sectionSize={t.sectionSize} gradeSize={t.gradeCohortSize} showComponents />
        </div>
      ) : (
        <p className="text-xs text-slate-500">{tr('No approved results or registered subjects for this year yet.')}</p>
      )}
      <ResultSignatureBlock value={signatures} failed={signaturesFailed} />
    </section>
  );
}
