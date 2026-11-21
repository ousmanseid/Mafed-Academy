'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Users,
  Award,
  Calendar,
  DollarSign,
  CheckCircle,
  Clock,
  MessageSquare,
  QrCode,
  FileText,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  UserCheck,
  Send,
  UploadCloud,
  Lock,
  ChevronDown,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useParentStore } from '@/lib/use-parent-store';

export default function ParentPortalPage() {
  const {
    profile,
    wards,
    selectedChildCode,
    activeWard,
    activeAttendance,
    activeResults,
    activeFeeObligations,
    announcements,
    isAcademicAccessAllowed,
    isFinancialAccessAllowed,
    selectChild,
    submitAbsenceExplanation,
    createParentRequest,
  } = useParentStore();

  // Quick absence modal state
  const [absenceModalOpen, setAbsenceModalOpen] = useState(false);
  const [absenceDate, setAbsenceDate] = useState('2026-11-24');
  const [absenceReason, setAbsenceReason] = useState('');
  const [absenceSuccess, setAbsenceSuccess] = useState(false);

  // Quick conference modal state
  const [conferenceModalOpen, setConferenceModalOpen] = useState(false);
  const [conferenceSubject, setConferenceSubject] = useState('Parent-Teacher Academic Review');
  const [conferenceNotes, setConferenceNotes] = useState('');
  const [conferenceSuccess, setConferenceSuccess] = useState<string | null>(null);

  const handleAbsenceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!absenceReason) return;
    submitAbsenceExplanation(activeWard.studentCode, absenceDate, absenceReason);
    setAbsenceSuccess(true);
    setTimeout(() => {
      setAbsenceSuccess(false);
      setAbsenceModalOpen(false);
      setAbsenceReason('');
    }, 1800);
  };

  const handleConferenceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!conferenceNotes) return;
    const ticket = createParentRequest(
      activeWard.studentCode,
      'Teacher Conference',
      'MEDIUM',
      conferenceSubject,
      conferenceNotes
    );
    setConferenceSuccess(ticket);
    setTimeout(() => {
      setConferenceSuccess(null);
      setConferenceModalOpen(false);
      setConferenceNotes('');
    }, 2000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Users className="w-4 h-4 text-stitch-gold" />
            <span>Parent &amp; Guardian Engagement Portal · ACT-12</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Family Learning &amp; Progress Dashboard
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Welcome, <strong>{profile.fullName}</strong> · Linked Ward Oversight, Academic Progress &amp; Tuition Settlements
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/parent/children"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-stitch-surface border border-stitch-border text-slate-800 text-xs font-bold hover:bg-slate-100 transition-colors shadow-2xs"
          >
            <ShieldCheck className="w-4 h-4 text-stitch-gold-700" />
            <span>Manage Wards ({wards.length})</span>
          </Link>

          <Button
            onClick={() => setConferenceModalOpen(true)}
            className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 transition-colors shadow-xs"
          >
            <MessageSquare className="w-4 h-4 mr-1.5" />
            Request Teacher Meeting
          </Button>
        </div>
      </div>

      {/* Privilege Banner (UP-2 & IC-04) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_12}
        customNotice="Parent & Guardian Access: Multi-child progress dashboard, attendance alerts, payment receipts, and teacher communications. Access strictly limited to verified, linked biological/legal wards (IC-04)."
      />

      {/* Interactive Verified Child Switcher Card (IC-04) */}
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
            <span>Biological &amp; Legal Guardianship Certified</span>
          </div>
        </div>

        {/* Children Selection Pills */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {wards.map((ward) => {
            const isSelected = ward.studentCode === activeWard.studentCode;
            const isVerified = ward.verificationStatus === 'Verified';

            return (
              <button
                key={ward.studentCode}
                type="button"
                onClick={() => selectChild(ward.studentCode)}
                className={`p-3.5 rounded-xl border text-left transition-all flex items-center justify-between group ${
                  isSelected
                    ? 'border-stitch-primary bg-stitch-surface/70 ring-2 ring-stitch-primary/20 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-stitch-border hover:bg-slate-50/60'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                      isSelected
                        ? 'bg-stitch-primary text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 group-hover:bg-slate-200'
                    }`}
                  >
                    {ward.firstName[0]}
                    {ward.lastName[0]}
                  </div>

                  <div>
                    <span className="block text-xs font-bold text-slate-900 leading-tight">
                      {ward.fullName}
                    </span>
                    <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-500">
                      <span className="font-semibold text-stitch-gold-700">{ward.grade}</span>
                      <span>•</span>
                      <span className="font-mono text-slate-400">{ward.studentCode}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1">
                  <span
                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                      isVerified
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {ward.verificationStatus}
                  </span>
                  {isSelected && (
                    <span className="w-2 h-2 rounded-full bg-stitch-primary" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      {/* IC-04 Gate: If Child is Pending Verification */}
      {activeWard.verificationStatus === 'Pending' ? (
        <Card className="p-8 bg-amber-50/60 border-2 border-dashed border-amber-300 rounded-2xl text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-amber-950 font-heading">
            Guardianship Verification Pending for {activeWard.fullName}
          </h3>
          <p className="text-xs text-amber-800 max-w-xl mx-auto leading-relaxed">
            In compliance with institutional security rule <strong>IC-04</strong> and student privacy regulations, official academic report cards, continuous assessment marks, and financial ledgers are restricted until the Registrar Office verifies your legal custody documents (Kebele ID and Birth Certificate).
          </p>
          <div className="pt-2">
            <Link
              href="/parent/children"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-800 text-white text-xs font-bold hover:bg-amber-900 transition-colors"
            >
              <span>View Linking Request Status</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </Card>
      ) : (
        /* Verified Ward Active Overview */
        <>
          {/* Active Child Overview Metrics Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Term GPA */}
            <Card className="p-5 bg-white border-stitch-border">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Academic Term GPA</span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-3xl font-extrabold text-slate-900 font-heading">
                  {activeWard.termGpa.toFixed(2)}
                </span>
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                  High Honors
                </span>
              </div>
              <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
                <span>{activeWard.cohortRank}</span>
                <Link href="/parent/results" className="text-stitch-primary font-bold hover:underline flex items-center gap-0.5">
                  <span>Report Card</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </Card>

            {/* Attendance Rate */}
            <Card className="p-5 bg-white border-stitch-border">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Attendance Rate</span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-3xl font-extrabold text-slate-900 font-heading">
                  {activeWard.attendancePct.toFixed(1)}%
                </span>
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                  MoE Compliant
                </span>
              </div>
              <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
                <span>{activeWard.presentSessions} / {activeWard.totalSessions} Sessions</span>
                <Link href="/parent/attendance" className="text-stitch-primary font-bold hover:underline flex items-center gap-0.5">
                  <span>Logs</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </Card>

            {/* Tuition Balance */}
            <Card className="p-5 bg-white border-stitch-border">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Tuition Balance</span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-3xl font-extrabold text-slate-900 font-heading">
                  {activeWard.outstandingBalanceEtb > 0 ? `${activeWard.outstandingBalanceEtb.toLocaleString()} ETB` : '0 ETB'}
                </span>
                <span
                  className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                    activeWard.outstandingBalanceEtb === 0
                      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                      : 'text-amber-700 bg-amber-50 border-amber-200'
                  }`}
                >
                  {activeWard.outstandingBalanceEtb === 0 ? 'Settled' : 'Installment Due'}
                </span>
              </div>
              <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
                <span>Paid: {activeWard.totalPaidEtb.toLocaleString()} ETB</span>
                <Link href="/parent/finance" className="text-stitch-primary font-bold hover:underline flex items-center gap-0.5">
                  <span>Pay / Receipts</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </Card>

            {/* Homeroom Supervisor */}
            <Card className="p-5 bg-white border-stitch-border">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Homeroom Supervisor</span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-base font-extrabold text-slate-900 truncate">
                  {activeWard.homeroomTeacher}
                </span>
                <span className="text-[10px] font-bold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                  Faculty
                </span>
              </div>
              <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
                <span className="truncate">{activeWard.campus}</span>
                <button
                  onClick={() => setConferenceModalOpen(true)}
                  className="text-stitch-primary font-bold hover:underline flex items-center gap-0.5 text-xs"
                >
                  <span>Book Meeting</span>
                </button>
              </div>
            </Card>
          </div>

          {/* Main 2-Col Content Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left 2 Cols: Academic Report & Attendance Overview */}
            <div className="lg:col-span-2 space-y-6">
              {/* Published Academic Marks Summary */}
              <Card className="p-6 bg-white border-stitch-border">
                <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Award className="w-4 h-4 text-stitch-gold-700" />
                      Verified Term Academic Progress for {activeWard.fullName}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {activeWard.grade} · {activeWard.section} · {activeWard.stream} (MOD-09, IC-05 Dual-Certified)
                    </p>
                  </div>
                  <Link
                    href={`/verify/id-card/MAF-2026-${activeWard.studentCode.slice(-4)}`}
                    target="_blank"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stitch-border bg-slate-50 text-slate-700 text-xs font-semibold hover:bg-slate-100 transition-colors shadow-2xs"
                  >
                    <QrCode className="w-3.5 h-3.5 text-stitch-gold-700" />
                    <span>View Child Digital ID</span>
                  </Link>
                </div>

                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                        <th className="py-2.5 px-3">Subject</th>
                        <th className="py-2.5 px-3">Instructor</th>
                        <th className="py-2.5 px-3">Assign (20)</th>
                        <th className="py-2.5 px-3">Midterm (30)</th>
                        <th className="py-2.5 px-3">Final (50)</th>
                        <th className="py-2.5 px-3 font-bold text-slate-900">Total (100)</th>
                        <th className="py-2.5 px-3 text-right">Grade</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeResults.slice(0, 4).map((r) => (
                        <tr key={r.subjectCode} className="hover:bg-slate-50/50 transition-colors">
                          <td className="py-3 px-3 font-bold text-slate-900">{r.subjectName}</td>
                          <td className="py-3 px-3 text-slate-600">{r.teacherName}</td>
                          <td className="py-3 px-3 font-mono">{r.assignmentScore}</td>
                          <td className="py-3 px-3 font-mono">{r.midtermScore}</td>
                          <td className="py-3 px-3 font-mono">{r.finalExamScore}</td>
                          <td className="py-3 px-3 font-mono font-bold text-slate-900 text-sm">
                            {r.totalScore}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <span className="px-2 py-0.5 rounded text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              {r.letterGrade}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500">Showing top subjects for Semester I</span>
                  <Link
                    href="/parent/results"
                    className="font-bold text-stitch-primary hover:underline flex items-center gap-1"
                  >
                    <span>Full 7-Subject Report Card</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </Card>

              {/* Attendance & Absence Logs */}
              <Card className="p-6 bg-white border-stitch-border">
                <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-5 h-5 text-emerald-600" />
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Recent Attendance &amp; Classroom Sessions</h3>
                      <p className="text-xs text-slate-500">Recorded by subject teachers and homeroom supervisor</p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => setAbsenceModalOpen(true)}
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    <UploadCloud className="w-3.5 h-3.5 mr-1" />
                    Submit Absence Note
                  </Button>
                </div>

                <div className="mt-4 space-y-2.5">
                  {activeAttendance.slice(0, 5).map((att) => (
                    <div
                      key={att.id}
                      className="p-3 rounded-xl bg-slate-50/70 border border-slate-100 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-slate-900">{att.attendanceDate}</span>
                        <span className="text-slate-400 ml-1">({att.dayOfWeek})</span>
                        <span className="text-slate-500 block text-[11px] mt-0.5">
                          {att.sessionType} · Recorded by {att.recordedByTeacher}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            att.status === 'Present'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : att.status === 'AbsentExcused'
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : att.status === 'Late'
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-red-50 text-red-700 border border-red-200'
                          }`}
                        >
                          {att.status === 'Present' && <CheckCircle className="w-3 h-3" />}
                          {att.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex justify-end">
                  <Link
                    href="/parent/attendance"
                    className="font-bold text-stitch-primary hover:underline text-xs flex items-center gap-1"
                  >
                    <span>View Complete Attendance History</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </Card>
            </div>

            {/* Right Column: Circulars, Payments & Quick Portals */}
            <div className="space-y-6">
              {/* Tuition Settlement Status */}
              <Card className="p-6 bg-white border-stitch-border space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <DollarSign className="w-4 h-4 text-stitch-gold-700" />
                    <h3 className="text-sm font-bold text-slate-900">Tuition Settlement Status</h3>
                  </div>
                  <Link href="/parent/finance" className="text-xs font-bold text-stitch-primary hover:underline">
                    Ledger
                  </Link>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Total Academic Year Invoiced:</span>
                    <span className="font-mono font-bold text-slate-900">{activeWard.totalInvoicedEtb.toLocaleString()} ETB</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Total Cleared &amp; Reconciled:</span>
                    <span className="font-mono font-bold text-emerald-700">{activeWard.totalPaidEtb.toLocaleString()} ETB</span>
                  </div>
                  <div className="flex justify-between text-slate-900 font-bold pt-2 border-t border-slate-100">
                    <span>Outstanding Balance:</span>
                    <span className="font-mono text-amber-900">{activeWard.outstandingBalanceEtb.toLocaleString()} ETB</span>
                  </div>
                </div>

                <Link
                  href="/parent/finance"
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 transition-colors shadow-xs"
                >
                  <DollarSign className="w-4 h-4" />
                  <span>Pay Tuition / Upload Slip</span>
                </Link>
              </Card>

              {/* School Circulars Preview */}
              <Card className="p-6 bg-white border-stitch-border">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-stitch-primary" />
                    <h3 className="text-sm font-bold text-slate-900">Official Circulars</h3>
                  </div>
                  <Link href="/parent/announcements" className="text-xs font-bold text-stitch-primary hover:underline">
                    All
                  </Link>
                </div>

                <div className="mt-3 space-y-3">
                  {announcements.slice(0, 2).map((item) => (
                    <div key={item.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-stitch-gold-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                          {item.category}
                        </span>
                        <span className="text-[10px] text-slate-400">{item.publishedDate}</span>
                      </div>
                      <h4 className="text-xs font-bold text-slate-900 mt-1.5">{item.title}</h4>
                      <p className="text-[11px] text-slate-600 mt-1 line-clamp-2">{item.summary}</p>
                    </div>
                  ))}
                </div>
              </Card>

              {/* Self-Service Portals */}
              <Card className="p-6 bg-white border-stitch-border">
                <h3 className="text-sm font-bold text-slate-900 mb-3">Parent Self-Service Portals</h3>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <Link
                    href="/parent/attendance"
                    className="p-3 rounded-xl bg-stitch-surface border border-stitch-border font-bold text-slate-800 hover:bg-slate-100 transition-colors flex flex-col items-center text-center gap-1.5"
                  >
                    <UserCheck className="w-5 h-5 text-emerald-700" />
                    <span>Attendance</span>
                  </Link>
                  <Link
                    href="/parent/results"
                    className="p-3 rounded-xl bg-stitch-surface border border-stitch-border font-bold text-slate-800 hover:bg-slate-100 transition-colors flex flex-col items-center text-center gap-1.5"
                  >
                    <Award className="w-5 h-5 text-stitch-gold-700" />
                    <span>Report Cards</span>
                  </Link>
                  <Link
                    href="/parent/requests"
                    className="p-3 rounded-xl bg-stitch-surface border border-stitch-border font-bold text-slate-800 hover:bg-slate-100 transition-colors flex flex-col items-center text-center gap-1.5"
                  >
                    <MessageSquare className="w-5 h-5 text-stitch-primary" />
                    <span>Consultations</span>
                  </Link>
                  <Link
                    href="/parent/keleme"
                    className="p-3 rounded-xl bg-stitch-surface border border-stitch-border font-bold text-slate-800 hover:bg-slate-100 transition-colors flex flex-col items-center text-center gap-1.5"
                  >
                    <Users className="w-5 h-5 text-stitch-gold" />
                    <span>Keleme Help</span>
                  </Link>
                </div>
              </Card>
            </div>
          </div>
        </>
      )}

      {/* Submit Absence Note Modal */}
      {absenceModalOpen && (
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
                onClick={() => setAbsenceModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {absenceSuccess ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">Absence Note Logged!</h4>
                <p className="text-xs text-slate-500">
                  Your official justification has been delivered to {activeWard.homeroomTeacher} and the Registrar for excuse verification.
                </p>
              </div>
            ) : (
              <form onSubmit={handleAbsenceSubmit} className="space-y-4 mt-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Date of Absence
                  </label>
                  <input
                    type="date"
                    value={absenceDate}
                    onChange={(e) => setAbsenceDate(e.target.value)}
                    required
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Reason &amp; Medical / Family Justification
                  </label>
                  <textarea
                    rows={3}
                    value={absenceReason}
                    onChange={(e) => setAbsenceReason(e.target.value)}
                    required
                    placeholder="Provide details of medical illness, hospital admission, or family bereavement..."
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Supporting Doctor / Clinic Certificate (Optional)
                  </label>
                  <input
                    type="text"
                    defaultValue="Doctor_Hayat_Clinic_Excuse.pdf"
                    className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-600"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAbsenceModalOpen(false)}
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

      {/* Book Teacher Conference Modal */}
      {conferenceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-stitch-gold-700" />
                <h3 className="text-base font-bold text-slate-900">
                  Request Consultation with {activeWard.homeroomTeacher}
                </h3>
              </div>
              <button
                onClick={() => setConferenceModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {conferenceSuccess ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">Meeting Request Dispatched!</h4>
                <p className="text-xs text-slate-500">
                  Logged under ticket <strong className="font-mono text-slate-800">{conferenceSuccess}</strong>. The instructor will respond with available consultation times.
                </p>
              </div>
            ) : (
              <form onSubmit={handleConferenceSubmit} className="space-y-4 mt-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Meeting Topic
                  </label>
                  <input
                    type="text"
                    value={conferenceSubject}
                    onChange={(e) => setConferenceSubject(e.target.value)}
                    required
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Discussion Agenda &amp; Questions
                  </label>
                  <textarea
                    rows={4}
                    value={conferenceNotes}
                    onChange={(e) => setConferenceNotes(e.target.value)}
                    required
                    placeholder="Specify particular subjects, continuous assessment marks, behavioral development, or STEM track preparation..."
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setConferenceModalOpen(false)}
                    className="text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    Send Meeting Request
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
