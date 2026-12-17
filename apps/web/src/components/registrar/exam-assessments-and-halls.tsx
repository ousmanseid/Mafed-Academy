'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Armchair, Building2, Eraser, Save } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { toast } from '@/lib/toast';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';

export type AssessmentCategory = 'test' | 'assignment' | 'final';

const LABEL: Record<AssessmentCategory, string> = { test: 'Test', assignment: 'Assignment', final: 'Final Examination' };
const ORDER: AssessmentCategory[] = ['test', 'assignment', 'final'];

/** The same shares the API applies: Final 60 with others (who share 40), otherwise the assessments share 100. */
export function assessmentShares(active: AssessmentCategory[]) {
  const hasFinal = active.includes('final');
  const others = active.filter((c) => c !== 'final').length;
  if (hasFinal && others === 0) return { finalMax: 100, sharedMax: 0 };
  if (hasFinal) return { finalMax: 60, sharedMax: 40 };
  return { finalMax: 0, sharedMax: 100 };
}

export function describeAssessments(active: AssessmentCategory[]) {
  const { finalMax, sharedMax } = assessmentShares(active);
  const others = active.filter((c) => c !== 'final').map((c) => LABEL[c]);
  if (active.includes('final') && others.length === 0) return 'Final Examination out of 100.';
  if (active.includes('final')) return `${others.join(' + ')} share ${sharedMax} marks; Final Examination out of ${finalMax}.`;
  return others.length === 1 ? `${others[0]} out of 100.` : `${others.join(' + ')} share 100 marks (no final examination).`;
}

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    credentials: 'include',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.success === false) {
    throw new Error(json?.error?.message || json?.message || `Request failed (${res.status})`);
  }
  return json?.data ?? json;
}

/** Choose which assessments the examination uses; teachers then enter marks only for these. */
export function AssessmentSetEditor({
  examId,
  status,
  assessments,
  onChanged,
}: {
  examId: string;
  status: string;
  assessments: AssessmentCategory[];
  onChanged: () => void;
}) {
  const [chosen, setChosen] = useState<AssessmentCategory[]>(assessments);
  const [busy, setBusy] = useState(false);
  useEffect(() => setChosen(assessments), [assessments, examId]);
  const editable = status === 'Draft' || status === 'Active';
  const changed = chosen.join(',') !== assessments.join(',');

  const save = async () => {
    setBusy(true);
    try {
      const res = await send(`/api/v1/registrar/examinations/${examId}/assessments`, 'PATCH', { assessments: chosen });
      toast.success('Assessments updated', {
        description: `${describeAssessments(chosen)}${res?.componentsRemoved ? ` ${res.componentsRemoved} unused component(s) removed.` : ''}`,
      });
      onChanged();
    } catch (err) {
      toast.error('Assessments not changed', { description: (err as Error).message });
      setChosen(assessments);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-slate-900">Assessments used in this examination</span>
        {editable && changed && (
          <Button type="button" size="sm" disabled={busy || chosen.length === 0} onClick={() => void save()} className="bg-[#0B1843] text-white text-[11px] font-bold">
            <Save className="w-3 h-3 mr-1" /> Save assessments
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        {ORDER.map((c) => (
          <label key={c} className={`inline-flex items-center gap-1.5 ${editable ? 'cursor-pointer' : 'opacity-70'}`}>
            <input
              type="checkbox"
              disabled={!editable || busy}
              checked={chosen.includes(c)}
              onChange={(e) =>
                setChosen((prev) => ORDER.filter((o) => (o === c ? e.target.checked : prev.includes(o))))
              }
            />
            <span className="font-semibold">{LABEL[c]}</span>
          </label>
        ))}
      </div>
      <p className="text-[11px] text-slate-500">
        {chosen.length === 0 ? 'Choose at least one assessment.' : describeAssessments(chosen)} Teachers enter marks only for these;
        halls and seats apply only when a Final Examination is used.
        {editable ? ' Changing is possible until marks are recorded.' : ''}
      </p>
    </div>
  );
}

interface SeatingData {
  examination: { id: string; name: string; status: string; hasFinalExamination: boolean };
  classrooms: Array<{ id: string; roomCode: string; building: string; capacity: number; roomType: string }>;
  halls: Array<{ hallName: string; classroomId: string | null; seated: number; capacity: number | null }>;
  candidates: Array<{
    studentEnrollmentId: string;
    studentCode: string;
    studentName: string;
    sectionName: string | null;
    hallName: string | null;
    seatNo: string | null;
  }>;
  seatedCount: number;
}

/** Final-examination halls and seats: allocate candidates to classrooms, move a student, or clear. */
export function ExamHallsPanel({ examId }: { examId: string }) {
  const [data, setData] = useState<SeatingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [rooms, setRooms] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [edit, setEdit] = useState<{ id: string; hallName: string; seatNo: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/registrar/examinations/${examId}/seating`, { credentials: 'include', cache: 'no-store' });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error?.message || `Request failed (${res.status})`);
      setData(json?.data ?? json);
    } catch (err) {
      toast.error('Could not load examination halls', { description: (err as Error).message });
    } finally {
      setLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    setLoading(true);
    setRooms([]);
    setEdit(null);
    void load();
  }, [load]);
  useRealtimeSync(['academics'], () => void load());

  const capacity = useMemo(
    () => rooms.reduce((s, id) => s + (data?.classrooms.find((c) => c.id === id)?.capacity ?? 0), 0),
    [rooms, data],
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = data?.candidates ?? [];
    return q
      ? list.filter((c) => `${c.studentName} ${c.studentCode} ${c.sectionName ?? ''} ${c.hallName ?? ''}`.toLowerCase().includes(q))
      : list;
  }, [data, query]);

  const act = async (fn: () => Promise<unknown>, ok: string, fail: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      await load();
      return true;
    } catch (err) {
      toast.error(fail, { description: (err as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <Card className="p-4 text-xs text-slate-500">Loading examination halls…</Card>;
  if (!data) return null;
  const closed = data.examination.status === 'Closed';
  const candidates = data.candidates.length;

  return (
    <Card className="p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
          <Building2 className="w-4 h-4" /> Final examination halls &amp; seats — {data.examination.name}
        </h2>
        {data.examination.hasFinalExamination && (
          <span className="text-[11px] font-semibold text-slate-600">
            {data.seatedCount} of {candidates} candidates seated
          </span>
        )}
      </div>

      {!data.examination.hasFinalExamination ? (
        <p className="text-slate-500">
          This examination has no Final Examination, so there are no halls or seats. Students see their tests and assignments in their results only.
        </p>
      ) : (
        <>
          {!closed && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="font-bold text-slate-800">Seat every candidate automatically</div>
              <p className="text-[11px] text-slate-500">
                Choose classrooms in the order to fill them. Students are seated by section and name, numbered from 1 in each hall. This replaces the current seating.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {data.classrooms.map((c) => {
                  const idx = rooms.indexOf(c.id);
                  return (
                    <label key={c.id} className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 cursor-pointer ${idx >= 0 ? 'border-[#0C1840] bg-white' : 'border-slate-200 bg-white/60'}`}>
                      <input
                        type="checkbox"
                        checked={idx >= 0}
                        onChange={(e) => setRooms((prev) => (e.target.checked ? [...prev, c.id] : prev.filter((r) => r !== c.id)))}
                      />
                      <span className="font-semibold">{c.building} · {c.roomCode}</span>
                      <span className="ml-auto text-slate-500">{c.capacity} seats{idx >= 0 ? ` · #${idx + 1}` : ''}</span>
                    </label>
                  );
                })}
                {data.classrooms.length === 0 && <p className="text-slate-500">No classrooms are registered yet.</p>}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`text-[11px] font-semibold ${rooms.length && capacity < candidates ? 'text-rose-700' : 'text-slate-600'}`}>
                  {rooms.length ? `${capacity} seats chosen for ${candidates} candidates` : `${candidates} candidates to seat`}
                </span>
                <div className="flex gap-2">
                  {data.seatedCount > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        if (!window.confirm('Remove every hall and seat of this examination?')) return;
                        void act(() => send(`/api/v1/registrar/examinations/${examId}/seating`, 'DELETE'), 'Seating cleared', 'Seating not cleared');
                      }}
                      className="text-[11px]"
                    >
                      <Eraser className="w-3 h-3 mr-1" /> Clear seating
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || rooms.length === 0 || capacity < candidates || candidates === 0}
                    onClick={() =>
                      void act(
                        () => send(`/api/v1/registrar/examinations/${examId}/seating/auto`, 'POST', { classroomIds: rooms }),
                        `Seated ${candidates} candidates in ${rooms.length} hall(s)`,
                        'Seating not saved',
                      )
                    }
                    className="bg-[#0B1843] text-white text-[11px] font-bold"
                  >
                    <Armchair className="w-3 h-3 mr-1" /> Seat candidates
                  </Button>
                </div>
              </div>
            </div>
          )}

          {data.halls.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {data.halls.map((h) => (
                <span key={h.hallName} className="px-2 py-1 rounded-lg bg-[#0C1840]/5 border border-[#0C1840]/15 font-semibold">
                  {h.hallName}: {h.seated}{h.capacity ? ` / ${h.capacity}` : ''}
                </span>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search student, ID, section or hall…"
              className="p-2 rounded border border-slate-300 text-xs bg-white w-full sm:w-72"
            />
          </div>
          <div className="max-h-96 overflow-y-auto rounded-xl border border-slate-200">
            <table className="w-full">
              <thead className="text-[10px] uppercase text-slate-500 bg-slate-50 sticky top-0">
                <tr>
                  <th className="text-left px-2 py-1.5">Student</th>
                  <th className="text-left px-2 py-1.5">Section</th>
                  <th className="text-left px-2 py-1.5">Hall</th>
                  <th className="text-left px-2 py-1.5">Seat</th>
                  <th className="px-2 py-1.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 && (
                  <tr><td colSpan={5} className="px-2 py-3 text-slate-500">{candidates === 0 ? 'No students are registered for this examination yet.' : 'No match.'}</td></tr>
                )}
                {filtered.slice(0, 300).map((c) =>
                  edit?.id === c.studentEnrollmentId ? (
                    <tr key={c.studentEnrollmentId} className="bg-amber-50/50">
                      <td className="px-2 py-1.5 font-semibold">{c.studentName} <span className="font-mono text-slate-400">{c.studentCode}</span></td>
                      <td className="px-2 py-1.5">{c.sectionName ?? '—'}</td>
                      <td className="px-2 py-1.5">
                        <input value={edit.hallName} onChange={(e) => setEdit({ ...edit, hallName: e.target.value })} className="p-1 rounded border border-slate-300 w-40" aria-label="Hall" />
                      </td>
                      <td className="px-2 py-1.5">
                        <input value={edit.seatNo} onChange={(e) => setEdit({ ...edit, seatNo: e.target.value })} className="p-1 rounded border border-slate-300 w-16" aria-label="Seat" />
                      </td>
                      <td className="px-2 py-1.5 text-right whitespace-nowrap">
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy || !edit.hallName.trim() || !edit.seatNo.trim()}
                          onClick={() =>
                            void act(
                              () =>
                                send(`/api/v1/registrar/examinations/${examId}/seating/${c.studentEnrollmentId}`, 'PUT', {
                                  hallName: edit.hallName,
                                  seatNo: edit.seatNo,
                                  classroomId: data.halls.find((h) => h.hallName === edit.hallName.trim())?.classroomId ?? undefined,
                                }),
                              `${c.studentName}: ${edit.hallName}, seat ${edit.seatNo}`,
                              'Seat not changed',
                            ).then((ok) => ok && setEdit(null))
                          }
                          className="bg-[#0B1843] text-white text-[11px] font-bold h-7"
                        >
                          Save
                        </Button>
                        <Button type="button" size="sm" variant="ghost" onClick={() => setEdit(null)} className="text-[11px] h-7">Cancel</Button>
                      </td>
                    </tr>
                  ) : (
                    <tr key={c.studentEnrollmentId}>
                      <td className="px-2 py-1.5 font-semibold">{c.studentName} <span className="font-mono text-slate-400">{c.studentCode}</span></td>
                      <td className="px-2 py-1.5">{c.sectionName ?? '—'}</td>
                      <td className="px-2 py-1.5">{c.hallName ?? <span className="text-slate-400">Not seated</span>}</td>
                      <td className="px-2 py-1.5 font-mono">{c.seatNo ?? '—'}</td>
                      <td className="px-2 py-1.5 text-right">
                        {!closed && (
                          <button
                            type="button"
                            onClick={() => setEdit({ id: c.studentEnrollmentId, hallName: c.hallName ?? data.halls[0]?.hallName ?? '', seatNo: c.seatNo ?? '' })}
                            className="text-[11px] font-semibold text-[#0C1840] hover:underline"
                          >
                            {c.hallName ? 'Move' : 'Assign'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
            {filtered.length > 300 && <p className="px-2 py-1.5 text-[11px] text-slate-500">Showing 300 of {filtered.length}; search to narrow.</p>}
          </div>
        </>
      )}
    </Card>
  );
}
