'use client';

import React from 'react';
import Link from 'next/link';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';
import { ClipboardCheck, ArrowLeft, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';

export default function TeacherGradeAttendancePage() {
  const { attendance, loading, error } = useGradeHeadStore();

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <Link href="/teacher/grade" className="text-xs font-bold text-[#0B1843] hover:underline inline-flex items-center gap-1 mb-2">
          <ArrowLeft className="w-3.5 h-3.5" /> Grade Cohort Overview
        </Link>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
          Cross-Section Attendance &amp; Absence Thresholds (BR-008)
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Section-level roll call compliance and automated 15% / 20% absence warning tracking across your grade.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && attendance.sections.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Aggregating grade attendance telemetry...</span>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {attendance.sections.map((sec) => (
              <Card key={sec.sectionId} className="p-5 bg-white border-slate-200 shadow-sm space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">{sec.sectionName}</span>
                  <ClipboardCheck className="w-4 h-4 text-[#0B1843]" />
                </div>
                <p className="text-2xl font-serif font-black text-[#0B1843]">{sec.attendanceRatePercent}%</p>
                <p className="text-[11px] text-slate-500">
                  {sec.totalRecords} logs · Unexcused: {sec.unexcusedAbsences} · Excused: {sec.excusedAbsences}
                </p>
                {sec.alertStudentsCount > 0 && (
                  <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200">
                    {sec.alertStudentsCount} student(s) above absence threshold
                  </span>
                )}
              </Card>
            ))}
          </div>

          <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Flagged Absence Threshold Alerts</span>
            </h2>
            {attendance.flaggedStudents.length === 0 ? (
              <p className="text-xs text-slate-500">
                No students in this grade currently exceed institutional absence warning thresholds.
              </p>
            ) : (
              <div className="space-y-2">
                {attendance.flaggedStudents.map((stu) => (
                  <div
                    key={stu.studentEnrollmentId}
                    className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/40 flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-900">{stu.studentName || stu.studentEnrollmentId}</span>
                      <span className="text-slate-500 ml-2">({stu.sectionName})</span>
                    </div>
                    <span className="font-mono font-bold text-red-700">
                      {stu.absenceRatePercentage}% absent ({stu.thresholdStatus})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
