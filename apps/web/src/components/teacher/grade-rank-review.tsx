'use client';

import React, { useCallback, useEffect, useState, useRef } from 'react';
import { showThenRefresh } from '@/lib/client-cache';
import { Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';

export interface GradeRankPreview {
  examinationId: string;
  examinationName: string;
  semester: string;
  provisional: boolean;
  sheets: { approved: number; waitingForDepartment: number; withTeachers: number };
  studentsInGrade: number;
  rankedStudents: number;
  students: Array<{
    studentEnrollmentId: string;
    studentCode: string;
    studentName: string;
    sectionName: string | null;
    coursesRegistered: number;
    coursesApproved: number;
    totalMarks: number | null;
    average: number | null;
    rank: number | null;
  }>;
}

/**
 * Head of Grade review of the semester ranking (one overall rank per student, no subject ranks) built from
 * Department Head-approved mark sheets, before the results are forwarded to the Registrar.
 */
export function GradeRankReview({ examinations }: { examinations: Array<{ examinationId: string; examinationName: string }> }) {
  const [examId, setExamId] = useState(examinations[0]?.examinationId ?? '');
  const [data, setData] = useState<GradeRankPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    if (!examId && examinations[0]) setExamId(examinations[0].examinationId);
  }, [examId, examinations]);

  const seq = useRef(0);
  const load = useCallback(
    async (quiet = false) => {
      if (!examId) return;
      const mine = ++seq.current;
      if (!quiet) setLoading(true);
      setError(null);
      try {
        const res = await showThenRefresh<GradeRankPreview>(
          `/api/v1/gradehead/rank-preview?examinationId=${encodeURIComponent(examId)}`,
          (body) => {
            if (mine !== seq.current) return;
            setData(body);
            if (!quiet) setLoading(false);
          },
          { fresh: true, fallbackError: 'Unable to load the ranking.' },
        );
        if (!res.ok && mine === seq.current) throw new Error(res.error);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load the ranking.');
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [examId],
  );

  useEffect(() => {
    void load();
  }, [load]);
  useRealtimeSync(['academics', 'results'], () => void load(true));

  if (examinations.length === 0) return null;
  const q = search.trim().toLowerCase();
  const rows = (data?.students ?? []).filter(
    (s) => !q || s.studentName.toLowerCase().includes(q) || s.studentCode.toLowerCase().includes(q),
  );
  const shown = showAll || q ? rows : rows.slice(0, 25);

  return (
    <Card className="p-5 bg-white border-slate-200 shadow-sm space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Semester ranking review</h2>
          <p className="text-xs text-slate-500">
            One overall rank per student from Department Head-approved marks. Provisional until the Registrar publishes.
          </p>
        </div>
        <select
          aria-label="Examination"
          value={examId}
          onChange={(e) => {
            setExamId(e.target.value);
            setShowAll(false);
          }}
          className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white"
        >
          {examinations.map((e) => (
            <option key={e.examinationId} value={e.examinationId}>
              {e.examinationName}
            </option>
          ))}
        </select>
      </div>

      {error && <p className="text-xs font-bold text-red-700">{error}</p>}
      {loading && !data ? (
        <p className="text-xs text-slate-500 flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading ranking…
        </p>
      ) : data ? (
        <>
          <p className="text-xs text-slate-700">
            {data.semester} · <strong>{data.rankedStudents}</strong> of {data.studentsInGrade} students ranked ·
            mark sheets approved {data.sheets.approved}, with the Department Head {data.sheets.waitingForDepartment}, with
            teachers {data.sheets.withTeachers}
          </p>
          {data.rankedStudents < data.studentsInGrade && (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Students without every course approved are not ranked yet.
            </p>
          )}
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student name or ID"
            aria-label="Search ranking"
            className="max-w-xs h-8 text-xs"
          />
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[640px]">
              <thead>
                <tr className="text-left text-[10px] uppercase text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-3">Rank</th>
                  <th className="py-2 pr-3">Student</th>
                  <th className="py-2 pr-3">Section</th>
                  <th className="py-2 pr-3 text-right">Courses approved</th>
                  <th className="py-2 pr-3 text-right">Total</th>
                  <th className="py-2 text-right">Average</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.map((s) => (
                  <tr key={s.studentEnrollmentId}>
                    <td className="py-1.5 pr-3 font-mono font-bold text-[#0B1843]">{s.rank ?? '—'}</td>
                    <td className="py-1.5 pr-3">
                      {s.studentName} <span className="font-mono text-slate-400">{s.studentCode}</span>
                    </td>
                    <td className="py-1.5 pr-3">{s.sectionName ?? '—'}</td>
                    <td className="py-1.5 pr-3 text-right font-mono">
                      {s.coursesApproved} / {s.coursesRegistered}
                    </td>
                    <td className="py-1.5 pr-3 text-right font-mono">{s.totalMarks ?? '—'}</td>
                    <td className="py-1.5 text-right font-mono">{s.average ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!showAll && !q && rows.length > shown.length && (
            <button type="button" onClick={() => setShowAll(true)} className="text-xs font-bold text-[#0B1843] hover:underline">
              Show all {rows.length} students
            </button>
          )}
        </>
      ) : null}
    </Card>
  );
}
