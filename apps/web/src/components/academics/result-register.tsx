'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FilterBar, useFilters } from '@/components/ui/filter-bar';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { showThenRefresh } from '@/lib/client-cache';
import { StudentYearTable, type YearStudentRow } from './year-results-table';
import { OutcomeBadge, promotionLabel, type ResultOutcome } from './outcome-badge';

interface RegisterInfo {
  id: string;
  academicYearId: string;
  academicYearName: string;
  isCurrentYear: boolean;
  gradeId: string;
  gradeName: string;
  students: number;
}

interface RegisterRow extends YearStudentRow {
  previousSchool: { names: string[] } | null;
  outcome: ResultOutcome;
  promotionStatus: string;
  englishAverage: number | null;
  mathematicsAverage: number | null;
  passMark: number;
  waitingFor: string[];
}

interface RegisterData {
  registers: RegisterInfo[];
  register: RegisterInfo | null;
  subjects: Array<{ subjectId: string; code: string; name: string }>;
  allSubjects?: Array<{ subjectId: string; code: string; name: string }>;
  sections: Array<{ id: string; name: string; students: number }>;
  rows: RegisterRow[];
  total: number;
  page: number;
  pageSize: number;
  summary: { students: number; passed: number; failed: number; pending: number; published: number } | null;
}

const num = (n: number | null | undefined) => (n === null || n === undefined ? '—' : Number.isInteger(n) ? String(n) : n.toFixed(2));
const publicationText = (s?: string) =>
  s === 'Published' ? 'Published' : s === 'PreviousSchool' ? 'Previous school' : s === 'GradeApproved' ? 'With Registrar' : 'Not published';

const START = { register: '', section: '', subject: '', semester: '', outcome: '', publication: '', sort: '', search: '' };

/**
 * The academic result register of one grade and academic year: every student once, with the First Semester, the
 * Second Semester and the annual result side by side, the pass/fail decision, promotion and publication status.
 */
export function ResultRegister({ mode }: { mode: 'registrar' | 'gradehead' }) {
  const [page, setPage] = useState(1);
  const filters = useFilters(START, () => setPage(1));
  const [data, setData] = useState<RegisterData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showSubjects, setShowSubjects] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const seq = useRef(0);
  const f = filters.applied;

  const url = useMemo(() => {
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
    if (page > 1) q.set('page', String(page));
    return `/api/v1/${mode}/registers${q.size ? `?${q}` : ''}`;
  }, [f, page, mode]);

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
  const subjectColumns = Number(showS1) + Number(showS2) + Number(showYear);
  const perSubject = showSubjects || Boolean(f.subject);
  const stats: Array<[string, number]> = data?.summary
    ? [['Students', data.summary.students], ['Passed', data.summary.passed], ['Failed', data.summary.failed], ['Pending', data.summary.pending], ['Published', data.summary.published]]
    : [];

  return (
    <Card className="p-5 bg-white border-slate-200 space-y-4" data-testid="result-register">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {data?.register ? `${data.register.gradeName} — ${data.register.academicYearName}` : 'Academic result register'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">Both semesters and the annual result of every student in one register.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2" data-print-hide>
          <label className="text-[11px] font-semibold text-slate-600">
            <span className="block mb-1">Register</span>
            <select
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900"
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
          <Button variant="outline" size="sm" className="h-9 text-xs" onClick={() => window.print()}>
            <Printer className="w-3.5 h-3.5 mr-1" /> Print this page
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
          { id: 'semester', type: 'select', label: 'Semester', allLabel: 'Whole year', options: [{ value: '1', label: 'First Semester' }, { value: '2', label: 'Second Semester' }] },
          { id: 'outcome', type: 'select', label: 'Result', options: [{ value: 'Pass', label: 'Pass' }, { value: 'Fail', label: 'Fail' }, { value: 'Pending', label: 'Pending' }] },
          { id: 'publication', type: 'select', label: 'Publication', options: [{ value: 'Published', label: 'Published' }, { value: 'NotPublished', label: 'Not published' }] },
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
        {!f.subject && (
          <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer" data-print-hide>
            <input type="checkbox" checked={showSubjects} onChange={(e) => setShowSubjects(e.target.checked)} className="accent-[#0B1843]" />
            Show marks of every subject
          </label>
        )}
      </div>

      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}

      <div className={`overflow-x-auto rounded-xl border border-slate-200 transition-opacity ${loading && data ? 'opacity-60' : ''}`} aria-busy={loading}>
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-[11px] text-slate-600">
            <tr>
              <th rowSpan={2} className="px-3 py-2 text-left font-semibold">Student</th>
              <th rowSpan={2} className="px-3 py-2 text-left font-semibold">Section</th>
              {perSubject && data?.subjects.map((s) => (
                <th key={s.subjectId} colSpan={subjectColumns} className="px-2 py-2 text-center font-semibold border-l border-slate-200 whitespace-nowrap">{s.name}</th>
              ))}
              <th colSpan={subjectColumns} className="px-2 py-2 text-center font-semibold border-l border-slate-200">Average</th>
              {showYear && <th rowSpan={2} className="px-3 py-2 text-right font-semibold">Total</th>}
              <th rowSpan={2} className="px-3 py-2 text-left font-semibold border-l border-slate-200">Result</th>
              <th rowSpan={2} className="px-3 py-2 text-left font-semibold">Promotion</th>
              <th rowSpan={2} className="px-3 py-2 text-left font-semibold">Publication</th>
            </tr>
            <tr className="text-[10px] font-medium text-slate-500">
              {[...(perSubject ? data?.subjects.map((s) => s.subjectId) ?? [] : []), 'average'].map((key) => (
                <React.Fragment key={key}>
                  {showS1 && <th className="px-2 pb-2 text-right border-l border-slate-200" title="First Semester">Sem. 1</th>}
                  {showS2 && <th className="px-2 pb-2 text-right" title="Second Semester">Sem. 2</th>}
                  {showYear && <th className="px-2 pb-2 text-right">Year</th>}
                </React.Fragment>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(!data || data.rows.length === 0) && (
              <tr>
                <td colSpan={99} className="px-3 py-10 text-center text-slate-500">
                  {loading ? 'Loading the register…' : filters.active ? 'No student matches these filters.' : 'This register has no students yet.'}
                </td>
              </tr>
            )}
            {data?.rows.map((r) => {
              const expanded = open === r.enrollmentId;
              const cells = new Map(r.subjects.map((s) => [s.subjectId, s]));
              return (
                <React.Fragment key={r.enrollmentId}>
                  <tr className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() => setOpen(expanded ? null : r.enrollmentId)}
                        className="flex items-start gap-1.5 text-left"
                      >
                        {expanded ? <ChevronDown className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden /> : <ChevronRight className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden />}
                        <span>
                          <span className="block font-semibold text-slate-900">{r.studentName}</span>
                          <span className="block text-[11px] text-slate-500">{r.studentCode}</span>
                          {r.previousSchool && (
                            <span className="block text-[11px] text-amber-800">Previous school: {r.previousSchool.names.join(', ') || 'recorded'}</span>
                          )}
                        </span>
                      </button>
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">{r.sectionName ?? '—'}</td>
                    {perSubject && data.subjects.map((s) => {
                      const c = cells.get(s.subjectId);
                      return (
                        <React.Fragment key={s.subjectId}>
                          {showS1 && <td className="px-2 py-2.5 text-right tabular-nums border-l border-slate-100">{num(c?.s1.value)}</td>}
                          {showS2 && <td className="px-2 py-2.5 text-right tabular-nums">{num(c?.s2.value)}</td>}
                          {showYear && <td className="px-2 py-2.5 text-right tabular-nums font-semibold">{num(c?.average)}</td>}
                        </React.Fragment>
                      );
                    })}
                    {showS1 && <td className="px-2 py-2.5 text-right tabular-nums border-l border-slate-100">{num(r.semester1.average)}</td>}
                    {showS2 && <td className="px-2 py-2.5 text-right tabular-nums">{num(r.semester2.average)}</td>}
                    {showYear && <td className="px-2 py-2.5 text-right tabular-nums font-bold text-[#0B1843]">{num(r.yearly.average)}</td>}
                    {showYear && <td className="px-3 py-2.5 text-right tabular-nums">{num(r.yearly.total)}</td>}
                    <td className="px-3 py-2.5 border-l border-slate-100"><OutcomeBadge outcome={r.outcome} /></td>
                    <td className="px-3 py-2.5 text-slate-700">{promotionLabel(r.promotionStatus)}</td>
                    <td className="px-3 py-2.5 text-[11px] text-slate-600 whitespace-nowrap">
                      {showS1 && <span className="block">Sem. 1: {publicationText(r.semester1.publicationStatus)}</span>}
                      {showS2 && <span className="block">Sem. 2: {publicationText(r.semester2.publicationStatus)}</span>}
                    </td>
                  </tr>
                  {expanded && (
                    <tr>
                      <td colSpan={99} className="bg-slate-50/60 px-4 py-4 space-y-3">
                        <p className="text-xs text-slate-600">
                          English {num(r.englishAverage)} · Mathematics {num(r.mathematicsAverage)} · pass mark {num(r.passMark)}
                          {r.outcome === 'Pending' && r.waitingFor.length > 0 && ` · waiting for: ${r.waitingFor.slice(0, 4).join('; ')}${r.waitingFor.length > 4 ? ` and ${r.waitingFor.length - 4} more` : ''}`}
                        </p>
                        <StudentYearTable row={r} subjects={data.allSubjects ?? data.subjects} sectionSize={null} gradeSize={null} showComponents />
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {data && data.total > data.pageSize && (
        <Pager page={data.page} pages={pages} total={data.total} pageSize={data.pageSize} onPage={setPage} />
      )}
    </Card>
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
