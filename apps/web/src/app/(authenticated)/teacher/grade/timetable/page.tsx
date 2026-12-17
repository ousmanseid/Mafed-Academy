'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CalendarClock, CheckCircle2, Loader2, Pencil, Plus, Send, Trash2, X } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';

interface Period {
  periodNo: number;
  name: string;
  startTime: string;
  endTime: string;
  isBreak?: boolean;
}
interface Overview {
  grades: Array<{ id: string; name: string }>;
  gradeId: string;
  academicYears: Array<{ id: string; name: string; isCurrent: boolean }>;
  academicYearId: string | null;
  terms: Array<{ id: string; name: string; semester: string | null }>;
  timetables: Array<{ id: string; termId: string; termName: string; versionNo: number; status: string; publishedAt: string | null; slotCount: number }>;
  periods: Period[];
}
interface Slot {
  id: string;
  sectionId: string;
  sectionName: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  teacherEmployeeId: string;
  teacherName: string;
  classroomId: string;
  classroomCode: string;
  dayOfWeek: number;
  dayName: string;
  periodNo: number;
  startTime: string;
  endTime: string;
  conflict: string | null;
}
interface Detail {
  timetable: { id: string; status: string; versionNo: number; publishedAt: string | null; editable: boolean };
  grade: { id: string; name: string } | null;
  term: { id: string; name: string; semester: string | null } | null;
  academicYear: { id: string; name: string } | null;
  periods: Period[];
  days: Array<{ dayOfWeek: number; name: string }>;
  sections: Array<{
    id: string;
    name: string;
    classroomId: string | null;
    classroomCode: string | null;
    subjects: Array<{
      subjectId: string;
      code: string;
      name: string;
      weeklyPeriods: number;
      scheduledPeriods: number;
      teachers: Array<{ employeeId: string; name: string; role: string }>;
    }>;
  }>;
  classrooms: Array<{ id: string; roomCode: string; building: string; roomType: string }>;
  slots: Slot[];
  conflictCount: number;
}
interface FormState {
  slotId: string | null;
  subjectId: string;
  teacherEmployeeId: string;
  classroomId: string;
  dayOfWeek: number;
  periodNo: number;
  startTime: string;
  endTime: string;
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    cache: 'no-store',
    credentials: 'include',
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json', ...(init.headers || {}) } : init?.headers,
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message || body?.message || 'The request failed.');
  return (body && typeof body === 'object' && 'success' in body && 'data' in body ? body.data : body) as T;
}

const select = 'w-full h-9 px-2 rounded-lg border border-slate-200 text-xs bg-white';
const label = 'text-[11px] font-bold text-slate-500 uppercase';

/**
 * Head of Grade timetable builder. One timetable per grade and semester: edit the Draft (a copy of the
 * published version), then publish; students, guardians and teachers see the published version.
 */
export default function GradeTimetablePage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [gradeId, setGradeId] = useState('');
  const [yearId, setYearId] = useState('');
  const [termId, setTermId] = useState('');
  const [detail, setDetail] = useState<Detail | null>(null);
  const [sectionId, setSectionId] = useState('');
  const [form, setForm] = useState<FormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // The grade/year the last overview was loaded for: adopting the server's defaults after the first load
  // must not fetch the same overview a second time.
  const loadedFor = useRef<string | null>(null);
  // The timetable whose detail was last requested (a new overview object must not re-request it in flight).
  const requestedDetail = useRef<string | null>(null);

  const loadOverview = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoading(true);
      try {
        const q = new URLSearchParams({ ...(gradeId ? { gradeId } : {}), ...(yearId ? { academicYearId: yearId } : {}) });
        const data = await call<Overview>(`/api/v1/gradehead/timetables?${q.toString()}`);
        loadedFor.current = `${data.gradeId}|${data.academicYearId ?? ''}`;
        setOverview(data);
        if (!gradeId) setGradeId(data.gradeId);
        if (!yearId && data.academicYearId) setYearId(data.academicYearId);
        setError(null);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [gradeId, yearId],
  );

  useEffect(() => {
    if (gradeId && loadedFor.current === `${gradeId}|${yearId}`) return;
    void loadOverview();
  }, [loadOverview, gradeId, yearId]);

  useEffect(() => {
    if (overview && overview.terms.length && !overview.terms.some((t) => t.id === termId)) setTermId(overview.terms[0]!.id);
  }, [overview, termId]);

  const versions = useMemo(() => (overview?.timetables ?? []).filter((t) => t.termId === termId), [overview, termId]);
  const draft = versions.find((v) => v.status === 'Draft');
  const published = versions.find((v) => v.status === 'Published');

  const openTimetable = useCallback(async (id: string, quiet = false) => {
    if (!quiet) setBusy(true);
    try {
      const d = await call<Detail>(`/api/v1/gradehead/timetables/${id}`);
      setDetail(d);
      setSectionId((prev) => (d.sections.some((s) => s.id === prev) ? prev : d.sections[0]?.id ?? ''));
      setError(null);
    } catch (err) {
      requestedDetail.current = null; // allow a later retry of the same timetable
      setError((err as Error).message);
    } finally {
      if (!quiet) setBusy(false);
    }
  }, []);

  // Show the draft when there is one, else the published version.
  useEffect(() => {
    const target = draft ?? published;
    if (target && target.id !== detail?.timetable.id && requestedDetail.current !== target.id) {
      requestedDetail.current = target.id;
      void openTimetable(target.id);
    }
    if (!target) {
      requestedDetail.current = null;
      setDetail(null);
    }
  }, [draft, published, detail?.timetable.id, openTimetable]);

  useRealtimeSync(['academics'], () => {
    void loadOverview(true);
    if (detail) void openTimetable(detail.timetable.id, true);
  });

  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await fn();
      setFeedback(done);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const startDraft = () =>
    run(async () => {
      const t = await call<{ id: string; reused: boolean }>('/api/v1/gradehead/timetables', {
        method: 'POST',
        body: JSON.stringify({ gradeId, academicYearId: yearId, termId }),
      });
      await loadOverview(true);
      await openTimetable(t.id, true);
    }, published ? 'Draft opened as a copy of the published timetable. Publish it to replace the live version.' : 'Draft timetable created.');

  const section = detail?.sections.find((s) => s.id === sectionId) ?? null;
  const subject = section?.subjects.find((s) => s.subjectId === form?.subjectId) ?? null;
  const teachingPeriods = (detail?.periods ?? []).filter((p) => !p.isBreak);
  const rowsForGrid = useMemo(() => {
    // Standard teaching periods plus any custom times used in this section.
    const rows = new Map<string, { periodNo: number; startTime: string; endTime: string; name: string }>();
    for (const p of teachingPeriods) rows.set(`${p.periodNo}|${p.startTime}`, { periodNo: p.periodNo, startTime: p.startTime, endTime: p.endTime, name: p.name });
    for (const s of detail?.slots ?? []) {
      if (s.sectionId !== sectionId) continue;
      const key = `${s.periodNo}|${s.startTime}`;
      if (!rows.has(key)) rows.set(key, { periodNo: s.periodNo, startTime: s.startTime, endTime: s.endTime, name: `Period ${s.periodNo}` });
    }
    return [...rows.values()].sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [teachingPeriods, detail?.slots, sectionId]);

  const openForm = (dayOfWeek: number, row: { periodNo: number; startTime: string; endTime: string }, slot?: Slot) => {
    if (!detail?.timetable.editable || !section) return;
    setForm(
      slot
        ? {
            slotId: slot.id,
            subjectId: slot.subjectId,
            teacherEmployeeId: slot.teacherEmployeeId,
            classroomId: slot.classroomId,
            dayOfWeek: slot.dayOfWeek,
            periodNo: slot.periodNo,
            startTime: slot.startTime,
            endTime: slot.endTime,
          }
        : {
            slotId: null,
            subjectId: section.subjects[0]?.subjectId ?? '',
            teacherEmployeeId: section.subjects[0]?.teachers[0]?.employeeId ?? '',
            classroomId: section.classroomId ?? '',
            dayOfWeek,
            periodNo: row.periodNo,
            startTime: row.startTime,
            endTime: row.endTime,
          },
    );
  };

  const saveSlot = () =>
    form &&
    detail &&
    run(async () => {
      const payload = {
        sectionId,
        subjectId: form.subjectId,
        teacherEmployeeId: form.teacherEmployeeId,
        classroomId: form.classroomId || null,
        dayOfWeek: Number(form.dayOfWeek),
        periodNo: Number(form.periodNo),
        startTime: form.startTime,
        endTime: form.endTime,
      };
      const d = await call<Detail>(
        form.slotId ? `/api/v1/gradehead/timetables/${detail.timetable.id}/slots/${form.slotId}` : `/api/v1/gradehead/timetables/${detail.timetable.id}/slots`,
        { method: form.slotId ? 'PATCH' : 'POST', body: JSON.stringify(payload) },
      );
      setDetail(d);
      setForm(null);
      void loadOverview(true);
    }, form.slotId ? 'Period updated.' : 'Period added.');

  const removeSlot = (slot: Slot) =>
    detail &&
    window.confirm(`Remove ${slot.subjectName} on ${slot.dayName} ${slot.startTime}?`) &&
    run(async () => {
      setDetail(await call<Detail>(`/api/v1/gradehead/timetables/${detail.timetable.id}/slots/${slot.id}`, { method: 'DELETE' }));
      void loadOverview(true);
    }, 'Period removed.');

  const publish = () =>
    detail &&
    window.confirm('Publish this timetable? Students, guardians and teachers will see it immediately and the previous version is archived.') &&
    run(async () => {
      setDetail(await call<Detail>(`/api/v1/gradehead/timetables/${detail.timetable.id}/publish`, { method: 'POST', body: '{}' }));
      await loadOverview(true);
    }, 'Timetable published. Students, guardians and teachers now see this version.');

  const discard = () =>
    detail &&
    window.confirm('Discard this draft? The published timetable (if any) stays as it is.') &&
    run(async () => {
      await call(`/api/v1/gradehead/timetables/${detail.timetable.id}`, { method: 'DELETE' });
      setDetail(null);
      await loadOverview(true);
    }, 'Draft discarded.');

  if (loading && !overview) {
    return (
      <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading timetables…
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-12">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-2 text-xs font-bold text-amber-700 uppercase tracking-wider mb-1">
          <CalendarClock className="w-4 h-4" /> Head of Grade
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900">Grade timetable</h1>
        <p className="text-xs text-slate-500 mt-1">
          Build the weekly timetable of each section from the grade&apos;s curriculum and assigned teachers. Teacher, classroom and section clashes
          are blocked, including against other grades&apos; published timetables. Publishing makes it the timetable students, guardians and teachers see.
        </p>
      </div>

      <Card className="p-4 bg-white border-slate-200 grid grid-cols-2 md:grid-cols-4 gap-3">
        {(overview?.grades.length ?? 0) > 1 && (
          <label className={label}>
            Grade
            <select className={select} value={gradeId} onChange={(e) => { setGradeId(e.target.value); setDetail(null); }} aria-label="Grade">
              {overview!.grades.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </label>
        )}
        <label className={label}>
          Academic year
          <select className={select} value={yearId} onChange={(e) => { setYearId(e.target.value); setTermId(''); setDetail(null); }} aria-label="Academic year">
            {(overview?.academicYears ?? []).map((y) => (
              <option key={y.id} value={y.id}>{y.name}{y.isCurrent ? ' (current)' : ''}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Semester
          <select className={select} value={termId} onChange={(e) => { setTermId(e.target.value); setDetail(null); }} aria-label="Semester">
            {(overview?.terms ?? []).map((t) => (
              <option key={t.id} value={t.id}>{t.semester ?? t.name}{t.semester && t.semester !== t.name ? ` · ${t.name}` : ''}</option>
            ))}
          </select>
        </label>
        <div className="flex items-end gap-2 text-[11px] text-slate-600">
          {published ? (
            <span className="px-2 py-1 rounded bg-emerald-50 text-emerald-800 font-bold">Live: version {published.versionNo} ({published.slotCount} periods)</span>
          ) : (
            <span className="px-2 py-1 rounded bg-slate-100 font-bold">Nothing published yet</span>
          )}
        </div>
      </Card>

      {feedback && (
        <div role="status" className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs font-bold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {feedback}
        </div>
      )}
      {error && (
        <div role="alert" className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs font-bold text-red-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {!draft && termId && (
        <Card className="p-4 bg-white border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-slate-600">
            {published
              ? 'To change the live timetable, open a draft. It starts as a copy of the published version; students keep seeing the published one until you publish the draft.'
              : 'No timetable exists for this semester yet. Create a draft to start scheduling.'}
          </p>
          <Button onClick={startDraft} disabled={busy || !yearId} className="bg-[#0B1843] text-white text-xs font-bold whitespace-nowrap">
            <Plus className="w-4 h-4 mr-1" /> {published ? 'Open a draft to edit' : 'Create draft timetable'}
          </Button>
        </Card>
      )}

      {detail && (
        <Card className="p-4 bg-white border-slate-200 space-y-4" data-testid="timetable-editor">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-700">
              <span className="font-bold">
                {detail.grade?.name} · {detail.academicYear?.name} · {detail.term?.semester ?? detail.term?.name}
              </span>{' '}
              · version {detail.timetable.versionNo} ·{' '}
              <span className={`px-2 py-0.5 rounded font-bold ${detail.timetable.status === 'Draft' ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800'}`}>
                {detail.timetable.status}
              </span>
              {detail.conflictCount > 0 && (
                <span className="ml-2 px-2 py-0.5 rounded bg-red-100 text-red-800 font-bold">{detail.conflictCount} clash(es) with other grades</span>
              )}
            </div>
            {detail.timetable.editable && (
              <div className="flex gap-2">
                <Button variant="outline" onClick={discard} disabled={busy} className="text-xs font-bold">
                  <Trash2 className="w-4 h-4 mr-1" /> Discard draft
                </Button>
                <Button onClick={publish} disabled={busy || detail.slots.length === 0} className="bg-[#0B1843] text-white text-xs font-bold">
                  {busy ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Send className="w-4 h-4 mr-1" />} Publish timetable
                </Button>
              </div>
            )}
          </div>

          <div className="flex gap-2 overflow-x-auto">
            {detail.sections.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => { setSectionId(s.id); setForm(null); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${s.id === sectionId ? 'bg-[#0B1843] text-white border-[#0B1843]' : 'bg-white text-slate-700 border-slate-200'}`}
              >
                Section {s.name} ({detail.slots.filter((x) => x.sectionId === s.id).length})
              </button>
            ))}
            {detail.sections.length === 0 && <p className="text-xs text-slate-500">This grade has no active sections in this academic year.</p>}
          </div>

          {section && (
            <>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs" data-testid="timetable-grid">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="py-2 px-2 text-left w-28">Period</th>
                      {detail.days.map((d) => (
                        <th key={d.dayOfWeek} className="py-2 px-2 text-left">{d.name}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rowsForGrid.map((row) => (
                      <tr key={`${row.periodNo}|${row.startTime}`}>
                        <td className="py-1.5 px-2 align-top">
                          <p className="font-bold text-slate-800">{row.name}</p>
                          <p className="font-mono text-[10px] text-slate-500">{row.startTime}–{row.endTime}</p>
                        </td>
                        {detail.days.map((d) => {
                          const slot = detail.slots.find(
                            (x) => x.sectionId === sectionId && x.dayOfWeek === d.dayOfWeek && x.periodNo === row.periodNo && x.startTime === row.startTime,
                          );
                          return (
                            <td key={d.dayOfWeek} className="py-1 px-1 align-top min-w-[120px]">
                              {slot ? (
                                <div className={`rounded-md p-1.5 border ${slot.conflict ? 'border-red-300 bg-red-50' : 'border-indigo-100 bg-indigo-50/60'}`}>
                                  <p className="font-bold text-slate-900">{slot.subjectName}</p>
                                  <p className="text-[10px] text-slate-600">{slot.teacherName}</p>
                                  <p className="text-[10px] text-slate-500">Room {slot.classroomCode}</p>
                                  {slot.conflict && <p className="text-[10px] font-bold text-red-700">{slot.conflict}</p>}
                                  {detail.timetable.editable && (
                                    <div className="flex gap-2 mt-1">
                                      <button type="button" aria-label="Edit period" onClick={() => openForm(d.dayOfWeek, row, slot)} className="text-indigo-700">
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button type="button" aria-label="Remove period" onClick={() => void removeSlot(slot)} className="text-rose-700">
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              ) : detail.timetable.editable ? (
                                <button
                                  type="button"
                                  onClick={() => openForm(d.dayOfWeek, row)}
                                  className="w-full h-12 rounded-md border border-dashed border-slate-200 text-slate-400 hover:border-indigo-300 hover:text-indigo-600 text-[10px]"
                                >
                                  + Add
                                </button>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {form && (
                <div className="border border-indigo-200 bg-indigo-50/40 rounded-lg p-3 space-y-3" data-testid="slot-form">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-slate-800">{form.slotId ? 'Edit period' : 'Add period'} · Section {section.name}</p>
                    <button type="button" aria-label="Close" onClick={() => setForm(null)}>
                      <X className="w-4 h-4 text-slate-500" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2">
                    <label className={`${label} col-span-2`}>
                      Subject (curriculum)
                      <select
                        className={select}
                        aria-label="Subject"
                        value={form.subjectId}
                        onChange={(e) => {
                          const next = section.subjects.find((s) => s.subjectId === e.target.value);
                          setForm({ ...form, subjectId: e.target.value, teacherEmployeeId: next?.teachers[0]?.employeeId ?? '' });
                        }}
                      >
                        {section.subjects.map((s) => (
                          <option key={s.subjectId} value={s.subjectId}>
                            {s.name} ({s.scheduledPeriods}/{s.weeklyPeriods} per week)
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className={`${label} col-span-2`}>
                      Teacher (assigned)
                      <select className={select} aria-label="Teacher" value={form.teacherEmployeeId} onChange={(e) => setForm({ ...form, teacherEmployeeId: e.target.value })}>
                        {(subject?.teachers ?? []).length === 0 && <option value="">No teacher assigned to this subject</option>}
                        {(subject?.teachers ?? []).map((t) => (
                          <option key={t.employeeId} value={t.employeeId}>{t.name}{t.role !== 'Primary' ? ` (${t.role})` : ''}</option>
                        ))}
                      </select>
                    </label>
                    <label className={label}>
                      Classroom
                      <select className={select} aria-label="Classroom" value={form.classroomId} onChange={(e) => setForm({ ...form, classroomId: e.target.value })}>
                        <option value="">{section.classroomCode ? `Home room (${section.classroomCode})` : 'Choose…'}</option>
                        {detail.classrooms.map((c) => (
                          <option key={c.id} value={c.id}>{c.roomCode} · {c.building}</option>
                        ))}
                      </select>
                    </label>
                    <label className={label}>
                      Day
                      <select className={select} aria-label="Day" value={form.dayOfWeek} onChange={(e) => setForm({ ...form, dayOfWeek: Number(e.target.value) })}>
                        {detail.days.map((d) => (
                          <option key={d.dayOfWeek} value={d.dayOfWeek}>{d.name}</option>
                        ))}
                      </select>
                    </label>
                    <label className={label}>
                      Period
                      <input
                        type="number"
                        min={1}
                        max={12}
                        aria-label="Period number"
                        className={select}
                        value={form.periodNo}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          const std = teachingPeriods.find((p) => p.periodNo === n);
                          setForm({ ...form, periodNo: n, ...(std ? { startTime: std.startTime, endTime: std.endTime } : {}) });
                        }}
                      />
                    </label>
                    <label className={label}>
                      Start – end
                      <div className="flex gap-1">
                        <input type="time" aria-label="Start time" className={select} value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
                        <input type="time" aria-label="End time" className={select} value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
                      </div>
                    </label>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" onClick={() => setForm(null)} className="text-xs">Cancel</Button>
                    <Button onClick={() => void saveSlot()} disabled={busy || !form.subjectId || !form.teacherEmployeeId} className="bg-[#0B1843] text-white text-xs font-bold">
                      {busy ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null} Save period
                    </Button>
                  </div>
                </div>
              )}

              <div className="text-[11px] text-slate-600">
                <p className="font-bold text-slate-800 mb-1">Curriculum coverage · Section {section.name}</p>
                <div className="flex flex-wrap gap-1.5">
                  {section.subjects.map((s) => (
                    <span
                      key={s.subjectId}
                      className={`px-2 py-0.5 rounded font-bold ${
                        s.teachers.length === 0
                          ? 'bg-red-100 text-red-800'
                          : s.scheduledPeriods >= s.weeklyPeriods
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-900'
                      }`}
                      title={s.teachers.length === 0 ? 'No teacher is assigned to this subject in this section.' : undefined}
                    >
                      {s.name}: {s.scheduledPeriods}/{s.weeklyPeriods}
                      {s.teachers.length === 0 ? ' · no teacher' : ''}
                    </span>
                  ))}
                  {section.subjects.length === 0 && <span>No active curriculum subjects for this semester.</span>}
                </div>
              </div>
            </>
          )}
        </Card>
      )}
    </div>
  );
}
