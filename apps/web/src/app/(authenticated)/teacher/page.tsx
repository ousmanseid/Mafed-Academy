'use client';

import React, { useState } from 'react';
import {
  BookOpen,
  Calendar,
  Users,
  CheckCircle,
  Save,
  Lock,
  Clock,
  Award,
  AlertCircle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';

interface StudentMarkRow {
  studentId: string;
  name: string;
  assignmentScore: number; // /20
  midtermScore: number; // /30
  finalExamScore: number; // /50
  attendanceStatus: 'PRESENT' | 'ABSENT' | 'TARDY' | 'EXCUSED';
}

const INITIAL_ROSTER: StudentMarkRow[] = [
  {
    studentId: 'STD-2024-0019',
    name: 'Dawit Alemu Haile',
    assignmentScore: 18,
    midtermScore: 26,
    finalExamScore: 44,
    attendanceStatus: 'PRESENT',
  },
  {
    studentId: 'STD-2024-0042',
    name: 'Selamawit Tadesse Mengistu',
    assignmentScore: 19,
    midtermScore: 28,
    finalExamScore: 48,
    attendanceStatus: 'PRESENT',
  },
  {
    studentId: 'STD-2024-0088',
    name: 'Yared Getachew Bekele',
    assignmentScore: 14,
    midtermScore: 22,
    finalExamScore: 36,
    attendanceStatus: 'TARDY',
  },
  {
    studentId: 'STD-2024-0104',
    name: 'Bethlehem Solomon Assefa',
    assignmentScore: 17,
    midtermScore: 25,
    finalExamScore: 42,
    attendanceStatus: 'PRESENT',
  },
];

export default function TeacherPortalPage() {
  const [selectedClass, setSelectedClass] = useState('11-A-CHEM');
  const [roster, setRoster] = useState<StudentMarkRow[]>(INITIAL_ROSTER);
  const [isLocked, setIsLocked] = useState(false);
  const [notification, setNotification] = useState<string | null>(null);

  const handleScoreChange = (
    studentId: string,
    field: 'assignmentScore' | 'midtermScore' | 'finalExamScore',
    value: number
  ) => {
    if (isLocked) return;
    setRoster((prev) =>
      prev.map((s) => (s.studentId === studentId ? { ...s, [field]: value } : s))
    );
  };

  const handleAttendanceChange = (
    studentId: string,
    status: 'PRESENT' | 'ABSENT' | 'TARDY' | 'EXCUSED'
  ) => {
    setRoster((prev) =>
      prev.map((s) => (s.studentId === studentId ? { ...s, attendanceStatus: status } : s))
    );
  };

  const handleSaveDraft = () => {
    setNotification('Assessment scores draft saved successfully to database.');
  };

  const handleLockSubmission = () => {
    setIsLocked(true);
    setNotification(
      'Assessment locked and submitted to Department Head (ACT-09) for moderation. Editing is now sealed under IC-05.'
    );
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <BookOpen className="w-4 h-4" />
          <span>Faculty Classroom & Marks Entry · ACT-08</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Teacher Classroom Workspace
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Attendance tracking, continuous assessment gradebook, and term mark lock submission
        </p>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_08}
        customNotice="Teacher Authority: Continuous assessment scoring and daily attendance for assigned sections. Once submitted and locked under IC-05, score alterations require Department Head and Director approval."
      />

      {/* Teacher Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Assigned Classes</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">4 Sections</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Active</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Grade 11 Chemistry & Physics
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Students</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">152</span>
            <span className="text-xs font-bold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded">Enrolled</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Average 38 students per lab group
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Attendance Rate</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">96.5%</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Optimal</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            WF-04 Daily Roll Call
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Assessment Status</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              {isLocked ? 'LOCKED' : 'DRAFT'}
            </span>
            <span
              className={
                isLocked
                  ? 'text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded'
                  : 'text-xs font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded'
              }
            >
              {isLocked ? 'Submitted' : 'Open'}
            </span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            IC-05 Grade Locking Rule
          </div>
        </Card>
      </div>

      {notification && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notification}</span>
          <button onClick={() => setNotification(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Class Selector & Gradebook Table */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-stitch-gold-700" />
              Continuous Assessment & Marks Gradebook (MOD-09, WF-05)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Assignment (20%), Midterm (30%), Final Exam (50%) with automatic total computation
            </p>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none"
            >
              <option value="11-A-CHEM">Section 11-A · Chemistry</option>
              <option value="11-B-CHEM">Section 11-B · Chemistry</option>
              <option value="10-A-PHYS">Section 10-A · Physics</option>
            </select>

            {!isLocked ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 text-xs font-semibold hover:bg-slate-100"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Draft</span>
                </button>
                <button
                  type="button"
                  onClick={handleLockSubmission}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-2xs"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Lock & Submit (IC-05)</span>
                </button>
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 text-xs font-bold border border-emerald-200">
                <Lock className="w-3.5 h-3.5 text-emerald-600" />
                <span>Marking Sealed & Submitted</span>
              </span>
            )}
          </div>
        </div>

        {/* Gradebook Table */}
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Student ID</th>
                <th className="py-2.5 px-3">Student Name</th>
                <th className="py-2.5 px-3">Roll Call</th>
                <th className="py-2.5 px-3">Assign (20)</th>
                <th className="py-2.5 px-3">Midterm (30)</th>
                <th className="py-2.5 px-3">Final (50)</th>
                <th className="py-2.5 px-3 font-bold text-slate-900">Total (100)</th>
                <th className="py-2.5 px-3 text-right">Grade</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {roster.map((s) => {
                const total = s.assignmentScore + s.midtermScore + s.finalExamScore;
                let letter = 'F';
                if (total >= 90) letter = 'A+';
                else if (total >= 85) letter = 'A';
                else if (total >= 75) letter = 'B';
                else if (total >= 65) letter = 'C';
                else if (total >= 50) letter = 'D';

                return (
                  <tr key={s.studentId} className="hover:bg-slate-50/50 transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                      {s.studentId}
                    </td>
                    <td className="py-3 px-3 font-semibold text-slate-800">{s.name}</td>
                    <td className="py-3 px-3">
                      <select
                        disabled={isLocked}
                        value={s.attendanceStatus}
                        onChange={(e) =>
                          handleAttendanceChange(
                            s.studentId,
                            e.target.value as 'PRESENT' | 'ABSENT' | 'TARDY' | 'EXCUSED'
                          )
                        }
                        className="p-1 rounded border border-slate-200 text-[11px] bg-white text-slate-700 disabled:bg-slate-100"
                      >
                        <option value="PRESENT">Present</option>
                        <option value="TARDY">Tardy</option>
                        <option value="EXCUSED">Excused</option>
                        <option value="ABSENT">Absent</option>
                      </select>
                    </td>
                    <td className="py-3 px-3">
                      <input
                        type="number"
                        min={0}
                        max={20}
                        disabled={isLocked}
                        value={s.assignmentScore}
                        onChange={(e) =>
                          handleScoreChange(s.studentId, 'assignmentScore', Number(e.target.value))
                        }
                        className="w-16 p-1 rounded border border-slate-200 text-xs text-center font-mono disabled:bg-slate-100"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <input
                        type="number"
                        min={0}
                        max={30}
                        disabled={isLocked}
                        value={s.midtermScore}
                        onChange={(e) =>
                          handleScoreChange(s.studentId, 'midtermScore', Number(e.target.value))
                        }
                        className="w-16 p-1 rounded border border-slate-200 text-xs text-center font-mono disabled:bg-slate-100"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <input
                        type="number"
                        min={0}
                        max={50}
                        disabled={isLocked}
                        value={s.finalExamScore}
                        onChange={(e) =>
                          handleScoreChange(s.studentId, 'finalExamScore', Number(e.target.value))
                        }
                        className="w-16 p-1 rounded border border-slate-200 text-xs text-center font-mono disabled:bg-slate-100"
                      />
                    </td>
                    <td className="py-3 px-3 font-bold font-mono text-slate-900 text-sm">
                      {total}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <span
                        className={
                          total >= 85
                            ? 'px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold text-xs'
                            : 'px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-xs'
                        }
                      >
                        {letter}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
