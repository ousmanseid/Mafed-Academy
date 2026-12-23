'use client';

import { sectionLabel } from '@/lib/display-text';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  GripVertical,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  X,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { isEnrollmentGradeNumber } from '@mafed/shared';
import {
  AcademicYearDto,
  CourseAcademicStatus,
  CourseStorageDto,
  DepartmentDto,
  GradeDto,
  SectionDto,
  StoredCourseDto,
  StreamDto,
  SubjectDto,
  extractApiError,
} from './types';

async function callApi(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    credentials: 'include',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.success === false) throw new Error(extractApiError(json, 'Request failed'));
  return json?.data ?? json;
}

const STATUS_STYLE: Record<CourseAcademicStatus, { label: string; cls: string }> = {
  Published: { label: 'Results published', cls: 'bg-indigo-100 text-indigo-900' },
  MarksEntered: { label: 'Marks entered', cls: 'bg-amber-100 text-amber-900' },
  NoMarks: { label: 'No marks yet', cls: 'bg-emerald-100 text-emerald-800' },
  NewlyRegistered: { label: 'Newly registered', cls: 'bg-sky-100 text-sky-900' },
};

/**
 * Registrar course management, end to end: departments → grade-specific subjects → course registration for a
 * grade (and optionally one section) and year → course storage with filters and a drag-and-drop arrangement.
 * Students enrolled in the grade receive registered courses automatically; courses with marks or published
 * results are never reset or deleted.
 */
export function CourseManagementPanel({
  years,
  grades: allGrades,
  sections,
  streams,
  departments,
  onNotice,
  onChanged,
}: {
  years: AcademicYearDto[];
  grades: GradeDto[];
  sections: SectionDto[];
  streams: StreamDto[];
  departments: DepartmentDto[];
  onNotice: (msg: string) => void;
  onChanged?: () => Promise<void> | void;
}) {
  const grades = useMemo(
    () => allGrades.filter((g) => g.isActive !== false && isEnrollmentGradeNumber(Number(g.gradeNumber))).sort((a, b) => a.gradeNumber - b.gradeNumber),
    [allGrades],
  );
  const [subjects, setSubjects] = useState<SubjectDto[]>([]);
  const [subjectsLoading, setSubjectsLoading] = useState(true);
  const [subjectsError, setSubjectsError] = useState<string | null>(null);

  // All subjects, archived included (the registrar bundle only carries active ones).
  const loadSubjects = useCallback(async () => {
    setSubjectsLoading(true);
    try {
      const data = await callApi('/api/v1/academics/subjects?includeInactive=true', 'GET');
      setSubjects(Array.isArray(data) ? data : []);
      setSubjectsError(null);
    } catch (e: any) {
      setSubjectsError(e.message);
    } finally {
      setSubjectsLoading(false);
    }
  }, []);
  useEffect(() => {
    void loadSubjects();
  }, [loadSubjects]);
  // Another Registrar (or the Director's curriculum work) changes subjects: refresh only this list.
  useRealtimeSync(['academics', 'registrar'], () => void loadSubjects());

  const [storageNonce, setStorageNonce] = useState(0);
  const changed = async (msg: string) => {
    onNotice(msg);
    setStorageNonce((n) => n + 1);
    await Promise.all([loadSubjects(), onChanged?.()]);
  };

  return (
    <div className="space-y-6" data-testid="course-management">
      <SubjectManager
        grades={grades}
        departments={departments}
        subjects={subjects}
        loading={subjectsLoading}
        error={subjectsError}
        onRetry={() => void loadSubjects()}
        onChanged={changed}
      />
      <CourseStorage
        years={years}
        grades={grades}
        sections={sections}
        streams={streams}
        departments={departments}
        reloadNonce={storageNonce}
        onChanged={changed}
        onError={(m) => onNotice(`Error: ${m}`)}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Departments and subjects
// ---------------------------------------------------------------------------------------------------------------

function GradeChecks({ grades, value, onChange, idPrefix }: { grades: GradeDto[]; value: string[]; onChange: (v: string[]) => void; idPrefix: string }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Grades">
      {grades.map((g) => {
        const on = value.includes(g.id);
        return (
          <label
            key={g.id}
            htmlFor={`${idPrefix}-${g.id}`}
            className={`px-2.5 py-1 rounded-lg border cursor-pointer font-bold select-none ${on ? 'bg-[#0B1843] text-white border-[#0B1843]' : 'bg-white text-slate-700 border-slate-300 hover:border-slate-500'}`}
          >
            <input
              id={`${idPrefix}-${g.id}`}
              type="checkbox"
              className="sr-only"
              checked={on}
              onChange={() => onChange(on ? value.filter((x) => x !== g.id) : [...value, g.id])}
            />
            {g.name}
          </label>
        );
      })}
    </div>
  );
}

function SubjectManager({
  grades,
  departments,
  subjects,
  loading,
  error,
  onRetry,
  onChanged,
}: {
  grades: GradeDto[];
  departments: DepartmentDto[];
  subjects: SubjectDto[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onChanged: (msg: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deptCode, setDeptCode] = useState('');
  const [deptName, setDeptName] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [deptId, setDeptId] = useState('');
  const [gradeIds, setGradeIds] = useState<string[]>([]);
  const [description, setDescription] = useState('');
  const [filterGrade, setFilterGrade] = useState('');
  const [filterText, setFilterText] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ name: string; departmentId: string; gradeIds: string[]; description: string }>({ name: '', departmentId: '', gradeIds: [], description: '' });

  useEffect(() => {
    if (!deptId && departments.length) setDeptId(departments[0]!.id);
  }, [departments, deptId]);

  const run = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    setFormError(null);
    try {
      await fn();
      await onChanged(msg);
      return true;
    } catch (e: any) {
      setFormError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const visible = subjects
    .filter((s) => !filterGrade || (s.gradeIds ?? []).includes(filterGrade))
    .filter((s) => !filterText.trim() || `${s.name} ${s.code}`.toLowerCase().includes(filterText.trim().toLowerCase()));

  const input = 'w-full p-2 rounded-lg border border-slate-300';
  return (
    <div className="space-y-6 text-xs">
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_2fr] gap-6">
        <Card className="p-5 bg-white border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">1. Add department</h3>
          <input value={deptCode} onChange={(e) => setDeptCode(e.target.value)} placeholder="Code e.g. NAT_SCI" className={input} aria-label="Department code" />
          <input value={deptName} onChange={(e) => setDeptName(e.target.value)} placeholder="Name e.g. Natural Sciences" className={input} aria-label="Department name" />
          <Button
            disabled={busy || !deptCode.trim() || !deptName.trim()}
            onClick={() =>
              void run(() => callApi('/api/v1/academics/departments', 'POST', { code: deptCode.trim(), name: deptName.trim() }), `Department "${deptName.trim()}" created.`).then(
                (ok) => ok && (setDeptCode(''), setDeptName('')),
              )
            }
            className="w-full bg-slate-900 text-white font-bold"
          >
            Create department
          </Button>
        </Card>

        <Card className="p-5 bg-white border-slate-200 space-y-3" data-testid="subject-create">
          <h3 className="text-sm font-bold text-slate-900">2. Add grade subject</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Subject name e.g. Mathematics" className={input} aria-label="Subject name" />
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code e.g. MATH" className={`${input} font-mono uppercase`} aria-label="Subject code" />
            <select value={deptId} onChange={(e) => setDeptId(e.target.value)} className={`${input} bg-white`} aria-label="Department">
              <option value="">— Department —</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <span className="text-[10px] font-bold uppercase text-slate-500">Grade(s) this subject is taught in</span>
            <GradeChecks grades={grades} value={gradeIds} onChange={setGradeIds} idPrefix="new-subject-grade" />
          </div>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description (optional)" rows={2} className={input} aria-label="Description" />
          {formError && <p className="p-2 rounded bg-rose-50 border border-rose-200 text-rose-900 font-semibold" role="alert">{formError}</p>}
          <Button
            disabled={busy || !code.trim() || !name.trim() || !deptId || gradeIds.length === 0}
            onClick={() =>
              void run(
                () => callApi('/api/v1/academics/subjects', 'POST', { code: code.trim(), name: name.trim(), departmentId: deptId, gradeIds, description: description.trim() || undefined }),
                `Subject "${name.trim()}" created for ${grades.filter((g) => gradeIds.includes(g.id)).map((g) => g.name).join(', ')}. Register it as a course below.`,
              ).then((ok) => ok && (setCode(''), setName(''), setDescription(''), setGradeIds([])))
            }
            className="w-full bg-[#0B1843] text-white font-bold"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Plus className="w-3.5 h-3.5 mr-1" />} Create subject
          </Button>
          {gradeIds.length === 0 && <p className="text-[11px] text-slate-500">Choose at least one grade: a subject without a grade cannot be registered as a course.</p>}
        </Card>
      </div>

      <Card className="p-5 bg-white border-slate-200 space-y-3" data-testid="subject-list">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Subjects ({visible.length}{visible.length !== subjects.length ? ` of ${subjects.length}` : ''})</h3>
            <p className="text-[11px] text-slate-500">Archiving keeps every mark and result; an archived subject cannot be registered again until it is restored.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select value={filterGrade} onChange={(e) => setFilterGrade(e.target.value)} className="p-2 rounded-lg border border-slate-300 bg-white" aria-label="Filter subjects by grade">
              <option value="">All grades</option>
              {grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2 top-2.5 text-slate-400" />
              <input value={filterText} onChange={(e) => setFilterText(e.target.value)} placeholder="Search" className="pl-7 p-2 rounded-lg border border-slate-300 w-40" aria-label="Search subjects" />
            </div>
          </div>
        </div>
        {error ? (
          <p className="p-3 rounded bg-rose-50 border border-rose-200 text-rose-900">
            {error}{' '}
            <button type="button" onClick={onRetry} className="font-bold underline">
              Retry
            </button>
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left min-w-[640px]">
              <thead className="bg-slate-50 border-b text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="py-2 px-3">Code</th>
                  <th className="py-2 px-3">Subject</th>
                  <th className="py-2 px-3">Department</th>
                  <th className="py-2 px-3">Grades</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && subjects.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-4 text-center text-slate-500">
                      <Loader2 className="w-4 h-4 inline animate-spin mr-1" /> Loading subjects…
                    </td>
                  </tr>
                ) : visible.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-4 text-center text-slate-500">
                      No subjects match.
                    </td>
                  </tr>
                ) : (
                  visible.map((s) => {
                    const active = s.isActive !== false;
                    const editing = editId === s.id;
                    return (
                      <tr key={s.id} className={active ? '' : 'bg-slate-50 text-slate-400'} data-testid="subject-row">
                        <td className="py-2 px-3 font-mono font-bold text-[#0B1843]">{s.code}</td>
                        <td className="py-2 px-3 font-semibold text-slate-900">
                          {editing ? (
                            <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className="w-full p-1 rounded border border-slate-300" aria-label="Subject name" />
                          ) : (
                            s.name
                          )}
                        </td>
                        <td className="py-2 px-3">
                          {editing ? (
                            <select value={edit.departmentId} onChange={(e) => setEdit({ ...edit, departmentId: e.target.value })} className="p-1 rounded border border-slate-300 bg-white">
                              {departments.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            s.department?.name || '—'
                          )}
                        </td>
                        <td className="py-2 px-3">
                          {editing ? (
                            <GradeChecks grades={grades} value={edit.gradeIds} onChange={(v) => setEdit({ ...edit, gradeIds: v })} idPrefix={`edit-${s.id}`} />
                          ) : (s.grades ?? []).length ? (
                            <div className="flex flex-wrap gap-1">
                              {(s.grades ?? []).map((g) => (
                                <span key={g.id} className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                                  {g.gradeNumber}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-amber-700 font-semibold">No grade</span>
                          )}
                        </td>
                        <td className="py-2 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>{active ? 'Active' : 'Archived'}</span>
                        </td>
                        <td className="py-2 px-3 text-right space-x-2 whitespace-nowrap">
                          {editing ? (
                            <>
                              <button
                                type="button"
                                disabled={busy || !edit.name.trim() || edit.gradeIds.length === 0}
                                onClick={() =>
                                  void run(
                                    () => callApi(`/api/v1/academics/subjects/${s.id}`, 'PATCH', { name: edit.name.trim(), departmentId: edit.departmentId || undefined, gradeIds: edit.gradeIds }),
                                    `Subject "${edit.name.trim()}" updated.`,
                                  ).then((ok) => ok && setEditId(null))
                                }
                                className="font-bold text-emerald-700 hover:underline disabled:opacity-50"
                              >
                                Save
                              </button>
                              <button type="button" onClick={() => setEditId(null)} className="font-bold text-slate-500 hover:underline">
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditId(s.id);
                                  setEdit({ name: s.name, departmentId: s.departmentId, gradeIds: s.gradeIds ?? [], description: s.description ?? '' });
                                }}
                                className="font-bold text-[#0B1843] hover:underline"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  const msg = active
                                    ? `It will no longer be offered for registration. Students' existing marks and results stay; registrations without marks in open years are dropped.`
                                    : `Its active grade courses register their students again.`;
                                  if (await confirmDialog({ title: `${active ? 'Archive' : 'Restore'} ${s.name}?`, message: msg, confirmLabel: active ? 'Archive' : 'Restore' })) {
                                    void run(() => callApi(`/api/v1/academics/subjects/${s.id}`, 'PATCH', { isActive: !active }), `${s.name} ${active ? 'archived' : 'restored'}.`);
                                  }
                                }}
                                className={`font-bold hover:underline ${active ? 'text-amber-700' : 'text-emerald-700'}`}
                              >
                                {active ? 'Archive' : 'Restore'}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  if (await confirmDialog({ title: `Delete ${s.name} permanently?`, message: 'Only a subject that was never registered, assigned or assessed can be deleted.', confirmLabel: 'Delete', tone: 'danger' })) {
                                    void run(() => callApi(`/api/v1/academics/subjects/${s.id}`, 'DELETE'), `${s.name} deleted.`);
                                  }
                                }}
                                className="font-bold text-rose-600 hover:underline"
                              >
                                Delete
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
        )}
        {formError && editId && <p className="p-2 rounded bg-rose-50 border border-rose-200 text-rose-900 font-semibold">{formError}</p>}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Course registration, course storage and the drag-and-drop arrangement
// ---------------------------------------------------------------------------------------------------------------

type DragPayload = { type: 'add'; subjectId: string } | { type: 'move'; index: number };
type ArrangedItem = { subjectId: string; code: string; name: string; department: string | null; course: StoredCourseDto | null };

function CourseStorage({
  years,
  grades,
  sections,
  streams,
  departments,
  reloadNonce,
  onChanged,
  onError,
}: {
  years: AcademicYearDto[];
  grades: GradeDto[];
  sections: SectionDto[];
  streams: StreamDto[];
  departments: DepartmentDto[];
  reloadNonce: number;
  onChanged: (msg: string) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [yearId, setYearId] = useState('');
  const [gradeId, setGradeId] = useState('');
  const [streamId, setStreamId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [data, setData] = useState<CourseStorageDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [arranged, setArranged] = useState<ArrangedItem[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!yearId && years.length) setYearId(years.find((y) => y.isCurrent)?.id || years[0]!.id);
  }, [years, yearId]);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const grade = grades.find((g) => g.id === gradeId) ?? null;
  const needsStream = Boolean(grade?.requiresStream);
  useEffect(() => {
    if (!needsStream) setStreamId('');
    else if (!streamId) setStreamId(streams.find((s) => s.code === 'NATURAL_SCIENCE')?.id || streams[0]?.id || '');
  }, [needsStream, streams, streamId]);
  useEffect(() => setSectionId(''), [gradeId, yearId]);

  const gradeSections = sections
    .filter((s) => s.academicYearId === yearId && s.gradeId === gradeId && (!streamId || !s.streamId || s.streamId === streamId))
    .sort((a, b) => a.name.localeCompare(b.name));
  // The arrangement is edited for one grade (and stream) — the whole grade, or one section.
  const canArrange = Boolean(gradeId) && (!needsStream || Boolean(streamId)) && !departmentId && !debouncedQ && !includeInactive && data?.academicYear.status !== 'Closed';

  const load = useCallback(async () => {
    if (!yearId) return;
    requestRef.current?.abort();
    const ctrl = new AbortController();
    requestRef.current = ctrl;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ academicYearId: yearId });
      if (gradeId) qs.set('gradeId', gradeId);
      if (streamId) qs.set('streamId', streamId);
      if (sectionId) qs.set('sectionId', sectionId);
      if (departmentId) qs.set('departmentId', departmentId);
      if (debouncedQ) qs.set('q', debouncedQ);
      if (includeInactive) qs.set('includeInactive', 'true');
      const res = await fetch(`/api/v1/academics/course-storage?${qs}`, { credentials: 'include', cache: 'no-store', signal: ctrl.signal });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) throw new Error(extractApiError(json, 'Courses could not be loaded.'));
      setData(json.data as CourseStorageDto);
      setError(null);
      setArranged(null);
      setSelected([]);
    } catch (e: any) {
      if (e?.name === 'AbortError') return;
      setError(e.message);
      setData(null);
    } finally {
      if (requestRef.current === ctrl) setLoading(false);
    }
  }, [yearId, gradeId, streamId, sectionId, departmentId, debouncedQ, includeInactive]);
  useEffect(() => {
    void load();
  }, [load, reloadNonce]);
  useEffect(() => () => requestRef.current?.abort(), []);
  // Course registrations, catalog and teacher changes made elsewhere appear here without a manual refresh.
  useRealtimeSync(['academics', 'registrar', 'students'], () => void load());

  // Courses of the edited scope in their saved order (the grade-wide ones when no section is chosen).
  const scopeCourses = useMemo(
    () =>
      (data?.courses ?? [])
        .filter((c) => c.isActive && c.gradeId === gradeId && (sectionId ? c.sectionId === sectionId : !c.sectionId) && (needsStream ? c.streamId === streamId : true))
        .sort((a, b) => a.displayOrder - b.displayOrder || a.subject.name.localeCompare(b.subject.name)),
    [data, gradeId, sectionId, needsStream, streamId],
  );
  const saved: ArrangedItem[] = useMemo(
    () => scopeCourses.map((c) => ({ subjectId: c.subjectId, code: c.subject.code, name: c.subject.name, department: c.subject.department?.name ?? null, course: c })),
    [scopeCourses],
  );
  const list = arranged ?? saved;
  const dirty = arranged !== null && JSON.stringify(arranged.map((a) => a.subjectId)) !== JSON.stringify(saved.map((a) => a.subjectId));
  const inList = new Set(list.map((a) => a.subjectId));
  const available = (data?.available ?? []).filter((s) => !inList.has(s.id));
  const subjectOf = (id: string) => (data?.available ?? []).find((s) => s.id === id);

  const addToArrangement = (subjectIds: string[], at?: number) => {
    const items = subjectIds
      .filter((id) => !inList.has(id))
      .map((id) => subjectOf(id))
      .filter(Boolean)
      .map((s) => ({ subjectId: s!.id, code: s!.code, name: s!.name, department: s!.department?.name ?? null, course: null }));
    if (!items.length) return;
    const next = [...list];
    next.splice(at ?? next.length, 0, ...items);
    setArranged(next);
    setSelected([]);
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= list.length || from === to) return;
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    setArranged(next);
  };
  const removeAt = async (index: number) => {
    const item = list[index]!;
    const c = item.course;
    if (c && (c.academicStatus === 'Published' || c.academicStatus === 'MarksEntered')) {
      const ok = await confirmDialog({
        title: `Remove ${item.name}?`,
        message:
          `It has ${c.academicStatus === 'Published' ? `published results for ${c.studentsWithPublishedResults}` : `marks for ${c.studentsWithMarks}`} student(s). ` +
          'Students without marks stop taking it. Students with marks or published results keep the course and every record.',
        confirmLabel: 'Remove course',
        tone: 'danger',
      });
      if (!ok) return;
    } else if (c && c.enrolledStudents > 0) {
      if (!(await confirmDialog({ title: `Remove ${item.name}?`, message: `${c.enrolledStudents} student(s) without marks stop taking it when you save.`, confirmLabel: 'Remove course' }))) return;
    }
    setArranged(list.filter((_, i) => i !== index));
  };

  const onDragStart = (e: React.DragEvent, payload: DragPayload) => {
    e.dataTransfer.setData('application/x-mafed-course', JSON.stringify(payload));
    e.dataTransfer.setData('text/plain', payload.type === 'add' ? payload.subjectId : String(payload.index));
    e.dataTransfer.effectAllowed = 'move';
  };
  const onDrop = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    setDropIndex(null);
    let payload: DragPayload | null = null;
    try {
      payload = JSON.parse(e.dataTransfer.getData('application/x-mafed-course'));
    } catch {
      payload = null;
    }
    if (!payload) return;
    if (payload.type === 'add') addToArrangement([payload.subjectId], index);
    else move(payload.index, payload.index < index ? index - 1 : index);
  };

  const scopeLabel = `${grade?.name ?? ''}${needsStream ? ` · ${streams.find((s) => s.id === streamId)?.name ?? ''}` : ''}${sectionId ? ` · ${sectionLabel(gradeSections.find((s) => s.id === sectionId)?.name ?? '')}` : ' (all sections)'}`;

  const summarize = (r: any) => {
    const parts: string[] = [];
    if (r.added?.length) parts.push(`registered ${r.added.join(', ')}`);
    if (r.reactivated?.length) parts.push(`re-activated ${r.reactivated.join(', ')}`);
    if (r.reordered) parts.push(`re-ordered ${r.reordered} course(s)`);
    if (r.removedUnused?.length) parts.push(`removed unused ${r.removedUnused.join(', ')}`);
    if (r.deactivated?.length) parts.push(`stopped ${r.deactivated.join(', ')}`);
    if (r.studentRegistrationsCreated) parts.push(`${r.studentRegistrationsCreated} student course registration(s) created`);
    if (r.unassessedRegistrationsDropped) parts.push(`${r.unassessedRegistrationsDropped} unassessed registration(s) dropped`);
    if (r.protected?.length) parts.push(`kept marks/results of ${r.protected.map((p: any) => `${p.subject} (${p.studentsWithRecords} student(s))`).join(', ')}`);
    return parts.length ? `${scopeLabel}: ${parts.join('; ')}.` : `${scopeLabel}: nothing changed.`;
  };

  const save = async () => {
    setSaving(true);
    try {
      const r = await callApi('/api/v1/academics/course-arrangement', 'PUT', {
        academicYearId: yearId,
        gradeId,
        streamId: needsStream ? streamId : undefined,
        sectionId: sectionId || undefined,
        subjectIds: list.map((a) => a.subjectId),
      });
      const msg = summarize(r);
      setResult(msg);
      await onChanged(msg);
    } catch (e: any) {
      onError(e.message);
      setResult(`Error: ${e.message}`);
    } finally {
      setSaving(false);
    }
  };

  const registerSelected = async () => {
    if (!selected.length) return;
    setSaving(true);
    try {
      const r = await callApi('/api/v1/academics/course-registrations', 'POST', {
        academicYearId: yearId,
        gradeId,
        streamId: needsStream ? streamId : undefined,
        sectionId: sectionId || undefined,
        subjectIds: selected,
      });
      const msg = summarize(r);
      setResult(msg);
      await onChanged(msg);
    } catch (e: any) {
      onError(e.message);
      setResult(`Error: ${e.message}`);
    } finally {
      setSaving(false);
    }
  };

  const sel = 'w-full p-2 rounded-lg border border-slate-300 bg-white';
  return (
    <Card className="p-5 bg-white border-slate-200 space-y-4 text-xs" data-testid="course-storage">
      <div>
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-[#B07D4F]" /> 3. Course registration &amp; course storage
        </h3>
        <p className="text-slate-500 mt-0.5">
          Choose the year and grade, then register the grade&apos;s subjects: drag them into the course list (or tick and register), arrange the order, and save.
          Students enrolled in the grade receive the courses automatically; courses with marks or published results keep every record.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-2">
        <label className="space-y-1">
          <span className="font-semibold text-slate-600">Academic year</span>
          <select value={yearId} onChange={(e) => setYearId(e.target.value)} className={sel} data-testid="storage-year">
            {years.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name || y.code}
                {y.isCurrent ? ' (current)' : ''}
                {y.status === 'Closed' ? ' (closed)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-slate-600">Grade</span>
          <select value={gradeId} onChange={(e) => setGradeId(e.target.value)} className={sel} data-testid="storage-grade">
            <option value="">All grades</option>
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
            <select value={streamId} onChange={(e) => setStreamId(e.target.value)} className={sel} data-testid="storage-stream">
              {streams.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          ) : (
            <p className="p-2 rounded-lg border border-dashed border-slate-200 text-slate-400">{gradeId ? 'No stream' : '—'}</p>
          )}
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-slate-600">Section</span>
          <select value={sectionId} onChange={(e) => setSectionId(e.target.value)} className={sel} disabled={!gradeId} data-testid="storage-section">
            <option value="">Whole grade</option>
            {gradeSections.map((s) => (
              <option key={s.id} value={s.id}>
                {sectionLabel(s.name)}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-slate-600">Department</span>
          <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className={sel} data-testid="storage-department">
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-slate-600">Search</span>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2 top-2.5 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or code" className="w-full pl-7 p-2 rounded-lg border border-slate-300" data-testid="storage-search" />
          </div>
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex items-center gap-2 text-slate-600">
          <input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} /> Show stopped (inactive) courses
        </label>
        <button type="button" onClick={() => void load()} className="text-slate-500 hover:text-slate-800 inline-flex items-center gap-1">
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {result && (
        <div className={`p-2.5 rounded-lg border font-semibold ${result.startsWith('Error') ? 'bg-rose-50 border-rose-200 text-rose-900' : 'bg-emerald-50 border-emerald-200 text-emerald-900'}`} role="status" data-testid="storage-result">
          {result}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900" role="alert">
          {error}{' '}
          <button type="button" className="font-bold underline" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}

      {canArrange && data && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-4" data-testid="course-arrangement">
          {/* Drag source: the grade's subjects not registered in this scope */}
          <div className="rounded-xl border border-slate-200 p-3 space-y-2 bg-slate-50/60">
            <div className="flex items-center justify-between">
              <p className="font-bold text-slate-800">{grade?.name} subjects not registered ({available.length})</p>
              <Button size="sm" disabled={!selected.length || saving} onClick={() => void registerSelected()} className="bg-[#0B1843] text-white text-[11px] h-7" data-testid="register-selected">
                <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Register {selected.length || ''}
              </Button>
            </div>
            {available.length === 0 ? (
              <p className="text-slate-500 py-3">Every {grade?.name} subject is registered here. Create a {grade?.name} subject above to add another.</p>
            ) : (
              <ul className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
                {available.map((s) => (
                  <li
                    key={s.id}
                    draggable
                    onDragStart={(e) => onDragStart(e, { type: 'add', subjectId: s.id })}
                    className="flex items-center gap-2 p-2 rounded-lg bg-white border border-slate-200 cursor-grab active:cursor-grabbing hover:border-[#0B1843]"
                    data-testid="available-subject"
                  >
                    <input
                      type="checkbox"
                      checked={selected.includes(s.id)}
                      onChange={() => setSelected((p) => (p.includes(s.id) ? p.filter((x) => x !== s.id) : [...p, s.id]))}
                      aria-label={`Select ${s.name}`}
                    />
                    <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden />
                    <span className="font-semibold text-slate-900 truncate">{s.name}</span>
                    <span className="font-mono text-slate-400">{s.code}</span>
                    <button type="button" onClick={() => addToArrangement([s.id])} className="ml-auto text-[#0B1843] font-bold hover:underline shrink-0" aria-label={`Add ${s.name} to the course list`}>
                      Add →
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Drop target: the arranged course list of the scope */}
          <div
            className={`rounded-xl border-2 p-3 space-y-2 transition-colors ${dropIndex !== null ? 'border-[#0B1843] bg-indigo-50/40' : 'border-dashed border-slate-300'}`}
            onDragOver={(e) => {
              e.preventDefault();
              if (dropIndex === null) setDropIndex(list.length);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropIndex(null);
            }}
            onDrop={(e) => onDrop(e, dropIndex ?? list.length)}
            data-testid="arrangement-dropzone"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-slate-800">
                Courses of {scopeLabel} ({list.length})
              </p>
              <div className="flex gap-2">
                {dirty && (
                  <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => setArranged(null)} disabled={saving}>
                    <RotateCcw className="w-3.5 h-3.5 mr-1" /> Undo changes
                  </Button>
                )}
                <Button size="sm" disabled={!dirty || saving} onClick={() => void save()} className="bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] h-7" data-testid="save-arrangement">
                  {saving ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Save className="w-3.5 h-3.5 mr-1" />} Save arrangement
                </Button>
              </div>
            </div>
            {sectionId && (
              <p className="text-[11px] text-slate-500">
                Section courses are taken only by this section, in addition to the courses of the whole grade.
              </p>
            )}
            {list.length === 0 ? (
              <p className="py-6 text-center text-slate-500">Drop subjects here to register them as {scopeLabel} courses.</p>
            ) : (
              <ol className="space-y-1.5">
                {list.map((item, index) => {
                  const c = item.course;
                  const status = c ? STATUS_STYLE[c.academicStatus] : { label: 'Not saved yet', cls: 'bg-slate-200 text-slate-700' };
                  const locked = c?.academicStatus === 'Published' || c?.academicStatus === 'MarksEntered';
                  return (
                    <li
                      key={item.subjectId}
                      draggable
                      onDragStart={(e) => onDragStart(e, { type: 'move', index })}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const r = e.currentTarget.getBoundingClientRect();
                        setDropIndex(e.clientY < r.top + r.height / 2 ? index : index + 1);
                      }}
                      onDrop={(e) => {
                        e.stopPropagation();
                        onDrop(e, dropIndex ?? index);
                      }}
                      className={`flex flex-wrap items-center gap-2 p-2 rounded-lg bg-white border cursor-grab active:cursor-grabbing ${
                        dropIndex === index ? 'border-t-4 border-t-[#0B1843]' : dropIndex === index + 1 && index === list.length - 1 ? 'border-b-4 border-b-[#0B1843]' : ''
                      } ${c ? 'border-slate-200' : 'border-sky-300 bg-sky-50/50'}`}
                      data-testid="arranged-course"
                    >
                      <span className="w-5 text-right font-mono text-slate-400">{index + 1}</span>
                      <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden />
                      <span className="font-bold text-slate-900">{item.name}</span>
                      <span className="font-mono text-slate-400">{item.code}</span>
                      {item.department && <span className="text-slate-500 hidden sm:inline">· {item.department}</span>}
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${status.cls}`}>{status.label}</span>
                      {locked && <Lock className="w-3 h-3 text-amber-700" aria-label="Academic records protected" />}
                      {c && <span className="text-slate-500">{c.enrolledStudents} student{c.enrolledStudents === 1 ? '' : 's'}</span>}
                      <span className="ml-auto flex items-center gap-1">
                        <button type="button" onClick={() => move(index, index - 1)} disabled={index === 0} className="p-1 rounded hover:bg-slate-100 disabled:opacity-30" aria-label={`Move ${item.name} up`}>
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => move(index, index + 1)} disabled={index === list.length - 1} className="p-1 rounded hover:bg-slate-100 disabled:opacity-30" aria-label={`Move ${item.name} down`}>
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => removeAt(index)} className="p-1 rounded text-rose-600 hover:bg-rose-50" aria-label={`Remove ${item.name} from the course list`}>
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
            {dirty && <p className="text-[11px] font-semibold text-amber-800">Unsaved changes — Save arrangement to apply them to students.</p>}
          </div>
        </div>
      )}

      {!canArrange && gradeId && data?.academicYear.status === 'Closed' && (
        <p className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 flex items-center gap-1.5">
          <Archive className="w-3.5 h-3.5" /> {data.academicYear.name} is closed: its courses are history and cannot be changed.
        </p>
      )}
      {!canArrange && gradeId && data?.academicYear.status !== 'Closed' && (departmentId || debouncedQ || includeInactive) && (
        <p className="text-[11px] text-slate-500">Clear the department, search and “stopped courses” filters to register or arrange courses.</p>
      )}

      {/* Course storage table (all filters) */}
      <div className="space-y-2">
        <p className="font-bold text-slate-800" data-testid="storage-count">
          Registered courses: {data?.courses.length ?? 0}
          {data ? ` · ${data.summary.withMarks} with marks · ${data.summary.published} with published results` : ''}
        </p>
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left min-w-[720px]" data-testid="storage-table">
            <thead className="bg-slate-50 border-b text-[10px] uppercase text-slate-500">
              <tr>
                <th className="py-2 px-3">Grade</th>
                <th className="py-2 px-3">Course</th>
                <th className="py-2 px-3">Department</th>
                <th className="py-2 px-3">Applies to</th>
                <th className="py-2 px-3">Semester</th>
                <th className="py-2 px-3 text-right">Students</th>
                <th className="py-2 px-3">Academic status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && !data ? (
                <tr>
                  <td colSpan={7} className="py-4 text-center text-slate-500">
                    <Loader2 className="w-4 h-4 inline animate-spin mr-1" /> Loading courses…
                  </td>
                </tr>
              ) : !data || data.courses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-4 text-center text-slate-500">
                    {gradeId ? `No courses are registered for ${grade?.name} with these filters.` : 'No courses are registered with these filters.'}
                  </td>
                </tr>
              ) : (
                data.courses.map((c) => (
                  <tr key={c.id} className={c.isActive ? '' : 'bg-slate-50 text-slate-400'} data-testid="storage-row">
                    <td className="py-2 px-3 font-semibold">{c.grade.name}</td>
                    <td className="py-2 px-3">
                      <span className="font-bold text-slate-900">{c.subject.name}</span> <span className="font-mono text-slate-400">({c.subject.code})</span>
                      {!c.isActive && <span className="ml-1 text-[10px] font-bold">· stopped</span>}
                    </td>
                    <td className="py-2 px-3">{c.subject.department?.name ?? '—'}</td>
                    <td className="py-2 px-3">
                      {c.stream?.name ?? 'All streams'}
                      {c.sectionName ? ` · ${sectionLabel(c.sectionName)}` : ' · All sections'}
                    </td>
                    <td className="py-2 px-3">{c.semester === 'Both' ? 'Full year' : c.semester}</td>
                    <td className="py-2 px-3 text-right font-mono">{c.enrolledStudents}</td>
                    <td className="py-2 px-3">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${STATUS_STYLE[c.academicStatus].cls}`}>{STATUS_STYLE[c.academicStatus].label}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Card>
  );
}
