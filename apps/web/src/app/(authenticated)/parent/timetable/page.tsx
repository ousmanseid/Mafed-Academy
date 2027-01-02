'use client';

import { useT } from '@/lib/i18n';
import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { showThenRefresh } from '@/lib/client-cache';
import { CalendarClock, Loader2, Lock } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useParentStore } from '@/lib/use-parent-store';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';

interface Period {
  id: string;
  periodNo: number;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  subjectName: string;
  subjectCode: string;
  teacherName: string;
  classroom: string;
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The selected child's class timetable: the same published record the student sees. */
export default function ParentTimetablePage() {
  const tr = useT();
  const { activeWard, wards, selectChild, isAcademicAccessAllowed } = useParentStore();
  const [periods, setPeriods] = useState<Period[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const seq = useRef(0);
  const load = useCallback(
    async (quiet = false) => {
      const mine = ++seq.current;
      if (!activeWard.studentId || !isAcademicAccessAllowed) {
        setPeriods([]);
        return;
      }
      if (!quiet) setLoading(true);
      try {
        const res = await showThenRefresh<any>(
          `/api/v1/students/me/timetable?studentId=${encodeURIComponent(activeWard.studentId)}`,
          (body) => {
            if (mine !== seq.current) return; // another child was chosen meanwhile
            const data = body?.data ?? body;
            setPeriods(Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : []);
            setError(null);
            setLoading(false);
          },
          { fresh: true, fallbackError: 'The timetable could not be loaded.' },
        );
        if (!res.ok && mine === seq.current) setError(res.error);
      } finally {
        if (mine === seq.current) setLoading(false);
      }
    },
    [activeWard.studentId, isAcademicAccessAllowed],
  );

  useEffect(() => {
    void load();
  }, [load]);
  useRealtimeSync(['academics'], () => void load(true));

  const days = useMemo(() => DAYS.filter((d) => d !== 'Saturday' || periods.some((p) => p.dayOfWeek === 'Saturday')), [periods]);
  const times = useMemo(
    () => [...new Map(periods.map((p) => [`${p.startTime}-${p.endTime}`, p])).values()].sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [periods],
  );

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-12">
      <div className="page-head bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-2 text-xs font-bold text-amber-700 uppercase tracking-wider mb-1">
          <CalendarClock className="w-4 h-4" />{' '}{tr('Class timetable')}
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900">{tr('{0}\'s timetable', [activeWard.fullName || tr('Your child')])}</h1>
        {wards.length > 1 ? (
          <label className="mt-3 flex items-center gap-2 text-xs font-semibold text-slate-600">
            <span>{tr('Student')}</span>
            <select
              aria-label={tr('Choose the child whose timetable to show')}
              data-testid="parent-timetable-ward"
              value={activeWard.studentCode}
              onChange={(e) => selectChild(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            >
              {wards.map((w) => (
                <option key={w.studentCode} value={w.studentCode}>
                  {w.fullName} · {w.studentCode}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {!isAcademicAccessAllowed ? (
        <Card className="p-6 bg-white border-slate-200 text-sm text-slate-600 flex items-center gap-2">
          <Lock className="w-4 h-4" />{' '}{tr('Academic information appears once the Registrar has verified your link to this child.')}
        </Card>
      ) : loading ? (
        <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />{' '}{tr('Loading the timetable…')}
        </div>
      ) : error ? (
        <Card role="alert" className="p-4 bg-red-50 border-red-200 text-xs font-bold text-red-700">{tr(error)}</Card>
      ) : periods.length === 0 ? (
        <Card className="p-6 bg-white border-slate-200 text-sm text-slate-600">{tr('No timetable has been published for this class yet.')}</Card>
      ) : (
        <div className="overflow-x-auto bg-white border border-slate-200 rounded-xl" tabIndex={0} role="group" aria-label={tr('Table, scrolls sideways')}>
          <table className="w-full text-xs" data-testid="parent-timetable">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
              <tr>
                <th className="py-2 px-2 text-left">{tr('Time')}</th>
                {days.map((d) => (
                  <th key={d} className="py-2 px-2 text-left">{d}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {times.map((t) => (
                <tr key={`${t.startTime}-${t.endTime}`}>
                  <td className="py-1.5 px-2 font-mono text-slate-600 whitespace-nowrap">
                    {t.startTime}–{t.endTime}
                  </td>
                  {days.map((d) => {
                    const p = periods.find((x) => x.dayOfWeek === d && x.startTime === t.startTime);
                    return (
                      <td key={d} className="py-1.5 px-2 align-top">
                        {p ? (
                          <>
                            <p className="font-bold text-slate-900">{tr(p.subjectName)}</p>
                            <p className="text-[10px] text-slate-600">{p.teacherName}</p>
                            <p className="text-[10px] text-slate-500">{p.classroom}</p>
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
    </div>
  );
}
