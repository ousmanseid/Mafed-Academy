'use client';

import React, { useState } from 'react';
import {
  Calendar,
  Clock,
  CheckCircle,
  AlertCircle,
  Plus,
  Flag,
  CalendarDays,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useAdminStore } from '@/lib/use-admin-store';

interface CalendarEventItem {
  id: string;
  date: string;
  ethiopianDate: string;
  eventTitle: string;
  category: 'EXAMINATION' | 'PUBLIC_HOLIDAY' | 'TERM_MILESTONE' | 'STAFF_DEVELOPMENT';
  impact: string;
}

const INITIAL_CALENDAR_EVENTS: CalendarEventItem[] = [
  {
    id: 'evt-01',
    date: '2025-09-15',
    ethiopianDate: 'Meskerem 5, 2017',
    eventTitle: 'Academic Year 2017 E.C. Official Opening & Semester I Start',
    category: 'TERM_MILESTONE',
    impact: 'Grades 9-12 classes commence',
  },
  {
    id: 'evt-02',
    date: '2025-09-27',
    ethiopianDate: 'Meskerem 17, 2017',
    eventTitle: 'Meskel Festival (Finding of the True Cross)',
    category: 'PUBLIC_HOLIDAY',
    impact: 'Campus closed',
  },
  {
    id: 'evt-03',
    date: '2026-01-15 to 2026-01-26',
    ethiopianDate: 'Tir 7 to Tir 18, 2017',
    eventTitle: 'Semester I Final Examinations Window (MOD-08)',
    category: 'EXAMINATION',
    impact: 'Standardized exam schedule across all 32 sections',
  },
  {
    id: 'evt-04',
    date: '2026-01-30',
    ethiopianDate: 'Tir 22, 2017',
    eventTitle: 'Semester I Conclusion & Mark Moderation Deadline',
    category: 'TERM_MILESTONE',
    impact: 'Departmental and Grade consensus deadline (WF-06)',
  },
  {
    id: 'evt-05',
    date: '2026-02-15',
    ethiopianDate: 'Yekatit 8, 2017',
    eventTitle: 'Semester II Classes Commence (Regular Session)',
    category: 'TERM_MILESTONE',
    impact: 'All faculties resume instructional timetable',
  },
  {
    id: 'evt-06',
    date: '2026-03-02',
    ethiopianDate: 'Yekatit 23, 2017',
    eventTitle: 'Victory of Adwa Commemoration',
    category: 'PUBLIC_HOLIDAY',
    impact: 'Campus closed; National Patriotic Day',
  },
];

export default function AcademicCalendarPage() {
  const { terms, metrics } = useAdminStore();
  const [events, setEvents] = useState<CalendarEventItem[]>(INITIAL_CALENDAR_EVENTS);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Calendar className="w-4 h-4" />
          <span>MOD-01 · Institutional Academic Calendar & Term Configuration</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Academic Year 2017 E.C. (2025/2026) Calendar Architecture
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Bimodal Ethiopic/Gregorian calendar synchronization, examination windows, and official institutional milestones
        </p>
      </div>

      {/* Term Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {terms.map((term) => (
          <Card key={term.id} className="p-6 bg-white border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <span className="text-xs font-bold text-stitch-gold-700">{term.termCode}</span>
                <h3 className="text-base font-bold text-slate-900">{term.termName}</h3>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold ${
                  term.status === 'CURRENT_ACTIVE'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {term.status === 'CURRENT_ACTIVE' ? 'Active Session' : 'Upcoming Session'}
              </span>
            </div>

            <div className="mt-4 space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Academic Year:</span>
                <span className="font-bold text-slate-800">
                  {term.academicYearEthiopic} ({term.academicYearGregorian})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Term Duration:</span>
                <span className="font-medium text-slate-700">
                  {term.startDate} to {term.endDate} ({term.totalWeeks} Weeks)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Examination Window:</span>
                <span className="font-bold text-stitch-primary">
                  {term.examStartDate} to {term.examEndDate}
                </span>
              </div>

              {term.status === 'CURRENT_ACTIVE' && (
                <div className="pt-2">
                  <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                    <span>Term Progress</span>
                    <span>Week {term.currentWeek} of {term.totalWeeks} ({Math.round((term.currentWeek / term.totalWeeks) * 100)}%)</span>
                  </div>
                  <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-stitch-primary h-full rounded-full"
                      style={{ width: `${(term.currentWeek / term.totalWeeks) * 100}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </Card>
        ))}
      </div>

      {/* Official Calendar Events Table */}
      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-stitch-gold-700" />
              <span>Official Institutional Milestone & Holiday Schedule</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ethiopian Ministry of Education (MOE) aligned calendar checkpoints
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Gregorian Date</th>
                <th className="p-3.5">Ethiopic Date (2017)</th>
                <th className="p-3.5">Event Milestone</th>
                <th className="p-3.5">Category</th>
                <th className="p-3.5">Operational Impact</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {events.map((evt) => (
                <tr key={evt.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-3.5 font-mono font-bold text-slate-800">{evt.date}</td>
                  <td className="p-3.5 font-bold text-stitch-gold-800">{evt.ethiopianDate}</td>
                  <td className="p-3.5 font-bold text-slate-900">{evt.eventTitle}</td>
                  <td className="p-3.5">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                        evt.category === 'EXAMINATION'
                          ? 'bg-purple-100 text-purple-800'
                          : evt.category === 'PUBLIC_HOLIDAY'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {evt.category}
                    </span>
                  </td>
                  <td className="p-3.5 text-slate-600">{evt.impact}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
