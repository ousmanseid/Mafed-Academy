'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Loader2, Printer, RefreshCw, Search } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';

/**
 * One academic-year results table: subjects as rows, First Semester, Second Semester and Average as columns,
 * with totals, averages and ranks underneath. The numbers are calculated on the server from the marks the
 * teachers submitted, the Registrar's published results and previous-school records; nothing is computed here.
 */

type CellState = 'published' | 'pending_approval' | 'previous_school' | 'missing' | 'not_registered';
interface YearCell {
  value: number | null;
  state: CellState;
  origin: 'mafed' | 'previous_school' | null;
  source?: { score: number; maxMarks: number; schoolName: string | null } | null;
}
interface SemesterSummary {
  total: number | null;
  average: number | null;
  subjects: number;
  entered: number;
  complete: boolean;
  gradeRank: number | null;
  sectionRank: number | null;
  includesPreviousSchool: boolean;
}
export interface YearStudentRow {
  enrollmentId: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  sectionId: string | null;
  sectionName: string | null;
  subjects: Array<{ subjectId: string; s1: YearCell; s2: YearCell; average: number | null }>;
  semester1: SemesterSummary;
  semester2: SemesterSummary;
  yearly: { total: number | null; average: number | null; complete: boolean; gradeRank: number | null; sectionRank: number | null };
}
interface SubjectMeta {
  subjectId: string;
  code: string;
  name: string;
}
interface ClassTable {
  academicYearId: string;
  academicYearName: string | null;
  gradeId: string;
  gradeName: string | null;
  includesPending: boolean;
  subjects: SubjectMeta[];
  students: YearStudentRow[];
  gradeCohortSize: number;
  sectionId: string | null;
  sections: Array<{ id: string; name: string; students: number; gradeId?: string; gradeName?: string | null }>;
  generatedAt: string;
}

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? null : Number.isInteger(n) ? String(n) : n.toFixed(2));
const dash = <span className="text-slate-300">—</span>;

function CellView({ cell }: { cell: YearCell }) {
  if (cell.state === 'not_registered') return <span className="text-slate-300" title="Not registered this semester">n/a</span>;
  if (cell.value === null) return <span className="text-amber-600 text-[10px] font-semibold" title="Not yet received">pending</span>;
  const title =
    cell.state === 'previous_school'
      ? `Previous school${cell.source?.schoolName ? ` (${cell.source.schoolName})` : ''}: ${fmt(cell.source?.score)} / ${fmt(cell.source?.maxMarks)}`
      : cell.state === 'pending_approval'
        ? 'Received from the teacher; not yet approved by the Registrar'
        : 'Approved by the Registrar';
  return (
    <span title={title} className="inline-flex items-center gap-1">
      <span className={cell.state === 'pending_approval' ? 'text-amber-800' : ''}>{fmt(cell.value)}</span>
      {cell.state === 'previous_school' && <span className="text-[9px] px-1 rounded bg-amber-100 text-amber-900 font-bold">PREV</span>}
      {cell.state === 'pending_approval' && <span className="text-[9px] px-1 rounded bg-amber-50 text-amber-700 font-bold">UNAPPROVED</span>}
    </span>
  );
}

function rankText(rank: number | null, of: number | null) {
  if (rank === null) return null;
  return of ? `${rank} / ${of}` : String(rank);
}

/** One student's subject × semester table with totals, averages and ranks. */
export function StudentYearTable({
  row,
  subjects,
  sectionSize,
  gradeSize,
}: {
  row: YearStudentRow;
  subjects: SubjectMeta[];
  sectionSize: number | null;
  gradeSize: number | null;
}) {
  const byId = new Map(subjects.map((s) => [s.subjectId, s]));
  const anyPrevious = row.subjects.some((s) => s.s1.origin === 'previous_school' || s.s2.origin === 'previous_school');
  const anyPending = row.subjects.some((s) => s.s1.state === 'pending_approval' || s.s2.state === 'pending_approval');
  const summaryCell = (sum: SemesterSummary, key: 'total' | 'average') =>
    sum.complete ? fmt(sum[key]) : sum.entered > 0 ? <span className="text-[10px] text-amber-700">{sum.entered}/{sum.subjects} subjects</span> : dash;
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <table className="w-full text-xs" data-testid="year-results-table">
          <thead className="text-[10px] uppercase tracking-wide text-slate-500 bg-slate-50">
            <tr>
              <th className="py-1.5 px-2 text-left">Subject</th>
              <th className="py-1.5 px-2 text-right">First Semester</th>
              <th className="py-1.5 px-2 text-right">Second Semester</th>
              <th className="py-1.5 px-2 text-right">Average</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {row.subjects.map((s) => (
              <tr key={s.subjectId}>
                <td className="py-1.5 px-2 font-medium text-slate-800">{byId.get(s.subjectId)?.name ?? 'Subject'}</td>
                <td className="py-1.5 px-2 text-right font-mono"><CellView cell={s.s1} /></td>
                <td className="py-1.5 px-2 text-right font-mono"><CellView cell={s.s2} /></td>
                <td className="py-1.5 px-2 text-right font-mono font-bold">{fmt(s.average) ?? dash}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-slate-300 font-mono">
            <tr>
              <td className="py-1.5 px-2 font-sans font-bold text-slate-700">Total</td>
              <td className="py-1.5 px-2 text-right">{summaryCell(row.semester1, 'total')}</td>
              <td className="py-1.5 px-2 text-right">{summaryCell(row.semester2, 'total')}</td>
              <td className="py-1.5 px-2 text-right font-bold">{row.yearly.complete ? fmt(row.yearly.total) : dash}</td>
            </tr>
            <tr>
              <td className="py-1.5 px-2 font-sans font-bold text-slate-700">Average</td>
              <td className="py-1.5 px-2 text-right">{summaryCell(row.semester1, 'average')}</td>
              <td className="py-1.5 px-2 text-right">{summaryCell(row.semester2, 'average')}</td>
              <td className="py-1.5 px-2 text-right font-bold">{row.yearly.complete ? fmt(row.yearly.average) : dash}</td>
            </tr>
            <tr>
              <td className="py-1.5 px-2 font-sans font-bold text-slate-700">Rank in section</td>
              <td className="py-1.5 px-2 text-right">{rankText(row.semester1.sectionRank, sectionSize) ?? dash}</td>
              <td className="py-1.5 px-2 text-right">{rankText(row.semester2.sectionRank, sectionSize) ?? dash}</td>
              <td className="py-1.5 px-2 text-right font-bold">{rankText(row.yearly.sectionRank, sectionSize) ?? dash}</td>
            </tr>
            <tr>
              <td className="py-1.5 px-2 font-sans font-bold text-slate-700">Rank in grade</td>
              <td className="py-1.5 px-2 text-right">{rankText(row.semester1.gradeRank, gradeSize) ?? dash}</td>
              <td className="py-1.5 px-2 text-right">{rankText(row.semester2.gradeRank, gradeSize) ?? dash}</td>
              <td className="py-1.5 px-2 text-right font-bold">{rankText(row.yearly.gradeRank, gradeSize) ?? dash}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-[10px] text-slate-500 leading-relaxed">
        Each mark is out of 100. Totals, averages and ranks appear once every subject of the semester has a result; the Average
        column is the mean of both semesters.
        {anyPrevious && ' PREV marks come from the previous school, on its original 100-point scale; a semester with previous-school marks is not ranked against MAFED students.'}
        {anyPending && ' UNAPPROVED marks were received from teachers but the Registrar has not approved them yet.'}
      </p>
    </div>
  );
}

/** The signed-in student's (or a guardian's / staff member's chosen student's) year results. */
export function StudentYearResults({ studentId }: { studentId?: string }) {
  const [yearId, setYearId] = useState<string>('');
  const [data, setData] = useState<{
    years: Array<{ id: string; name: string | null; isCurrent: boolean }>;
    table: { academicYearName: string | null; gradeName: string | null; subjects: SubjectMeta[]; student: YearStudentRow | null; sectionSize: number; gradeCohortSize: number } | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    const q = new URLSearchParams();
    if (studentId) q.set('studentId', studentId);
    if (yearId) q.set('academicYearId', yearId);
    try {
      const res = await fetch(`/api/v1/students/me/year-results${q.size ? `?${q}` : ''}`, { cache: 'no-store' });
      const body = await res.json().catch(() => null);
      if (mine !== seq.current) return;
      if (!res.ok) throw new Error(body?.error?.message || 'Results could not be loaded.');
      setData(body?.data ?? null);
      setError(null);
    } catch (err) {
      if (mine === seq.current) setError((err as Error).message);
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [studentId, yearId]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);
  // A Registrar approval publishes results: the table refills without a reload.
  useRealtimeSync(['results', 'registrar', 'students'], () => void load());

  if (loading && !data) return <p className="text-xs text-slate-500 py-3 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading results…</p>;
  if (error && !data) {
    return (
      <p className="text-xs text-rose-700 flex items-center gap-2">
        {error}
        <button type="button" className="underline" onClick={() => void load()}>Retry</button>
      </p>
    );
  }
  const t = data?.table;
  return (
    <div className="space-y-3" data-testid="student-year-results">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-600">
          {t ? <><strong className="text-slate-900">{t.gradeName}</strong> · {t.academicYearName}{t.student?.sectionName ? ` · Section ${t.student.sectionName}` : ''}</> : 'No enrollment found.'}
        </div>
        {data && data.years.length > 1 && (
          <select
            aria-label="Academic year"
            className="text-xs border border-slate-200 rounded px-2 py-1 bg-white"
            value={yearId}
            onChange={(e) => setYearId(e.target.value)}
            data-print-hide
          >
            <option value="">Current year</option>
            {data.years.map((y) => (
              <option key={y.id} value={y.id}>{y.name}{y.isCurrent ? ' (current)' : ''}</option>
            ))}
          </select>
        )}
      </div>
      {t?.student && t.student.subjects.length > 0 ? (
        <StudentYearTable row={t.student} subjects={t.subjects} sectionSize={t.sectionSize} gradeSize={t.gradeCohortSize} />
      ) : (
        t && <p className="text-xs text-slate-500">No approved results or registered subjects for this year yet.</p>
      )}
    </div>
  );
}

type ClassMode = 'gradehead' | 'registrar' | 'teacher';

/**
 * A class's year results for staff: the section roster with each student's semester totals, averages and ranks;
 * opening a student shows their subject table. Head of Grade and Registrar also see marks received but not yet
 * approved; a teacher sees only the sections and subjects they teach.
 */
export function ClassYearResults({ mode, grades }: { mode: ClassMode; grades?: Array<{ id: string; name: string }> }) {
  const [gradeId, setGradeId] = useState<string>(grades?.[0]?.id ?? '');
  const [sectionId, setSectionId] = useState<string>('');
  const [yearId, setYearId] = useState<string>('');
  const [table, setTable] = useState<ClassTable | null>(null);
  const [years, setYears] = useState<Array<{ id: string; name: string | null; isCurrent: boolean }>>([]);
  const [gradeOptions, setGradeOptions] = useState<Array<{ id: string; name: string }>>(grades ?? []);
  const [teacherSections, setTeacherSections] = useState<Array<{ id: string; name: string; gradeName: string | null }>>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    if (!gradeId && grades?.[0]) setGradeId(grades[0].id);
  }, [grades, gradeId]);

  const load = useCallback(async () => {
    if (mode === 'registrar' && !gradeId) return;
    const mine = ++seq.current;
    const q = new URLSearchParams();
    if (yearId) q.set('academicYearId', yearId);
    if (sectionId) q.set('sectionId', sectionId);
    if (gradeId && mode !== 'teacher') q.set('gradeId', gradeId);
    const url = mode === 'registrar' ? '/api/v1/registrar/results/year' : mode === 'gradehead' ? '/api/v1/gradehead/year-results' : '/api/v1/teacher/year-results';
    try {
      const res = await fetch(`${url}?${q}`, { cache: 'no-store' });
      const body = await res.json().catch(() => null);
      if (mine !== seq.current) return;
      if (!res.ok) throw new Error(body?.error?.message || 'Results could not be loaded.');
      const data = body?.data ?? body;
      const valid = (t: any): boolean => Boolean(t) && Array.isArray(t.students) && Array.isArray(t.subjects);
      if (mode === 'teacher') {
        setTeacherSections(Array.isArray(data?.sections) ? data.sections : []);
        setTable(valid(data?.table) ? data.table : null);
      } else {
        if (!valid(data)) throw new Error('The results could not be read.');
        setTable(data);
        setYears(data.years ?? []);
        if (mode === 'gradehead' && Array.isArray(data.grades)) setGradeOptions(data.grades);
      }
      setError(null);
    } catch (err) {
      if (mine === seq.current) setError((err as Error).message);
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [mode, gradeId, sectionId, yearId]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);
  // Teacher submissions, Department Head / Head of Grade approvals and Registrar publication refresh the table.
  useRealtimeSync(['academics', 'results', 'registrar'], () => void load());

  const students = useMemo(() => {
    const all = table?.students ?? [];
    const term = search.trim().toLowerCase();
    const filtered = term ? all.filter((s) => s.studentName.toLowerCase().includes(term) || s.studentCode.toLowerCase().includes(term)) : all;
    // Highest yearly (else latest complete semester) average first; students without results keep name order.
    const key = (r: YearStudentRow) => r.yearly.sectionRank ?? r.semester2.sectionRank ?? r.semester1.sectionRank ?? Number.MAX_SAFE_INTEGER;
    return [...filtered].sort((a, b) => key(a) - key(b) || a.studentName.localeCompare(b.studentName));
  }, [table, search]);
  const sectionSize = table?.students.length ?? 0;
  const complete1 = (table?.students ?? []).filter((s) => s.semester1.complete).length;
  const complete2 = (table?.students ?? []).filter((s) => s.semester2.complete).length;
  const sectionOptions = mode === 'teacher' ? teacherSections.map((s) => ({ id: s.id, name: `${s.gradeName ?? ''} ${s.name}`.trim() })) : (table?.sections ?? []).map((s) => ({ id: s.id, name: s.name }));

  return (
    <Card className="p-5 bg-white border-slate-200 shadow-sm space-y-4" data-testid="class-year-results">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Academic Year Results — First Semester, Second Semester, Average</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {table ? `${table.gradeName ?? ''} · ${table.academicYearName ?? ''}` : ''}
            {table && ` · ${sectionSize} students · Semester 1 complete for ${complete1}, Semester 2 complete for ${complete2}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2" data-print-hide>
          {mode !== 'teacher' && gradeOptions.length > 1 && (
            <select aria-label="Grade" className="text-xs border border-slate-200 rounded px-2 py-1 bg-white" value={gradeId} onChange={(e) => { setGradeId(e.target.value); setSectionId(''); }}>
              {gradeOptions.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          )}
          {sectionOptions.length > 0 && (
            <select aria-label="Section" className="text-xs border border-slate-200 rounded px-2 py-1 bg-white" value={sectionId || table?.sectionId || ''} onChange={(e) => setSectionId(e.target.value)}>
              {mode === 'registrar' && <option value="">All sections</option>}
              {sectionOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
          {years.length > 1 && (
            <select aria-label="Academic year" className="text-xs border border-slate-200 rounded px-2 py-1 bg-white" value={yearId} onChange={(e) => setYearId(e.target.value)}>
              <option value="">Current year</option>
              {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
            </select>
          )}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2 top-1.5 text-slate-400" />
            <input aria-label="Find student" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or ID" className="text-xs border border-slate-200 rounded pl-7 pr-2 py-1 w-36" />
          </div>
          <button type="button" onClick={() => { setLoading(true); void load(); }} className="text-xs inline-flex items-center gap-1 text-slate-600 hover:text-slate-900">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button type="button" onClick={() => window.print()} className="text-xs inline-flex items-center gap-1 text-slate-600 hover:text-slate-900">
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
        </div>
      </div>

      {error && <p className="text-xs text-rose-700">{error}</p>}
      {loading && !table && <p className="text-xs text-slate-500 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading results…</p>}
      {!loading && mode === 'teacher' && !table && !error && <p className="text-xs text-slate-500">You have no teaching assignments this year.</p>}

      {table && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-[10px] uppercase tracking-wide text-slate-500 bg-slate-50">
              <tr>
                <th className="py-1.5 px-2 text-left">Student</th>
                {mode === 'registrar' && !table.sectionId && <th className="py-1.5 px-2 text-left">Section</th>}
                <th className="py-1.5 px-2 text-right">Sem. 1 total</th>
                <th className="py-1.5 px-2 text-right">Sem. 1 avg</th>
                <th className="py-1.5 px-2 text-right">Sem. 1 rank</th>
                <th className="py-1.5 px-2 text-right">Sem. 2 total</th>
                <th className="py-1.5 px-2 text-right">Sem. 2 avg</th>
                <th className="py-1.5 px-2 text-right">Sem. 2 rank</th>
                <th className="py-1.5 px-2 text-right">Year avg</th>
                <th className="py-1.5 px-2 text-right">Year rank</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {students.map((s) => {
                const isOpen = open === s.enrollmentId;
                const partial = (x: SemesterSummary) => (x.complete ? null : x.entered > 0 ? `${x.entered}/${x.subjects}` : null);
                return (
                  <React.Fragment key={s.enrollmentId}>
                    <tr className="hover:bg-slate-50 cursor-pointer" onClick={() => setOpen(isOpen ? null : s.enrollmentId)}>
                      <td className="py-1.5 px-2">
                        <span className="inline-flex items-center gap-1">
                          {isOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                          <span className="font-medium text-slate-900">{s.studentName}</span>
                          <span className="text-[10px] font-mono text-slate-500">{s.studentCode}</span>
                        </span>
                      </td>
                      {mode === 'registrar' && !table.sectionId && <td className="py-1.5 px-2">{s.sectionName ?? '—'}</td>}
                      <td className="py-1.5 px-2 text-right font-mono">{fmt(s.semester1.total) ?? <span className="text-[10px] text-amber-700">{partial(s.semester1) ?? '—'}</span>}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{fmt(s.semester1.average) ?? dash}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{s.semester1.sectionRank ?? dash}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{fmt(s.semester2.total) ?? <span className="text-[10px] text-amber-700">{partial(s.semester2) ?? '—'}</span>}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{fmt(s.semester2.average) ?? dash}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{s.semester2.sectionRank ?? dash}</td>
                      <td className="py-1.5 px-2 text-right font-mono font-bold">{fmt(s.yearly.average) ?? dash}</td>
                      <td className="py-1.5 px-2 text-right font-mono font-bold">{s.yearly.sectionRank ?? dash}</td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={mode === 'registrar' && !table.sectionId ? 10 : 9} className="bg-slate-50 px-4 py-3">
                          <StudentYearTable
                            row={s}
                            subjects={table.subjects}
                            sectionSize={(table.students.filter((x) => x.sectionId === s.sectionId)).length}
                            gradeSize={table.gradeCohortSize}
                          />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
              {students.length === 0 && (
                <tr><td colSpan={10} className="py-4 text-center text-slate-500">No students match.</td></tr>
              )}
            </tbody>
          </table>
          <p className="text-[10px] text-slate-500 mt-2">
            Ranks shown are within the section; open a student for the grade rank. Totals and ranks appear only when every registered subject of the semester has a result.
            {table.includesPending && ' Marks received from teachers but not yet approved by the Registrar are included and marked UNAPPROVED.'}
          </p>
        </div>
      )}
    </Card>
  );
}
