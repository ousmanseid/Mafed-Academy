'use client';

import React from 'react';
import Link from 'next/link';
import {
  Calendar,
  Clock,
  ArrowLeft,
  MapPin,
  Users,
  Building2,
  CheckCircle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useDeptHeadStore } from '@/lib/use-depthead-store';

interface TimetableSlotDisplay {
  period: number;
  time: string;
  room: string;
  subject: string;
  teacher: string;
}

interface LabScheduleDay {
  day: string;
  slots: TimetableSlotDisplay[];
}

const LAB_SCHEDULES: LabScheduleDay[] = []; // ZERO-MOCK: fabricated records removed; live data hydration pending.

export default function DepartmentTimetablesPage() {
  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/department-head" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Department Master Timetable & Lab Allocations
            </h1>
            <Badge variant="neutral" className="bg-blue-50 text-blue-900 border-blue-200 text-xs">
              MOD-04 Timetable
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Science laboratory facility bookings, period slot schedules, and faculty timetable oversight
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg font-semibold">
          <Clock className="w-4 h-4 text-slate-500" />
          <span>Awaiting live timetable data</span>
        </div>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
        {LAB_SCHEDULES.map((daySchedule) => (
          <Card key={daySchedule.day} className="p-4 border-slate-200 bg-white space-y-3">
            <div className="pb-2 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm font-serif">{daySchedule.day}</h3>
              <span className="text-[10px] font-mono text-slate-400 font-semibold">
                {daySchedule.slots.length} Slots
              </span>
            </div>

            <div className="space-y-2">
              {daySchedule.slots.map((slot, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-lg border border-slate-200 bg-slate-50/60 space-y-1.5 hover:border-stitch-gold transition-colors text-xs"
                >
                  <div className="flex items-center justify-between text-[10px] text-slate-500 font-semibold">
                    <span className="font-mono text-stitch-gold">Period {slot.period}</span>
                    <span>{slot.time}</span>
                  </div>

                  <div className="font-bold text-slate-900">{slot.subject}</div>

                  <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-200/60 text-slate-600">
                    <span>{slot.teacher}</span>
                    <span className="font-mono font-medium text-slate-500">{slot.room}</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
