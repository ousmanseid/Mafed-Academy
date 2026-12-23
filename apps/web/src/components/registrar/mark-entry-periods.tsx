'use client';

import React, { useEffect, useState } from 'react';
import { CalendarClock, Save, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/lib/toast';

export interface EntryWindowView {
  category: 'test' | 'assignment' | 'final';
  label: string;
  opensAt: string | null;
  closesAt: string | null;
  isActive: boolean;
  state: 'open' | 'not_set' | 'inactive' | 'not_started' | 'ended';
  open: boolean;
  reason: string | null;
}

const STATE_STYLE: Record<EntryWindowView['state'], { text: string; cls: string }> = {
  open: { text: 'Open now', cls: 'bg-emerald-100 text-emerald-800' },
  not_set: { text: 'Not opened', cls: 'bg-slate-100 text-slate-600' },
  inactive: { text: 'Switched off', cls: 'bg-slate-200 text-slate-700' },
  not_started: { text: 'Scheduled', cls: 'bg-sky-100 text-sky-800' },
  ended: { text: 'Closed', cls: 'bg-rose-100 text-rose-800' },
};

/** ISO -> value for <input type="datetime-local"> in the browser's time zone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface Row {
  category: EntryWindowView['category'];
  label: string;
  opensAt: string;
  closesAt: string;
  isActive: boolean;
}

/**
 * Mark Submission: the Registrar opens mark entry per assessment type (Test, Assignment, Final) with a start and
 * an end time. The server refuses any mark outside these periods; teachers' gradebooks update live.
 */
export function MarkEntryPeriodsPanel({
  examId,
  examName,
  status,
  windows,
  onSaved,
}: {
  examId: string;
  examName: string;
  status: string;
  windows: EntryWindowView[];
  onSaved: () => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setRows(
      windows.map((w) => ({
        category: w.category,
        label: w.label,
        opensAt: toLocalInput(w.opensAt),
        closesAt: toLocalInput(w.closesAt),
        isActive: w.opensAt ? w.isActive : true,
      })),
    );
  }, [windows, examId]);

  const editable = status !== 'Closed';
  const set = (i: number, patch: Partial<Row>) => setRows((prev) => prev.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  const openNow = (i: number, days: number) => {
    const start = new Date();
    const end = new Date(start.getTime() + days * 86_400_000);
    set(i, { opensAt: toLocalInput(start.toISOString()), closesAt: toLocalInput(end.toISOString()), isActive: true });
  };

  const save = async () => {
    const filled = rows.filter((r) => r.opensAt || r.closesAt);
    if (filled.length === 0) {
      toast.error('Nothing to save', { description: 'Give a start and end time for at least one assessment type.' });
      return;
    }
    for (const r of filled) {
      if (!r.opensAt || !r.closesAt) {
        toast.error(`${r.label}: give both a start and an end time.`);
        return;
      }
      if (new Date(r.closesAt) <= new Date(r.opensAt)) {
        toast.error(`${r.label}: the end must be after the start.`);
        return;
      }
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/registrar/examinations/${examId}/entry-windows`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          windows: filled.map((r) => ({
            category: r.category,
            opensAt: new Date(r.opensAt).toISOString(),
            closesAt: new Date(r.closesAt).toISOString(),
            isActive: r.isActive,
          })),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) throw new Error(json?.error?.message || json?.message || `Request failed (${res.status})`);
      toast.success('Mark-entry periods saved', { description: `${examName}: teachers see the change immediately.` });
      onSaved();
    } catch (err) {
      toast.error('Mark-entry periods not saved', { description: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const input = 'p-1.5 rounded border border-slate-300 text-xs bg-white disabled:bg-slate-100';
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <CalendarClock className="w-4 h-4 text-stitch-primary" />
        <h3 className="font-bold text-slate-900 text-sm">Mark-entry periods — {examName}</h3>
      </div>
      <p className="text-[11px] text-slate-500">
        Teachers can enter or change marks of an assessment type only while its period is switched on and the current time is
        between its start and end{status === 'Active' ? '.' : ', and only after the examination is opened for mark entry.'} Times are in your local time zone.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500">
              <th className="py-1 pr-2">Assessment</th>
              <th className="py-1 pr-2">Status</th>
              <th className="py-1 pr-2">Start</th>
              <th className="py-1 pr-2">End</th>
              <th className="py-1 pr-2">On</th>
              <th className="py-1" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const view = windows.find((w) => w.category === r.category);
              const st = STATE_STYLE[view?.state ?? 'not_set'];
              return (
                <tr key={r.category} className="border-t border-slate-100">
                  <td className="py-2 pr-2 font-bold text-slate-900">{r.label}</td>
                  <td className="py-2 pr-2">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${st.cls}`} title={view?.reason ?? undefined}>
                      {st.text}
                    </span>
                  </td>
                  <td className="py-2 pr-2">
                    <input type="datetime-local" aria-label={`${r.label} start`} value={r.opensAt} disabled={!editable} onChange={(e) => set(i, { opensAt: e.target.value })} className={input} />
                  </td>
                  <td className="py-2 pr-2">
                    <input type="datetime-local" aria-label={`${r.label} end`} value={r.closesAt} disabled={!editable} onChange={(e) => set(i, { closesAt: e.target.value })} className={input} />
                  </td>
                  <td className="py-2 pr-2">
                    <input type="checkbox" aria-label={`${r.label} switched on`} checked={r.isActive} disabled={!editable} onChange={(e) => set(i, { isActive: e.target.checked })} />
                  </td>
                  <td className="py-2">
                    <button type="button" disabled={!editable} onClick={() => openNow(i, 7)} className="inline-flex items-center gap-1 text-[10px] font-bold text-stitch-primary hover:underline disabled:opacity-40">
                      <Zap className="w-3 h-3" /> Open now · 7 days
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editable && (
        <Button size="sm" disabled={busy} onClick={() => void save()} className="bg-[#0B1843] text-white text-xs font-bold">
          <Save className="w-3.5 h-3.5 mr-1" /> {busy ? 'Saving…' : 'Save mark-entry periods'}
        </Button>
      )}
    </div>
  );
}
