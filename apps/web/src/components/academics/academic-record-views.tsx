'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, History, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { SemesterResultsView } from './semester-results-view';

export interface HistorySubjectRow {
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
  ministry?: { total: number; maxTotal: number; average: number; rank: string | null } | null;
  promotionStatus: string | null;
}

const dash = <span className="text-slate-300">—</span>;

function fmt(n: number | null | undefined) {
  return n === null || n === undefined ? null : Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function rankLabel(r: { rank: number | string | null; cohortSize?: number | null } | null | undefined) {
  if (!r || r.rank === null || r.rank === undefined || r.rank === '') return null;
  return r.cohortSize ? `${r.rank} / ${r.cohortSize}` : String(r.rank);
}

export function AcademicHistoryList({ entries, isLoading }: { entries: HistoryEntry[] | null; isLoading?: boolean }) {
  if (isLoading && !entries) return <p className="text-xs text-slate-500 py-4">Loading academic history…</p>;
  if (!entries || entries.length === 0) {
    return <p className="text-xs text-slate-500 py-2">No previous academic records have been recorded.</p>;
  }
  return (
    <div className="space-y-4">
      {entries.map((e) => {
        const showSemesters = !e.isMinistryExam;
        return (
          <Card key={e.key} className="p-4 border-slate-200 space-y-3 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-2">
              <div>
                <div className="font-bold text-sm text-slate-900">
                  {e.gradeName} · {e.academicYear}
                </div>
                <div className="text-[11px] text-slate-500">
                  {e.schoolName || 'School not recorded'}
                  {e.sectionName ? ` · Section ${e.sectionName}` : ''}
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  e.origin === 'MAFED' ? 'bg-[#0B1843] text-white' : 'bg-amber-100 text-amber-900'
                }`}
              >
                {e.sourceLabel}
              </span>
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
                          <td className="py-1 text-right font-mono">{fmt(s.semester1) ?? dash}</td>
                          <td className="py-1 text-right font-mono">{fmt(s.semester2) ?? dash}</td>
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
              {e.ministry && (
                <span className="px-2 py-0.5 rounded bg-slate-100">
                  Total {fmt(e.ministry.total)} / {fmt(e.ministry.maxTotal)} · Average {fmt(e.ministry.average)}%
                  {e.ministry.rank ? ` · Rank ${e.ministry.rank}` : ''}
                </span>
              )}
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
export function useStudentAcademicHistory(studentId?: string) {
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    const q = studentId ? `?studentId=${encodeURIComponent(studentId)}` : '';
    try {
      const res = await fetch(`/api/v1/students/me/academic-history${q}`, { credentials: 'include', cache: 'no-store' });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.data) {
        setHistory(json.data.entries ?? []);
        setError(null);
      } else {
        setError(json?.error?.message || 'Academic history could not be loaded.');
      }
    } catch {
      setError('Academic history could not be loaded. Check your connection and retry.');
    } finally {
      setIsLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    setIsLoading(true);
    void load();
  }, [load]);
  useRealtimeSync(['registrar', 'students'], () => void load());

  return { history, error, isLoading, reload: load };
}

/** Semester results (Test, Assignment, Final, Total, one overall rank) + Academic History for one student. */
export function StudentAcademicRecordsPanel({ studentId }: { studentId?: string }) {
  const { history, error, isLoading, reload } = useStudentAcademicHistory(studentId);
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <BookOpen className="w-4 h-4 text-[#0B1843]" /> Semester Results
        </h3>
        <SemesterResultsView studentId={studentId} />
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
