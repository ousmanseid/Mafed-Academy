'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CheckCircle, Shield, ArrowLeft, Send, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

type AttendanceStatus = 'Present' | 'Late' | 'AbsentUnexcused' | 'AbsentExcused';

interface TeachingAssignment {
  employeeId: string;
  employeeCode: string;
  academicYearId: string;
  academicYearName: string;
  sectionId: string;
  sectionName: string;
  subjectId: string;
  subjectName: string;
  assignmentRole: string;
}

interface RosterStudent {
  studentEnrollmentId: string;
  studentCode: string;
  studentName: string;
}

interface ExistingAttendanceRecord {
  studentEnrollmentId: string;
  status: AttendanceStatus;
}

interface SaveResult {
  totalRecorded?: number;
  message?: string;
}

type PageState = 'loading' | 'ready' | 'empty' | 'error';

const STATUS_OPTIONS: { value: AttendanceStatus; label: string; activeClass: string }[] = [
  { value: 'Present', label: 'PRESENT', activeClass: 'bg-emerald-600 text-white' },
  { value: 'Late', label: 'LATE', activeClass: 'bg-amber-500 text-white' },
  { value: 'AbsentUnexcused', label: 'ABSENT', activeClass: 'bg-red-600 text-white' },
  { value: 'AbsentExcused', label: 'EXCUSED', activeClass: 'bg-blue-600 text-white' },
];

function assignmentKey(assignment: TeachingAssignment): string {
  return `${assignment.academicYearId}|${assignment.sectionId}|${assignment.subjectId}`;
}

function todayInEthiopia(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Addis_Ababa',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

async function readApiError(response: Response, fallback: string): Promise<string> {
  const data = await response.json().catch(() => null);
  return data?.message || data?.error || fallback;
}

export default function PeriodAttendancePage() {
  const today = useMemo(todayInEthiopia, []);
  const [assignments, setAssignments] = useState<TeachingAssignment[]>([]);
  const [selectedKey, setSelectedKey] = useState('');
  const [selectedPeriod, setSelectedPeriod] = useState(1);
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [statuses, setStatuses] = useState<Record<string, AttendanceStatus>>({});
  const [state, setState] = useState<PageState>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const selectedAssignment = assignments.find((a) => assignmentKey(a) === selectedKey);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch('/api/v1/teacher/attendance/assignments', { cache: 'no-store' });
        if (!response.ok) {
          throw new Error(await readApiError(response, 'Unable to load your teaching assignments.'));
        }
        const data: TeachingAssignment[] = await response.json();
        if (cancelled) return;
        setAssignments(data);
        if (data.length > 0) {
          setSelectedKey(assignmentKey(data[0]!));
        } else {
          setState('empty');
        }
      } catch (error) {
        if (cancelled) return;
        setState('error');
        setErrorMessage(error instanceof Error ? error.message : 'Unable to load teaching assignments.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedAssignment) return;
    let cancelled = false;
    setState('loading');
    setErrorMessage(null);

    const query = new URLSearchParams({
      academicYearId: selectedAssignment.academicYearId,
      sectionId: selectedAssignment.sectionId,
      subjectId: selectedAssignment.subjectId,
    });

    (async () => {
      try {
        const [rosterResponse, attendanceResponse] = await Promise.all([
          fetch(`/api/v1/teacher/attendance/roster?${query}`, { cache: 'no-store' }),
          fetch(
            `/api/v1/teacher/attendance?${new URLSearchParams({
              sectionId: selectedAssignment.sectionId,
              subjectId: selectedAssignment.subjectId,
              periodNo: String(selectedPeriod),
              date: today,
            })}`,
            { cache: 'no-store' }
          ),
        ]);

        if (!rosterResponse.ok) {
          throw new Error(await readApiError(rosterResponse, 'Unable to load the section roster.'));
        }
        if (!attendanceResponse.ok) {
          throw new Error(await readApiError(attendanceResponse, 'Unable to load saved attendance.'));
        }

        const rosterData: RosterStudent[] = await rosterResponse.json();
        const attendanceData: ExistingAttendanceRecord[] = await attendanceResponse.json();
        if (cancelled) return;

        const savedStatuses = new Map(
          attendanceData.map((record) => [record.studentEnrollmentId, record.status])
        );
        setRoster(rosterData);
        setStatuses(
          Object.fromEntries(
            rosterData.map((student) => [
              student.studentEnrollmentId,
              savedStatuses.get(student.studentEnrollmentId) || 'Present',
            ])
          )
        );
        setState(rosterData.length > 0 ? 'ready' : 'empty');
      } catch (error) {
        if (cancelled) return;
        setState('error');
        setErrorMessage(error instanceof Error ? error.message : 'Unable to load attendance data.');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedKey, selectedPeriod, selectedAssignment, today]);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedAssignment || roster.length === 0) return;

    setIsSaving(true);
    setFeedback(null);
    try {
      const response = await fetch('/api/v1/teacher/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          academicYearId: selectedAssignment.academicYearId,
          sectionId: selectedAssignment.sectionId,
          subjectId: selectedAssignment.subjectId,
          employeeId: selectedAssignment.employeeId,
          periodNo: selectedPeriod,
          attendanceDate: today,
          entries: roster.map((student) => ({
            studentEnrollmentId: student.studentEnrollmentId,
            status: statuses[student.studentEnrollmentId] || 'Present',
          })),
        }),
      });

      if (!response.ok) {
        throw new Error(await readApiError(response, 'Unable to commit the roll-call.'));
      }
      const result: SaveResult = await response.json();
      setFeedback(
        `Period ${selectedPeriod} roll-call committed to the attendance ledger${
          result.totalRecorded ? ` (${result.totalRecorded} records)` : ''
        }.`
      );
    } catch (error) {
      setState('error');
      setErrorMessage(error instanceof Error ? error.message : 'Unable to commit the roll-call.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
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
              Rule BR-010 / MOD-08
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Real-time classroom presence tracking against the centralized attendance ledger.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedKey}
            onChange={(event) => setSelectedKey(event.target.value)}
            disabled={assignments.length === 0}
            className="text-xs py-1.5 px-3 bg-slate-50 border border-slate-200 rounded-lg font-semibold max-w-xs"
          >
            {assignments.length === 0 && <option value="">No assigned classes</option>}
            {assignments.map((assignment) => (
              <option key={assignmentKey(assignment)} value={assignmentKey(assignment)}>
                {assignment.sectionName} · {assignment.subjectName} · {assignment.academicYearName}
              </option>
            ))}
          </select>

          <select
            value={selectedPeriod}
            onChange={(event) => setSelectedPeriod(Number(event.target.value))}
            className="text-xs py-1.5 px-3 bg-slate-50 border border-slate-200 rounded-lg font-semibold"
          >
            {Array.from({ length: 8 }, (_, index) => index + 1).map((period) => (
              <option key={period} value={period}>
                Period {period}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-900 text-xs flex items-start gap-3">
        <Shield className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <div className="font-bold text-sm text-amber-950">Statutory 15-Minute Attendance Submission Rule (BR-010)</div>
          <p className="mt-0.5 leading-relaxed text-amber-900">
            Teachers may only record attendance for sections and subjects assigned to them (BR-017). Absences create
            durable notification events for the parent/guardian delivery workflow.
          </p>
        </div>
      </div>

      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs text-emerald-900 animate-fadeIn">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            <span>{feedback}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-slate-400 hover:text-slate-600 font-bold">
            ×
          </button>
        </div>
      )}

      {state === 'loading' && (
        <Card state="loading" emptyTitle="Loading roster" emptyDescription="Reading your assignments and live section roster…" />
      )}

      {state === 'error' && <Card state="error" errorMessage={errorMessage || 'Unable to load attendance data.'} />}

      {state === 'empty' && (
        <Card
          state="empty"
          emptyTitle="No assigned roster available"
          emptyDescription="No active teaching assignment or enrolled students were found for the selected class. Contact the Registrar or Department Head if this is unexpected."
        />
      )}

      {state === 'ready' && selectedAssignment && (
        <Card className="p-5 border-slate-200 bg-white animate-fadeIn">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900 font-serif">
                {selectedAssignment.sectionName} · {selectedAssignment.subjectName} · Period {selectedPeriod}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {roster.length} enrolled student{roster.length === 1 ? '' : 's'} ·{' '}
                {selectedAssignment.academicYearName}
              </p>
            </div>
            <span className="text-xs font-mono font-semibold text-slate-500">{today}</span>
          </div>

          <form onSubmit={handleSave} className="mt-4 space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Student ID</th>
                    <th className="py-2.5 px-3">Full Name</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {roster.map((student) => {
                    const currentStatus = statuses[student.studentEnrollmentId] || 'Present';
                    return (
                      <tr key={student.studentEnrollmentId} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-3 font-mono font-bold text-slate-900">{student.studentCode}</td>
                        <td className="py-3 px-3 font-semibold text-slate-800">{student.studentName}</td>
                        <td className="py-3 px-3">
                          <div className="flex items-center justify-center gap-1.5">
                            {STATUS_OPTIONS.map((option) => (
                              <button
                                key={option.value}
                                type="button"
                                onClick={() =>
                                  setStatuses((previous) => ({
                                    ...previous,
                                    [student.studentEnrollmentId]: option.value,
                                  }))
                                }
                                className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                                  currentStatus === option.value
                                    ? option.activeClass
                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                }`}
                              >
                                {option.label}
                              </button>
                            ))}
                          </div>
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
                disabled={isSaving}
                className="inline-flex items-center gap-2 px-4 py-2 bg-stitch-primary text-white text-xs font-semibold rounded-lg hover:bg-stitch-primary-700 shadow-sm transition-colors disabled:opacity-60"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {isSaving ? 'Committing…' : 'Commit Period Roll-Call (BR-010)'}
              </button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
