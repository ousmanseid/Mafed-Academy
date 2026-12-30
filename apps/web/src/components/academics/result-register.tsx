'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FilterBar, useFilters } from '@/components/ui/filter-bar';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { ResultSignatureBlock, useSignatures, type ResultSignatures } from '@/components/signatures/signature-block';
import { showThenRefresh } from '@/lib/client-cache';
import { downloadCsv } from '@/lib/export-csv';
import { toast } from '@/lib/toast';
import { ResultSummaryRows, StudentYearTable, SUMMARY_ROWS, averageNote, fmt, MarkValue, type YearCell, type YearStudentRow } from './year-results-table';
import { SemesterWorkflowPanel, type SemesterWorkflowBlock } from './semester-workflow-panel';
import { DecisionBadge, OutcomeBadge, approvalLabel, decisionLabel, type ResultOutcome } from './outcome-badge';
import { SchoolStamp } from '@/components/signatures/school-stamp';

interface RegisterInfo {
  id: string;
  academicYearId: string;
  academicYearName: string;
  isCurrentYear: boolean;
  gradeId: string;
  gradeName: string;
  students: number;
}

type RegisterMode = 'registrar' | 'gradehead' | 'teacher' | 'director';

interface RegisterRow extends YearStudentRow {
  previousSchool: { names: string[] } | null;
  outcome: ResultOutcome;
  promotionStatus: string;
  decisionStatus?: string;
  mathematicsAverage: number | null;
  passMark: number;
  waitingFor: string[];
}

interface Subject {
  subjectId: string;
  code: string;
  name: string;
}

interface RegisterData {
  registers: RegisterInfo[];
  register: RegisterInfo | null;
  subjects: Subject[];
  allSubjects?: Subject[];
  mathSubjectIds?: string[];
  sections: Array<{ id: string; name: string; students: number }>;
  rows: RegisterRow[];
  total: number;
  page: number;
  pageSize: number;
  semesters?: { semester1: SemesterWorkflowBlock; semester2: SemesterWorkflowBlock } | null;
  /** The reader (a teacher) sees only the subjects they teach; totals and ranks still cover every subject. */
  subjectsLimited?: boolean;
  summary: { students: number; passed: number; failed: number; pending: number; published: number } | null;
}

const num = (n: number | null | undefined) => fmt(n) ?? '–';
const publicationText = (s?: string) =>
  s === 'Published' ? 'Published' : s === 'PreviousSchool' ? 'Previous school' : s === 'GradeApproved' ? 'With Registrar' : 'Not published';

/** A subject passes at the pass mark; Mathematics must be above 50, as promotion requires. */
const subjectOutcome = (average: number | null, passMark: number, isMath: boolean): ResultOutcome =>
  average === null ? 'Pending' : (isMath ? average > 50 : average >= passMark) ? 'Pass' : 'Fail';

const START = { register: '', section: '', subject: '', semester: '', outcome: '', publication: '', sort: '', search: '' };
const VIEWS = [
  { value: 'subjects', label: 'By subject' },
  { value: 'students', label: 'One line per student' },
] as const;
type View = (typeof VIEWS)[number]['value'];

/** The semester whose approval is under way: the chosen one, else Semester 2 once its marks move, else Semester 1. */
function activeSemester(data: RegisterData | null, chosen: string): SemesterWorkflowBlock | null {
  if (!data?.semesters) return null;
  const { semester1: s1, semester2: s2 } = data.semesters;
  if (chosen === '1') return s1;
  if (chosen === '2') return s2;
  return s2.deptApprovedCount > 0 || s2.gradeApprovedCount > 0 || (s1.publicationStatus === 'Published' && s2.totalCourses > 0) ? s2 : s1;
}

/**
 * The academic result register of one grade and academic year, the one results screen of the Registrar, the Head of
 * Grade and teachers. By subject: one results table per student (Semester 1, Semester 2, Annual Average, total and rank).
 * One line per student: averages, result, promotion and publication. What a role may see is decided by the API.
 */
export function ResultRegister({ mode }: { mode: RegisterMode }) {
  const [page, setPage] = useState(1);
  const filters = useFilters(START, () => setPage(1));
  const [view, setView] = useState<View>('subjects');
  const [showMarks, setShowMarks] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [data, setData] = useState<RegisterData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [printRows, setPrintRows] = useState<RegisterRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const f = filters.applied;

  const urlFor = useCallback(
    (pageNo: number, pageSize: number) => {
      const q = new URLSearchParams();
      const [year, grade] = f.register.split('|');
      if (year) q.set('academicYearId', year);
      if (grade) q.set('gradeId', grade);
      if (f.section) q.set('sectionId', f.section);
      if (f.subject) q.set('subjectId', f.subject);
      if (f.semester) q.set('semester', f.semester);
      if (f.outcome) q.set('outcome', f.outcome);
      if (f.publication) q.set('publication', f.publication);
      if (f.sort) q.set('sort', f.sort);
      if (f.search.trim()) q.set('q', f.search.trim());
      if (pageNo > 1) q.set('page', String(pageNo));
      q.set('pageSize', String(pageSize));
      return `/api/v1/${mode === 'director' ? 'registrar' : mode}/registers?${q}`;
    },
    [f, mode],
  );
  // A student takes about ten lines in the subject view.
  const url = useMemo(() => urlFor(page, view === 'subjects' && !f.subject ? 10 : 25), [urlFor, page, view, f.subject]);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    const res = await showThenRefresh<any>(
      url,
      (body) => {
        const next = body?.data ?? body;
        if (mine !== seq.current || !Array.isArray(next?.rows)) return;
        setData(next);
        setError(null);
        setLoading(false);
      },
      { fresh: true, fallbackError: 'The result register could not be loaded.' },
    );
    if (mine !== seq.current) return;
    if (!res.ok) setError(res.error || 'The result register could not be loaded.');
    setLoading(false);
  }, [url]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);
  useRealtimeSync(['results', 'academics', 'registrar', 'students'], () => void load());

  const chosenKey = f.register || (data?.register ? `${data.register.academicYearId}|${data.register.gradeId}` : '');
  const pages = data ? Math.max(1, Math.ceil(data.total / Math.max(1, data.pageSize))) : 1;
  const showS1 = f.semester !== '2';
  const showS2 = f.semester !== '1';
  const showYear = !f.semester;
  const workflow = activeSemester(data, f.semester);
  const sectionId = f.section || (data?.sections.length === 1 ? data.sections[0]!.id : '');
  const stats: Array<[string, number]> = data?.summary
    ? [['Students', data.summary.students], ['Promoted', data.summary.passed], ['Not promoted', data.summary.failed], ['Not decided', data.summary.pending], ['Published', data.summary.published]]
    : [];

  const signatures = useSignatures<ResultSignatures>(
    data?.register ? `register?academicYearId=${data.register.academicYearId}&gradeId=${data.register.gradeId}${sectionId ? `&sectionId=${sectionId}` : ''}` : null,
  );

  // The whole list is drawn for printing only; the page on screen comes back afterwards.
  useEffect(() => {
    if (!printRows) return;
    const done = () => setPrintRows(null);
    window.addEventListener('afterprint', done);
    const t = setTimeout(() => window.print(), 100);
    return () => {
      clearTimeout(t);
      window.removeEventListener('afterprint', done);
    };
  }, [printRows]);
  const printAll = async () => {
    setExporting(true);
    try {
      setPrintRows(await allRows());
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setExporting(false);
    }
  };

  /** Every student that matches the filters, not only the page on screen. */
  const allRows = async () => {
    const rows: RegisterRow[] = [];
    for (let p = 1, last = 1; p <= last; p++) {
      const res = await fetch(urlFor(p, 200), { credentials: 'include' });
      const body = await res.json().catch(() => null);
      const part: RegisterData | null = body?.data ?? body;
      if (!res.ok || !Array.isArray(part?.rows)) throw new Error(body?.error?.message || 'The register could not be read.');
      rows.push(...part!.rows);
      last = Math.ceil(part!.total / Math.max(1, part!.pageSize));
    }
    return rows;
  };
  const exportCsv = async () => {
    if (!data?.register) return;
    setExporting(true);
    try {
      const rows = await allRows();
      const names = new Map((data.allSubjects ?? data.subjects).map((s) => [s.subjectId, s.name]));
      downloadCsv(`results-${data.register.gradeName}-${data.register.academicYearName}.csv`, ['Student', 'Student ID', 'Section', 'Subject', ...(showS1 ? ['Semester 1'] : []), ...(showS2 ? ['Semester 2'] : []), ...(showYear ? ['Annual Average', 'Status'] : []), 'Academic decision', 'Approval'],
        rows.flatMap((r) => {
          const who = [r.studentName, r.studentCode, r.sectionName ?? ''];
          const line = (label: string, s1: unknown, s2: unknown, year: unknown, status: string) =>
            [...who, label, ...(showS1 ? [s1] : []), ...(showS2 ? [s2] : []), ...(showYear ? [year, status] : []), decisionLabel(r.outcome, r.promotionStatus), approvalLabel(r.promotionStatus, r.decisionStatus)] as Array<string | number | null>;
          const prev1 = r.semester1.previousSchool;
          const prev2 = r.semester2.previousSchool;
          return [
            ...r.subjects.map((s) => line(names.get(s.subjectId) ?? '', s.s1.source?.score ?? s.s1.value, s.s2.source?.score ?? s.s2.value, s.average, subjectOutcome(s.average, r.passMark, Boolean(data.mathSubjectIds?.includes(s.subjectId))))),
            ...(f.subject
              ? []
              : [
                  line('TOTAL', prev1?.total ?? r.semester1.total, prev2?.total ?? r.semester2.total, r.yearly.total, ''),
                  line('AVERAGE', prev1?.average ?? r.semester1.average, prev2?.average ?? r.semester2.average, r.yearly.average, ''),
                  line('RANK in section', prev1 ? prev1.rank : r.semester1.sectionRank, prev2 ? prev2.rank : r.semester2.sectionRank, r.yearly.sectionRank, ''),
                ]),
          ];
        }),
      );
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const empty = (
    <tr>
      <td colSpan={99} className="mid py-10 text-slate-500">
        {loading ? 'Loading the register…' : filters.active ? 'No student matches these filters.' : 'This register has no students yet.'}
      </td>
    </tr>
  );

  return (
    <Card className="p-5 bg-white border-slate-200 space-y-4" data-testid="result-register">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-base font-bold text-slate-900">
          {data?.register ? `${data.register.gradeName} · ${data.register.academicYearName}` : 'Academic result register'}
        </h2>
        <div className="flex min-w-0 flex-wrap items-end gap-2" data-print-hide>
          <label className="min-w-0 max-w-full text-[11px] font-semibold text-slate-600">
            <span className="block mb-1">Academic year and grade</span>
            <select
              className="h-9 min-w-[7rem] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900"
              value={chosenKey}
              onChange={(e) => {
                // Sections and subjects belong to the register that was open.
                filters.set('section', '');
                filters.set('subject', '');
                filters.set('register', e.target.value);
              }}
            >
              {(data?.registers ?? []).map((r) => (
                <option key={r.id} value={`${r.academicYearId}|${r.gradeId}`}>
                  {r.academicYearName} · {r.gradeName} ({r.students} students)
                </option>
              ))}
            </select>
          </label>
          <label className="text-[11px] font-semibold text-slate-600">
            <span className="block mb-1">View</span>
            <select
              className="h-9 min-w-[7rem] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900"
              value={view}
              onChange={(e) => {
                setPage(1);
                setView(e.target.value as View);
              }}
            >
              {VIEWS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
            </select>
          </label>
          <Button variant="outline" size="sm" className="h-9 text-xs" disabled={exporting || !data?.total} onClick={() => void exportCsv()}>
            <Download className="w-3.5 h-3.5 mr-1" /> {exporting ? 'Exporting…' : 'Export'}
          </Button>
          <Button variant="outline" size="sm" className="h-9 text-xs" disabled={exporting || !data?.total} title="Every student that matches, with the signatures. Choose “Save as PDF” to keep a file." onClick={() => void printAll()}>
            <Printer className="w-3.5 h-3.5 mr-1" /> Print or save PDF
          </Button>
        </div>
      </div>

      <FilterBar
        filters={filters}
        resultCount={data?.total}
        className="bg-slate-50"
        fields={[
          { id: 'search', type: 'search', label: 'Student', placeholder: 'Name or student ID' },
          { id: 'section', type: 'select', label: 'Section', options: (data?.sections ?? []).map((s) => ({ value: s.id, label: s.name })) },
          { id: 'subject', type: 'select', label: 'Subject', options: (data?.allSubjects ?? []).map((s) => ({ value: s.subjectId, label: s.name })) },
          { id: 'semester', type: 'select', label: 'Semester', allLabel: 'Whole year', options: [{ value: '1', label: 'Semester 1' }, { value: '2', label: 'Semester 2' }] },
          { id: 'outcome', type: 'select', label: 'Academic decision', options: [{ value: 'Pass', label: 'Promoted' }, { value: 'Fail', label: 'Not promoted' }, { value: 'Pending', label: 'Not decided' }] },
          { id: 'publication', type: 'select', label: 'Status of marks', options: [{ value: 'Published', label: 'Published' }, { value: 'NotPublished', label: 'Not published' }, { value: 'Complete', label: 'All marks received' }, { value: 'Incomplete', label: 'Marks missing' }, { value: 'WithHeadOfGrade', label: 'With Head of Grade' }, { value: 'WithRegistrar', label: 'With Registrar' }, { value: 'PreviousSchool', label: 'Previous school marks' }] },
          { id: 'sort', type: 'select', label: 'Order', allLabel: 'By name', options: [{ value: 'average', label: 'Highest average first' }] },
        ]}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-slate-600">
          {stats.map(([label, value]) => (
            <span key={label}>
              {label} <strong className="text-slate-900">{value}</strong>
            </span>
          ))}
        </div>
        {view === 'subjects' && (
          <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer" data-print-hide>
            <input type="checkbox" checked={showMarks} onChange={(e) => setShowMarks(e.target.checked)} className="accent-[#0B1843]" />
            Show test, assignment and final marks
          </label>
        )}
      </div>

      {workflow && (mode === 'registrar' || mode === 'gradehead') && data?.register && (
        <SemesterWorkflowPanel key={workflow.semester} mode={mode} block={workflow} gradeId={data.register.gradeId} sectionId={sectionId} onChanged={load} />
      )}

      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}

      <div className={`overflow-x-auto transition-opacity ${loading && data ? 'opacity-60' : ''}`} aria-busy={loading} tabIndex={0} role="group" aria-label="Table, scrolls sideways">
        {view === 'subjects' ? (
          <table className="register-table min-w-[860px]" data-grouped>
            <thead>
              <tr>
                <th rowSpan={showMarks ? 2 : 1}>Student</th>
                <th rowSpan={showMarks ? 2 : 1}>Student ID</th>
                <th rowSpan={showMarks ? 2 : 1}>Section</th>
                <th rowSpan={showMarks ? 2 : 1}>Subject</th>
                {showS1 && <th colSpan={showMarks ? 4 : 1} className="mid sem">Semester 1</th>}
                {showS2 && <th colSpan={showMarks ? 4 : 1} className="mid sem">Semester 2</th>}
                {showYear && <th rowSpan={showMarks ? 2 : 1} className="mid avg">Annual Average</th>}
                {showYear && <th rowSpan={showMarks ? 2 : 1} className="mid">Status</th>}
              </tr>
              {showMarks && (
                <tr>
                  {[showS1, showS2].map((on, i) => on && (
                    <React.Fragment key={i}>
                      <th className="num sem">Test</th>
                      <th className="num">Assignment</th>
                      <th className="num">Final</th>
                      <th className="num">Marks</th>
                    </React.Fragment>
                  ))}
                </tr>
              )}
            </thead>
            <tbody>
              {(!data || data.rows.length === 0) && empty}
              {data && (printRows ?? data.rows).map((r, i) => (
                <StudentLines
                  key={r.enrollmentId}
                  row={r}
                  subjects={data.allSubjects ?? data.subjects}
                  band={i % 2 === 1}
                  showMarks={showMarks}
                  showS1={showS1}
                  showS2={showS2}
                  showYear={showYear}
                  wholeStudent={!f.subject}
                  limited={Boolean(data.subjectsLimited)}
                  mathSubjectIds={data.mathSubjectIds ?? []}
                />
              ))}
            </tbody>
          </table>
        ) : (
          <table className="register-table min-w-[860px]">
            <thead>
              <tr>
                <th rowSpan={2}>Student</th>
                <th rowSpan={2}>Student ID</th>
                <th rowSpan={2}>Section</th>
                <th colSpan={Number(showS1) + Number(showS2) + Number(showYear)} className="mid">Average</th>
                {showYear && <th rowSpan={2} className="num">Annual total</th>}
                <th rowSpan={2} className="mid">Academic decision</th>
                <th rowSpan={2}>Approval</th>
                <th colSpan={Number(showS1) + Number(showS2)} className="mid">Publication</th>
              </tr>
              <tr>
                {showS1 && <th className="num">Semester 1</th>}
                {showS2 && <th className="num">Semester 2</th>}
                {showYear && <th className="num">Annual</th>}
                {showS1 && <th>Semester 1</th>}
                {showS2 && <th>Semester 2</th>}
              </tr>
            </thead>
            <tbody>
              {(!data || data.rows.length === 0) && empty}
              {data && (printRows ?? data.rows).map((r) => (
                <React.Fragment key={r.enrollmentId}>
                <tr>
                  <th scope="row">
                    <button
                      type="button"
                      data-print-keep
                      aria-expanded={openId === r.enrollmentId}
                      onClick={() => setOpenId((id) => (id === r.enrollmentId ? null : r.enrollmentId))}
                      className="text-left font-semibold text-[#0B1843] hover:underline"
                    >
                      {r.studentName}
                    </button>
                  </th>
                  <td className="whitespace-nowrap">{r.studentCode}</td>
                  <td>{r.sectionName ?? '–'}</td>
                  {showS1 && <td className="num">{num(r.semester1.average)}</td>}
                  {showS2 && <td className="num">{num(r.semester2.average)}</td>}
                  {showYear && <td className="num font-bold">{num(r.yearly.average)}</td>}
                  {showYear && <td className="num">{num(r.yearly.total)}</td>}
                  <td className="mid"><DecisionBadge outcome={r.outcome} progression={r.promotionStatus} /></td>
                  <td>{approvalLabel(r.promotionStatus, r.decisionStatus)}</td>
                  {showS1 && <td>{publicationText(r.semester1.publicationStatus)}</td>}
                  {showS2 && <td>{publicationText(r.semester2.publicationStatus)}</td>}
                </tr>
                {openId === r.enrollmentId && (
                  <tr>
                    <td colSpan={99} className="p-4">
                      <StudentYearTable row={r} subjects={data.allSubjects ?? data.subjects} sectionSize={null} gradeSize={null} showComponents allSubjects={data.subjectsLimited} />
                    </td>
                  </tr>
                )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {data && data.total > data.pageSize && (
        <Pager page={data.page} pages={pages} total={data.total} pageSize={data.pageSize} onPage={setPage} />
      )}
      {data?.register && <ResultSignatureBlock value={signatures.data} failed={signatures.failed} />}
      {data?.register && <SchoolStamp />}
    </Card>
  );
}

function SemesterCells({ cell, showMarks }: { cell: YearCell; showMarks: boolean }) {
  return (
    <>
      {showMarks && (
        <>
          <td className="num sem">{num(cell.components?.test)}</td>
          <td className="num">{num(cell.components?.assignment)}</td>
          <td className="num">{num(cell.components?.finalExam)}</td>
        </>
      )}
      <td className={showMarks ? 'num font-semibold' : 'num sem'}><MarkValue cell={cell} /></td>
    </>
  );
}

function StudentLines({
  row,
  subjects,
  band,
  showMarks,
  showS1,
  showS2,
  showYear,
  wholeStudent,
  limited,
  mathSubjectIds,
}: {
  row: RegisterRow;
  subjects: Subject[];
  band: boolean;
  showMarks: boolean;
  showS1: boolean;
  showS2: boolean;
  showYear: boolean;
  /** False when one subject was chosen: totals and ranks under a single subject would mislead. */
  wholeStudent: boolean;
  /** Only the reader's own subjects are listed. */
  limited: boolean;
  mathSubjectIds: string[];
}) {
  const names = new Map(subjects.map((s) => [s.subjectId, s.name]));
  const lines = row.subjects.length > 0 ? row.subjects : [null];
  const span = lines.length + (wholeStudent ? SUMMARY_ROWS : 0);
  const tone: Record<string, string> = band ? { 'data-band': '' } : {};
  const note = averageNote(row);
  return (
    <>
      {lines.map((s, i) => (
        <tr key={s?.subjectId ?? 'none'} {...tone} {...(i === 0 ? { 'data-student': '' } : {})}>
          {i === 0 && (
            <>
              <th scope="rowgroup" rowSpan={span} className="align-top min-w-[150px]">
                {row.studentName}
                {row.previousSchool && (
                  <span className="mt-1 block text-[11px] font-medium text-amber-900">
                    Previous school{row.previousSchool.names.length > 0 ? `: ${row.previousSchool.names.join(', ')}` : ''}
                  </span>
                )}
                {note && showYear && <span className="mt-1 block max-w-[220px] text-[11px] font-normal text-slate-600">{note}</span>}
              </th>
              <td rowSpan={span} className="align-top whitespace-nowrap">{row.studentCode}</td>
              <td rowSpan={span} className="align-top">{row.sectionName ?? '–'}</td>
            </>
          )}
          {s ? (
            <>
              <td>{names.get(s.subjectId) ?? 'Subject'}</td>
              {showS1 && <SemesterCells cell={s.s1} showMarks={showMarks} />}
              {showS2 && <SemesterCells cell={s.s2} showMarks={showMarks} />}
              {showYear && <td className="num avg">{num(s.average)}</td>}
              {showYear && <td className="mid"><OutcomeBadge outcome={subjectOutcome(s.average, row.passMark, mathSubjectIds.includes(s.subjectId))} /></td>}
            </>
          ) : (
            <td colSpan={99} className="text-slate-500">{limited ? 'No subject of yours is registered for this student' : 'No registered courses'}</td>
          )}
        </tr>
      ))}
      {wholeStudent && (
        <ResultSummaryRows
          row={row}
          span={showMarks ? 4 : 1}
          showS1={showS1}
          showS2={showS2}
          showYear={showYear}
          allSubjects={limited}
          rowProps={tone}
          tail={(line) =>
            showYear && line === 'total' ? (
              <td
                rowSpan={SUMMARY_ROWS}
                className="mid"
                title={row.outcome === 'Pending' && row.waitingFor.length > 0 ? `Waiting for: ${row.waitingFor.join('; ')}` : undefined}
              >
                <span className="mb-1 block text-[11px] font-semibold text-slate-600">Academic decision</span>
                <DecisionBadge outcome={row.outcome} progression={row.promotionStatus} />
                <span className="mt-1 block text-[11px] text-slate-600">{approvalLabel(row.promotionStatus, row.decisionStatus)}</span>
              </td>
            ) : null
          }
        />
      )}
    </>
  );
}

export function Pager({ page, pages, total, pageSize, onPage }: { page: number; pages: number; total: number; pageSize: number; onPage: (p: number) => void }) {
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600" data-print-hide>
      <span>
        {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
      </span>
      <span className="flex items-center gap-2">
        <Button variant="outline" size="sm" className="text-xs" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
        <span>Page {page} of {pages}</span>
        <Button variant="outline" size="sm" className="text-xs" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
      </span>
    </nav>
  );
}
