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

const LAB_SCHEDULES = [
  {
    day: 'Monday',
    slots: [
      { period: 1, time: '08:30 - 09:15 AM', room: 'Room 102', subject: 'Grade 10-A Mathematics', teacher: 'Hanna Solomon' },
      { period: 2, time: '09:20 - 10:05 AM', room: 'Chemistry Lab 3A', subject: 'Grade 11-A Chemistry Lab', teacher: 'Kidanemariam T.' },
      { period: 3, time: '10:20 - 11:05 AM', room: 'Physics Lab 3B', subject: 'Grade 11-STEM Advanced Math', teacher: 'Hanna Solomon' },
    ],
  },
  {
    day: 'Tuesday',
    slots: [
      { period: 1, time: '08:30 - 09:15 AM', room: 'Biology Lab 2A', subject: 'Grade 10-A Biology Dissection', teacher: 'Rahel Desta' },
      { period: 2, time: '09:20 - 10:05 AM', room: 'Room 104', subject: 'Grade 10-B Mathematics', teacher: 'Hanna Solomon' },
      { period: 4, time: '11:10 - 11:55 AM', room: 'Physics Lab 3B', subject: 'Grade 11-STEM Mechanics Lab', teacher: 'Tewodros Assefa' },
    ],
  },
  {
    day: 'Wednesday',
    slots: [
      { period: 1, time: '08:30 - 09:15 AM', room: 'Room 102', subject: 'Grade 10-A Mathematics', teacher: 'Hanna Solomon' },
      { period: 3, time: '10:20 - 11:05 AM', room: 'Chemistry Lab 3A', subject: 'Grade 11-B Titration Practicum', teacher: 'Kidanemariam T.' },
    ],
  },
  {
    day: 'Thursday',
    slots: [
      { period: 2, time: '09:20 - 10:05 AM', room: 'Biology Lab 2A', subject: 'Grade 10-B Cellular Genetics', teacher: 'Rahel Desta' },
      { period: 4, time: '11:10 - 11:55 AM', room: 'Physics Lab 3B', subject: 'Grade 11-STEM Advanced Math', teacher: 'Hanna Solomon' },
    ],
  },
  {
    day: 'Friday',
    slots: [
      { period: 1, time: '08:30 - 09:15 AM', room: 'Physics Lab 3B', subject: 'Grade 12-STEM Electromagnetism', teacher: 'Tewodros Assefa' },
      { period: 2, time: '09:20 - 10:05 AM', room: 'Room 104', subject: 'Grade 10-B Mathematics', teacher: 'Hanna Solomon' },
    ],
  },
];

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

        <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg font-semibold">
          <CheckCircle className="w-4 h-4 text-emerald-600" />
          <span>Zero Timetable Collisions</span>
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
