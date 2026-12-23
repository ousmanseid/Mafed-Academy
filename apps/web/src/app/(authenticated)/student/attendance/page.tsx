'use client';

import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import {
  UserCheck,
  CheckCircle,
  XCircle,
  Clock,
  AlertTriangle,
  UploadCloud,
  FileText,
  AlertCircle,
  HelpCircle,
  Calendar,
} from 'lucide-react';
import { FilterBar, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useStudentStore, STUDENT_UPLOAD_ACCEPT, STUDENT_UPLOAD_HINT } from '@/lib/use-student-store';

export default function StudentAttendancePage() {
  const {
    attendance,
    attendanceRate,
    submitAbsenceExplanation,
    createServiceRequest,
  } = useStudentStore();
  const presentCountForBanner = attendance.filter((a) => a.status === 'Present').length;

  const filters = useFilters({ status: '', subject: '', from: '', to: '' });

  // Submit Explanation Modal State
  const [explanationModalOpen, setExplanationModalOpen] = useState(false);
  const [selectedRecordId, setSelectedRecordId] = useState<string>('');
  const [explanationReason, setExplanationReason] = useState<string>('');
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [explanationSuccess, setExplanationSuccess] = useState(false);
  const [explanationSubmitting, setExplanationSubmitting] = useState(false);
  const [explanationError, setExplanationError] = useState<string | null>(null);

  // Discrepancy Ticket Modal State
  const [discrepancyModalOpen, setDiscrepancyModalOpen] = useState(false);
  const [discrepancyDate, setDiscrepancyDate] = useState('');
  const [discrepancyNotes, setDiscrepancyNotes] = useState('');
  const [ticketSuccess, setTicketSuccess] = useState<string | null>(null);
  const [ticketSubmitting, setTicketSubmitting] = useState(false);
  const [ticketError, setTicketError] = useState<string | null>(null);

  // Computed counts
  const totalSessions = attendance.length;
  const presentCount = attendance.filter((a) => a.status === 'Present').length;
  const excusedCount = attendance.filter((a) => a.status === 'AbsentExcused').length;
  const unexcusedCount = attendance.filter((a) => a.status === 'AbsentUnexcused').length;
  const lateCount = attendance.filter((a) => a.status === 'Late').length;

  const { status, subject, from, to } = filters.applied;
  const filteredAttendance = attendance.filter((a) => {
    const day = a.attendanceDate.slice(0, 10);
    return (
      (!status || a.status === status) &&
      (!subject || a.subjectName === subject) &&
      (!from || day >= from) &&
      (!to || day <= to)
    );
  });

  // Only absences without an explanation on file can be explained (one explanation per record).
  const absentRecords = attendance.filter(
    (a) => (a.status === 'AbsentExcused' || a.status === 'AbsentUnexcused') && !a.explanationSubmitted
  );

  const handleExplanationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecordId || !explanationReason.trim() || explanationSubmitting) return;
    setExplanationSubmitting(true);
    setExplanationError(null);
    try {
      await submitAbsenceExplanation(selectedRecordId, explanationReason, evidenceFile);
      setExplanationSuccess(true);
      setExplanationReason('');
      setEvidenceFile(null);
    } catch (err) {
      setExplanationError(err instanceof Error ? err.message : 'Your absence explanation could not be submitted.');
    } finally {
      setExplanationSubmitting(false);
    }
  };

  const closeExplanationModal = () => {
    if (explanationSubmitting) return;
    setExplanationModalOpen(false);
    setExplanationSuccess(false);
    setExplanationError(null);
  };

  const handleDiscrepancySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discrepancyDate || !discrepancyNotes.trim() || ticketSubmitting) return;
    setTicketSubmitting(true);
    setTicketError(null);
    try {
      const ticketNo = await createServiceRequest(
        'Attendance Correction',
        'HIGH',
        `Attendance Mark Discrepancy on ${discrepancyDate}`,
        discrepancyNotes
      );
      setTicketSuccess(ticketNo);
      setDiscrepancyNotes('');
      setDiscrepancyDate('');
    } catch (err) {
      setTicketError(err instanceof Error ? err.message : 'Your request could not be submitted.');
    } finally {
      setTicketSubmitting(false);
    }
  };

  const closeDiscrepancyModal = () => {
    if (ticketSubmitting) return;
    setDiscrepancyModalOpen(false);
    setTicketSuccess(null);
    setTicketError(null);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <UserCheck className="w-4 h-4 text-stitch-gold" />
            <span>Attendance Verification & Compliance</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Student Attendance History & Excuses
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Official session-level presence records synchronized with classroom attendance registers
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => {
              setSelectedRecordId(absentRecords[0]?.id || '');
              setExplanationSuccess(false);
              setExplanationError(null);
              setEvidenceFile(null);
              setExplanationModalOpen(true);
            }}
            className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 shadow-xs"
          >
            <UploadCloud className="w-4 h-4 mr-1" />
            Submit Absence Explanation
          </Button>

          <Button
            onClick={() => {
              setTicketSuccess(null);
              setTicketError(null);
              setDiscrepancyModalOpen(true);
            }}
            variant="outline"
            className="text-xs font-bold border-slate-300"
          >
            <HelpCircle className="w-4 h-4 mr-1 text-slate-600" />
            Report Error
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_11}
        customNotice="Institutional Attendance Register: Recorded by classroom subject teachers and homeroom supervisors. Students may review records and submit formal medical/family explanations within 5 working days of an absence."
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Rate
          </span>
          <span className="text-2xl font-extrabold text-slate-900 font-heading mt-1 block">
            {attendanceRate.toFixed(1)}%
          </span>
          <span className={`text-[10px] font-bold ${totalSessions === 0 ? 'text-slate-500' : attendanceRate >= 85 ? 'text-emerald-600' : 'text-amber-600'}`}>
            {totalSessions === 0 ? 'No records' : attendanceRate >= 85 ? 'Meets >=85%' : 'Below 85%'}
          </span>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Total Sessions
          </span>
          <span className="text-2xl font-extrabold text-slate-900 font-heading mt-1 block">
            {totalSessions}
          </span>
          <span className="text-[10px] text-slate-500">100% Logged</span>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Present
          </span>
          <span className="text-2xl font-extrabold text-emerald-600 font-heading mt-1 block">
            {presentCount}
          </span>
          <span className="text-[10px] text-slate-500">In Classrooms</span>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Excused
          </span>
          <span className="text-2xl font-extrabold text-blue-600 font-heading mt-1 block">
            {excusedCount}
          </span>
          <span className="text-[10px] text-slate-500">Medical / Approved</span>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Unexcused
          </span>
          <span className="text-2xl font-extrabold text-red-600 font-heading mt-1 block">
            {unexcusedCount}
          </span>
          <span className="text-[10px] text-slate-500">No Explanation</span>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Tardy / Late
          </span>
          <span className="text-2xl font-extrabold text-amber-600 font-heading mt-1 block">
            {lateCount}
          </span>
          <span className="text-[10px] text-slate-500">&gt; 10 min late</span>
        </Card>
      </div>

      {/* MoE 85% Examination Threshold: the status follows the student's actual recorded rate. */}
      {attendance.length === 0 ? (
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
          No attendance has been recorded for you yet this period.
        </div>
      ) : attendanceRate >= 85 ? (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
          <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          <div className="text-xs text-emerald-900">
            <span className="font-bold">Attendance status: meets the 85% requirement.</span>
            <p className="mt-0.5 text-emerald-800">
              Your recorded attendance rate is {attendanceRate.toFixed(1)}%, at or above the 85% threshold for sitting final examinations.
            </p>
          </div>
        </div>
      ) : (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3" data-testid="attendance-below-threshold">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900">
            <span className="font-bold">Attendance status: below the 85% requirement.</span>
            <p className="mt-0.5 text-amber-800">
              Your recorded attendance rate is {attendanceRate.toFixed(1)}% ({presentCountForBanner} of {attendance.length} sessions present). Speak with your Grade Head if a record is wrong; absences can be explained from the log below.
            </p>
          </div>
        </div>
      )}

      {/* Session Log Table */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-stitch-gold-700" />
            <h3 className="text-sm font-bold text-slate-900">Session Attendance Log</h3>
          </div>

        </div>

        <FilterBar
          className="mt-4"
          filters={filters}
          resultCount={filteredAttendance.length}
          fields={[
            { id: 'status', type: 'select', label: 'Status', allLabel: 'All statuses', options: optionsFrom(attendance, (a) => a.status, readable) },
            { id: 'subject', type: 'select', label: 'Course', allLabel: 'All courses', options: optionsFrom(attendance, (a) => a.subjectName) },
            { id: 'from', type: 'date', label: 'From' },
            { id: 'to', type: 'date', label: 'To' },
          ]}
        />

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Date & Day</th>
                <th className="py-2.5 px-3">Session / Period</th>
                <th className="py-2.5 px-3">Course</th>
                <th className="py-2.5 px-3">Instructor</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Explanation Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAttendance.map((rec) => {
                const isAbsent = rec.status === 'AbsentExcused' || rec.status === 'AbsentUnexcused';
                return (
                  <tr key={rec.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="py-3 px-3 font-semibold text-slate-900">
                      {rec.attendanceDate}{' '}
                      <span className="text-[11px] text-slate-400 font-normal">({rec.dayOfWeek})</span>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-mono text-slate-700">
                        {rec.periodNo ? `Period ${rec.periodNo}` : rec.sessionType}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-800">
                      {rec.subjectName ? (
                        <>
                          {rec.subjectName}
                          {rec.subjectCode && <span className="ml-1 font-mono text-[10px] text-slate-400">{rec.subjectCode}</span>}
                        </>
                      ) : (
                        <span className="text-slate-500">Daily register</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-slate-600">
                      {rec.instructorName ? (
                        rec.instructorName
                      ) : rec.subjectName ? (
                        <span className="italic text-slate-400">Instructor not assigned</span>
                      ) : (
                        <span className="text-slate-500">{rec.recordedByTeacher ? `Recorded by ${rec.recordedByTeacher}` : '—'}</span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          rec.status === 'Present'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : rec.status === 'AbsentExcused'
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : rec.status === 'Late'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : 'bg-red-50 text-red-700 border border-red-200'
                        }`}
                      >
                        {rec.status === 'Present' && <CheckCircle className="w-3 h-3" />}
                        {rec.status === 'AbsentExcused' && <CheckCircle className="w-3 h-3" />}
                        {rec.status === 'Late' && <Clock className="w-3 h-3" />}
                        {rec.status === 'AbsentUnexcused' && <XCircle className="w-3 h-3" />}
                        {readable(rec.status)}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      {rec.explanationSubmitted ? (
                        <div className="space-y-0.5">
                          <span className="text-[10px] font-bold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-200">
                            {rec.explanationStatus || 'Submitted'}
                          </span>
                          {rec.explanationText && (
                            <p className="text-[10px] text-slate-500 truncate max-w-xs">
                              {rec.explanationText}
                            </p>
                          )}
                        </div>
                      ) : isAbsent ? (
                        <span className="text-[10px] text-amber-700 font-semibold bg-amber-50 px-2 py-0.5 rounded">
                          Explanation Needed
                        </span>
                      ) : (
                        <span className="text-slate-400 text-[11px]">N/A</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right">
                      {isAbsent && !rec.explanationSubmitted && (
                        <Button
                          size="sm"
                          onClick={() => {
                            setSelectedRecordId(rec.id);
                            setExplanationSuccess(false);
                            setExplanationError(null);
                            setEvidenceFile(null);
                            setExplanationModalOpen(true);
                          }}
                          className="text-[11px] h-7 px-2.5 bg-stitch-primary text-white hover:bg-stitch-primary-700"
                        >
                          Submit Note
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Submit Absence Explanation Modal */}
      {explanationModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <UploadCloud className="w-5 h-5 text-stitch-primary" />
                <h3 className="text-base font-bold text-slate-900">Submit Absence Explanation</h3>
              </div>
              <button
                onClick={closeExplanationModal}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {explanationSuccess ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">Explanation submitted</h4>
                <p className="text-xs text-slate-500">
                  Your explanation was saved and is waiting for review. Its status is shown in the attendance table.
                </p>
                <Button onClick={closeExplanationModal} className="bg-stitch-primary text-white text-xs font-bold mt-2">
                  Close
                </Button>
              </div>
            ) : (
              <form onSubmit={handleExplanationSubmit} className="space-y-4 mt-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Select Absent Session
                  </label>
                  <select
                    value={selectedRecordId}
                    onChange={(e) => setSelectedRecordId(e.target.value)}
                    required
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  >
                    {absentRecords.length === 0 ? (
                      <option value="">No absent sessions found</option>
                    ) : (
                      absentRecords.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.attendanceDate} ({r.dayOfWeek}) · {r.subjectName || r.sessionType} ({r.status})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Reason / Justification
                  </label>
                  <textarea
                    rows={3}
                    value={explanationReason}
                    onChange={(e) => setExplanationReason(e.target.value)}
                    placeholder="Provide details of medical illness, emergency travel, or family reason..."
                    required
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Supporting Medical / Official Document
                  </label>
                  <div className="p-3 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 text-center">
                    <FileText className="w-6 h-6 text-stitch-primary mx-auto mb-1" />
                    <input
                      type="file"
                      accept={STUDENT_UPLOAD_ACCEPT}
                      onChange={(e) => setEvidenceFile(e.target.files?.[0] || null)}
                      disabled={explanationSubmitting}
                      className="w-full text-xs p-1 border border-slate-200 rounded bg-white mt-1"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">
                      Optional: hospital certificate, parent note, or official slip ({STUDENT_UPLOAD_HINT})
                    </p>
                  </div>
                </div>

                {explanationError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{explanationError}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={closeExplanationModal}
                    disabled={explanationSubmitting}
                    className="text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={explanationSubmitting || !selectedRecordId}
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    {explanationSubmitting ? 'Submitting...' : 'Submit Explanation'}
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      )}

      {/* Discrepancy Ticket Modal */}
      {discrepancyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <Card className="max-w-md w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-stitch-gold-700" />
                <h3 className="text-base font-bold text-slate-900">Report Attendance Discrepancy</h3>
              </div>
              <button
                onClick={closeDiscrepancyModal}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {ticketSuccess ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">Discrepancy request created</h4>
                <p className="text-xs text-slate-500">
                  Request <strong className="font-mono text-slate-800">{ticketSuccess}</strong> was submitted. You can follow it under
                  Requests &amp; Complaints.
                </p>
                <Button onClick={closeDiscrepancyModal} className="bg-stitch-primary text-white text-xs font-bold mt-2">
                  Close
                </Button>
              </div>
            ) : (
              <form onSubmit={handleDiscrepancySubmit} className="space-y-4 mt-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Date of Session
                  </label>
                  <input
                    type="date"
                    value={discrepancyDate}
                    onChange={(e) => setDiscrepancyDate(e.target.value)}
                    required
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Description of Error
                  </label>
                  <textarea
                    rows={3}
                    value={discrepancyNotes}
                    onChange={(e) => setDiscrepancyNotes(e.target.value)}
                    placeholder="e.g. I was present in Chemistry lab on Period 3, but recorded as Absent..."
                    required
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                {ticketError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{ticketError}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={closeDiscrepancyModal}
                    disabled={ticketSubmitting}
                    className="text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={ticketSubmitting}
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    {ticketSubmitting ? 'Submitting...' : 'Submit Report'}
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
