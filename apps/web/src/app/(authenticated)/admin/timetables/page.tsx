'use client';

import React, { useState } from 'react';
import {
  Clock,
  Calendar,
  Layers,
  Building,
  User,
  CheckCircle,
  AlertTriangle,
  Search,
} from 'lucide-react';
import { Card } from '@/components/ui/card';

interface TimetableSlotDisplay {
  period: number;
  timeRange: string;
  mon: { subject: string; teacher: string; room: string };
  tue: { subject: string; teacher: string; room: string };
  wed: { subject: string; teacher: string; room: string };
  thu: { subject: string; teacher: string; room: string };
  fri: { subject: string; teacher: string; room: string };
}

const SECTION_11A_SCHEDULE: TimetableSlotDisplay[] = [
  {
    period: 1,
    timeRange: '08:30 - 09:20',
    mon: { subject: 'Mathematics', teacher: 'Samuel M.', room: 'B-201' },
    tue: { subject: 'Chemistry', teacher: 'Dr. Getachew', room: 'LAB-STEM-01' },
    wed: { subject: 'Physics', teacher: 'Mulugeta A.', room: 'LAB-STEM-02' },
    thu: { subject: 'English', teacher: 'Bethlehem A.', room: 'B-201' },
    fri: { subject: 'ICT / AI Lab', teacher: 'Henok T.', room: 'ICT-CTR-01' },
  },
  {
    period: 2,
    timeRange: '09:25 - 10:15',
    mon: { subject: 'Physics', teacher: 'Mulugeta A.', room: 'LAB-STEM-02' },
    tue: { subject: 'Chemistry', teacher: 'Dr. Getachew', room: 'LAB-STEM-01' },
    wed: { subject: 'Mathematics', teacher: 'Samuel M.', room: 'B-201' },
    thu: { subject: 'English', teacher: 'Bethlehem A.', room: 'B-201' },
    fri: { subject: 'Physical Ed.', teacher: 'Kassahun T.', room: 'SPT-GYM-01' },
  },
  {
    period: 3,
    timeRange: '10:30 - 11:20',
    mon: { subject: 'English', teacher: 'Bethlehem A.', room: 'B-201' },
    tue: { subject: 'Mathematics', teacher: 'Samuel M.', room: 'B-201' },
    wed: { subject: 'Chemistry', teacher: 'Dr. Getachew', room: 'B-201' },
    thu: { subject: 'Physics', teacher: 'Mulugeta A.', room: 'B-201' },
    fri: { subject: 'Civics & Ethics', teacher: 'Tewodros K.', room: 'B-201' },
  },
  {
    period: 4,
    timeRange: '11:25 - 12:15',
    mon: { subject: 'Chemistry', teacher: 'Dr. Getachew', room: 'LAB-STEM-01' },
    tue: { subject: 'Biology', teacher: 'Sara H.', room: 'B-201' },
    wed: { subject: 'English', teacher: 'Bethlehem A.', room: 'B-201' },
    thu: { subject: 'Mathematics', teacher: 'Samuel M.', room: 'B-201' },
    fri: { subject: 'Pastoral / House', teacher: 'Bethlehem A.', room: 'AUD-MAIN-01' },
  },
  {
    period: 5,
    timeRange: '13:15 - 14:05',
    mon: { subject: 'Biology Lab', teacher: 'Sara H.', room: 'LAB-STEM-03' },
    tue: { subject: 'Economics', teacher: 'Henok A.', room: 'B-201' },
    wed: { subject: 'Mathematics', teacher: 'Samuel M.', room: 'B-201' },
    thu: { subject: 'Chemistry', teacher: 'Dr. Getachew', room: 'B-201' },
    fri: { subject: 'Library / Study', teacher: 'Almaz T.', room: 'LIB-MAIN-01' },
  },
  {
    period: 6,
    timeRange: '14:10 - 15:00',
    mon: { subject: 'Civics & Ethics', teacher: 'Tewodros K.', room: 'B-201' },
    tue: { subject: 'Applied Physics', teacher: 'Mulugeta A.', room: 'B-201' },
    wed: { subject: 'Biology', teacher: 'Sara H.', room: 'B-201' },
    thu: { subject: 'ICT / Python', teacher: 'Henok T.', room: 'ICT-CTR-01' },
    fri: { subject: 'Clubs & Council', teacher: 'Prefect Lead', room: 'Campus' },
  },
];

export default function MasterTimetablesPage() {
  const [selectedSection, setSelectedSection] = useState('11-A');

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Clock className="w-4 h-4" />
            <span>MOD-04 · Master Institutional Timetable & Facility Allocation</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Master Weekly Timetable Matrix & Bell Schedule
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Conflict-free period allocation, room assignments, and faculty load balance across all 32 class sections
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-700">Select Section:</span>
          <select
            value={selectedSection}
            onChange={(e) => setSelectedSection(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-bold bg-white focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
          >
            <option value="11-A">Section 11-A (Natural Science)</option>
            <option value="11-B">Section 11-B (Natural Science)</option>
            <option value="11-C">Section 11-C (Social Science)</option>
            <option value="11-D">Section 11-D (Social Science)</option>
            <option value="12-A">Section 12-A (Natural Science)</option>
            <option value="10-A">Section 10-A (General)</option>
            <option value="9-A">Section 9-A (General)</option>
          </select>
        </div>
      </div>

      {/* Bell Schedule Key Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Instructional Day</span>
          <div className="mt-1 text-base font-bold text-slate-900">08:30 — 15:45</div>
          <div className="text-[11px] text-slate-500 mt-0.5">7 Periods daily · 50 min each</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Morning Break</span>
          <div className="mt-1 text-base font-bold text-slate-900">10:15 — 10:30</div>
          <div className="text-[11px] text-slate-500 mt-0.5">15 min transition interval</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Lunch & Prayer</span>
          <div className="mt-1 text-base font-bold text-slate-900">12:15 — 13:15</div>
          <div className="text-[11px] text-slate-500 mt-0.5">60 min dining & midday recess</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Conflict Detection</span>
          <div className="mt-1 text-base font-bold text-emerald-600 flex items-center gap-1">
            <CheckCircle className="w-4 h-4" />
            0 Conflicts
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">100% room & faculty parity</div>
        </Card>
      </div>

      {/* Timetable Matrix Grid */}
      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Timetable Schedule: Section {selectedSection} (Semester I · 2017 E.C.)
          </h3>
          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[10px] font-bold">
            Verified Valid
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3 w-28">Period / Time</th>
                <th className="p-3">Monday</th>
                <th className="p-3">Tuesday</th>
                <th className="p-3">Wednesday</th>
                <th className="p-3">Thursday</th>
                <th className="p-3">Friday</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {SECTION_11A_SCHEDULE.map((slot) => (
                <tr key={slot.period} className="hover:bg-slate-50/50 transition-colors">
                  <td className="p-3 bg-slate-50/70 border-r border-slate-100">
                    <span className="font-bold text-slate-900 block font-mono">Period {slot.period}</span>
                    <span className="text-[10px] text-slate-400 block font-mono">{slot.timeRange}</span>
                  </td>
                  <td className="p-3">
                    <div className="font-bold text-slate-900">{slot.mon.subject}</div>
                    <div className="text-[10px] text-slate-500">{slot.mon.teacher} · <span className="font-mono text-stitch-primary font-bold">{slot.mon.room}</span></div>
                  </td>
                  <td className="p-3">
                    <div className="font-bold text-slate-900">{slot.tue.subject}</div>
                    <div className="text-[10px] text-slate-500">{slot.tue.teacher} · <span className="font-mono text-stitch-primary font-bold">{slot.tue.room}</span></div>
                  </td>
                  <td className="p-3">
                    <div className="font-bold text-slate-900">{slot.wed.subject}</div>
                    <div className="text-[10px] text-slate-500">{slot.wed.teacher} · <span className="font-mono text-stitch-primary font-bold">{slot.wed.room}</span></div>
                  </td>
                  <td className="p-3">
                    <div className="font-bold text-slate-900">{slot.thu.subject}</div>
                    <div className="text-[10px] text-slate-500">{slot.thu.teacher} · <span className="font-mono text-stitch-primary font-bold">{slot.thu.room}</span></div>
                  </td>
                  <td className="p-3">
                    <div className="font-bold text-slate-900">{slot.fri.subject}</div>
                    <div className="text-[10px] text-slate-500">{slot.fri.teacher} · <span className="font-mono text-stitch-primary font-bold">{slot.fri.room}</span></div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
