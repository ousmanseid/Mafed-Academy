'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { showThenRefresh } from '@/lib/client-cache';
import { Clock } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useAdminStore } from '@/lib/use-admin-store';
import { extractApiError } from '@/lib/api-error';
import type { TimetableSlotItem } from '@/lib/admin-data';

const DAY_NAMES = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Prisma @db.Time values serialise as ISO date-times on 1970-01-01; keep HH:MM. */
function hhmm(value: unknown): string {
  const s = value ? String(value) : '';
  const m = s.match(/T(\d{2}:\d{2})/) || s.match(/^(\d{2}:\d{2})/);
  return m?.[1] ?? '';
}

export default function MasterTimetablesPage() {
  const { sections, profile, loadError, isLoaded } = useAdminStore();
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [slots, setSlots] = useState<TimetableSlotItem[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedSectionId && sections.length > 0) setSelectedSectionId(sections[0]!.id);
  }, [sections, selectedSectionId]);

  useEffect(() => {
    if (!selectedSectionId) return;
    let cancelled = false;
    setSlotsLoading(true);
    setSlotsError(null);
    showThenRefresh<any>(
      `/api/v1/academics/timetables/section/${encodeURIComponent(selectedSectionId)}`,
      (data) => {
        const list: any[] = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
        if (cancelled) return;
        setSlots(
          list.map((s) => ({
            id: String(s.id),
            dayOfWeek: Number(s.dayOfWeek ?? 0),
            periodNo: Number(s.periodNo ?? 0),
            startTime: hhmm(s.startTime),
            endTime: hhmm(s.endTime),
            subject: String(s.subject?.name ?? s.subject?.code ?? ''),
            roomCode: String(s.classroom?.roomCode ?? ''),
          })),
        );
        setSlotsLoading(false);
      },
      { fresh: true, fallbackError: 'Timetable could not be loaded.' },
    )
      .then((res) => {
        if (!res.ok) throw new Error(res.error);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setSlots([]);
        setSlotsError(err instanceof Error ? err.message : 'Timetable could not be loaded.');
      })
      .finally(() => {
        if (!cancelled) setSlotsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSectionId]);

  const days = useMemo(() => {
    const present = Array.from(new Set(slots.map((s) => s.dayOfWeek))).filter((d) => d >= 1 && d <= 7);
    const base = [1, 2, 3, 4, 5];
    return Array.from(new Set([...base, ...present])).sort((a, b) => a - b);
  }, [slots]);

  const periods = useMemo(() => {
    const map = new Map<number, { start: string; end: string }>();
    for (const s of slots) {
      if (!map.has(s.periodNo)) map.set(s.periodNo, { start: s.startTime, end: s.endTime });
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [slots]);

  const cell = (day: number, period: number) => slots.find((s) => s.dayOfWeek === day && s.periodNo === period);
  const selected = sections.find((s) => s.id === selectedSectionId);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Clock className="w-4 h-4" />
            <span>MOD-04 · Master Timetable</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Section Weekly Timetable</h1>
          <p className="text-xs text-slate-500 mt-1">
            Periods, subjects and rooms from the latest published timetable
            {sections.length ? ` · ${sections.length} active sections` : ''}
            {profile.academicYear ? ` · ${profile.academicYear}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-700">Section:</span>
          <select
            value={selectedSectionId}
            onChange={(e) => setSelectedSectionId(e.target.value)}
            disabled={sections.length === 0}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-bold bg-white focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
          >
            {sections.length === 0 && <option value="">No sections</option>}
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {[s.gradeName, s.name].filter(Boolean).join(' · ')}
                {s.streamName ? ` (${s.streamName})` : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loadError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">{loadError}</div>
      )}
      {slotsError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">{slotsError}</div>
      )}

      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900">
            {selected ? `Timetable: ${[selected.gradeName, selected.name].filter(Boolean).join(' · ')}` : 'Timetable'}
          </h3>
        </div>

        {isLoaded && sections.length === 0 && !loadError && (
          <p className="p-4 text-xs text-slate-500">No active sections are configured.</p>
        )}
        {slotsLoading && <p className="p-4 text-xs text-slate-500">Loading timetable…</p>}
        {!slotsLoading && selectedSectionId && !slotsError && slots.length === 0 && (
          <p className="p-4 text-xs text-slate-500">
            No published timetable slots exist for this section.
          </p>
        )}

        {slots.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                  <th className="p-3 w-28">Period / Time</th>
                  {days.map((d) => (
                    <th key={d} className="p-3">
                      {DAY_NAMES[d]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {periods.map(([period, time]) => (
                  <tr key={period}>
                    <td className="p-3 bg-slate-50/70 border-r border-slate-100">
                      <span className="font-bold text-slate-900 block font-mono">Period {period}</span>
                      <span className="text-[10px] text-slate-400 block font-mono">
                        {time.start && time.end ? `${time.start}–${time.end}` : '—'}
                      </span>
                    </td>
                    {days.map((d) => {
                      const s = cell(d, period);
                      return (
                        <td key={d} className="p-3">
                          {s ? (
                            <>
                              <div className="font-bold text-slate-900">{s.subject || '—'}</div>
                              <div className="text-[10px] font-mono text-stitch-primary font-bold">{s.roomCode || '—'}</div>
                            </>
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
        )}
      </Card>
    </div>
  );
}
