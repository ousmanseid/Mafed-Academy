'use client';

import { useT } from '@/lib/i18n';
import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import { toast } from '@/lib/toast';
import Link from '@/components/ui/link';
import {
  HeartHandshake,
  DollarSign,
  MessageSquare,
  QrCode,
  ArrowRight,
  ShieldCheck,
  UserCheck,
  UploadCloud,
  Lock,
  BookOpen,
  RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StreamChoiceCard } from '@/components/academics/stream-choice-card';
import { DashboardWelcome } from '@/components/layout/dashboard-welcome';
import { StudentAcademicRecordsPanel } from '@/components/academics/academic-record-views';
import { unexplainedAbsences } from '@/lib/absences';
import { ChildCards } from '@/components/dashboards/parent-children';
import { LoadingLines, QuickLinks, SoonAfter, WhenReady } from '@/components/dashboards/parts';
import { useParentStore } from '@/lib/use-parent-store';

export default function ParentPortalPage() {
  const tr = useT();
  const {
    isLoading,
    wards,
    pendingApplications,
    activeWard,
    activeAttendance,
    announcements,
    isAcademicAccessAllowed,
    isFinancialAccessAllowed,
    selectChild,
    revalidatePortal,
    submitAbsenceExplanation,
    createParentRequest,
  } = useParentStore();

  const [streamAnsweredFor, setStreamAnsweredFor] = useState<string | null>(null);
  const [absenceModalOpen, setAbsenceModalOpen] = useState(false);
  const [absenceDate, setAbsenceDate] = useState('');
  const [absenceReason, setAbsenceReason] = useState('');
  const [absenceSuccess, setAbsenceSuccess] = useState(false);
  const [submittingAbsence, setSubmittingAbsence] = useState(false);

  const [conferenceModalOpen, setConferenceModalOpen] = useState(false);
  const [conferenceSubject, setConferenceSubject] = useState('Parent-Teacher Academic Review');
  const [conferenceNotes, setConferenceNotes] = useState('');
  const [conferenceSuccess, setConferenceSuccess] = useState<string | null>(null);
  const [submittingConference, setSubmittingConference] = useState(false);

  const unexplained = unexplainedAbsences(activeAttendance);
  const absenceDay = unexplained.has(absenceDate) ? absenceDate : ([...unexplained.keys()][0] ?? '');

  const handleAbsenceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const recordIds = unexplained.get(absenceDay);
    if (!recordIds || !absenceReason.trim() || submittingAbsence) return;
    setSubmittingAbsence(true);
    try {
      await submitAbsenceExplanation(recordIds, absenceReason.trim());
      setAbsenceSuccess(true);
      setTimeout(() => {
        setAbsenceSuccess(false);
        setAbsenceModalOpen(false);
        setAbsenceReason('');
      }, 1500);
    } catch (err: any) {
      toast.error(tr(err?.message) || tr('Unable to submit the absence note.'));
    } finally {
      setSubmittingAbsence(false);
    }
  };

  const handleConferenceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conferenceNotes.trim() || submittingConference) return;
    setSubmittingConference(true);
    try {
      const ticket = await createParentRequest(
        activeWard.studentCode,
        'Teacher Conference',
        'MEDIUM',
        conferenceSubject,
        conferenceNotes.trim(),
      );
      setConferenceSuccess(ticket);
      setTimeout(() => {
        setConferenceSuccess(null);
        setConferenceModalOpen(false);
        setConferenceNotes('');
      }, 1500);
    } catch (err: any) {
      toast.error(tr(err?.message) || tr('Unable to submit the conference request.'));
    } finally {
      setSubmittingConference(false);
    }
  };


  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <DashboardWelcome
        icon={HeartHandshake}
        accent="teal"
        meta={<span>{tr('{0} linked student{1}', [wards.length, wards.length === 1 ? '' : 's'])}</span>}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void revalidatePortal()} className="text-xs">
              <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoading ? 'animate-spin' : ''}`} />{' '}{tr('Refresh')}
            </Button>
            <Link
              href="/parent/children"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-stitch-surface border border-stitch-border text-slate-800 text-xs font-bold hover:bg-slate-100 transition-colors shadow-2xs"
            >
              <ShieldCheck className="w-4 h-4 text-stitch-gold-700" />
              <span>{tr('My children ({0})', [wards.length])}</span>
            </Link>
            <Button
              onClick={() => setConferenceModalOpen(true)}
              disabled={!isAcademicAccessAllowed}
              className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 transition-colors shadow-xs"
            >
              <MessageSquare className="w-4 h-4 mr-1.5" />
              {tr('Request Teacher Meeting')}
            </Button>
          </div>
        }
      />

      <WhenReady ready={wards.length > 0 || !isLoading}>
      {/* Admission applications naming this guardian, before the student is registered */}
      {pendingApplications.length > 0 && (
        <Card className="p-5 bg-white border-stitch-border" data-testid="guardian-pending-applications">
          <h3 className="text-sm font-bold text-slate-900">{tr('Admission applications')}</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {tr('Details appear below once the Registrar registers the student and verifies your link.')}
          </p>
          <ul className="mt-3 divide-y divide-slate-100 text-xs">
            {pendingApplications.map((a) => (
              <li key={a.applicationNumber} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="text-slate-900">{a.studentName || tr('Applicant')}</strong> · {a.gradeLevel || '—'} ·{' '}
                  <span className="font-mono">{a.applicationNumber}</span>
                </span>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold">{tr(applicationStatusLabel(a.status))}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <section aria-label={tr('Your children')}>
        <h2 className="mb-3 text-base font-bold text-slate-900">{tr('Your children')}</h2>
        {wards.length === 0 ? (
          isLoading ? (
            <LoadingLines rows={2} />
          ) : (
            <div className="space-y-3 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
              <p>{tr('No students are linked to your guardian account yet.')}</p>
              <Link href="/parent/children" className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1843] px-3 py-1.5 text-xs font-bold text-white">
                {tr('Link a child')}{' '}<ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )
        ) : (
          <ChildCards wards={wards} selectedCode={activeWard.studentCode} onSelect={selectChild} />
        )}
      </section>

      {/* IC-04 Gate */}
      {wards.length > 0 && activeWard.accessRestricted && (
        <Card className="p-8 bg-amber-50/60 border-2 border-dashed border-amber-300 rounded-2xl text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-amber-950 font-heading">
            {tr('Records locked · {0}', [tr(readable(activeWard.verificationStatus))])}
          </h3>
          <p className="text-xs text-amber-900 max-w-xl mx-auto leading-relaxed">
            {tr('Visible after the Registrar verifies your link to')}{' '}
            <strong>{activeWard.fullName} ({activeWard.studentCode})</strong>.
            {activeWard.rejectionReason && (
              <span className="block mt-2 font-semibold text-rose-800">
                {tr('Registrar Remarks: {0}', [activeWard.rejectionReason])}
              </span>
            )}
          </p>
          <Link
            href="/parent/children"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-800 text-white text-xs font-bold hover:bg-amber-900"
          >
            <span>{tr('Manage Verification Documents')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </Card>
      )}

      {/* Verified Ward Dashboard */}
      {wards.length > 0 && !activeWard.accessRestricted && (
        <>
          <section aria-label={activeWard.fullName} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">{activeWard.fullName}</h2>
              <p className="text-sm text-slate-600">
                {tr(activeWard.grade)} ({tr(activeWard.section)}) · {tr(activeWard.academicYear)}
                {isAcademicAccessAllowed && activeWard.cohortRankLabel ? ` · ${tr(activeWard.cohortRankLabel)}` : ''}
              </p>
              <p className="text-xs text-slate-500">
                {tr('{0}{1}ID card: {2}', [isAcademicAccessAllowed && activeWard.totalSessions > 0 ? tr('{0} present in {1} lessons · ', [activeWard.presentSessions, activeWard.totalSessions]) : '', isFinancialAccessAllowed ? tr('Paid: ETB {0} · ', [activeWard.totalPaidEtb.toLocaleString()]) : '', activeWard.digitalIdCard?.cardSerial || tr('not issued yet')])}
              </p>
            </div>
            <QuickLinks
              links={[
                { href: '/parent/attendance', label: tr('Attendance'), icon: UserCheck },
                { href: '/parent/finance', label: tr('Fees'), icon: DollarSign },
                ...(activeWard.digitalIdCard?.verifyUrl ? [{ href: activeWard.digitalIdCard.verifyUrl, label: tr('Check ID card'), icon: QrCode, newTab: true }] : []),
              ]}
            />
          </section>

          {/* Numerical Academic Progress */}
          {activeWard.studentId && (
            <StreamChoiceCard key={`stream-${activeWard.studentId}`} studentId={activeWard.studentId} onAnswered={() => setStreamAnsweredFor(activeWard.studentId)} />
          )}
          <WhenReady key={`records-${activeWard.studentId}`} ready={!activeWard.studentId || streamAnsweredFor === activeWard.studentId}>
          <SoonAfter>
          <Card className="p-6 bg-white border-stitch-border space-y-4">
            <div className="flex justify-end">
              <Link href="/parent/results" className="text-xs font-bold text-stitch-primary hover:underline flex items-center gap-1">
                <span>{tr('All Academic Years')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            {activeWard.studentId && <StudentAcademicRecordsPanel key={activeWard.studentId} studentId={activeWard.studentId} />}
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-6">
              {/* Enrolled Courses */}
              <Card className="p-6 bg-white border-stitch-border space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-[#0B1843]" />
                      {tr('Courses ({0})', [activeWard.enrolledSubjects.length])}
                    </h3>
                  </div>
                </div>
                {activeWard.enrolledSubjects.length === 0 ? (
                  <p className="text-xs text-slate-500 italic">{tr('No courses registered yet.')}</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {activeWard.enrolledSubjects.map((sub: any) => (
                      <div key={sub.id} className="p-2.5 rounded-lg border border-slate-200 flex items-center justify-between">
                        <div>
                          <span className="font-bold text-slate-900 block">{tr(sub.name)}</span>
                          <span className="text-[10px] font-mono text-slate-500">
                            {tr(sub.semester)}
                            {sub.teacherName ? ` · ${sub.teacherName}` : ''}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-[#0B1843] font-bold">
                          {tr('Out of {0}', [sub.maxMarks || 100])}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>

            <div className="space-y-6">
              <Card className="p-5 bg-white border-stitch-border space-y-3 text-xs">
                <div className="flex items-center justify-between border-b pb-2">
                  <h3 className="font-bold text-slate-900 flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-emerald-600" />{' '}{tr('Attendance Log')}
                  </h3>
                  <Button size="sm" variant="outline" onClick={() => setAbsenceModalOpen(true)}>
                    <UploadCloud className="w-3 h-3 mr-1" />{' '}{tr('Submit Note')}
                  </Button>
                </div>
                {activeAttendance.length === 0 ? (
                  <p className="text-slate-500 italic">{tr('No attendance records logged yet.')}</p>
                ) : (
                  <div className="space-y-1.5">
                    {activeAttendance.slice(0, 6).map((a) => (
                      <div key={a.id} className="flex justify-between items-center py-1 border-b border-slate-50">
                        <span className="font-mono text-slate-700">{tr('{0} · Period {1}', [a.attendanceDate, a.periodNo])}</span>
                        <span className="font-bold text-[#0B1843]">{tr(readable(a.status))}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="p-5 bg-white border-stitch-border space-y-3 text-xs">
                <h3 className="font-bold text-slate-900 border-b pb-2">{tr('School Circulars')}</h3>
                {announcements.length === 0 ? (
                  <p className="text-slate-500 italic">{tr('No published circulars.')}</p>
                ) : (
                  announcements.slice(0, 4).map((ann) => (
                    <div key={ann.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="font-bold text-slate-900">{tr(ann.title)}</div>
                      <div className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">{ann.content}</div>
                    </div>
                  ))
                )}
              </Card>
            </div>
          </div>
          </SoonAfter>
          </WhenReady>
        </>
      )}
      </WhenReady>

      {/* Absence Modal */}
      {absenceModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4" data-dialog role="dialog" aria-modal="true" aria-label={tr('Submit Absence Explanation')}>
          <Card className="max-w-md w-full bg-white p-6 rounded-2xl space-y-4 text-xs">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-sm text-slate-900">{tr('Submit Absence Explanation ({0})', [activeWard.fullName])}</h3>
              <button onClick={() => setAbsenceModalOpen(false)} className="font-bold text-slate-500">✕</button>
            </div>
            {absenceSuccess ? (
              <div className="py-6 text-center text-emerald-700 font-bold">{tr('Absence explanation sent.')}</div>
            ) : (
              <form onSubmit={handleAbsenceSubmit} className="space-y-3">
                <select aria-label={tr('Date of absence')} value={absenceDay} onChange={(e) => setAbsenceDate(e.target.value)} disabled={unexplained.size === 0} className="w-full p-2 border rounded-lg bg-white">
                  {unexplained.size === 0 && <option value="">{tr('No absence to explain')}</option>}
                  {[...unexplained.keys()].map((day) => (
                    <option key={day} value={day}>{tr(new Date(`${day}T12:00:00`).toLocaleDateString())}</option>
                  ))}
                </select>
                <textarea rows={3} required value={absenceReason} onChange={(e) => setAbsenceReason(e.target.value)} placeholder={tr('Provide reason for absence...')} className="w-full p-2 border rounded-lg" />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setAbsenceModalOpen(false)}>{tr('Cancel')}</Button>
                  <Button type="submit" disabled={submittingAbsence || !absenceDay} className="bg-[#0B1843] text-white font-bold">
                    {submittingAbsence ? tr('Submitting...') : tr('Submit Note')}
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      )}

      {/* Teacher Conference Modal */}
      {conferenceModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4" data-dialog role="dialog" aria-modal="true" aria-label={tr('Request Parent-Teacher Conference')}>
          <Card className="max-w-md w-full bg-white p-6 rounded-2xl space-y-4 text-xs">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-sm text-slate-900">{tr('Request Parent-Teacher Conference')}</h3>
              <button onClick={() => setConferenceModalOpen(false)} className="font-bold text-slate-500">✕</button>
            </div>
            {conferenceSuccess ? (
              <div className="py-6 text-center text-emerald-700 font-bold">{tr('Request submitted ({0})!', [conferenceSuccess])}</div>
            ) : (
              <form onSubmit={handleConferenceSubmit} className="space-y-3">
                <input aria-label={tr('Subject')} type="text" required value={conferenceSubject} onChange={(e) => setConferenceSubject(e.target.value)} className="w-full p-2 border rounded-lg" />
                <textarea rows={3} required value={conferenceNotes} onChange={(e) => setConferenceNotes(e.target.value)} placeholder={tr('Questions or preferred times...')} className="w-full p-2 border rounded-lg" />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setConferenceModalOpen(false)}>{tr('Cancel')}</Button>
                  <Button type="submit" disabled={submittingConference} className="bg-[#0B1843] text-white font-bold">
                    {submittingConference ? tr('Sending...') : tr('Send Request')}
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

/** Plain words for an application status shown to a guardian. */
function applicationStatusLabel(status: string): string {
  const map: Record<string, string> = {
    Submitted: 'Submitted, awaiting review',
    UnderReview: 'Under review',
    NeedsCorrection: 'Correction requested',
    ApprovedByAdmissions: 'Approved, awaiting registration',
    FinancePending: 'Approved, enrollment fees due',
    PaymentVerified: 'Approved, awaiting registration',
    RegistrationProcessing: 'Registration in progress',
    Rejected: 'Not accepted',
    FinanceRejected: 'Payment problem',
  };
  return map[status] ?? status;
}
