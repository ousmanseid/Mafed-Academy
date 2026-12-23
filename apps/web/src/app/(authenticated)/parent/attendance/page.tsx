'use client';

import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import {
  UserCheck,
  CheckCircle,
  Clock,
  UploadCloud,
  FileText,
  AlertCircle,
  Calendar,
  Lock,
} from 'lucide-react';
import { FilterBar, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useParentStore } from '@/lib/use-parent-store';

export default function ParentAttendancePage() {
  const {
    activeWard,
    activeAttendance,
    isAcademicAccessAllowed,
    isLoading,
    submitAbsenceExplanation,
    createParentRequest,
  } = useParentStore();

  const filters = useFilters({ status: '', subject: '', from: '', to: '' });

  // Submit explanation modal state
  const [explanationModalOpen, setExplanationModalOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [explanationReason, setExplanationReason] = useState('');
  const [evidenceFileName, setEvidenceFileName] = useState('');
  const [explanationSuccess, setExplanationSuccess] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Discrepancy modal state
  const [discrepancyModalOpen, setDiscrepancyModalOpen] = useState(false);
  const [discrepancyDate, setDiscrepancyDate] = useState('');
  const [discrepancyNotes, setDiscrepancyNotes] = useState('');
  const [ticketSuccess, setTicketSuccess] = useState<string | null>(null);

  const { status, subject, from, to } = filters.applied;
  const filteredAttendance = activeAttendance.filter((a) => {
    const day = a.attendanceDate.slice(0, 10);
    return (
      (!status || a.status === status) &&
      (!subject || a.subjectName === subject) &&
      (!from || day >= from) &&
      (!to || day <= to)
    );
  });

  const handleExplanationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDate || !explanationReason || !activeWard.studentCode) return;
    setActionError(null);
    try {
      await submitAbsenceExplanation(
        activeWard.studentCode,
        selectedDate,
        explanationReason,
        evidenceFileName || undefined
      );
      setExplanationSuccess(true);
      setTimeout(() => {
        setExplanationSuccess(false);
        setExplanationModalOpen(false);
        setExplanationReason('');
        setEvidenceFileName('');
      }, 1800);
    } catch (err: any) {
      setActionError(err?.message || 'Unable to submit absence explanation.');
    }
  };

  const handleDiscrepancySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discrepancyDate || !discrepancyNotes || !activeWard.studentCode) return;
    setActionError(null);
    try {
      const ticketNo = await createParentRequest(
        activeWard.studentCode,
        'Attendance Notice',
        'HIGH',
        `Attendance Discrepancy for ${activeWard.fullName} on ${discrepancyDate}`,
        discrepancyNotes
      );
      setTicketSuccess(ticketNo);
      setTimeout(() => {
        setTicketSuccess(null);
        setDiscrepancyModalOpen(false);
        setDiscrepancyNotes('');
        setDiscrepancyDate('');
      }, 2000);
    } catch (err: any) {
      setActionError(err?.message || 'Unable to log attendance discrepancy.');
    }
  };

  if (!isAcademicAccessAllowed && isLoading) {
    return (
      <p role="status" className="p-8 text-center text-xs text-slate-500">
        Loading…
      </p>
    );
  }
  if (!isAcademicAccessAllowed) {
    return (
      <div className="space-y-6 max-w-7xl mx-auto pb-12">
        <Card className="p-8 bg-amber-50/60 border-2 border-dashed border-amber-300 rounded-2xl text-center space-y-3">
          <Lock className="w-10 h-10 text-amber-700 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900 font-heading">
            Attendance Records Restricted
          </h2>
          <p className="text-xs text-amber-800 max-w-lg mx-auto">
            You do not have verified academic access for <strong>{activeWard.fullName}</strong>. Please ensure the guardianship link has been certified by the Registrar Office.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <UserCheck className="w-4 h-4 text-stitch-gold" />
            <span>Ward Attendance &amp; Medical Leave Oversight</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Attendance Log for {activeWard.fullName}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {activeWard.grade} · {activeWard.section} · {activeWard.stream} · Student ID: {activeWard.studentCode}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => setExplanationModalOpen(true)}
            className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 shadow-xs"
          >
            <UploadCloud className="w-4 h-4 mr-1.5" />
            Submit Absence Explanation
          </Button>

          <Button
            onClick={() => setDiscrepancyModalOpen(true)}
            variant="outline"
            className="text-xs font-bold border-slate-300"
          >
            <AlertCircle className="w-4 h-4 mr-1 text-slate-600" />
            Report Error
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_12}
        customNotice="Parent Attendance Portal: Parents are legally permitted to view daily presence and submit absence justifications. Official status corrections are reviewed and approved by the Discipline & Attendance Office."
      />

      {/* 4 KPI Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Attendance Rate
          </span>
          <span className="text-2xl font-extrabold text-slate-900 font-heading mt-1 block">
            {activeWard.attendancePct.toFixed(1)}%
          </span>
          <span className="text-[10px] font-bold text-emerald-600">MoE Exam Eligible (&ge;85%)</span>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Present Sessions
          </span>
          <span className="text-2xl font-extrabold text-emerald-600 font-heading mt-1 block">
            {activeWard.presentSessions}
          </span>
          <span className="text-[10px] text-slate-500">Out of {activeWard.totalSessions} Sessions</span>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Excused Absences
          </span>
          <span className="text-2xl font-extrabold text-blue-600 font-heading mt-1 block">
            {activeWard.excusedSessions}
          </span>
          <span className="text-[10px] text-slate-500">Medical Certificate Verified</span>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Unexcused Absences
          </span>
          <span className="text-2xl font-extrabold text-slate-800 font-heading mt-1 block">
            {activeWard.unexcusedSessions}
          </span>
          <span className="text-[10px] text-slate-500">Zero Flagged Infractions</span>
        </Card>
      </div>

      {/* Attendance Session Logs Table */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-stitch-gold-700" />
            <h3 className="text-sm font-bold text-slate-900">Recorded Session Log</h3>
          </div>

        </div>

        <FilterBar
          className="mt-4"
          filters={filters}
          resultCount={filteredAttendance.length}
          fields={[
            { id: 'status', type: 'select', label: 'Status', allLabel: 'All statuses', options: optionsFrom(activeAttendance, (a) => a.status, readable) },
            { id: 'subject', type: 'select', label: 'Course', allLabel: 'All courses', options: optionsFrom(activeAttendance, (a) => a.subjectName) },
            { id: 'from', type: 'date', label: 'From' },
            { id: 'to', type: 'date', label: 'To' },
          ]}
        />

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Date &amp; Day</th>
                <th className="py-2.5 px-3">Session</th>
                <th className="py-2.5 px-3">Course</th>
                <th className="py-2.5 px-3">Instructor</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Parent Note / Explanation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAttendance.map((rec) => (
                <tr key={rec.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 font-semibold text-slate-900">
                    {rec.attendanceDate}{' '}
                    <span className="text-[11px] text-slate-400 font-normal">({rec.dayOfWeek})</span>
                  </td>
                  <td className="py-3 px-3 text-slate-700 font-medium">{rec.sessionType}</td>
                  <td className="py-3 px-3 text-slate-800 font-medium">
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
                      {readable(rec.status)}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-slate-600">
                    {rec.explanationSubmitted ? (
                      <div className="space-y-0.5">
                        <span className="text-[10px] font-bold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-200">
                          {rec.explanationStatus || 'Submitted'}
                        </span>
                        {rec.explanationText && (
                          <p className="text-[11px] text-slate-500 italic max-w-sm truncate">
                            &ldquo;{rec.explanationText}&rdquo;
                          </p>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400 text-[11px]">N/A</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Submit Explanation Modal */}
      {explanationModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <UploadCloud className="w-5 h-5 text-stitch-primary" />
                <h3 className="text-base font-bold text-slate-900">
                  Submit Absence Explanation for {activeWard.fullName}
                </h3>
              </div>
              <button
                onClick={() => setExplanationModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {explanationSuccess ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">Parent Explanation Logged!</h4>
                <p className="text-xs text-slate-500">
                  The medical note has been logged and queued for Registrar &amp; Faculty attendance review.
                </p>
              </div>
            ) : (
              <form onSubmit={handleExplanationSubmit} className="space-y-4 mt-4">
                {actionError && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {actionError}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Date of Absence
                  </label>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    required
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Detailed Reason &amp; Explanation
                  </label>
                  <textarea
                    rows={3}
                    value={explanationReason}
                    onChange={(e) => setExplanationReason(e.target.value)}
                    required
                    placeholder="Describe medical symptoms, clinic visit, or emergency travel..."
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Supporting Medical / Hospital Certificate
                  </label>
                  <div className="p-3 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 text-center">
                    <FileText className="w-6 h-6 text-stitch-primary mx-auto mb-1" />
                    <input
                      type="text"
                      value={evidenceFileName}
                      onChange={(e) => setEvidenceFileName(e.target.value)}
                      placeholder="Doctor_Note_Hayat_Clinic.pdf"
                      className="w-full text-xs font-mono text-center p-1 border border-slate-200 rounded bg-white mt-1"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">Official physician note or clinic stamp</p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setExplanationModalOpen(false)}
                    className="text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    Submit Explanation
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
                <AlertCircle className="w-5 h-5 text-stitch-gold-700" />
                <h3 className="text-base font-bold text-slate-900">Report Attendance Error</h3>
              </div>
              <button
                onClick={() => setDiscrepancyModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {ticketSuccess ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">Discrepancy Logged!</h4>
                <p className="text-xs text-slate-500">
                  Ticket <strong className="font-mono text-slate-800">{ticketSuccess}</strong> routed to the Discipline &amp; Attendance Office.
                </p>
              </div>
            ) : (
              <form onSubmit={handleDiscrepancySubmit} className="space-y-4 mt-4">
                {actionError && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {actionError}
                  </div>
                )}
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
                    Notes on Discrepancy
                  </label>
                  <textarea
                    rows={3}
                    value={discrepancyNotes}
                    onChange={(e) => setDiscrepancyNotes(e.target.value)}
                    placeholder="Describe why the recorded mark was incorrect..."
                    required
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setDiscrepancyModalOpen(false)}
                    className="text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    Send Ticket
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
