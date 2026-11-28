'use client';

import React from 'react';
import Link from 'next/link';
import { useDeptHeadStore } from '@/lib/use-depthead-store';
import { Clock, MapPin, ArrowLeft, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';

const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export default function TeacherDepartmentTimetablesPage() {
  const { timetables, loading, error } = useDeptHeadStore();

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <Link href="/teacher/department" className="text-xs font-bold text-[#0C3B2E] hover:underline inline-flex items-center gap-1 mb-2">
          <ArrowLeft className="w-3.5 h-3.5" /> Department Head Overview
        </Link>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
          Department Teaching Timetables
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          All scheduled periods for subjects under your department leadership.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <Card className="bg-white border-slate-200 shadow-sm overflow-x-auto">
        {loading && timetables.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
            <span>Loading department timetable slots...</span>
          </div>
        ) : timetables.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No timetable periods have been scheduled for your department subjects yet.
          </div>
        ) : (
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-5">Day &amp; Period</th>
                <th className="py-3.5 px-4">Subject</th>
                <th className="py-3.5 px-4">Section</th>
                <th className="py-3.5 px-4">Instructor</th>
                <th className="py-3.5 px-5">Room</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {timetables.map((slot) => (
                <tr key={slot.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-5 font-mono text-slate-700">
                    {DAYS[slot.dayOfWeek] || `Day ${slot.dayOfWeek}`} · P{slot.periodNo}{' '}
                    <span className="text-slate-400">({slot.startTime}–{slot.endTime})</span>
                  </td>
                  <td className="py-3 px-4 font-bold text-[#0C3B2E]">{slot.subjectName}</td>
                  <td className="py-3 px-4">{slot.sectionName}</td>
                  <td className="py-3 px-4">{slot.teacherName}</td>
                  <td className="py-3 px-5 text-slate-500 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" /> {slot.roomCode}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
