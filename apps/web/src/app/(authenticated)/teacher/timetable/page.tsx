'use client';

import React, { useMemo, useState } from 'react';
import { useTeacherStore } from '@/lib/use-teacher-store';
import { Calendar, Clock, MapPin, AlertTriangle, Loader2, Lock } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

const DAY_NAMES: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
};

function currentWeekdayNumber(): number {
  const day = new Date().getDay();
  return day === 0 ? 7 : day;
}

export default function TeacherTimetablePage() {
  const { timetable, timetableConflicts, loading, error } = useTeacherStore();
  const [viewMode, setViewMode] = useState<'weekly' | 'daily'>('weekly');
  const [selectedDay, setSelectedDay] = useState<number>(currentWeekdayNumber);

  const conflictSlotIds = useMemo(
    () => new Set(timetableConflicts.flatMap((c) => c.slotIds)),
    [timetableConflicts],
  );

  const displayedSlots = useMemo(() => {
    const base =
      viewMode === 'daily'
        ? timetable.filter((s) => (s.dayOfWeek || 1) === selectedDay)
        : timetable;
    return [...base].sort(
      (a, b) => (a.dayOfWeek || 1) - (b.dayOfWeek || 1) || a.periodNo - b.periodNo,
    );
  }, [timetable, viewMode, selectedDay]);

  const weeklyDays = useMemo(() => {
    const presentDays = [...new Set(timetable.map((s) => s.dayOfWeek || 1))].sort((a, b) => a - b);
    return presentDays.length > 0 ? presentDays : [1, 2, 3, 4, 5];
  }, [timetable]);

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
              Academic Master Schedule · MOD-06
            </span>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 bg-slate-100 px-2 py-1 rounded-md inline-flex items-center gap-1">
              <Lock className="w-3 h-3" /> Read-Only Published Schedule
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Teaching Timetable
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Daily and weekly period allocations synchronized from centrally published timetables.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant={viewMode === 'daily' ? 'primary' : 'outline'}
            onClick={() => setViewMode('daily')}
            className={`text-xs font-bold rounded-xl cursor-pointer ${
              viewMode === 'daily' ? 'bg-[#0C3B2E] text-white' : ''
            }`}
          >
            Daily View
          </Button>
          <Button
            type="button"
            variant={viewMode === 'weekly' ? 'primary' : 'outline'}
            onClick={() => setViewMode('weekly')}
            className={`text-xs font-bold rounded-xl cursor-pointer ${
              viewMode === 'weekly' ? 'bg-[#0C3B2E] text-white' : ''
            }`}
          >
            Weekly View
          </Button>
        </div>
      </div>

      {viewMode === 'daily' && (
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5, 6].map((dayNum) => (
            <button
              key={dayNum}
              type="button"
              onClick={() => setSelectedDay(dayNum)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                selectedDay === dayNum
                  ? 'bg-[#0C3B2E] text-white border-[#0C3B2E]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {DAY_NAMES[dayNum]}
            </button>
          ))}
        </div>
      )}

      {timetableConflicts.length > 0 && (
        <Card className="p-4 bg-amber-50 border-amber-200 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>Scheduling Conflicts Detected ({timetableConflicts.length})</span>
          </div>
          <ul className="text-xs text-amber-800 space-y-1 pl-6 list-disc">
            {timetableConflicts.map((c, idx) => (
              <li key={idx}>
                <strong>{DAY_NAMES[c.dayOfWeek] || `Day ${c.dayOfWeek}`} Period {c.periodNo}:</strong>{' '}
                {c.description}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && timetable.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
          <span>Loading published timetable slots from PostgreSQL...</span>
        </Card>
      ) : displayedSlots.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          {viewMode === 'daily'
            ? `No published periods scheduled for ${DAY_NAMES[selectedDay] || 'the selected day'}.`
            : 'No published timetable slots are currently assigned to your faculty record.'}
        </Card>
      ) : viewMode === 'daily' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {displayedSlots.map((slot) => {
            const hasConflict = conflictSlotIds.has(slot.id);
            return (
              <Card
                key={slot.id}
                className={`p-5 bg-white shadow-sm space-y-2 ${
                  hasConflict ? 'border-amber-400 ring-1 ring-amber-200' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-50 text-[#0C3B2E] border border-emerald-200">
                    {DAY_NAMES[slot.dayOfWeek || 1] || `Day ${slot.dayOfWeek}`} · Period {slot.periodNo}
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-600 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[#D99B26]" />
                    {slot.startTime}–{slot.endTime}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 pt-1">
                  {slot.subjectName}
                </h3>
                <p className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  {slot.sectionName}
                  {slot.termName ? ` · ${slot.termName}` : ''}
                </p>
                <p className="text-xs text-slate-500 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  Room {slot.roomCode} ({slot.building})
                </p>
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {weeklyDays.map((dayNum) => {
            const daySlots = displayedSlots.filter((s) => (s.dayOfWeek || 1) === dayNum);
            return (
              <Card key={dayNum} className="p-5 bg-white border-slate-200 shadow-sm space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h2 className="text-sm font-bold text-slate-900">{DAY_NAMES[dayNum] || `Day ${dayNum}`}</h2>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                    {daySlots.length} Period(s)
                  </span>
                </div>
                {daySlots.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">No scheduled periods</p>
                ) : (
                  <div className="space-y-2.5">
                    {daySlots.map((slot) => {
                      const hasConflict = conflictSlotIds.has(slot.id);
                      return (
                        <div
                          key={slot.id}
                          className={`p-3 rounded-xl border text-xs space-y-1 ${
                            hasConflict ? 'bg-amber-50 border-amber-300' : 'bg-slate-50/70 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-[#0C3B2E]">Period {slot.periodNo}</span>
                            <span className="font-mono text-[11px] text-slate-600">
                              {slot.startTime}–{slot.endTime}
                            </span>
                          </div>
                          <p className="font-bold text-slate-900">{slot.subjectName}</p>
                          <p className="text-slate-600">{slot.sectionName}</p>
                          <p className="text-[11px] text-slate-500">
                            Room {slot.roomCode} ({slot.building})
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
