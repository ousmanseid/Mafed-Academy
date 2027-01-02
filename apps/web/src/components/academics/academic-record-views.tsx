'use client';

import { useT } from '@/lib/i18n';
import { readable, sectionLabel } from '@/lib/display-text';
import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { showThenRefresh } from '@/lib/client-cache';
import { BookOpen, History, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { StudentYearResultsView, useStudentYearResults } from './year-results-table';

export interface HistorySubjectRow {
  /** MAFED course the row is linked to (history chosen from course storage). */
  subjectId?: string | null;
  subjectName: string;
  courseCode?: string | null;
  semester1: number | null;
  semester2: number | null;
  score?: number | null;
  yearlyAverage: number | null;
  rank: number | string | null;
  maxMarks: number;
}

interface HistoryTotals {
  average: number | null;
  total?: number | null;
  rank: number | string | null;
  cohortSize: number | null;
}

export interface HistoryEntry {
  key: string;
  origin: 'MAFED' | 'External';
  sourceType: string;
  sourceLabel: string;
  schoolName: string | null;
  academicYear: string;
  gradeName: string;
  sectionName: string | null;
  isMinistryExam?: boolean;
  /** Marks of a year the student also spent at MAFED: they are drawn in that year's results table, not here. */
  partOfYearTable?: boolean;
  subjects: HistorySubjectRow[];
  semester1: HistoryTotals | null;
  semester2: HistoryTotals | null;
  yearly: HistoryTotals | null;
  ministry?: {
    score: number | null;
    maxScore: number;
    legacySubjectAverage?: number | null;
    total: number;
    maxTotal: number;
    average: number;
    rank: string | null;
  } | null;
  promotionStatus: string | null;
  recordIds?: string[];
}

/** One applicable previous-history record of the student (from the student's grade progression). */
export interface HistorySlot {
  key: string;
  kind: 'MinistryExam' | 'ReportCard';
  gradeNumber: number;
  gradeName: string;
  semester: 'Semester 1' | 'Semester 2' | 'Ministry Examination';
  reason: string;
  fixedAcademicYear: string | null;
  saved: boolean;
  recordIds: string[];
}

export interface PreviousHistoryPlan {
  currentGrade: number | null;
  entryGrade: number | null;
  entryAcademicYear: string | null;
  admissionSemester: 1 | 2 | null;
  admissionSemesterSource: 'Recorded' | 'Derived' | null;
  slots: HistorySlot[];
  addable: HistorySlot[];
}

export interface HistoryRequirement {
  key: string;
  label: string;
  required: boolean;
  satisfied: boolean;
}

const dash = <span className="text-slate-300">—</span>;

function fmt(n: number | null | undefined) {
  return n === null || n === undefined ? null : Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function rankLabel(r: { rank: number | string | null; cohortSize?: number | null } | null | undefined) {
  if (!r || r.rank === null || r.rank === undefined || r.rank === '') return null;
  return r.cohortSize ? `${r.rank} / ${r.cohortSize}` : String(r.rank);
}

/** Total, average and rank of an earlier year, as recorded (a previous school) or as calculated then (MAFED). */
export function HistorySummaryRows({ entry }: { entry: HistoryEntry }) {
  const tr = useT();
  const columns = [entry.semester1, entry.semester2, entry.yearly];
  const lines = [
    { key: 'total', label: tr('TOTAL'), of: (t: HistoryTotals | null) => fmt(t?.total) },
    { key: 'average', label: tr('AVERAGE'), of: (t: HistoryTotals | null) => fmt(t?.average) },
    { key: 'grade', label: tr('RANK'), of: (t: HistoryTotals | null) => rankLabel(t) },
  ];
  return (
    <>
      {lines.map((l, i) => (
        <tr key={l.key} data-total={l.key} {...(i === 0 ? { 'data-first': '' } : {})}>
          <th scope="row">{tr(l.label)}</th>
          {columns.map((t, n) => <td key={n} className={`num ${n === 2 ? 'avg' : 'sem'}`}>{l.of(t) ?? dash}</td>)}
        </tr>
      ))}
    </>
  );
}

export function AcademicHistoryList({
  entries,
  isLoading,
  onDelete,
  onEdit,
}: {
  entries: HistoryEntry[] | null;
  isLoading?: boolean;
  /** Registrar only: removes an external record entered by mistake. */
  onDelete?: (entry: HistoryEntry) => void;
  /** Registrar only: opens an external record (or the Ministry result) for correction. */
  onEdit?: (entry: HistoryEntry) => void;
}) {
  const tr = useT();
  if (isLoading && !entries) return <p className="text-xs text-slate-500 py-4">{tr('Loading academic history…')}</p>;
  if (!entries || entries.length === 0) {
    return <p className="text-xs text-slate-500 py-2">{tr('No previous academic records have been recorded.')}</p>;
  }
  return (
    <div className="space-y-4">
      {entries.map((e) => {
        const showSemesters = !e.isMinistryExam;
        if (e.partOfYearTable) {
          const semesters = [e.semester1 && 'Semester 1', e.semester2 && 'Semester 2'].filter(Boolean).join(' and ');
          return (
            <div key={e.key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-slate-800" data-testid="year-table-record">
              <span>
                <strong>{tr(e.gradeName)} · {e.academicYear}</strong>{tr(': {0} marks from {1} are part of the results table of that year.', [semesters, e.schoolName || tr('the previous school')])}
              </span>
              <span className="flex gap-3">
                {onEdit && <button type="button" onClick={() => onEdit(e)} className="font-bold text-[#0B1843] hover:underline" data-testid="edit-history">{tr('Edit marks')}</button>}
                {onDelete && <button type="button" onClick={() => onDelete(e)} className="font-bold text-rose-700 hover:underline">{tr('Remove')}</button>}
              </span>
            </div>
          );
        }
        if (e.isMinistryExam && e.ministry) {
          const m = e.ministry;
          return (
            <Card key={e.key} className="p-4 border-slate-200 text-xs" data-testid="ministry-record">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-sm text-slate-900">{tr('Grade 8 Ministry Examination')}</div>
                  <div className="text-[11px] text-slate-500">
                    {e.academicYear}
                    {e.schoolName ? ` · ${e.schoolName}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-xl font-black font-mono text-slate-900" data-testid="ministry-score">
                      {m.score !== null ? `${fmt(m.score)} / ${fmt(m.maxScore)}` : dash}
                    </div>
                    {m.rank && <div className="text-[11px] text-slate-500">{tr('Rank {0}', [m.rank])}</div>}
                  </div>
                  {onEdit && (
                    <button type="button" onClick={() => onEdit(e)} className="text-[11px] font-bold text-[#0B1843] hover:underline" data-testid="edit-ministry">
                      {tr('Edit')}
                    </button>
                  )}
                  {onDelete && (
                    <button type="button" onClick={() => onDelete(e)} className="text-[11px] font-bold text-rose-700 hover:underline">
                      {tr('Remove')}
                    </button>
                  )}
                </div>
              </div>
              {m.score === null && (
                <p className="mt-2 text-[11px] text-amber-800">
                  {tr('Entered per subject{0}. Enter the single result out of 100.', [m.legacySubjectAverage !== null && m.legacySubjectAverage !== undefined ? tr(' (average {0})', [fmt(m.legacySubjectAverage)]) : ''])}
                </p>
              )}
            </Card>
          );
        }
        return (
          <Card key={e.key} className="p-4 border-slate-200 space-y-3 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-2">
              <div>
                <div className="font-bold text-sm text-slate-900">
                  {tr(e.gradeName)} · {e.academicYear}
                </div>
                <div className="text-[11px] text-slate-500">
                  {e.schoolName || tr('School not recorded')}
                  {e.sectionName ? ` · ${tr(sectionLabel(e.sectionName))}` : ''}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {e.origin === 'External' && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-950 border border-amber-300">
                    {tr('Previous school')}
                  </span>
                )}
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    e.origin === 'MAFED' ? 'bg-[#0B1843] text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {tr(e.sourceLabel)}
                </span>
                {onEdit && e.origin === 'External' && (
                  <button type="button" onClick={() => onEdit(e)} className="text-[11px] font-bold text-[#0B1843] hover:underline" data-testid="edit-history">
                    {tr('Edit')}
                  </button>
                )}
                {onDelete && e.origin === 'External' && (
                  <button type="button" onClick={() => onDelete(e)} className="text-[11px] font-bold text-rose-700 hover:underline">
                    {tr('Remove')}
                  </button>
                )}
              </div>
            </div>
            <div className="overflow-x-auto" tabIndex={0} role="group" aria-label={tr('Table, scrolls sideways')}>
              <table className="register-table min-w-[520px]">
                <thead>
                  <tr>
                    <th>{tr('Subject')}</th>
                    {showSemesters ? (
                      <>
                        <th className="mid sem">{tr('Semester 1')}</th>
                        <th className="mid sem">{tr('Semester 2')}</th>
                        <th className="mid avg">{tr('Annual Average')}</th>
                      </>
                    ) : (
                      <th className="num">{tr('Score')}</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {e.subjects.map((s) => (
                    <tr key={s.subjectName}>
                      <td className="font-medium text-slate-800">{tr(s.subjectName)}</td>
                      {showSemesters ? (
                        <>
                          <td className="num">
                            {fmt(s.semester1) ?? dash}
                            {s.semester1 !== null && s.maxMarks && s.maxMarks !== 100 && <span className="text-[10px] text-slate-500"> / {s.maxMarks}</span>}
                          </td>
                          <td className="num">
                            {fmt(s.semester2) ?? dash}
                            {s.semester2 !== null && s.maxMarks && s.maxMarks !== 100 && <span className="text-[10px] text-slate-500"> / {s.maxMarks}</span>}
                          </td>
                          <td className="num avg">{fmt(s.yearlyAverage) ?? dash}</td>
                        </>
                      ) : (
                        <td className="num font-bold">
                          {fmt(s.score ?? null) ?? dash}
                          {s.maxMarks && s.maxMarks !== 100 ? ` / ${s.maxMarks}` : ''}
                        </td>
                      )}
                    </tr>
                  ))}
                  {showSemesters && <HistorySummaryRows entry={e} />}
                </tbody>
              </table>
            </div>
            {e.promotionStatus && <p className="text-[11px] text-slate-600">{tr(readable(e.promotionStatus))}</p>}
          </Card>
        );
      })}
    </div>
  );
}

/** Loads only the Academic History (earlier years and external report cards), refreshed in real time. */
/** Which previous records the student's admission needs (by entry grade), and whether each is on file. */
export function HistoryRequirementsList({ items }: { items: HistoryRequirement[] | null | undefined }) {
  const tr = useT();
  if (!items || items.length === 0) return null;
  return (
    <ul className="space-y-1 text-[11px]" data-testid="history-requirements">
      {items.map((r) => (
        <li key={r.key} className="flex items-center gap-2">
          <span
            className={`px-1.5 py-0.5 rounded font-bold ${
              r.satisfied ? 'bg-emerald-100 text-emerald-900' : r.required ? 'bg-rose-100 text-rose-900' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {r.satisfied ? tr('Recorded') : r.required ? tr('Missing') : tr('Optional')}
          </span>
          <span className="text-slate-700">{tr(r.label)}</span>
        </li>
      ))}
    </ul>
  );
}

export function useStudentAcademicHistory(studentId?: string) {
  const tr = useT();
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const [requirements, setRequirements] = useState<HistoryRequirement[] | null>(null);
  const [plan, setPlan] = useState<PreviousHistoryPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current; // a guardian who switches child never sees the previous child's late answer
    const q = studentId ? `?studentId=${encodeURIComponent(studentId)}` : '';
    const res = await showThenRefresh<any>(
      `/api/v1/students/me/academic-history${q}`,
      (json) => {
        if (mine !== seq.current || !json?.data) return;
        setHistory(json.data.entries ?? []);
        setRequirements(json.data.requirements?.items ?? null);
        setPlan(json.data.plan ?? null);
        setError(null);
        setIsLoading(false);
      },
      { fresh: true, fallbackError: 'Academic history could not be loaded.' },
    );
    if (mine !== seq.current) return;
    if (!res.ok) setError(res.error || tr('Academic history could not be loaded.'));
    setIsLoading(false);
  }, [studentId]);

  useEffect(() => {
    setIsLoading(true);
    void load();
  }, [load]);
  useRealtimeSync(['results', 'academics', 'registrar', 'students'], () => void load());

  return { history, requirements, plan, error, isLoading, reload: load };
}

/**
 * Everything on record about one student's results, in school order: earlier schools and the Ministry examination,
 * then one register for each grade attended at Mafed. No grade and year appears twice.
 */
export function StudentAcademicRecordsPanel({ studentId }: { studentId?: string }) {
  return <StudentAcademicRecordsView studentId={studentId} results={useStudentYearResults(studentId)} />;
}

/** The same panel for a page that already reads the year results. */
export function StudentAcademicRecordsView({ studentId, results }: { studentId?: string; results: ReturnType<typeof useStudentYearResults> }) {
  const tr = useT();
  const { history, error, isLoading, reload } = useStudentAcademicHistory(studentId);
  const elsewhere = useEntriesOutsideYearTable(history, results.data?.years);
  return (
    <div className="space-y-6">
      {(isLoading || error || (elsewhere && elsewhere.length > 0)) && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <History className="w-4 h-4 text-[#0B1843]" />{' '}{tr('Before Mafed Academy')}
            </h2>
            {error && (
              <button type="button" onClick={() => void reload()} className="text-[11px] text-slate-500 hover:text-slate-900 inline-flex items-center gap-1">
                <RefreshCw className="w-3 h-3" />{' '}{tr('Retry')}
              </button>
            )}
          </div>
          {error && <p className="text-xs text-rose-700">{tr(error)}</p>}
          <AcademicHistoryList entries={elsewhere ? [...elsewhere].reverse() : null} isLoading={isLoading} />
        </section>
      )}
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 max-sm:hidden print:flex">
          <BookOpen className="w-4 h-4 text-[#0B1843]" />{' '}{tr('Academic results')}
        </h2>
        <StudentYearResultsView studentId={studentId} results={results} />
      </section>
    </div>
  );
}

/** History entries whose year is not already offered by the results table. `keepRecords`: the Registrar edits them. */
export function useEntriesOutsideYearTable(entries: HistoryEntry[] | null, years: Array<{ enrollmentId?: string }> | undefined, keepRecords = false) {
  return useMemo(() => {
    if (!entries) return null;
    const shown = new Set((years ?? []).map((y) => `enrollment:${y.enrollmentId}`));
    return entries.filter((e) => (e.partOfYearTable ? keepRecords : !shown.has(e.key)));
  }, [entries, years, keepRecords]);
}
