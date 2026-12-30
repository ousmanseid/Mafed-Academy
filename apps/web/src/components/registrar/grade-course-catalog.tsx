'use client';

import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { showThenRefresh } from '@/lib/client-cache';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { BookOpen, CheckCircle2, Loader2, Plus, Power, RefreshCw, Search, Sparkles } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { isEnrollmentGradeNumber } from '@mafed/shared';
import { sectionLabel } from '@/lib/display-text';
import { AcademicYearDto, CurriculumItemDto, GradeDto, StreamDto, SubjectDto, extractApiError } from './types';

type CatalogRow = CurriculumItemDto & { isActive?: boolean };

const unwrapList = <T,>(body: any): T[] => (Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : []);

const semesterOf = (r: CatalogRow) => (!r.semester || r.semester === 'Full Year' ? 'Both' : r.semester);

/** A stopped entry of one section whose subject the whole grade now takes: history, not a course to switch on. */
export function isReplacedSectionEntry(row: CatalogRow, rows: CatalogRow[]): boolean {
  if (!row.sectionId || row.isActive !== false) return false;
  return rows.some(
    (o) =>
      !o.sectionId &&
      o.isActive !== false &&
      o.subjectId === row.subjectId &&
      (semesterOf(o) === 'Both' || semesterOf(row) === 'Both' || semesterOf(o) === semesterOf(row)),
  );
}

/**
 * Registrar's grade course catalog (database-driven): choose the academic year, the grade and, for Grades 11 and
 * 12, the stream; see the subjects of that grade, add one from the subject list (searchable), activate or
 * deactivate it, and change its weekly periods. A subject is assigned once per year, grade and stream; switching
 * it off keeps it (and every student's results) as history. "Apply the standard catalog" maps the school's
 * standard subjects to a new academic year.
 */
export function GradeCourseCatalog({
  years,
  grades: allGrades,
  streams,
  subjects,
  onNotice,
  onChanged,
}: {
  years: AcademicYearDto[];
  grades: GradeDto[];
  streams: StreamDto[];
  subjects: SubjectDto[];
  onNotice: (msg: string) => void;
  onChanged?: () => Promise<void> | void;
}) {
  const grades = useMemo(
    () => allGrades.filter((g) => g.isActive !== false && isEnrollmentGradeNumber(Number(g.gradeNumber))).sort((a, b) => a.gradeNumber - b.gradeNumber),
    [allGrades],
  );
  const [yearId, setYearId] = useState(years.find((y) => y.isCurrent)?.id || years[0]?.id || '');
  const [gradeId, setGradeId] = useState(grades[0]?.id || '');
  const grade = grades.find((g) => g.id === gradeId);
  const needsStream = !!grade?.requiresStream;
  const [streamId, setStreamId] = useState('');
  const [rows, setRows] = useState<CatalogRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [addSubjectId, setAddSubjectId] = useState('');
  const [addPeriods, setAddPeriods] = useState(3);
  const [editRowId, setEditRowId] = useState<string | null>(null);
  const [editMaxMarks, setEditMaxMarks] = useState(100);
  const [editPassingMark, setEditPassingMark] = useState(50);
  const [editSemester, setEditSemester] = useState('Both');

  useEffect(() => {
    if (!yearId && years.length) setYearId(years.find((y) => y.isCurrent)?.id || years[0]!.id);
  }, [years, yearId]);
  useEffect(() => {
    if (!gradeId && grades.length) setGradeId(grades[0]!.id);
  }, [grades, gradeId]);
  // Grades 9 and 10 have no stream; Grades 11 and 12 need one (Natural Science first).
  useEffect(() => {
    if (!needsStream) setStreamId('');
    else if (!streamId) setStreamId(streams.find((s) => s.code === 'NATURAL_SCIENCE')?.id || streams[0]?.id || '');
  }, [needsStream, streams, streamId]);

  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current;
    if (!yearId || !gradeId || (needsStream && !streamId)) {
      setRows([]);
      return;
    }
    setLoading(true);
    try {
      const qs = new URLSearchParams({ academicYearId: yearId, gradeId, streamId: needsStream ? streamId : '', includeInactive: 'true' });
      const res = await showThenRefresh<any>(
        `/api/v1/academics/curriculum?${qs}`,
        (body) => {
          if (mine !== seq.current) return; // another grade was chosen meanwhile
          setRows(unwrapList<CatalogRow>(body));
          setLoading(false);
        },
        { fresh: true, fallbackError: 'The grade courses could not be loaded.' },
      );
      if (mine !== seq.current) return;
      if (!res.ok) throw new Error(res.error);
    } catch (e: any) {
      onNotice(`Error: ${e.message}`);
      setRows([]);
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [yearId, gradeId, needsStream, streamId, onNotice]);

  useEffect(() => {
    void load();
  }, [load]);
  useRealtimeSync(['academics', 'registrar'], () => void load());

  const call = async (key: string, url: string, method: string, body: unknown, ok: string) => {
    setBusy(key);
    try {
      const res = await fetch(url, {
        method,
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) throw new Error(extractApiError(json, 'Request failed'));
      onNotice(typeof ok === 'string' ? ok.replace('{added}', String(json?.added ?? json?.data?.added ?? '')) : ok);
      void Promise.all([load(), onChanged?.()]); // confirmed by the server: the lists reload behind the form
      return true;
    } catch (e: any) {
      onNotice(`Error: ${e.message}`);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const assigned = new Set(rows.map((r) => r.subjectId));
  const available = subjects
    // Only the subjects of the selected grade can become its courses.
    .filter((s) => s.isActive !== false && !assigned.has(s.id) && (!s.gradeIds || s.gradeIds.length === 0 || s.gradeIds.includes(gradeId)))
    .filter((s) => !search.trim() || `${s.name} ${s.code}`.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));
  const shown = rows.filter((r) => !isReplacedSectionEntry(r, rows));
  const active = shown.filter((r) => r.isActive !== false);
  const year = years.find((y) => y.id === yearId);
  const stream = streams.find((s) => s.id === streamId);

  return (
    <Card className="p-5 bg-white border-slate-200 space-y-4 text-xs" data-testid="grade-course-catalog">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#8A5F38]" /> 4. Course settings (periods, marks, semesters)
          </h3>
          <p className="text-slate-500 mt-0.5">
            Courses that already have marks keep their marking scale.
          </p>
        </div>
        <Button
          variant="outline"
          disabled={!yearId || busy !== null}
          onClick={() =>
            void call('catalog', '/api/v1/academics/curriculum/apply-catalog', 'POST', { academicYearId: yearId }, 'Standard catalog applied: {added} subject assignment(s) added.')
          }
          className="text-xs"
        >
          {busy === 'catalog' ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 mr-1" />}
          Apply the standard catalog to this year
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <label className="space-y-1">
          <span className="font-semibold text-slate-600">Academic year</span>
          <select value={yearId} onChange={(e) => setYearId(e.target.value)} className="w-full p-2 rounded-lg border border-slate-300 bg-white" data-testid="catalog-year">
            {years.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name || y.code}
                {y.isCurrent ? ' (current)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-slate-600">Grade</span>
          <select value={gradeId} onChange={(e) => setGradeId(e.target.value)} className="w-full p-2 rounded-lg border border-slate-300 bg-white" data-testid="catalog-grade">
            {grades.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-slate-600">Stream</span>
          {needsStream ? (
            <select value={streamId} onChange={(e) => setStreamId(e.target.value)} className="w-full p-2 rounded-lg border border-slate-300 bg-white" data-testid="catalog-stream">
              {streams.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          ) : (
            <p className="p-2 rounded-lg border border-dashed border-slate-200 text-slate-500">No stream (Grades 9 and 10)</p>
          )}
        </label>
      </div>

      <div className="flex items-center justify-between">
        <p className="font-bold text-slate-800" data-testid="catalog-count">
          {grade?.name}
          {stream && needsStream ? ` · ${stream.name}` : ''} · {year?.name || year?.code}: {active.length} active subject{active.length === 1 ? '' : 's'}
          {shown.length > active.length ? ` (${shown.length - active.length} inactive)` : ''}
        </p>
        <button type="button" onClick={() => void load()} className="text-slate-500 hover:text-slate-800 flex items-center gap-1">
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
        <table className="w-full text-left" data-testid="catalog-table">
          <thead className="bg-slate-50 border-b text-[10px] uppercase text-slate-500">
            <tr>
              <th className="py-2 px-3">Subject</th>
              <th className="py-2 px-3">Applies to</th>
              <th className="py-2 px-3">Department</th>
              <th className="py-2 px-3">Periods / week</th>
              <th className="py-2 px-3">Max / pass</th>
              <th className="py-2 px-3">Status</th>
              <th className="py-2 px-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-4 px-3 text-center text-slate-500">
                  <Loader2 className="w-4 h-4 inline animate-spin mr-1" /> Loading…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-4 px-3 text-center text-slate-500">
                  No subjects are assigned to this grade{needsStream ? ' and stream' : ''} for this year. Apply the standard catalog or add subjects below.
                </td>
              </tr>
            ) : (
              [...shown]
                .sort((a, b) => Number(b.isActive !== false) - Number(a.isActive !== false) || (a.subject?.name || '').localeCompare(b.subject?.name || ''))
                .map((r) => {
                  const isOn = r.isActive !== false;
                  return (
                    <tr key={r.id} className={isOn ? '' : 'bg-slate-50 text-slate-500'} data-testid="catalog-row">
                      <td className="py-2 px-3 font-bold text-slate-900">
                        {r.subject?.name} <span className="font-mono text-slate-500">({r.subject?.code})</span>
                      </td>
                      <td className="py-2 px-3" data-testid="catalog-scope">
                        {r.sectionId ? `${sectionLabel(r.sectionName) || 'One section'} only` : 'Whole grade'}
                      </td>
                      <td className="py-2 px-3">{r.subject?.department?.name || '—'}</td>
                      <td className="py-2 px-3">
                        <select
                          value={r.weeklyPeriods}
                          disabled={!isOn || busy !== null}
                          onChange={(e) =>
                            void call(`p-${r.id}`, `/api/v1/academics/curriculum/${r.id}`, 'PATCH', { weeklyPeriods: Number(e.target.value) }, `${r.subject?.name}: weekly periods updated.`)
                          }
                          className="p-1 rounded border border-slate-300 bg-white"
                          aria-label={`Weekly periods of ${r.subject?.name}`}
                        >
                          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-3 font-mono">
                        {editRowId === r.id ? (
                          <div className="flex flex-wrap items-center gap-1">
                            <input
                              type="number"
                              min={10}
                              max={200}
                              value={editMaxMarks}
                              onChange={(e) => setEditMaxMarks(Number(e.target.value))}
                              className="w-14 p-1 rounded border border-slate-300 bg-white text-xs"
                              aria-label="Max marks"
                            />
                            <span>/</span>
                            <input
                              type="number"
                              min={1}
                              max={editMaxMarks}
                              value={editPassingMark}
                              onChange={(e) => setEditPassingMark(Number(e.target.value))}
                              className="w-14 p-1 rounded border border-slate-300 bg-white text-xs"
                              aria-label="Passing mark"
                            />
                            <select
                              value={editSemester}
                              onChange={(e) => setEditSemester(e.target.value)}
                              className="p-1 rounded border border-slate-300 bg-white text-[11px]"
                              aria-label="Semester scope"
                            >
                              <option value="Both">Full year (both semesters)</option>
                              <option value="Semester 1">Semester 1</option>
                              <option value="Semester 2">Semester 2</option>
                            </select>
                          </div>
                        ) : (
                          <span>
                            {Number(r.maxMarks ?? 100)} / {Number(r.passingMark ?? 50)}
                            {(r as any).semester && (r as any).semester !== 'Both' ? ` (${(r as any).semester})` : ''}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${isOn ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                          {isOn ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right space-x-2 whitespace-nowrap">
                        {editRowId === r.id ? (
                          <>
                            <button
                              type="button"
                              disabled={busy !== null}
                              onClick={() =>
                                void call(
                                  `e-${r.id}`,
                                  `/api/v1/academics/curriculum/${r.id}`,
                                  'PATCH',
                                  {
                                    maxMarks: editMaxMarks,
                                    passingMark: editPassingMark,
                                    semester: editSemester,
                                  },
                                  `${r.subject?.name} marks & semester updated.`,
                                ).then(() => setEditRowId(null))
                              }
                              className="font-bold text-emerald-700 hover:underline"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditRowId(null)}
                              className="font-bold text-slate-500 hover:underline"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={busy !== null}
                              onClick={() => {
                                setEditRowId(r.id);
                                setEditMaxMarks(Number(r.maxMarks ?? 100));
                                setEditPassingMark(Number(r.passingMark ?? 50));
                                setEditSemester((r as any).semester === 'Full Year' ? 'Both' : (r as any).semester || 'Both');
                              }}
                              className="font-bold text-[#0B1843] hover:underline"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={busy !== null}
                              onClick={() =>
                                void call(
                                  `a-${r.id}`,
                                  `/api/v1/academics/curriculum/${r.id}`,
                                  'PATCH',
                                  { isActive: !isOn },
                                  `${r.subject?.name} ${isOn ? 'deactivated' : 'activated'} for ${grade?.name}${r.sectionId ? ` ${sectionLabel(r.sectionName)}`.trimEnd() : ''}.`,
                                )
                              }
                              className={`inline-flex items-center gap-1 font-bold ${isOn ? 'text-rose-600 hover:text-rose-800' : 'text-emerald-700 hover:text-emerald-900'}`}
                            >
                              <Power className="w-3.5 h-3.5" /> {isOn ? 'Deactivate' : 'Activate'}
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })
            )}
          </tbody>
        </table>
      </div>

      <div className="rounded-lg border border-slate-200 p-3 space-y-2">
        <p className="font-bold text-slate-800 flex items-center gap-1">
          <Plus className="w-3.5 h-3.5" /> Add a subject to {grade?.name}
          {stream && needsStream ? ` · ${stream.name}` : ''}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto_auto] gap-2 items-center">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2 top-2.5 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search subjects"
              className="w-full pl-7 p-2 rounded-lg border border-slate-300"
              aria-label="Search subjects"
            />
          </div>
          <select aria-label="Subject to add"
            value={addSubjectId}
            onChange={(e) => setAddSubjectId(e.target.value)}
            className="p-2 rounded-lg border border-slate-300 bg-white"
            data-testid="catalog-add-subject"
          >
            <option value="">{available.length ? 'Choose a subject…' : 'All subjects are assigned'}</option>
            {available.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
          <select value={addPeriods} onChange={(e) => setAddPeriods(Number(e.target.value))} className="p-2 rounded-lg border border-slate-300 bg-white" aria-label="Weekly periods">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n} / week
              </option>
            ))}
          </select>
          <Button
            disabled={!addSubjectId || busy !== null || (needsStream && !streamId)}
            onClick={() =>
              void call(
                'add',
                '/api/v1/academics/curriculum',
                'POST',
                {
                  academicYearId: yearId,
                  gradeId,
                  streamId: needsStream ? streamId : undefined,
                  subjectId: addSubjectId,
                  weeklyPeriods: addPeriods,
                  semester: 'Both',
                },
                'Subject added to the grade.',
              ).then((ok) => ok && setAddSubjectId(''))
            }
            className="bg-[#0B1843] text-white font-bold text-xs"
          >
            <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Add
          </Button>
        </div>
      </div>
    </Card>
  );
}
