'use client';

import React from 'react';
import Link from 'next/link';
import {
  Calendar,
  Clock,
  ArrowLeft,
  BookOpen,
  MapPin,
  Users,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useTeacherStore } from '@/lib/use-teacher-store';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] as const;
const PERIODS = [1, 2, 3, 4, 5, 6, 7];

export default function TeachingTimetablePage() {
  const { timetable, profile } = useTeacherStore();

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/teacher" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Faculty Teaching Timetable
            </h1>
            <Badge variant="neutral" className="bg-blue-50 text-blue-900 border-blue-200 text-xs">
              MOD-04 Scheduling
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Weekly classroom instructional schedule, period slots, and physical campus room assignments
          </p>
        </div>

        <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 px-3 py-2 rounded-lg font-mono">
          Total Load: 18 Teaching Periods / Week
        </div>
      </div>

      {/* Timetable Grid */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
        {DAYS.map((day) => {
          const daySlots = timetable.filter((s) => s.dayOfWeek === day);

          return (
            <Card key={day} className="p-4 border-slate-200 bg-white space-y-3">
              <div className="pb-2 border-b border-slate-100 flex items-center justify-between">
                <h3 className="font-bold text-slate-900 text-sm font-serif">{day}</h3>
                <span className="text-[10px] font-mono text-slate-400 font-semibold">
                  {daySlots.length} Periods
                </span>
              </div>

              <div className="space-y-2">
                {daySlots.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-400 italic bg-slate-50/50 rounded-lg">
                    Preparation & Office Hours
                  </div>
                ) : (
                  daySlots.map((slot) => (
                    <div
                      key={slot.id}
                      className="p-3 rounded-lg border border-slate-200 bg-slate-50/60 space-y-1.5 hover:border-stitch-gold transition-colors"
                    >
                      <div className="flex items-center justify-between text-[10px] text-slate-500 font-semibold">
                        <span className="flex items-center gap-1 font-mono">
                          <Clock className="w-3 h-3 text-stitch-gold" />
                          Period {slot.periodNumber}
                        </span>
                        <span>{slot.startTime}</span>
                      </div>

                      <div className="font-bold text-xs text-slate-900">{slot.subject}</div>

                      <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-200/60 text-slate-600">
                        <span className="flex items-center gap-1 font-medium">
                          <Users className="w-3 h-3 text-slate-400" />
                          {slot.gradeSection}
                        </span>
                        <span className="flex items-center gap-1 text-[10px] font-mono text-slate-500">
                          <MapPin className="w-3 h-3 text-slate-400" />
                          {slot.room}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
