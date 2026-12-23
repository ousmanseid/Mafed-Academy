'use client';

import { sectionLabel } from '@/lib/display-text';
import { confirmDialog, promptDialog } from '@/components/ui/confirm-dialog';
import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { showThenRefresh } from '@/lib/client-cache';
import { useProgressiveRows } from '@/lib/use-progressive-rows';
import { Loader2, Send } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { toast } from '@/lib/toast';

type CellStatus =
  | 'NotSubmitted'
  | 'WithTeacher'
  | 'AwaitingDepartment'
  | 'DepartmentApproved'
  | 'GradeApproved'
  | 'Published'
  | 'MissingFromSheet';

interface ExamOption {
  id: string;
  name: string;
  status: string;
  academicYearId: string;
  academicYearName: string;
  semester: string | null;
}

export interface ConsolidatedResults {
  examination: { id: string; name: string; status: string };
  academicYear: { id: string; name: string };
  grade: { id: string; name: string };
  semester: string | null;
  sections: Array<{ id: string; name: string }>;
  sectionId: string | null;
  columns: Array<{ subjectId: string; code: string; name: string }>;
  students: Array<{
    studentEnrollmentId: string;
    studentCode: string;
    studentName: string;
    sectionName: string | null;
    coursesRegistered: number;
    coursesApproved: number;
    complete: boolean;
    status?: 'Complete' | 'Incomplete' | 'NeedsReview' | 'NoCourses';
    issues?: string[];
    cells: Record<string, { status: CellStatus; total: number | null; test: number | null; assignment: number | null; finalExam: number | null; issues?: string[] }>;
    totalMarks: number | null;
    maxMarks: number;
    average: number | null;
    rank: number | null;
    missingCourses: Array<{ subjectId: string; subjectName: string; status: CellStatus }>;
  }>;
  courseSheets: Array<{
    sectionId: string;
    sectionName: string;
    subjectId: string;
    subjectName: string;
    teacherName: string | null;
    markSubmissionId: string | null;
    sheetStatus: string | null;
    stage: CellStatus;
    students: number;
    studentsWithIssues?: number;
    studentsMissingFromSheet?: number;
  }>;
  outstanding?: Array<{ teacherName: string; courses: Array<{ sectionName: string; subjectName: string; stage: CellStatus; problem: string }> }>;
  sectionReadiness: Array<{
    sectionId: string;
    sectionName: string;
    students: number;
    completeStudents: number;
    sheetsAwaitingHeadOfGrade: number;
    sheetsWithRegistrar: number;
    sheetsPublished: number;
    sheetsNotReady: number;
    readyToForward: boolean;
    readyToPublish: boolean;
  }>;
  ranking: { scope: 'Grade'; final: boolean; rankedStudents: number; studentsInGrade: number };
}

const STAGE_TEXT: Record<CellStatus, string> = {
  NotSubmitted: 'Not submitted by teacher',
  WithTeacher: 'Returned to teacher',
  AwaitingDepartment: 'Awaiting Department Head',
  DepartmentApproved: 'Department Head approved',
  GradeApproved: 'Head of Grade approved',
  Published: 'Published',
  MissingFromSheet: 'Missing from the mark sheet',
};

const STAGE_STYLE: Record<CellStatus, string> = {
  NotSubmitted: 'bg-slate-100 text-slate-600',
  WithTeacher: 'bg-rose-100 text-rose-800',
  AwaitingDepartment: 'bg-sky-100 text-sky-800',
  DepartmentApproved: 'bg-indigo-100 text-indigo-800',
  GradeApproved: 'bg-emerald-100 text-emerald-800',
  Published: 'bg-[#0B1843] text-white',
  MissingFromSheet: 'bg-red-100 text-red-800',
};

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', credentials: 'include' });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message || body?.message || 'Request failed.');
  return (body && typeof body === 'object' && 'success' in body && 'data' in body ? body.data : body) as T;
}

async function postJson<T>(url: string, payload: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message || body?.message || 'Request failed.');
  return (body && typeof body === 'object' && 'success' in body && 'data' in body ? body.data : body) as T;
}

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? '—' : Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, ''));

/**
 * Consolidated class results: pick academic year, semester, examination and section; see every enrolled
 * student × every registered course (Test / Assignment / Final and total once the Department Head approved),
 * missing and unapproved courses, each student's total, semester average and overall semester rank.
 *
 *  - mode "gradehead": the Head of Grade forwards a complete section to the Registrar.
 *  - mode "registrar": the Registrar verifies and publishes a section approved by the Head of Grade.
 */
export function ConsolidatedResultsView({
  mode,
  grades,
}: {
  mode: 'gradehead' | 'registrar';
  /** Registrar only: the grades to choose from. */
  grades?: Array<{ id: string; name: string }>;
}) {
  const [gradeId, setGradeId] = useState(grades?.[0]?.id ?? '');
  // Head of Grade: the grades they are appointed to (one appointment per grade).
  const [myGrades, setMyGrades] = useState<Array<{ id: string; name: string }>>([]);
  const [subjectFilter, setSubjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | 'Complete' | 'Incomplete' | 'NeedsReview'>('');
  const [exams, setExams] = useState<ExamOption[]>([]);
  const [yearId, setYearId] = useState('');
  const [semester, setSemester] = useState('');
  const [examId, setExamId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [data, setData] = useState<ConsolidatedResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [comments, setComments] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!gradeId && grades?.[0]) setGradeId(grades[0].id);
  }, [gradeId, grades]);

  const loadExams = useCallback(async () => {
    try {
      if (mode === 'gradehead') {
        const q = gradeId ? `?gradeId=${encodeURIComponent(gradeId)}` : '';
        const res = await getJson<{ gradeId: string; grades?: Array<{ id: string; name: string }>; examinations: ExamOption[] }>(
          `/api/v1/gradehead/consolidated/examinations${q}`,
        );
        setMyGrades(Array.isArray(res?.grades) ? res.grades : []);
        if (!gradeId && res?.gradeId) setGradeId(res.gradeId);
        setExams(Array.isArray(res?.examinations) ? res.examinations : []);
      } else if (gradeId) {
        const list = await getJson<ExamOption[]>(`/api/v1/registrar/results/consolidated/examinations?gradeId=${encodeURIComponent(gradeId)}`);
        setExams(Array.isArray(list) ? list : []);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load examinations.');
    }
  }, [mode, gradeId]);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  const years = useMemo(() => {
    const seen = new Map<string, string>();
    for (const e of exams) if (!seen.has(e.academicYearId)) seen.set(e.academicYearId, e.academicYearName);
    return [...seen.entries()].map(([id, name]) => ({ id, name }));
  }, [exams]);
  const semesters = useMemo(
    () => [...new Set(exams.filter((e) => e.academicYearId === yearId).map((e) => e.semester ?? 'Other'))].sort(),
    [exams, yearId],
  );
  const examChoices = useMemo(
    () => exams.filter((e) => e.academicYearId === yearId && (e.semester ?? 'Other') === semester),
    [exams, yearId, semester],
  );

  // Defaults: newest year, its latest semester, that semester's first (newest) examination.
  useEffect(() => {
    if (years.length && !years.some((y) => y.id === yearId)) setYearId(years[0]!.id);
  }, [years, yearId]);
  useEffect(() => {
    if (semesters.length && !semesters.includes(semester)) setSemester(semesters[semesters.length - 1]!);
  }, [semesters, semester]);
  useEffect(() => {
    if (examChoices.length && !examChoices.some((e) => e.id === examId)) setExamId(examChoices[0]!.id);
    if (!examChoices.length && examId) setExamId('');
  }, [examChoices, examId]);

  const seq = useRef(0);
  const load = useCallback(
    async (quiet = false) => {
      if (!examId) {
        setData(null);
        return;
      }
      const mine = ++seq.current;
      if (!quiet) setLoading(true);
      try {
        const base = mode === 'gradehead' ? '/api/v1/gradehead/consolidated' : '/api/v1/registrar/results/consolidated';
        const q = new URLSearchParams({
          examinationId: examId,
          ...(sectionId ? { sectionId } : {}),
          ...(mode === 'gradehead' && gradeId ? { gradeId } : {}),
        });
        const res = await showThenRefresh<any>(
          `${base}?${q.toString()}`,
          (body) => {
            if (mine !== seq.current) return; // another examination or section was chosen meanwhile
            setData((body && typeof body === 'object' && 'success' in body && 'data' in body ? body.data : body) as ConsolidatedResults);
            if (!quiet) setLoading(false);
          },
          { fresh: true },
        );
        if (!res.ok && mine === seq.current) throw new Error(res.error);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Unable to load the consolidated results.');
      } finally {
        if (!quiet && mine === seq.current) setLoading(false);
      }
    },
    [examId, sectionId, mode, gradeId],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimeSync(['academics', 'results'], () => void load(true));

  const readiness = data?.sectionReadiness.find((r) => r.sectionId === sectionId) ?? null;
  const query = search.trim().toLowerCase();
  const rowStatus = (s: ConsolidatedResults['students'][number]) =>
    s.status ?? (s.complete ? 'Complete' : 'Incomplete');
  const rows = (data?.students ?? []).filter(
    (s) =>
      (!query || s.studentName.toLowerCase().includes(query) || s.studentCode.toLowerCase().includes(query)) &&
      (!statusFilter || rowStatus(s) === statusFilter) &&
      (!subjectFilter || Boolean(s.cells[subjectFilter])),
  );
  const drawnRows = useProgressiveRows(rows);
  const columnsInView = (data?.columns ?? []).filter((c) => !subjectFilter || c.subjectId === subjectFilter);
  const returnSheet = async (markSubmissionId: string, subjectName: string) => {
    const reason = await promptDialog({ title: `Return ${subjectName}?`, message: 'The marks go back to the Department Head.', label: 'Reason', required: true, confirmLabel: 'Return marks' });
    if (!reason || !reason.trim()) return;
    setBusy(true);
    try {
      await postJson('/api/v1/gradehead/academics', { markSubmissionId, decision: 'Returned', comments: reason.trim() });
      toast.success(`${subjectName} returned to the Department Head.`);
      await load(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to return the course.');
    } finally {
      setBusy(false);
    }
  };
  const incompleteCount = (data?.students ?? []).filter((s) => s.coursesRegistered > 0 && !s.complete).length;

  const forward = async () => {
    if (!data || !sectionId) return;
    setBusy(true);
    try {
      const res = await postJson<{ forwarded: number }>('/api/v1/gradehead/consolidated/forward', {
        examinationId: data.examination.id,
        sectionId,
        gradeId: gradeId || undefined,
        comments: comments.trim() || undefined,
      });
      toast.success(`Section results approved: ${res.forwarded} course(s) forwarded to the Registrar.`);
      setComments('');
      await load(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to forward the results.');
    } finally {
      setBusy(false);
    }
  };

  const publish = async () => {
    if (!data || !sectionId) return;
    if (!(await confirmDialog({ title: 'Publish these results?', message: 'Students and their verified guardians will see them immediately.', confirmLabel: 'Publish results' }))) return;
    setBusy(true);
    try {
      await postJson('/api/v1/registrar/transcripts/publish', {
        examinationId: data.examination.id,
        gradeId: data.grade.id,
        sectionId,
      });
      toast.success('Results finalized and published to students and guardians.');
      await load(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to publish the results.');
    } finally {
      setBusy(false);
    }
  };

  const select = 'w-full h-9 px-2 rounded-lg border border-slate-200 text-xs bg-white';

  return (
    <Card className="p-5 bg-white border-slate-200 shadow-sm space-y-4" data-testid="consolidated-results">
      <div>
        <h2 className="text-base font-bold text-slate-900">Consolidated class results</h2>
        <p className="text-xs text-slate-600 mt-1">
          Every student and every registered course of the class. Marks appear once the Department Head has approved them;
          missing or unapproved courses are never counted as zero. One overall semester rank per student (no subject ranks).
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        {mode === 'gradehead' && myGrades.length > 0 && (
          <label className="text-[11px] font-bold text-slate-500 uppercase">
            Grade
            <select
              className={select}
              value={gradeId}
              onChange={(e) => {
                setGradeId(e.target.value);
                setSectionId('');
                setExamId('');
                setData(null);
              }}
              aria-label="Grade"
            >
              {myGrades.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {mode === 'registrar' && (
          <label className="text-[11px] font-bold text-slate-500 uppercase">
            Grade
            <select className={select} value={gradeId} onChange={(e) => setGradeId(e.target.value)} aria-label="Grade">
              {(grades ?? []).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="text-[11px] font-bold text-slate-500 uppercase">
          Academic year
          <select className={select} value={yearId} onChange={(e) => setYearId(e.target.value)} aria-label="Academic year">
            {years.length === 0 && <option value="">No examinations</option>}
            {years.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11px] font-bold text-slate-500 uppercase">
          Semester
          <select className={select} value={semester} onChange={(e) => setSemester(e.target.value)} aria-label="Semester">
            {semesters.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11px] font-bold text-slate-500 uppercase">
          Examination
          <select className={select} value={examId} onChange={(e) => setExamId(e.target.value)} aria-label="Examination">
            {examChoices.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
                {e.status !== 'Active' ? ` (${e.status})` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11px] font-bold text-slate-500 uppercase">
          Section
          <select className={select} value={sectionId} onChange={(e) => setSectionId(e.target.value)} aria-label="Section">
            <option value="">All sections</option>
            {(data?.sections ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11px] font-bold text-slate-500 uppercase">
          Subject
          <select className={select} value={subjectFilter} onChange={(e) => setSubjectFilter(e.target.value)} aria-label="Subject">
            <option value="">All subjects</option>
            {(data?.columns ?? []).map((c) => (
              <option key={c.subjectId} value={c.subjectId}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11px] font-bold text-slate-500 uppercase">
          Status
          <select
            className={select}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            aria-label="Status"
          >
            <option value="">All students</option>
            <option value="Complete">Complete</option>
            <option value="Incomplete">Missing or unapproved courses</option>
            <option value="NeedsReview">Marks need review</option>
          </select>
        </label>
      </div>

      {loading ? (
        <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading the class results…
        </div>
      ) : !data ? (
        <p className="text-xs text-slate-500">Choose an examination to see the class results.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 text-[11px]">
            <span className="px-2 py-1 rounded bg-slate-100 font-bold text-slate-700">
              {data.grade.name} · {data.academicYear.name} · {data.semester ?? 'Semester ?'} · {data.examination.name}
            </span>
            <span className="px-2 py-1 rounded bg-slate-100 text-slate-700">{data.students.length} students</span>
            <span className={`px-2 py-1 rounded font-bold ${incompleteCount === 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>
              {incompleteCount === 0 ? 'All courses approved' : `${incompleteCount} student(s) with missing or unapproved courses`}
            </span>
            <span className={`px-2 py-1 rounded font-bold ${data.ranking.final ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>
              {data.ranking.final
                ? `Ranking final (${data.ranking.rankedStudents} students in the grade)`
                : `Ranking provisional: ${data.ranking.rankedStudents} of ${data.ranking.studentsInGrade} students in the grade complete`}
            </span>
          </div>

          {(data.outstanding?.length ?? 0) > 0 && (
            <div className="border border-amber-200 bg-amber-50/60 rounded-lg p-3 space-y-2" data-testid="outstanding-submissions">
              <p className="text-xs font-bold text-amber-900">
                Outstanding before these results can go to the Registrar ({data.outstanding!.reduce((n, t) => n + t.courses.length, 0)} course sheet(s))
              </p>
              <ul className="space-y-1 text-[11px] text-slate-800">
                {data.outstanding!.map((t) => (
                  <li key={t.teacherName}>
                    <span className="font-bold">{t.teacherName}:</span>{' '}
                    {t.courses.map((c) => `${c.subjectName} (${c.sectionName}) — ${c.problem}`).join('; ')}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Course sheets of the class: teacher and approval stage. */}
          <details className="border border-slate-200 rounded-lg" open={incompleteCount > 0}>
            <summary className="cursor-pointer px-3 py-2 text-xs font-bold text-slate-800">
              Course mark sheets ({data.courseSheets.length}) — {data.courseSheets.filter((c) => c.stage !== 'DepartmentApproved' && c.stage !== 'GradeApproved' && c.stage !== 'Published').length} not yet approved by the Department Head
            </summary>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="py-2 px-3">Section</th>
                    <th className="py-2 px-3">Course</th>
                    <th className="py-2 px-3">Teacher</th>
                    <th className="py-2 px-3">Students</th>
                    <th className="py-2 px-3">Stage</th>
                    {mode === 'gradehead' && <th className="py-2 px-3">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.courseSheets.map((c) => (
                    <tr key={`${c.sectionId}|${c.subjectId}`}>
                      <td className="py-1.5 px-3">{c.sectionName}</td>
                      <td className="py-1.5 px-3 font-semibold">{c.subjectName}</td>
                      <td className="py-1.5 px-3">{c.teacherName ?? 'No teacher assigned'}</td>
                      <td className="py-1.5 px-3">{c.students}</td>
                      <td className="py-1.5 px-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${STAGE_STYLE[c.stage]}`}>{STAGE_TEXT[c.stage]}</span>
                        {(c.studentsWithIssues ?? 0) > 0 && (
                          <span className="ml-1 px-2 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-800">
                            {c.studentsWithIssues} incomplete line(s)
                          </span>
                        )}
                      </td>
                      {mode === 'gradehead' && (
                        <td className="py-1.5 px-3">
                          {c.sheetStatus === 'SubjectApproved' && c.markSubmissionId ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void returnSheet(c.markSubmissionId!, `${c.subjectName} (${c.sectionName})`)}
                              className="text-[10px] font-bold text-rose-700 hover:underline disabled:opacity-50"
                            >
                              Return to Department Head
                            </button>
                          ) : (
                            <span className="text-[10px] text-slate-400">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>

          <div className="flex items-center justify-between gap-3">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student"
              aria-label="Search students"
              className="max-w-xs h-8 text-xs"
            />
            <span className="text-[11px] text-slate-500">Cells: course total /100 · T = Test, A = Assignment, F = Final (/60)</span>
          </div>

          {data.columns.length === 0 ? (
            <p className="text-xs text-slate-500">No students of this class are registered in any course for this semester.</p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs" data-testid="consolidated-table">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="py-2 px-2">Rank</th>
                    <th className="py-2 px-2">Student</th>
                    {!sectionId && <th className="py-2 px-2">Section</th>}
                    {columnsInView.map((c) => (
                      <th key={c.subjectId} className="py-2 px-2 text-right whitespace-nowrap" title={c.name}>
                        {c.name}
                      </th>
                    ))}
                    <th className="py-2 px-2 text-right">Total</th>
                    <th className="py-2 px-2 text-right">Average</th>
                    <th className="py-2 px-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {drawnRows.map((s) => (
                    <tr key={s.studentEnrollmentId} className={s.complete ? '' : 'bg-amber-50/40'}>
                      <td className="py-1.5 px-2 font-bold text-[#0B1843]">{s.rank ?? '—'}</td>
                      <td className="py-1.5 px-2">
                        <p className="font-semibold text-slate-900">{s.studentName}</p>
                        <p className="text-[10px] font-mono text-slate-500">{s.studentCode}</p>
                      </td>
                      {!sectionId && <td className="py-1.5 px-2">{s.sectionName ?? '—'}</td>}
                      {columnsInView.map((c) => {
                        const cell = s.cells[c.subjectId];
                        if (!cell) return <td key={c.subjectId} className="py-1.5 px-2 text-right text-slate-300">n/a</td>;
                        return (
                          <td key={c.subjectId} className="py-1.5 px-2 text-right align-top">
                            {cell.total !== null ? (
                              <>
                                <span className={`font-mono font-bold ${cell.issues?.length ? 'text-red-700' : ''}`} title={cell.issues?.join('\n')}>
                                  {fmt(cell.total)}
                                  {cell.issues?.length ? ' !' : ''}
                                </span>
                                <span className="block text-[9px] text-slate-500 font-mono">
                                  T{fmt(cell.test)} A{fmt(cell.assignment)} F{fmt(cell.finalExam)}
                                </span>
                              </>
                            ) : (
                              <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${STAGE_STYLE[cell.status]}`}>{STAGE_TEXT[cell.status]}</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="py-1.5 px-2 text-right font-mono font-bold">
                        {s.totalMarks !== null ? `${fmt(s.totalMarks)} / ${s.maxMarks}` : '—'}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono">{fmt(s.average)}</td>
                      <td className="py-1.5 px-2">
                        {rowStatus(s) === 'Complete' ? (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-100 text-emerald-800">Complete</span>
                        ) : (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${rowStatus(s) === 'NeedsReview' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-900'}`}
                            title={[...s.missingCourses.map((m) => `${m.subjectName}: ${STAGE_TEXT[m.status]}`), ...(s.issues ?? [])].join('\n')}
                          >
                            {rowStatus(s) === 'NeedsReview' ? 'Needs review' : `Incomplete (${s.missingCourses.length})`}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Section action: forward (Head of Grade) or publish (Registrar). */}
          {!sectionId ? (
            <p className="text-xs text-slate-600">
              Choose a section to {mode === 'gradehead' ? 'approve and forward its results to the Registrar' : 'finalize and publish its results'}.
            </p>
          ) : readiness ? (
            <div className="border-t border-slate-100 pt-3 space-y-2 text-xs">
              <p className="text-slate-700">
                {sectionLabel(readiness.sectionName)}: {readiness.completeStudents} of {readiness.students} students complete ·{' '}
                {readiness.sheetsNotReady} course sheet(s) not yet approved by the Department Head · {readiness.sheetsAwaitingHeadOfGrade} waiting for the
                Head of Grade · {readiness.sheetsWithRegistrar} with the Registrar · {readiness.sheetsPublished} published
              </p>
              {mode === 'gradehead' ? (
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    value={comments}
                    onChange={(e) => setComments(e.target.value)}
                    placeholder="Note for the Registrar (optional)"
                    className="text-xs h-9"
                  />
                  <Button
                    onClick={forward}
                    disabled={busy || !readiness.readyToForward}
                    className="bg-[#0B1843] text-white text-xs font-bold whitespace-nowrap"
                  >
                    <Send className="w-4 h-4 mr-1" /> Approve and forward to Registrar
                  </Button>
                </div>
              ) : (
                <Button
                  onClick={publish}
                  disabled={busy || !readiness.readyToPublish}
                  className="bg-[#0B1843] text-white text-xs font-bold"
                >
                  <Send className="w-4 h-4 mr-1" /> Finalize and publish section results
                </Button>
              )}
              {mode === 'gradehead' && !readiness.readyToForward && (
                <p className="text-[11px] text-slate-500">
                  {readiness.completeStudents < readiness.students
                    ? 'Forwarding is available once every student has every course approved by the Department Head.'
                    : 'Nothing is waiting for you in this section.'}
                </p>
              )}
              {mode === 'registrar' && !readiness.readyToPublish && (
                <p className="text-[11px] text-slate-500">
                  {readiness.sheetsPublished > 0 && readiness.sheetsWithRegistrar === 0 && readiness.sheetsAwaitingHeadOfGrade === 0 && readiness.sheetsNotReady === 0
                    ? 'This section is already published.'
                    : 'Publishing is available once the Head of Grade has approved every course of the section.'}
                </p>
              )}
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}
