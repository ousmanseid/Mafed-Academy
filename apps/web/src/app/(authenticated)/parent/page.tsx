'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Award,
  DollarSign,
  CheckCircle,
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
import { DashboardWelcome } from '@/components/layout/dashboard-welcome';
import { StudentProgressionSummaryWidget } from '@/components/academics/year-results-table';
import { useParentStore } from '@/lib/use-parent-store';

export default function ParentPortalPage() {
  const {
    isLoading,
    wards,
    pendingApplications,
    activeWard,
    activeAttendance,
    activeResults,
    announcements,
    isAcademicAccessAllowed,
    isFinancialAccessAllowed,
    selectChild,
    revalidatePortal,
    submitAbsenceExplanation,
    createParentRequest,
  } = useParentStore();

  const [absenceModalOpen, setAbsenceModalOpen] = useState(false);
  const [absenceDate, setAbsenceDate] = useState(new Date().toISOString().slice(0, 10));
  const [absenceReason, setAbsenceReason] = useState('');
  const [absenceSuccess, setAbsenceSuccess] = useState(false);
  const [submittingAbsence, setSubmittingAbsence] = useState(false);

  const [conferenceModalOpen, setConferenceModalOpen] = useState(false);
  const [conferenceSubject, setConferenceSubject] = useState('Parent-Teacher Academic Review');
  const [conferenceNotes, setConferenceNotes] = useState('');
  const [conferenceSuccess, setConferenceSuccess] = useState<string | null>(null);
  const [submittingConference, setSubmittingConference] = useState(false);

  const handleAbsenceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!absenceReason.trim() || submittingAbsence) return;
    setSubmittingAbsence(true);
    try {
      await submitAbsenceExplanation(activeWard.studentCode, absenceDate, absenceReason.trim());
      setAbsenceSuccess(true);
      setTimeout(() => {
        setAbsenceSuccess(false);
        setAbsenceModalOpen(false);
        setAbsenceReason('');
      }, 1500);
    } catch (err: any) {
      window.alert(err?.message || 'Unable to submit the absence note.');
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
      window.alert(err?.message || 'Unable to submit the conference request.');
    } finally {
      setSubmittingConference(false);
    }
  };

  const latestHistory = activeResults[0] || null;
  const latestSem = latestHistory?.semester2 || latestHistory?.semester1 || null;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <DashboardWelcome
        meta={<span>{wards.length} linked student{wards.length === 1 ? '' : 's'}</span>}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void revalidatePortal()} className="text-xs">
              <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            <Link
              href="/parent/children"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-stitch-surface border border-stitch-border text-slate-800 text-xs font-bold hover:bg-slate-100 transition-colors shadow-2xs"
            >
              <ShieldCheck className="w-4 h-4 text-stitch-gold-700" />
              <span>Manage Wards ({wards.length})</span>
            </Link>
            <Button
              onClick={() => setConferenceModalOpen(true)}
              disabled={!isAcademicAccessAllowed}
              className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 transition-colors shadow-xs"
            >
              <MessageSquare className="w-4 h-4 mr-1.5" />
              Request Teacher Meeting
            </Button>
          </div>
        }
      />

      {/* Admission applications naming this guardian, before the student is registered */}
      {pendingApplications.length > 0 && (
        <Card className="p-5 bg-white border-stitch-border" data-testid="guardian-pending-applications">
          <h3 className="text-sm font-bold text-slate-900">Admission applications</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            The student appears below with courses, results, attendance and fees once the Registrar registers them and verifies your link.
          </p>
          <ul className="mt-3 divide-y divide-slate-100 text-xs">
            {pendingApplications.map((a) => (
              <li key={a.applicationNumber} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="text-slate-900">{a.studentName || 'Applicant'}</strong> · {a.gradeLevel || '—'} ·{' '}
                  <span className="font-mono">{a.applicationNumber}</span>
                </span>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold">{applicationStatusLabel(a.status)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Verified Child Selector */}
      <Card className="p-5 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div>
            <span className="text-[11px] font-bold text-stitch-gold-700 uppercase tracking-wider flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              Verified Wards &amp; Dependent Children (IC-04)
            </span>
            <h3 className="text-sm font-bold text-slate-900 mt-0.5">
              Select Linked Child Dashboard
            </h3>
          </div>
          <div className="text-[11px] text-slate-500 font-medium flex items-center gap-1">
            <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
            <span>Authorized Multi-Student Selector</span>
          </div>
        </div>

        {wards.length === 0 ? (
          <div className="mt-4 p-6 text-center rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-2">
            <p>
              {isLoading
                ? 'Loading linked student wards from PostgreSQL...'
                : 'No students are linked to your guardian account yet.'}
            </p>
            <Link
              href="/parent/children"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1843] text-white font-bold"
            >
              <span>Request Guardian-Student Link</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {wards.map((ward) => {
              const isSelected = ward.studentCode === activeWard.studentCode;
              const isVerified = ward.verificationStatus === 'Verified';
              return (
                <button
                  key={ward.linkId || ward.studentCode}
                  type="button"
                  onClick={() => selectChild(ward.studentCode)}
                  className={`p-3.5 rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer ${isSelected
                    ? 'border-stitch-primary bg-stitch-surface/70 ring-2 ring-stitch-primary/20 shadow-xs'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${isSelected ? 'bg-stitch-primary text-white' : 'bg-slate-100 text-slate-700'
                        }`}
                    >
                      {(ward.firstName || ward.fullName)[0] || 'S'}
                      {(ward.lastName || '')[0] || ''}
                    </div>
                    <div className="min-w-0">
                      <span className="block text-xs font-bold text-slate-900 truncate">{ward.fullName}</span>
                      <span className="block text-[11px] text-slate-500">
                        {ward.grade} · {ward.relationshipType} {ward.isPrimary ? '· Primary' : ''}
                      </span>
                      <span className="font-mono text-[10px] text-[#0B1843] font-bold">{ward.studentCode}</span>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 border ${isVerified
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                  >
                    {ward.verificationStatus}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </Card>

      {/* IC-04 Gate */}
      {wards.length > 0 && activeWard.accessRestricted && (
        <Card className="p-8 bg-amber-50/60 border-2 border-dashed border-amber-300 rounded-2xl text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-amber-950 font-heading">
            Protected Student Records Restricted (Status: {activeWard.verificationStatus})
          </h3>
          <p className="text-xs text-amber-900 max-w-xl mx-auto leading-relaxed">
            In compliance with institutional security rule <strong>IC-04</strong>, academic marks, enrolled courses, attendance logs, and financial ledgers for{' '}
            <strong>{activeWard.fullName} ({activeWard.studentCode})</strong> remain withheld until your guardianship link is officially verified by the Registrar Office.
            {activeWard.rejectionReason && (
              <span className="block mt-2 font-semibold text-rose-800">
                Registrar Remarks: {activeWard.rejectionReason}
              </span>
            )}
          </p>
          <Link
            href="/parent/children"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-800 text-white text-xs font-bold hover:bg-amber-900"
          >
            <span>Manage Verification Documents</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </Card>
      )}

      {/* Verified Ward Dashboard */}
      {wards.length > 0 && !activeWard.accessRestricted && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-5 bg-white border-stitch-border">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Cumulative Average</span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-3xl font-extrabold text-slate-900 font-heading">
                  {activeWard.cumulativeAverage !== null
                    ? `${Number(activeWard.cumulativeAverage).toFixed(1)}%`
                    : '—'}
                </span>
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                  Numerical Scale
                </span>
              </div>
              <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
                <span>{activeWard.cohortRankLabel}</span>
                <Link href="/parent/results" className="text-stitch-primary font-bold hover:underline flex items-center gap-0.5">
                  <span>Results</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </Card>

            <Card className="p-5 bg-white border-stitch-border">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Attendance Rate</span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-3xl font-extrabold text-slate-900 font-heading">
                  {activeWard.attendancePct.toFixed(1)}%
                </span>
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                  {activeWard.presentSessions} Present
                </span>
              </div>
              <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
                <span>{activeWard.totalSessions} Sessions Logged</span>
                <Link href="/parent/attendance" className="text-stitch-primary font-bold hover:underline flex items-center gap-0.5">
                  <span>Logs</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </Card>

            <Card className="p-5 bg-white border-stitch-border">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Tuition Balance</span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-2xl font-extrabold text-slate-900 font-heading">
                  {isFinancialAccessAllowed
                    ? `${activeWard.outstandingBalanceEtb.toLocaleString()} ETB`
                    : 'Restricted'}
                </span>
                <DollarSign className="w-4 h-4 text-slate-500" />
              </div>
              <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
                <span>Paid: {activeWard.totalPaidEtb.toLocaleString()} ETB</span>
                <Link href="/parent/finance" className="text-stitch-primary font-bold hover:underline flex items-center gap-0.5">
                  <span>Finance</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </Card>

            <Card className="p-5 bg-white border-stitch-border">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Enrollment &amp; Digital ID</span>
              <div className="mt-2">
                <div className="text-base font-extrabold text-[#0B1843]">
                  {activeWard.grade} ({activeWard.section})
                </div>
                <div className="text-[11px] text-slate-500">{activeWard.academicYear}</div>
              </div>
              <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
                <span className="font-mono">{activeWard.digitalIdCard?.cardSerial || 'ID Pending'}</span>
                {activeWard.digitalIdCard?.cardSerial && (
                  <Link
                    href={`/verify/id-card/${encodeURIComponent(activeWard.digitalIdCard.cardSerial)}`}
                    target="_blank"
                    className="text-stitch-primary font-bold hover:underline inline-flex items-center gap-0.5"
                  >
                    <QrCode className="w-3 h-3" /> Verify ID
                  </Link>
                )}
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-6">
              {/* Enrolled Courses */}
              <Card className="p-6 bg-white border-stitch-border space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-[#0B1843]" />
                      Registered Subjects &amp; Curriculum ({activeWard.enrolledSubjects.length})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Assigned courses for {activeWard.grade} ({activeWard.academicYear})
                    </p>
                  </div>
                </div>
                {activeWard.enrolledSubjects.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No courses registered yet.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {activeWard.enrolledSubjects.map((sub: any) => (
                      <div key={sub.id} className="p-2.5 rounded-lg border border-slate-200 flex items-center justify-between">
                        <div>
                          <span className="font-bold text-slate-900 block">{sub.name}</span>
                          <span className="text-[10px] font-mono text-slate-500">
                            {sub.code} · {sub.semester}
                            {sub.teacherName ? ` · ${sub.teacherName}` : ''}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-[#0B1843] font-bold">
                          Max {sub.maxMarks || 100}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              {/* Numerical Academic Progress */}
              {activeWard.studentId && (
                <StudentProgressionSummaryWidget key={activeWard.studentId} studentId={activeWard.studentId} />
              )}

              <Card className="p-6 bg-white border-stitch-border space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Award className="w-4 h-4 text-stitch-gold-700" />
                    Latest Numerical Term Marks ({latestHistory?.academicYear || activeWard.academicYear})
                  </h3>
                  <Link
                    href="/parent/results"
                    className="text-xs font-bold text-stitch-primary hover:underline flex items-center gap-1"
                  >
                    <span>All Academic Years</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                {!latestSem || !Array.isArray(latestSem.subjects) || latestSem.subjects.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No semester scores recorded yet for this ward.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 font-semibold uppercase text-[10px]">
                          <th className="py-2 px-3">Subject</th>
                          <th className="py-2 px-3">Score</th>
                          <th className="py-2 px-3">Max Marks</th>
                          <th className="py-2 px-3 text-right">Percentage</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {latestSem.subjects.map((s: any, idx: number) => {
                          const maxM = Number(s.maxMarks || 100);
                          const pct = maxM > 0 ? Math.round((Number(s.score || 0) / maxM) * 1000) / 10 : 0;
                          return (
                            <tr key={idx}>
                              <td className="py-2.5 px-3 font-bold text-slate-900">{s.subjectName}</td>
                              <td className="py-2.5 px-3 font-mono font-bold text-slate-900">{s.score}</td>
                              <td className="py-2.5 px-3 font-mono text-slate-600">{maxM}</td>
                              <td className="py-2.5 px-3 font-mono text-[#0B1843] font-bold text-right">{pct.toFixed(1)}%</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>

            <div className="space-y-6">
              <Card className="p-5 bg-white border-stitch-border space-y-3 text-xs">
                <div className="flex items-center justify-between border-b pb-2">
                  <h3 className="font-bold text-slate-900 flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-emerald-600" /> Attendance Log
                  </h3>
                  <Button size="sm" variant="outline" onClick={() => setAbsenceModalOpen(true)}>
                    <UploadCloud className="w-3 h-3 mr-1" /> Submit Note
                  </Button>
                </div>
                {activeAttendance.length === 0 ? (
                  <p className="text-slate-400 italic">No attendance records logged yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {activeAttendance.slice(0, 6).map((a) => (
                      <div key={a.id} className="flex justify-between items-center py-1 border-b border-slate-50">
                        <span className="font-mono text-slate-700">{a.attendanceDate} (P{a.periodNo})</span>
                        <span className="font-bold text-[#0B1843]">{a.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="p-5 bg-white border-stitch-border space-y-3 text-xs">
                <h3 className="font-bold text-slate-900 border-b pb-2">School Circulars</h3>
                {announcements.length === 0 ? (
                  <p className="text-slate-400 italic">No published circulars.</p>
                ) : (
                  announcements.slice(0, 4).map((ann) => (
                    <div key={ann.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="font-bold text-slate-900">{ann.title}</div>
                      <div className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">{ann.content}</div>
                    </div>
                  ))
                )}
              </Card>
            </div>
          </div>
        </>
      )}

      {/* Absence Modal */}
      {absenceModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <Card className="max-w-md w-full bg-white p-6 rounded-2xl space-y-4 text-xs">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-sm text-slate-900">Submit Absence Explanation ({activeWard.fullName})</h3>
              <button onClick={() => setAbsenceModalOpen(false)} className="font-bold text-slate-400">✕</button>
            </div>
            {absenceSuccess ? (
              <div className="py-6 text-center text-emerald-700 font-bold">Absence explanation recorded in PostgreSQL!</div>
            ) : (
              <form onSubmit={handleAbsenceSubmit} className="space-y-3">
                <input type="date" required value={absenceDate} onChange={(e) => setAbsenceDate(e.target.value)} className="w-full p-2 border rounded-lg" />
                <textarea rows={3} required value={absenceReason} onChange={(e) => setAbsenceReason(e.target.value)} placeholder="Provide reason for absence..." className="w-full p-2 border rounded-lg" />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setAbsenceModalOpen(false)}>Cancel</Button>
                  <Button type="submit" disabled={submittingAbsence} className="bg-[#0B1843] text-white font-bold">
                    {submittingAbsence ? 'Submitting...' : 'Submit Note'}
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      )}

      {/* Teacher Conference Modal */}
      {conferenceModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <Card className="max-w-md w-full bg-white p-6 rounded-2xl space-y-4 text-xs">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-sm text-slate-900">Request Parent-Teacher Conference</h3>
              <button onClick={() => setConferenceModalOpen(false)} className="font-bold text-slate-400">✕</button>
            </div>
            {conferenceSuccess ? (
              <div className="py-6 text-center text-emerald-700 font-bold">Request submitted ({conferenceSuccess})!</div>
            ) : (
              <form onSubmit={handleConferenceSubmit} className="space-y-3">
                <input type="text" required value={conferenceSubject} onChange={(e) => setConferenceSubject(e.target.value)} className="w-full p-2 border rounded-lg" />
                <textarea rows={3} required value={conferenceNotes} onChange={(e) => setConferenceNotes(e.target.value)} placeholder="Questions or preferred times..." className="w-full p-2 border rounded-lg" />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setConferenceModalOpen(false)}>Cancel</Button>
                  <Button type="submit" disabled={submittingConference} className="bg-[#0B1843] text-white font-bold">
                    {submittingConference ? 'Sending...' : 'Send Request'}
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
