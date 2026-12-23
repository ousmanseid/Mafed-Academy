'use client';

import { sectionLabel } from '@/lib/display-text';
import React, { useCallback, useEffect, useState, useRef } from 'react';
import { showThenRefresh } from '@/lib/client-cache';
import { BookOpen, History, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { SemesterResultsView } from './semester-results-view';
import { StudentYearResults } from './year-results-table';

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
  subjects: HistorySubjectRow[];
  semester1: { average: number | null; rank: number | string | null; cohortSize: number | null } | null;
  semester2: { average: number | null; rank: number | string | null; cohortSize: number | null } | null;
  yearly: { average: number | null; rank: number | string | null; cohortSize: number | null } | null;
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
  if (isLoading && !entries) return <p className="text-xs text-slate-500 py-4">Loading academic history…</p>;
  if (!entries || entries.length === 0) {
    return <p className="text-xs text-slate-500 py-2">No previous academic records have been recorded.</p>;
  }
  return (
    <div className="space-y-4">
      {entries.map((e) => {
        const showSemesters = !e.isMinistryExam;
        if (e.isMinistryExam && e.ministry) {
          const m = e.ministry;
          return (
            <Card key={e.key} className="p-4 border-slate-200 text-xs" data-testid="ministry-record">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-sm text-slate-900">Grade 8 Ministry Examination</div>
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
                    {m.rank && <div className="text-[11px] text-slate-500">Rank {m.rank}</div>}
                  </div>
                  {onEdit && (
                    <button type="button" onClick={() => onEdit(e)} className="text-[11px] font-bold text-[#0B1843] hover:underline" data-testid="edit-ministry">
                      Edit
                    </button>
                  )}
                  {onDelete && (
                    <button type="button" onClick={() => onDelete(e)} className="text-[11px] font-bold text-rose-700 hover:underline">
                      Remove
                    </button>
                  )}
                </div>
              </div>
              {m.score === null && (
                <p className="mt-2 text-[11px] text-amber-800">
                  This older record was entered per subject
                  {m.legacySubjectAverage !== null && m.legacySubjectAverage !== undefined ? ` (subject average ${fmt(m.legacySubjectAverage)})` : ''}.
                  Re-enter the single Ministry result out of 100 to correct it.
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
                  {e.gradeName} · {e.academicYear}
                </div>
                <div className="text-[11px] text-slate-500">
                  {e.schoolName || 'School not recorded'}
                  {e.sectionName ? ` · ${sectionLabel(e.sectionName)}` : ''}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {e.origin === 'External' && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-950 border border-amber-300">
                    PREVIOUS SCHOOL
                  </span>
                )}
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    e.origin === 'MAFED' ? 'bg-[#0B1843] text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {e.sourceLabel}
                </span>
                {onEdit && e.origin === 'External' && (
                  <button type="button" onClick={() => onEdit(e)} className="text-[11px] font-bold text-[#0B1843] hover:underline" data-testid="edit-history">
                    Edit
                  </button>
                )}
                {onDelete && e.origin === 'External' && (
                  <button type="button" onClick={() => onDelete(e)} className="text-[11px] font-bold text-rose-700 hover:underline">
                    Remove
                  </button>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="text-[10px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-1 text-left">Subject</th>
                    {showSemesters ? (
                      <>
                        <th className="py-1 text-right">Semester 1</th>
                        <th className="py-1 text-right">Semester 2</th>
                        <th className="py-1 text-right">Yearly avg.</th>
                      </>
                    ) : (
                      <th className="py-1 text-right">Score</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {e.subjects.map((s) => (
                    <tr key={s.subjectName}>
                      <td className="py-1 font-medium text-slate-800">{s.subjectName}</td>
                      {showSemesters ? (
                        <>
                          <td className="py-1 text-right font-mono">
                            {fmt(s.semester1) ?? dash}
                            {s.semester1 !== null && s.maxMarks && s.maxMarks !== 100 && <span className="text-[10px] text-slate-400"> / {s.maxMarks}</span>}
                          </td>
                          <td className="py-1 text-right font-mono">
                            {fmt(s.semester2) ?? dash}
                            {s.semester2 !== null && s.maxMarks && s.maxMarks !== 100 && <span className="text-[10px] text-slate-400"> / {s.maxMarks}</span>}
                          </td>
                          <td className="py-1 text-right font-mono font-bold">{fmt(s.yearlyAverage) ?? dash}</td>
                        </>
                      ) : (
                        <td className="py-1 text-right font-mono font-bold">
                          {fmt(s.score ?? null) ?? dash}
                          {s.maxMarks && s.maxMarks !== 100 ? ` / ${s.maxMarks}` : ''}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap gap-2 text-[11px] font-mono">
              {e.semester1 && (
                <span className="px-2 py-0.5 rounded bg-slate-100">
                  S1 avg {fmt(e.semester1.average) ?? '—'}{rankLabel(e.semester1) ? ` · Rank ${rankLabel(e.semester1)}` : ''}
                </span>
              )}
              {e.semester2 && (
                <span className="px-2 py-0.5 rounded bg-slate-100">
                  S2 avg {fmt(e.semester2.average) ?? '—'}{rankLabel(e.semester2) ? ` · Rank ${rankLabel(e.semester2)}` : ''}
                </span>
              )}
              {e.yearly && (e.yearly.average !== null || e.yearly.rank) && (
                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-900 font-bold">
                  Yearly avg {fmt(e.yearly.average) ?? '—'}{rankLabel(e.yearly) ? ` · Rank ${rankLabel(e.yearly)}` : ''}
                </span>
              )}
              {e.promotionStatus && <span className="px-2 py-0.5 rounded bg-slate-100">{e.promotionStatus}</span>}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

/** Loads only the Academic History (earlier years and external report cards), refreshed in real time. */
/** Which previous records the student's admission needs (by entry grade), and whether each is on file. */
export function HistoryRequirementsList({ items }: { items: HistoryRequirement[] | null | undefined }) {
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
            {r.satisfied ? 'Recorded' : r.required ? 'Missing' : 'Optional'}
          </span>
          <span className="text-slate-700">{r.label}</span>
        </li>
      ))}
    </ul>
  );
}

export function useStudentAcademicHistory(studentId?: string) {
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
    if (!res.ok) setError(res.error || 'Academic history could not be loaded.');
    setIsLoading(false);
  }, [studentId]);

  useEffect(() => {
    setIsLoading(true);
    void load();
  }, [load]);
  useRealtimeSync(['results', 'academics', 'registrar', 'students'], () => void load());

  return { history, requirements, plan, error, isLoading, reload: load };
}

/** Semester results (Test, Assignment, Final, Total, one overall rank) + Academic History for one student. */
export function StudentAcademicRecordsPanel({ studentId }: { studentId?: string }) {
  const { history, error, isLoading, reload } = useStudentAcademicHistory(studentId);
  const [showBreakdown, setShowBreakdown] = useState(false);
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <BookOpen className="w-4 h-4 text-[#0B1843]" /> Results — First Semester, Second Semester, Average
        </h3>
        <StudentYearResults studentId={studentId} />
        <div data-print-hide>
          <button type="button" onClick={() => setShowBreakdown((v) => !v)} className="text-[11px] font-bold text-[#0B1843] hover:underline">
            {showBreakdown ? 'Hide' : 'Show'} assessment breakdown (Test, Assignment, Final) per semester
          </button>
          {/* Loaded only when asked for: the year table above already answers the common question. */}
          {showBreakdown && (
            <div className="pt-3">
              <SemesterResultsView studentId={studentId} />
            </div>
          )}
        </div>
      </section>
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <History className="w-4 h-4 text-[#0B1843]" /> Academic History
          </h3>
          {error && (
            <button type="button" onClick={() => void reload()} className="text-[11px] text-slate-500 hover:text-slate-900 inline-flex items-center gap-1">
              <RefreshCw className="w-3 h-3" /> Retry
            </button>
          )}
        </div>
        {error && <p className="text-xs text-rose-700">{error}</p>}
        <AcademicHistoryList entries={history} isLoading={isLoading} />
      </section>
    </div>
  );
}
