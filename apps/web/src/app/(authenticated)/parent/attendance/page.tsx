'use client';

import { useT } from '@/lib/i18n';
import React, { useState } from 'react';
import { readable, sectionLabel } from '@/lib/display-text';
import {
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
import { unexplainedAbsences } from '@/lib/absences';
import { useParentStore } from '@/lib/use-parent-store';
import { STUDENT_UPLOAD_ACCEPT, STUDENT_UPLOAD_HINT } from '@/lib/use-student-store';

export default function ParentAttendancePage() {
  const tr = useT();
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
  const [selectedDate, setSelectedDate] = useState('');
  const [explanationReason, setExplanationReason] = useState('');
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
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

  const unexplained = unexplainedAbsences(activeAttendance);
  const absenceDay = unexplained.has(selectedDate) ? selectedDate : ([...unexplained.keys()][0] ?? '');

  const handleExplanationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const recordIds = unexplained.get(absenceDay);
    if (!recordIds || !explanationReason.trim() || sending) return;
    setSending(true);
    setActionError(null);
    try {
      await submitAbsenceExplanation(recordIds, explanationReason.trim(), evidenceFile);
      setExplanationSuccess(true);
      setTimeout(() => {
        setExplanationSuccess(false);
        setExplanationModalOpen(false);
        setExplanationReason('');
        setEvidenceFile(null);
      }, 1800);
    } catch (err: any) {
      setActionError(tr(err?.message) || tr('Unable to submit absence explanation.'));
    } finally {
      setSending(false);
    }
  };

  const handleDiscrepancySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discrepancyDate || !discrepancyNotes || !activeWard.studentCode || sending) return;
    setSending(true);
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
      setActionError(tr(err?.message) || tr('Unable to log attendance discrepancy.'));
    } finally {
      setSending(false);
    }
  };

  if (!isAcademicAccessAllowed && isLoading) {
    return (
      <p role="status" className="p-8 text-center text-xs text-slate-500">
        {tr('Loading…')}
      </p>
    );
  }
  if (!isAcademicAccessAllowed) {
    return (
      <div className="space-y-6 max-w-7xl mx-auto pb-12">
        <Card className="p-8 bg-amber-50/60 border-2 border-dashed border-amber-300 rounded-2xl text-center space-y-3">
          <Lock className="w-10 h-10 text-amber-700 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900 font-heading">
            {tr('Attendance locked')}
          </h2>
          <p className="text-xs text-amber-800 max-w-lg mx-auto">
            {tr('Visible after the Registrar verifies your link to')}{' '}<strong>{activeWard.fullName}</strong>.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="page-head flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            {tr('Attendance · {0}', [activeWard.fullName])}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {tr('{0} · {1} · {2} · Student ID: {3}', [activeWard.grade, tr(sectionLabel(activeWard.section)), tr(readable(activeWard.stream)), activeWard.studentCode])}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => setExplanationModalOpen(true)}
            className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 shadow-xs"
          >
            <UploadCloud className="w-4 h-4 mr-1.5" />
            {tr('Submit Absence Explanation')}
          </Button>

          <Button
            onClick={() => setDiscrepancyModalOpen(true)}
            variant="outline"
            className="text-xs font-bold border-slate-300"
          >
            <AlertCircle className="w-4 h-4 mr-1 text-slate-600" />
            {tr('Report Error')}
          </Button>
        </div>
      </div>


      {/* 4 KPI Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
            {tr('Attendance Rate')}
          </span>
          <span className="text-2xl font-extrabold text-slate-900 font-heading mt-1 block">
            {activeWard.attendancePct.toFixed(1)}%
          </span>
          <span className="text-[10px] font-bold text-emerald-700">{tr('Exams need 85% or more')}</span>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
            {tr('Present Sessions')}
          </span>
          <span className="text-2xl font-extrabold text-emerald-600 font-heading mt-1 block">
            {activeWard.presentSessions}
          </span>
          <span className="text-[10px] text-slate-500">{tr('Out of {0} Sessions', [activeWard.totalSessions])}</span>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
            {tr('Excused Absences')}
          </span>
          <span className="text-2xl font-extrabold text-blue-600 font-heading mt-1 block">
            {activeWard.excusedSessions}
          </span>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
            {tr('Unexcused Absences')}
          </span>
          <span className="text-2xl font-extrabold text-slate-800 font-heading mt-1 block">
            {activeWard.unexcusedSessions}
          </span>
        </Card>
      </div>

      {/* Attendance Session Logs Table */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-stitch-gold-700" />
            <h2 className="text-sm font-bold text-slate-900">{tr('Sessions')}</h2>
          </div>

        </div>

        <FilterBar
          className="mt-4"
          filters={filters}
          resultCount={filteredAttendance.length}
          fields={[
            { id: 'status', type: 'select', label: tr('Status'), allLabel: tr('All statuses'), options: optionsFrom(activeAttendance, (a) => a.status, readable) },
            { id: 'subject', type: 'select', label: tr('Course'), allLabel: tr('All courses'), options: optionsFrom(activeAttendance, (a) => a.subjectName) },
            { id: 'from', type: 'date', label: tr('From') },
            { id: 'to', type: 'date', label: tr('To') },
          ]}
        />

        <div className="mt-4 overflow-x-auto" tabIndex={0} role="group" aria-label={tr('Table, scrolls sideways')}>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">{tr('Date & Day')}</th>
                <th className="py-2.5 px-3">{tr('Session')}</th>
                <th className="py-2.5 px-3">{tr('Course')}</th>
                <th className="py-2.5 px-3">{tr('Instructor')}</th>
                <th className="py-2.5 px-3">{tr('Status')}</th>
                <th className="py-2.5 px-3">{tr('Note')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAttendance.map((rec) => (
                <tr key={rec.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 font-semibold text-slate-900">
                    {rec.attendanceDate}{' '}
                    <span className="text-[11px] text-slate-500 font-normal">({tr(rec.dayOfWeek)})</span>
                  </td>
                  <td className="py-3 px-3 text-slate-700 font-medium">{rec.sessionType}</td>
                  <td className="py-3 px-3 text-slate-800 font-medium">
                    {rec.subjectName ? (
                      <>
                        {tr(rec.subjectName)}
                        {rec.subjectCode && <span className="ml-1 font-mono text-[10px] text-slate-500">{rec.subjectCode}</span>}
                      </>
                    ) : (
                      <span className="text-slate-500">{tr('Daily register')}</span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-slate-600">
                    {rec.instructorName ? (
                      rec.instructorName
                    ) : rec.subjectName ? (
                      <span className="italic text-slate-500">{tr('Instructor not assigned')}</span>
                    ) : (
                      <span className="text-slate-500">{rec.recordedByTeacher ? tr('Recorded by {0}', [rec.recordedByTeacher]) : '—'}</span>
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
                      {tr(readable(rec.status))}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-slate-600">
                    {rec.explanationSubmitted ? (
                      <div className="space-y-0.5">
                        <span className="text-[10px] font-bold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-200">
                          {tr(readable(rec.explanationStatus || 'Submitted'))}
                        </span>
                        {rec.explanationText && (
                          <p className="text-[11px] text-slate-500 italic max-w-sm truncate">
                            &ldquo;{rec.explanationText}&rdquo;
                          </p>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-500 text-[11px]">N/A</span>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4" data-dialog role="dialog" aria-modal="true" aria-label={tr('Submit absence explanation')}>
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <UploadCloud className="w-5 h-5 text-stitch-primary" />
                <h3 className="text-base font-bold text-slate-900">
                  {tr('Submit Absence Explanation for {0}', [activeWard.fullName])}
                </h3>
              </div>
              <button
                onClick={() => setExplanationModalOpen(false)}
                className="text-slate-500 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {explanationSuccess ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">{tr('Explanation sent')}</h4>
                <p className="text-xs text-slate-500">
                  {tr('The school will review it.')}
                </p>
              </div>
            ) : (
              <form onSubmit={handleExplanationSubmit} className="space-y-4 mt-4">
                {actionError && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {tr(actionError)}
                  </div>
                )}
                <div>
                  <label htmlFor="absence-day" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {tr('Date of Absence')}
                  </label>
                  <select
                    id="absence-day"
                    value={absenceDay}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    disabled={unexplained.size === 0}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  >
                    {unexplained.size === 0 && <option value="">{tr('No absence to explain')}</option>}
                    {[...unexplained].map(([day, ids]) => (
                      <option key={day} value={day}>
                        {tr(new Date(`${day}T12:00:00`).toLocaleDateString())}
                        {ids.length > 1 ? tr(' ({0} lessons)', [ids.length]) : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {tr('Reason')}
                  </label>
                  <textarea
                    aria-label={tr('Reason')}
                    rows={3}
                    value={explanationReason}
                    onChange={(e) => setExplanationReason(e.target.value)}
                    required
                    placeholder={tr('Describe medical symptoms, clinic visit, or emergency travel...')}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div>
                  <label htmlFor="absence-evidence" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {tr('Medical certificate (optional)')}
                  </label>
                  <div className="p-3 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 text-center">
                    <FileText className="w-6 h-6 text-stitch-primary mx-auto mb-1" />
                    <input
                      id="absence-evidence"
                      type="file"
                      accept={STUDENT_UPLOAD_ACCEPT}
                      onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)}
                      className="w-full text-xs mt-1"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">{STUDENT_UPLOAD_HINT}</p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setExplanationModalOpen(false)}
                    className="text-xs"
                  >
                    {tr('Cancel')}
                  </Button>
                  <Button
                    type="submit"
                    disabled={sending || !absenceDay}
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    {sending ? tr('Sending…') : tr('Submit Explanation')}
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      )}

      {/* Discrepancy Ticket Modal */}
      {discrepancyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4" data-dialog role="dialog" aria-modal="true" aria-label={tr('Report Attendance Error')}>
          <Card className="max-w-md w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-stitch-gold-700" />
                <h3 className="text-base font-bold text-slate-900">{tr('Report Attendance Error')}</h3>
              </div>
              <button
                onClick={() => setDiscrepancyModalOpen(false)}
                className="text-slate-500 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {ticketSuccess ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">{tr('Report sent')}</h4>
                <p className="text-xs text-slate-500">
                  {tr('Ticket')}{' '}<strong className="font-mono text-slate-800">{ticketSuccess}</strong>{' '}{tr('sent to the attendance office.')}
                </p>
              </div>
            ) : (
              <form onSubmit={handleDiscrepancySubmit} className="space-y-4 mt-4">
                {actionError && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {tr(actionError)}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {tr('Date of Session')}
                  </label>
                  <input
                    aria-label={tr('Date of Session')}
                    type="date"
                    value={discrepancyDate}
                    onChange={(e) => setDiscrepancyDate(e.target.value)}
                    required
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {tr('Notes on Discrepancy')}
                  </label>
                  <textarea
                    aria-label={tr('Notes on Discrepancy')}
                    rows={3}
                    value={discrepancyNotes}
                    onChange={(e) => setDiscrepancyNotes(e.target.value)}
                    placeholder={tr('Describe why the recorded mark was incorrect...')}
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
                    {tr('Cancel')}
                  </Button>
                  <Button
                    type="submit"
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    {tr('Send Ticket')}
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
