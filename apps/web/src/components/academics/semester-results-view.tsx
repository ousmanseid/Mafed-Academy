'use client';

import { sectionLabel } from '@/lib/display-text';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { showThenRefresh, expireClientCache } from '@/lib/client-cache';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';

export interface SemesterResultCourse {
  no: number;
  subjectId: string;
  courseCode: string;
  subjectName: string;
  published: boolean;
  previousSchool?: boolean;
  schoolName?: string | null;
  test: number | null;
  assignment: number | null;
  finalExam: number | null;
  finalExamMax: number;
  total: number | null;
  maxTotal: number;
  componentsMatchTotal: boolean;
}

export interface SemesterResultsData {
  studentId: string;
  options: Array<{ academicYearId: string; academicYear: string; gradeName: string | null; isCurrent: boolean }>;
  selection: {
    academicYearId: string;
    academicYear: string;
    gradeName: string | null;
    sectionName?: string | null;
    semester: 'Semester 1' | 'Semester 2';
    semesters: Array<{ semester: 'Semester 1' | 'Semester 2'; hasPublishedResults: boolean; hasPreviousSchool?: boolean }>;
  } | null;
  summary: {
    academicYear: string;
    semester: string;
    totalSubjects: number;
    publishedSubjects: number;
    publicationStatus?: 'Published' | 'PartlyPublished' | 'PreviousSchool' | 'NotPublished';
    schoolName?: string | null;
    totalMarksObtained: number | null;
    maximumPossibleMarks: number | null;
    semesterAverage: number | null;
    isComplete: boolean;
    overallRank: number | null;
    rankedStudents: number;
    /** False while other students of the grade still have unpublished courses (the rank may change). */
    rankIsFinal?: boolean;
    rankingScope: 'Grade';
  } | null;
  courses: SemesterResultCourse[];
}

const ENDPOINT = '/api/v1/students/me/semester-results';
const TTL_MS = 60_000;

function urlFor(studentId?: string, academicYearId?: string, semester?: string) {
  const q = new URLSearchParams();
  if (studentId) q.set('studentId', studentId);
  if (academicYearId) q.set('academicYearId', academicYearId);
  if (semester) q.set('semester', semester);
  const s = q.toString();
  return s ? `${ENDPOINT}?${s}` : ENDPOINT;
}

/**
 * Published results for one semester. Results are cached per user, student, year and semester
 * (cleared at sign-out), so switching semesters back and forth or opening the dashboard and the
 * results page reuses one response; a realtime `results` event (new publication) refetches.
 */
export function useSemesterResults(studentId?: string) {
  const [selection, setSelection] = useState<{ academicYearId?: string; semester?: string }>({});
  const [data, setData] = useState<SemesterResultsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const latest = useRef(0);

  const load = useCallback(
    async (force = false) => {
      const ticket = ++latest.current;
      setIsLoading(true);
      const res = await showThenRefresh<{ data: SemesterResultsData }>(
        urlFor(studentId, selection.academicYearId, selection.semester),
        (body) => {
          if (ticket !== latest.current || !body?.data) return; // a newer selection superseded this request
          setData(body.data);
          setError(null);
          setIsLoading(false);
        },
        { ttlMs: TTL_MS, force, fallbackError: 'Results could not be loaded.' },
      );
      if (ticket !== latest.current) return;
      if (!res.ok) {
        setError(res.error);
      }
      setIsLoading(false);
    },
    [studentId, selection.academicYearId, selection.semester],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimeSync(['results', 'academics', 'students'], () => {
    expireClientCache(ENDPOINT);
    void load(true);
  });

  const select = useCallback(
    (next: { academicYearId?: string; semester?: string }) =>
      setSelection((prev) => ({ ...prev, ...next })),
    [],
  );

  return { data, error, isLoading, select, reload: () => load(true) };
}

const fmt = (n: number | null | undefined) =>
  n === null || n === undefined ? null : Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
const dash = <span className="text-slate-300">—</span>;

function SummaryTile({ label, value, emphasis }: { label: string; value: React.ReactNode; emphasis?: boolean }) {
  return (
    <div className={`rounded-xl border px-3 py-2.5 ${emphasis ? 'border-[#0B1843] bg-[#0B1843] text-white' : 'border-slate-200 bg-slate-50'}`}>
      <div className={`text-[10px] font-bold uppercase tracking-wider ${emphasis ? 'text-[#DFB478]' : 'text-slate-500'}`}>{label}</div>
      <div className={`mt-0.5 font-mono text-base font-extrabold ${emphasis ? 'text-white' : 'text-slate-900'}`}>{value}</div>
    </div>
  );
}

/** Semester results: year and semester selectors, summary with one overall rank, and the course table. */
export function SemesterResultsView({ studentId }: { studentId?: string }) {
  const { data, error, isLoading, select, reload } = useSemesterResults(studentId);
  const sel = data?.selection;
  const summary = data?.summary;
  const input = 'p-2 rounded-lg border border-slate-300 text-xs font-semibold bg-white text-slate-800';

  if (!data && isLoading) {
    return (
      <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Loading results">
        <div className="h-9 w-72 rounded-lg bg-slate-100" />
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2">
          {Array.from({ length: 7 }).map((_, i) => <div key={i} className="h-14 rounded-xl bg-slate-100" />)}
        </div>
        <div className="h-48 rounded-xl bg-slate-100" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-center justify-between gap-2">
        <span>{error || 'Results could not be loaded.'}</span>
        <button type="button" onClick={() => void reload()} className="font-bold underline">Retry</button>
      </div>
    );
  }

  if (!sel) {
    return <p className="text-xs text-slate-500 py-2">No enrollment has been recorded yet. Results appear after the Registrar completes your registration.</p>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="space-y-0.5">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Academic year</span>
          <select
            value={sel.academicYearId}
            onChange={(e) => select({ academicYearId: e.target.value, semester: undefined })}
            className={input}
          >
            {data.options.map((o) => (
              <option key={o.academicYearId} value={o.academicYearId}>
                {o.academicYear}{o.gradeName ? ` · ${o.gradeName}` : ''}
              </option>
            ))}
          </select>
        </label>
        <div className="space-y-0.5">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Semester</span>
          <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5" role="group" aria-label="Semester">
            {sel.semesters.map((s) => {
              const active = s.semester === sel.semester;
              return (
                <button
                  key={s.semester}
                  type="button"
                  aria-pressed={active}
                  onClick={() => select({ academicYearId: sel.academicYearId, semester: s.semester.slice(-1) })}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${active ? 'bg-[#0B1843] text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  {s.semester}
                </button>
              );
            })}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void reload()}
          className="ml-auto text-[11px] text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"
        >
          <RefreshCw className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">{error}</div>
      )}

      <div className={`space-y-4 transition-opacity ${isLoading ? 'opacity-60' : ''}`}>
        {summary && sel && (
          <p className="text-xs text-slate-600">
            {sel.gradeName ?? 'Grade'}
            {sel.sectionName ? ` · ${sectionLabel(sel.sectionName)}` : ''} ·{' '}
            <span
              className={`font-bold ${
                summary.publicationStatus === 'Published'
                  ? 'text-emerald-700'
                  : summary.publicationStatus === 'PreviousSchool'
                    ? 'text-amber-800'
                    : summary.publicationStatus === 'PartlyPublished'
                      ? 'text-amber-700'
                      : 'text-slate-500'
              }`}
            >
              {summary.publicationStatus === 'Published'
                ? 'Published'
                : summary.publicationStatus === 'PreviousSchool'
                  ? `Previous school${summary.schoolName ? ` · ${summary.schoolName}` : ''}`
                  : summary.publicationStatus === 'PartlyPublished'
                    ? `Published for ${summary.publishedSubjects} of ${summary.totalSubjects} subjects`
                    : 'Not published yet'}
            </span>
          </p>
        )}
        {summary && (
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2">
            <SummaryTile label="Academic year" value={<span className="text-sm">{summary.academicYear || '—'}</span>} />
            <SummaryTile label="Semester" value={<span className="text-sm">{summary.semester}</span>} />
            <SummaryTile label="Total subjects" value={summary.totalSubjects} />
            <SummaryTile label="Marks obtained" value={fmt(summary.totalMarksObtained) ?? '—'} />
            <SummaryTile label="Maximum marks" value={fmt(summary.maximumPossibleMarks) ?? '—'} />
            <SummaryTile label="Semester average" value={summary.semesterAverage !== null ? `${fmt(summary.semesterAverage)}%` : 'Pending'} />
            <SummaryTile
              emphasis
              label="Overall rank"
              value={
                summary.overallRank !== null ? (
                  <>
                    {summary.overallRank}
                    <span className="text-xs font-semibold text-white/70"> / {summary.rankedStudents}</span>
                    {summary.rankIsFinal === false && <span className="block text-[10px] font-semibold text-white/70">provisional</span>}
                  </>
                ) : (
                  <span className="text-sm">Pending</span>
                )
              }
            />
          </div>
        )}

        {data.courses.length === 0 ? (
          <p className="text-xs text-slate-500">No courses are registered for {sel.semester} of {sel.academicYear} yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
            <table className="register-table">
              <thead>
                <tr>
                  <th className="mid w-12">No.</th>
                  <th>Subject</th>
                  <th className="num">Test</th>
                  <th className="num">Assignment</th>
                  <th className="num">Final (60)</th>
                  <th className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {data.courses.map((c) => (
                  <tr key={c.subjectId}>
                    <td className="mid">{c.no}</td>
                    <td>
                      <span className="font-semibold text-slate-900">{c.subjectName}</span>
                      {c.previousSchool && (
                        <span className="block text-[11px] font-medium text-amber-800">Previous school{c.schoolName ? `: ${c.schoolName}` : ''}</span>
                      )}
                      {c.published && !c.componentsMatchTotal && (
                        <span className="block text-[10px] text-amber-700">
                          Includes an examination marked without separate test and assignment.
                        </span>
                      )}
                    </td>
                    {c.published ? (
                      <>
                        <td className="num">{fmt(c.test) ?? dash}</td>
                        <td className="num">{fmt(c.assignment) ?? dash}</td>
                        <td className="num">{fmt(c.finalExam) ?? dash}</td>
                        <td className="num font-extrabold text-[#0B1843]">
                          {fmt(c.total)}
                          {c.maxTotal !== 100 && <span className="text-slate-500 font-semibold"> / {fmt(c.maxTotal)}</span>}
                        </td>
                      </>
                    ) : (
                      <td colSpan={4} className="num text-[11px] font-semibold text-amber-700">
                        Not yet published
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

      </div>
    </div>
  );
}
