'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle,
  Shield,
  ArrowLeft,
  Send,
  Loader2,
  History,
  FileText,
  Download,
  AlertTriangle,
  XCircle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { extractApiError } from '@/lib/api-error';
import { cachedJsonFetch, getCachedSnapshot, invalidateClientCache } from '@/lib/client-cache';

type AttendanceStatus =
  | 'Present'
  | 'Late'
  | 'AbsentUnexcused'
  | 'AbsentExcused'
  | 'PartialDay'
  | 'PendingReview';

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

interface DetailedAttendanceRecord {
  id: string;
  studentEnrollmentId: string;
  status: AttendanceStatus;
  corrections: {
    id: string;
    previousStatus: string;
    correctedStatus: string;
    reason: string;
    approvedByName: string;
    createdAt: string;
  }[];
  explanations: {
    id: string;
    explanationText: string;
    status: string;
    evidenceDownloadUrl: string | null;
    createdAt: string;
  }[];
}

interface AbsenceExplanationInboxItem {
  id: string;
  attendanceRecordId: string;
  studentCode: string;
  studentName: string;
  sectionName: string;
  attendanceDate: string;
  periodNo: number | null;
  currentStatus: string;
  explanationText: string;
  status: string;
  evidenceDownloadUrl: string | null;
  createdAt: string;
}

interface SaveResult {
  totalRecorded?: number;
  message?: string;
}

type PageState = 'loading' | 'ready' | 'empty' | 'error';

const STATUS_OPTIONS: { value: AttendanceStatus; label: string; activeClass: string }[] = [
  { value: 'Present', label: 'PRESENT', activeClass: 'bg-emerald-600 text-white' },
  { value: 'Late', label: 'LATE', activeClass: 'bg-amber-500 text-white' },
  { value: 'AbsentUnexcused', label: 'ABSENT (UNEXCUSED)', activeClass: 'bg-red-600 text-white' },
  { value: 'AbsentExcused', label: 'ABSENT (EXCUSED)', activeClass: 'bg-blue-600 text-white' },
  { value: 'PartialDay', label: 'PARTIAL DAY', activeClass: 'bg-indigo-600 text-white' },
  { value: 'PendingReview', label: 'PENDING REVIEW', activeClass: 'bg-slate-700 text-white' },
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
  return extractApiError(response, fallback);
}

export default function PeriodAttendancePage() {
  const maxDate = useMemo(todayInEthiopia, []);
  const [selectedDate, setSelectedDate] = useState<string>(todayInEthiopia);
  const [assignments, setAssignments] = useState<TeachingAssignment[]>(
    () => getCachedSnapshot<TeachingAssignment[]>('/api/v1/teacher/attendance/assignments') || [],
  );
  const [selectedKey, setSelectedKey] = useState(() => {
    const cached = getCachedSnapshot<TeachingAssignment[]>('/api/v1/teacher/attendance/assignments');
    return cached && cached.length > 0 ? assignmentKey(cached[0]!) : '';
  });
  const [selectedPeriod, setSelectedPeriod] = useState(1);
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [statuses, setStatuses] = useState<Record<string, AttendanceStatus>>({});
  const [existingRecordsByEnrollment, setExistingRecordsByEnrollment] = useState<
    Record<string, DetailedAttendanceRecord>
  >({});
  const [explanations, setExplanations] = useState<AbsenceExplanationInboxItem[]>([]);
  const [correctingRecord, setCorrectingRecord] = useState<{
    recordId: string;
    studentName: string;
    currentStatus: AttendanceStatus;
  } | null>(null);
  const [correctionStatus, setCorrectionStatus] = useState<AttendanceStatus>('AbsentExcused');
  const [correctionReason, setCorrectionReason] = useState('');
  const [submittingCorrection, setSubmittingCorrection] = useState(false);

  const [state, setState] = useState<PageState>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [reviewingExpId, setReviewingExpId] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const selectedAssignment = assignments.find((a) => assignmentKey(a) === selectedKey);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [asgFetch, expFetch] = await Promise.all([
          cachedJsonFetch<TeachingAssignment[]>('/api/v1/teacher/attendance/assignments', {
            ttlMs: 45_000,
            fallbackError: 'Unable to load your teaching assignments.',
          }),
          cachedJsonFetch<AbsenceExplanationInboxItem[]>('/api/v1/teacher/attendance/explanations', {
            ttlMs: 15_000,
          }),
        ]);
        if (!asgFetch.ok) {
          throw new Error(asgFetch.error);
        }
        const data = asgFetch.data;
        const expData = expFetch.ok ? expFetch.data : [];
        if (cancelled) return;
        setAssignments(data);
        setExplanations(Array.isArray(expData) ? expData : []);
        if (data.length > 0) {
          setSelectedKey((prev) =>
            prev && data.some((d) => assignmentKey(d) === prev) ? prev : assignmentKey(data[0]!),
          );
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
  }, [reloadTick]);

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
    const recordsQuery = new URLSearchParams({
      sectionId: selectedAssignment.sectionId,
      subjectId: selectedAssignment.subjectId,
      periodNo: String(selectedPeriod),
      date: selectedDate,
    });

    (async () => {
      try {
        const [rosterFetch, recordsFetch] = await Promise.all([
          cachedJsonFetch<RosterStudent[]>(`/api/v1/teacher/attendance/roster?${query}`, {
            ttlMs: 45_000,
            fallbackError: 'Unable to load the section roster.',
          }),
          cachedJsonFetch<DetailedAttendanceRecord[]>(`/api/v1/teacher/attendance/records?${recordsQuery}`, {
            ttlMs: 12_000,
            fallbackError: 'Unable to load saved attendance records.',
          }),
        ]);

        if (!rosterFetch.ok) {
          throw new Error(rosterFetch.error);
        }
        if (!recordsFetch.ok) {
          throw new Error(recordsFetch.error);
        }

        const rosterData = rosterFetch.data;
        const attendanceData = recordsFetch.data;
        if (cancelled) return;

        const recordMap: Record<string, DetailedAttendanceRecord> = {};
        for (const rec of attendanceData) {
          recordMap[rec.studentEnrollmentId] = rec;
        }
        setExistingRecordsByEnrollment(recordMap);
        setRoster(rosterData);
        setStatuses(
          Object.fromEntries(
            rosterData.map((student) => [
              student.studentEnrollmentId,
              recordMap[student.studentEnrollmentId]?.status || 'Present',
            ]),
          ),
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
  }, [selectedKey, selectedPeriod, selectedDate, selectedAssignment, reloadTick]);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedAssignment || roster.length === 0) return;

    setIsSaving(true);
    setFeedback(null);
    setErrorMessage(null);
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
          attendanceDate: selectedDate,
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
        `Period ${selectedPeriod} (${selectedDate}) roll-call saved to the attendance ledger${
          result.totalRecorded ? ` (${result.totalRecorded} records)` : ''
        }.`,
      );
      invalidateClientCache('/api/v1/teacher/attendance/records');
      invalidateClientCache('/api/v1/teacher/attendance/explanations');
      setReloadTick((t) => t + 1);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to commit the roll-call.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCorrectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctingRecord || correctionReason.trim().length < 10) return;
    setSubmittingCorrection(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/v1/teacher/attendance/corrections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attendanceRecordId: correctingRecord.recordId,
          correctedStatus: correctionStatus,
          reason: correctionReason.trim(),
        }),
      });
      if (!res.ok) {
        throw new Error(await readApiError(res, 'Unable to submit attendance correction.'));
      }
      setFeedback(`Audited correction logged for ${correctingRecord.studentName}.`);
      setCorrectingRecord(null);
      setCorrectionReason('');
      invalidateClientCache('/api/v1/teacher/attendance/records');
      setReloadTick((t) => t + 1);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to submit correction.');
    } finally {
      setSubmittingCorrection(false);
    }
  };

  const handleReviewExplanation = async (id: string, status: 'Approved' | 'Rejected') => {
    setReviewingExpId(id);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/v1/teacher/attendance/explanations/${encodeURIComponent(id)}/review`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status,
          reviewReason:
            status === 'Approved'
              ? 'Verified explanation accepted; attendance marked AbsentExcused.'
              : 'Submitted absence explanation rejected after teacher review.',
        }),
      });
      if (!res.ok) {
        throw new Error(await readApiError(res, 'Unable to review absence explanation.'));
      }
      setFeedback(`Absence explanation ${status.toLowerCase()} cleanly.`);
      invalidateClientCache('/api/v1/teacher/attendance/explanations');
      invalidateClientCache('/api/v1/teacher/attendance/records');
      setReloadTick((t) => t + 1);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to process absence explanation.');
    } finally {
      setReviewingExpId(null);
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
              Rule BR-010 / IC-14
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Record session attendance across all 6 MAFED statuses, review past sessions, submit audited corrections, and review absence explanations.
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

          <Input
            type="date"
            max={maxDate}
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value || maxDate)}
            className="w-40 h-8 text-xs font-mono bg-slate-50"
          />
        </div>
      </div>

      <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-900 text-xs flex items-start gap-3">
        <Shield className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <div className="font-bold text-sm text-amber-950">Immutable Attendance Ledger &amp; 6-Status Standard (BR-010 / IC-14)</div>
          <p className="mt-0.5 leading-relaxed text-amber-900">
            Attendance records cannot be deleted. Corrections always preserve an append-only audit row with mandatory justification.
          </p>
        </div>
      </div>

      {errorMessage && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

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

      {correctingRecord && (
        <Card className="p-5 bg-amber-50 border-amber-200 shadow-sm">
          <form onSubmit={handleCorrectionSubmit} className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Submit Audited Correction for {correctingRecord.studentName} (Current: {correctingRecord.currentStatus})
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <select
                value={correctionStatus}
                onChange={(e) => setCorrectionStatus(e.target.value as AttendanceStatus)}
                className="h-10 px-3 rounded-lg border border-slate-200 text-xs font-semibold bg-white"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <Input
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="Mandatory audit reason (min 10 chars)..."
                className="md:col-span-2 bg-white text-xs"
                minLength={10}
                required
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={submittingCorrection} className="bg-[#0C1840] text-white text-xs font-bold cursor-pointer">
                {submittingCorrection ? 'Saving Audit Row...' : 'Save Correction'}
              </Button>
              <Button type="button" variant="outline" onClick={() => setCorrectingRecord(null)} className="text-xs font-bold">
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {state === 'loading' && (
        <Card state="loading" emptyTitle="Loading roster" emptyDescription="Reading your assignments and live section roster…" />
      )}

      {state === 'error' && !selectedAssignment && (
        <Card state="error" errorMessage={errorMessage || 'Unable to load attendance data.'} />
      )}

      {state === 'empty' && (
        <Card
          state="empty"
          emptyTitle="No assigned roster available"
          emptyDescription="No active teaching assignment or enrolled students were found for the selected class."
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
                {selectedAssignment.academicYearName} · Session Date: {selectedDate}
              </p>
            </div>
            <span className="text-xs font-mono font-semibold text-slate-500">{selectedDate}</span>
          </div>

          <form onSubmit={handleSave} className="mt-4 space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Student ID</th>
                    <th className="py-2.5 px-3">Full Name</th>
                    <th className="py-2.5 px-3 text-center">Status (6 MAFED Codes)</th>
                    <th className="py-2.5 px-3 text-right">Audit / Corrections</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {roster.map((student) => {
                    const currentStatus = statuses[student.studentEnrollmentId] || 'Present';
                    const existingRec = existingRecordsByEnrollment[student.studentEnrollmentId];
                    return (
                      <tr key={student.studentEnrollmentId} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-3 font-mono font-bold text-slate-900">{student.studentCode}</td>
                        <td className="py-3 px-3 font-semibold text-slate-800">{student.studentName}</td>
                        <td className="py-3 px-3">
                          <div className="flex items-center justify-center flex-wrap gap-1">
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
                                className={`px-2 py-1 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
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
                        <td className="py-3 px-3 text-right">
                          {existingRec ? (
                            <div className="inline-flex flex-col items-end gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setCorrectingRecord({
                                    recordId: existingRec.id,
                                    studentName: student.studentName,
                                    currentStatus: existingRec.status,
                                  });
                                  setCorrectionStatus(existingRec.status);
                                  setCorrectionReason('');
                                }}
                                className="text-[11px] font-bold text-[#0C1840] hover:underline inline-flex items-center gap-1 cursor-pointer"
                              >
                                <History className="w-3 h-3" />
                                Correct ({existingRec.corrections.length})
                              </button>
                              {existingRec.corrections[0] && (
                                <span className="text-[10px] text-slate-500 max-w-[200px] truncate">
                                  Last: {existingRec.corrections[0].previousStatus} → {existingRec.corrections[0].correctedStatus}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-400">Not recorded yet</span>
                          )}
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
                className="inline-flex items-center gap-2 px-4 py-2 bg-stitch-primary text-white text-xs font-semibold rounded-lg hover:bg-stitch-primary-700 shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {isSaving ? 'Committing…' : 'Save Period Attendance (BR-010)'}
              </button>
            </div>
          </form>
        </Card>
      )}

      {/* Absence Explanations Submitted by Students / Parents */}
      <Card className="p-5 border-slate-200 bg-white space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-serif flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#0C1840]" />
              <span>Submitted Absence Explanations ({explanations.length})</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Review explanations and supporting evidence submitted by students or parents for your assigned classes.
            </p>
          </div>
        </div>

        {explanations.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            No absence explanations have been submitted for your assigned sections yet.
          </p>
        ) : (
          <div className="space-y-3">
            {explanations.map((exp) => (
              <div
                key={exp.id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-slate-700">{exp.studentCode}</span>
                    <span className="font-bold text-slate-900">{exp.studentName}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">
                      {exp.sectionName} · {exp.attendanceDate} {exp.periodNo ? `Period ${exp.periodNo}` : 'Daily'}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[#0C1840] text-[10px] font-bold">
                      {exp.status}
                    </span>
                  </div>
                  <p className="text-slate-700">{exp.explanationText}</p>
                  {exp.evidenceDownloadUrl && (
                    <a
                      href={exp.evidenceDownloadUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#0C1840] font-bold hover:underline"
                    >
                      <Download className="w-3.5 h-3.5" /> Download Medical/Supporting Evidence
                    </a>
                  )}
                </div>
                {exp.status === 'Submitted' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      disabled={reviewingExpId === exp.id}
                      onClick={() => handleReviewExplanation(exp.id, 'Approved')}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <CheckCircle className="w-3.5 h-3.5 mr-1" /> Excuse Absence
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={reviewingExpId === exp.id}
                      onClick={() => handleReviewExplanation(exp.id, 'Rejected')}
                      className="text-red-700 border-red-200 hover:bg-red-50 text-xs font-bold cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
