'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Clock,
  CheckCircle,
  Users,
  Shield,
  ArrowLeft,
  Calendar,
  AlertTriangle,
  Send,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useTeacherStore } from '@/lib/use-teacher-store';
import { AttendanceRecord } from '@/lib/teacher-data';

const STUDENTS_SAMPLE = [
  { studentCode: 'STD-2026-0019', studentName: 'Dawit Alemu Haile' },
  { studentCode: 'STD-2026-0042', studentName: 'Selamawit Tadesse' },
  { studentCode: 'STD-2026-0088', studentName: 'Yared Getachew Bekele' },
  { studentCode: 'STD-2026-0104', studentName: 'Bethlehem Fikru Alemu' },
];

export default function PeriodAttendancePage() {
  const { attendance, recordAttendance } = useTeacherStore();

  const [selectedSection, setSelectedSection] = useState('Grade 10-A');
  const [selectedPeriod, setSelectedPeriod] = useState(1);
  const [statuses, setStatuses] = useState<Record<string, AttendanceRecord['status']>>({
    'STD-2026-0019': 'PRESENT',
    'STD-2026-0042': 'PRESENT',
    'STD-2026-0088': 'LATE',
    'STD-2026-0104': 'ABSENT',
  });
  const [remarks, setRemarks] = useState<Record<string, string>>({
    'STD-2026-0088': 'Arrived 10 minutes late.',
    'STD-2026-0104': 'Unexcused morning absence.',
  });
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleStatusChange = (code: string, status: AttendanceRecord['status']) => {
    setStatuses((prev) => ({ ...prev, [code]: status }));
  };

  const handleRemarkChange = (code: string, text: string) => {
    setRemarks((prev) => ({ ...prev, [code]: text }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const records = STUDENTS_SAMPLE.map((s) => ({
      studentCode: s.studentCode,
      studentName: s.studentName,
      gradeSection: selectedSection,
      status: statuses[s.studentCode] || 'PRESENT',
      remarks: remarks[s.studentCode],
    }));

    recordAttendance(records);
    setFeedback(`Period ${selectedPeriod} roll-call for ${selectedSection} submitted. Parent absence notifications dispatched (BR-010).`);
    setTimeout(() => setFeedback(null), 5000);
  };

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
              Period Attendance Roll-Call
            </h1>
            <Badge variant="neutral" className="bg-amber-50 text-amber-900 border-amber-200 text-xs">
              Rule BR-010 / MOD-05
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Real-time classroom presence tracking with automated notification dispatch to the Parent & Guardian Portal
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={selectedSection}
            onChange={(e) => setSelectedSection(e.target.value)}
            className="text-xs py-1.5 px-3 bg-slate-50 border border-slate-200 rounded-lg font-semibold"
          >
            <option value="Grade 10-A">Grade 10-A</option>
            <option value="Grade 10-B">Grade 10-B</option>
            <option value="Grade 11-STEM">Grade 11-STEM</option>
          </select>

          <select
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(Number(e.target.value))}
            className="text-xs py-1.5 px-3 bg-slate-50 border border-slate-200 rounded-lg font-semibold"
          >
            <option value={1}>Period 1 (08:30 - 09:15 AM)</option>
            <option value={2}>Period 2 (09:20 - 10:05 AM)</option>
            <option value={3}>Period 3 (10:20 - 11:05 AM)</option>
            <option value={4}>Period 4 (11:10 - 11:55 AM)</option>
          </select>
        </div>
      </div>

      {/* Rule Notice */}
      <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-900 text-xs flex items-start gap-3">
        <Shield className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <div className="font-bold text-sm text-amber-950">Statutory 15-Minute Attendance Submission Rule (BR-010)</div>
          <p className="mt-0.5 leading-relaxed text-amber-900">
            Subject teachers must record and commit period attendance within the first 15 minutes of scheduled instructional time. 
            Any student recorded as <strong>ABSENT</strong> automatically triggers an immediate notification to their linked parent/guardian account (`ACT-12`) via SMS/Push gateway.
          </p>
        </div>
      </div>

      {/* Toast Feedback */}
      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            <span>{feedback}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-slate-400 hover:text-slate-600 font-bold">
            ×
          </button>
        </div>
      )}

      {/* Roll Call Form */}
      <Card className="p-5 border-slate-200 bg-white">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-serif">
              {selectedSection} · Period {selectedPeriod} Roster
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select student status and click Commit Period Roll-Call
            </p>
          </div>

          <span className="text-xs font-mono font-semibold text-slate-500">
            Date: {new Date().toISOString().split('T')[0]}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Student ID</th>
                  <th className="py-2.5 px-3">Full Name</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3">Remarks / Hall Pass</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {STUDENTS_SAMPLE.map((student) => {
                  const currentStatus = statuses[student.studentCode] || 'PRESENT';

                  return (
                    <tr key={student.studentCode} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-3 font-mono font-bold text-slate-900">
                        {student.studentCode}
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-800">
                        {student.studentName}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center justify-center gap-1.5">
                          {(['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => handleStatusChange(student.studentCode, st)}
                              className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                                currentStatus === st
                                  ? st === 'PRESENT'
                                    ? 'bg-emerald-600 text-white'
                                    : st === 'LATE'
                                    ? 'bg-amber-500 text-white'
                                    : st === 'ABSENT'
                                    ? 'bg-red-600 text-white'
                                    : 'bg-blue-600 text-white'
                                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <input
                          type="text"
                          placeholder="Optional notes..."
                          value={remarks[student.studentCode] || ''}
                          onChange={(e) => handleRemarkChange(student.studentCode, e.target.value)}
                          className="w-full p-1.5 text-xs bg-slate-50 border border-slate-200 rounded"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-end pt-3 border-t border-slate-100">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 bg-stitch-primary text-white text-xs font-semibold rounded-lg hover:bg-stitch-primary-700 shadow-sm transition-colors"
            >
              <Send className="w-4 h-4" />
              Commit Period Roll-Call (BR-010)
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
}
