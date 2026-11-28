'use client';

import React from 'react';
import { useTeacherStore } from '@/lib/use-teacher-store';
import { Calendar, Clock, MapPin, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';

const DAY_NAMES: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
};

export default function TeacherTimetablePage() {
  const { timetable, loading, error } = useTeacherStore();

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
          Academic Master Schedule · MOD-06
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          Weekly Teaching Timetable
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Published period-by-period classroom allocations synchronized from the institutional master timetable.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && timetable.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
          <span>Loading weekly timetable slots from PostgreSQL...</span>
        </Card>
      ) : timetable.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No published timetable slots are currently assigned to your faculty record.
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {timetable.map((slot) => (
            <Card key={slot.id} className="p-5 bg-white border-slate-200 shadow-sm space-y-2">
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
              </p>
              <p className="text-xs text-slate-500 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                Room {slot.roomCode} ({slot.building})
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
