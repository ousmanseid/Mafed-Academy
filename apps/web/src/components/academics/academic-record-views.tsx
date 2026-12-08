'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, History, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';

export interface RankedValue {
  value: number | null;
  rank: number | null;
  cohortSize: number;
}

export interface RegisteredCourseRow {
  no: number;
  subjectId: string;
  courseCode: string;
  subjectName: string;
  gradeName: string | null;
  academicYear: string | null;
  teacherName: string | null;
  maxMarks: number;
  semester1: number | null;
  semester2: number | null;
  semester1Registered: boolean;
  semester2Registered: boolean;
  yearlyAverage: number | null;
  passMark: number;
  subjectRank: RankedValue;
  status: string;
}

export interface RegisteredCoursesData {
  studentId: string;
  enrollment: {
    id: string;
    academicYear: string | null;
    gradeName: string | null;
    sectionName: string | null;
    status: string;
    pathway: string;
  } | null;
  courses: RegisteredCourseRow[];
  summary: {
    rankingScope: string;
    passMark: number;
    semester1: RankedValue;
    semester2: RankedValue;
    yearly: RankedValue;
  } | null;
}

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
const pending = <span className="text-[10px] font-semibold text-amber-700">Pending</span>;

function fmt(n: number | null | undefined) {
  return n === null || n === undefined ? null : Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function rankLabel(r: { rank: number | string | null; cohortSize?: number | null } | null | undefined) {
  if (!r || r.rank === null || r.rank === undefined || r.rank === '') return null;
  return r.cohortSize ? `${r.rank} / ${r.cohortSize}` : String(r.rank);
}

/**
 * Loads a student's Registered Courses (with Registrar-approved marks) and Academic History.
 * Students pass no id (their own record); parents and staff pass the student's id.
 */
export function useStudentAcademicResults(studentId?: string) {
  const [courses, setCourses] = useState<RegisteredCoursesData | null>(null);
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    const q = studentId ? `?studentId=${encodeURIComponent(studentId)}` : '';
    setError(null);
    try {
      const [cRes, hRes] = await Promise.all([
        fetch(`/api/v1/students/me/registered-courses${q}`, { credentials: 'include', cache: 'no-store' }),
        fetch(`/api/v1/students/me/academic-history${q}`, { credentials: 'include', cache: 'no-store' }),
      ]);
      const [cJson, hJson] = await Promise.all([cRes.json().catch(() => null), hRes.json().catch(() => null)]);
      if (cRes.ok && cJson?.data) setCourses(cJson.data);
      if (hRes.ok && hJson?.data) setHistory(hJson.data.entries ?? []);
      if (!cRes.ok || !hRes.ok) {
        setError(cJson?.error?.message || hJson?.error?.message || 'Academic records could not be loaded.');
      }
    } catch {
      setError('Academic records could not be loaded. Check your connection and retry.');
    } finally {
      setIsLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    setIsLoading(true);
    void load();
  }, [load]);

  // Published results, section moves and record edits arrive as realtime events.
  useRealtimeSync(['results', 'registrar', 'students'], () => void load());

  return { courses, history, error, isLoading, reload: load };
}

export function RegisteredCoursesTable({ data, isLoading }: { data: RegisteredCoursesData | null; isLoading?: boolean }) {
  if (isLoading && !data) {
    return <p className="text-xs text-slate-500 py-4">Loading registered courses…</p>;
  }
  if (!data?.enrollment) {
    return (
      <p className="text-xs text-slate-500 py-4">
        No active registration for the current academic year yet. Courses appear here once the Registrar completes your registration.
      </p>
    );
  }
  const { enrollment, courses, summary } = data;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 text-[11px] font-semibold text-slate-600">
        <span className="px-2 py-0.5 rounded bg-slate-100">{enrollment.academicYear}</span>
        <span className="px-2 py-0.5 rounded bg-slate-100">{enrollment.gradeName}</span>
        <span className="px-2 py-0.5 rounded bg-slate-100">Section {enrollment.sectionName || 'not assigned'}</span>
        <span className="px-2 py-0.5 rounded bg-slate-100">{enrollment.pathway} · {enrollment.status}</span>
      </div>
      {courses.length === 0 ? (
        <p className="text-xs text-slate-500">No courses are registered for this enrollment yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-2 py-2 text-left">No.</th>
                <th className="px-2 py-2 text-left">Code</th>
                <th className="px-2 py-2 text-left">Subject</th>
                <th className="px-2 py-2 text-left">Grade</th>
                <th className="px-2 py-2 text-left">Academic year</th>
                <th className="px-2 py-2 text-left">Teacher</th>
                <th className="px-2 py-2 text-right">Semester 1</th>
                <th className="px-2 py-2 text-right">Semester 2</th>
                <th className="px-2 py-2 text-right">Yearly avg.</th>
                <th className="px-2 py-2 text-right">Rank</th>
                <th className="px-2 py-2 text-left">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {courses.map((c) => (
                <tr key={c.subjectId} className="hover:bg-slate-50/70">
                  <td className="px-2 py-2 text-slate-500">{c.no}</td>
                  <td className="px-2 py-2 font-mono font-bold text-[#0B1843]">{c.courseCode}</td>
                  <td className="px-2 py-2 font-semibold text-slate-900">{c.subjectName}</td>
                  <td className="px-2 py-2">{c.gradeName}</td>
                  <td className="px-2 py-2">{c.academicYear}</td>
                  <td className="px-2 py-2">{c.teacherName || <span className="text-slate-400">Not assigned</span>}</td>
                  <td className="px-2 py-2 text-right font-mono">
                    {c.semester1Registered ? fmt(c.semester1) ?? pending : dash}
                  </td>
                  <td className="px-2 py-2 text-right font-mono">
                    {c.semester2Registered ? fmt(c.semester2) ?? pending : dash}
                  </td>
                  <td className="px-2 py-2 text-right font-mono font-bold">{fmt(c.yearlyAverage) ?? dash}</td>
                  <td className="px-2 py-2 text-right font-mono">{rankLabel(c.subjectRank) ?? dash}</td>
                  <td className="px-2 py-2">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        c.status === 'Passed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : c.status === 'Failed'
                            ? 'bg-rose-100 text-rose-800'
                            : c.status === 'In progress'
                              ? 'bg-sky-100 text-sky-800'
                              : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
          {[
            { label: 'Semester 1 average', v: summary.semester1 },
            { label: 'Semester 2 average', v: summary.semester2 },
            { label: 'Yearly average', v: summary.yearly },
          ].map((s) => (
            <div key={s.label} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-slate-500">{s.label}</div>
              <div className="font-mono font-bold text-slate-900">
                {fmt(s.v.value) ?? 'Pending'}
                {rankLabel(s.v) && <span className="ml-2 text-[#0B1843]">Rank {rankLabel(s.v)}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="text-[10px] text-slate-500">
        Marks appear only after final Registrar approval. Ranks are computed within the {summary?.rankingScope?.toLowerCase() || 'section'}; pass mark {summary?.passMark ?? 50}.
      </p>
    </div>
  );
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
                    <th className="py-1 text-right">Rank</th>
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
                      <td className="py-1 text-right font-mono">{s.rank ?? dash}</td>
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

/** Registered Courses + Academic History for one student, refreshed in real time. */
export function StudentAcademicRecordsPanel({ studentId }: { studentId?: string }) {
  const { courses, history, error, isLoading, reload } = useStudentAcademicResults(studentId);
  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => void reload()} className="font-bold underline">
            Retry
          </button>
        </div>
      )}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-[#0B1843]" /> Registered Courses
          </h3>
          <button
            type="button"
            onClick={() => void reload()}
            className="text-[11px] text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"
          >
            <RefreshCw className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
        <RegisteredCoursesTable data={courses} isLoading={isLoading} />
      </section>
      <section className="space-y-3">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <History className="w-4 h-4 text-[#0B1843]" /> Academic History
        </h3>
        <AcademicHistoryList entries={history} isLoading={isLoading} />
      </section>
    </div>
  );
}
