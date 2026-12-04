'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  GraduationCap,
  Calendar,
  BookOpen,
  Award,
  Clock,
  QrCode,
  DollarSign,
  CheckCircle,
  FileText,
  AlertCircle,
  ArrowRight,
  TrendingUp,
  MapPin,
  Sparkles,
  UserCheck,
  Send,
  Download,
  AlertTriangle,
  School,
  Check,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useStudentStore } from '@/lib/use-student-store';

export default function StudentDashboardPage() {
  const {
    isLoading,
    profile,
    timetable,
    attendance,
    assignments,
    examinations,
    results,
    feeObligations,
    announcements,
    notifications,
    overallAveragePct,
    attendanceRate,
    outstandingBalanceEtb,
    totalPaidEtb,
    pendingAssignmentsCount,
    nextAssignmentDue,
    latestPublishedResult,
    submitAssignment,
    priorAcademicTranscripts,
    academicHistory,
    enrolledSubjects,
    historicalCourses,
    currentAcademicYear,
    mustChangePassword,
  } = useStudentStore();

  const effectiveSubjects = enrolledSubjects || [];
  const latestGroup = Array.isArray(academicHistory) && academicHistory.length > 0 ? academicHistory[0] : null;
  const latestRankText = latestGroup?.annual?.annualRank
    ? `Annual Rank #${latestGroup.annual.annualRank} / ${latestGroup.annual.cohortSize}`
    : latestGroup?.semester2?.rank
    ? `Sem 2 Rank #${latestGroup.semester2.rank} / ${latestGroup.semester2.cohortSize}`
    : latestGroup?.semester1?.rank
    ? `Sem 1 Rank #${latestGroup.semester1.rank} / ${latestGroup.semester1.cohortSize}`
    : 'Awaiting Cohort Ranking';

  const [quickUploadModalOpen, setQuickUploadModalOpen] = useState(false);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState(assignments[0]?.id || '');
  const [uploadFileName, setUploadFileName] = useState('Physics_Lab_Report_v1.pdf');
  const [uploadNote, setUploadNote] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState(false);

  // Returning Student Workflow State (Type 2 Reporting)
  const [reportingModalOpen, setReportingModalOpen] = useState(false);
  const [reportingAcademicYear, setReportingAcademicYear] = useState('2017 E.C. (2026/2027)');
  const [reportingTargetGrade, setReportingTargetGrade] = useState('Grade 11');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [reportingNotice, setReportingNotice] = useState<string | null>(null);

  // Filter today's timetable periods (e.g. Wednesday in semester)
  const currentDay = 'Wednesday';
  const todayClasses = timetable
    .filter((p) => p.dayOfWeek === currentDay)
    .sort((a, b) => a.periodNo - b.periodNo);

  const pendingAssignmentsList = assignments.filter(
    (a) => !a.submission || a.submission.status === 'ResubmissionRequested'
  );

  const upcomingExams = examinations.slice(0, 3);
  const recentAnnouncements = announcements.slice(0, 2);

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAssignmentId) return;
    submitAssignment(selectedAssignmentId, uploadFileName, '2.4 MB', uploadNote);
    setSubmitSuccess(true);
    setTimeout(() => {
      setSubmitSuccess(false);
      setQuickUploadModalOpen(false);
      setUploadNote('');
    }, 1500);
  };

  const handleReportForNewAcademicYear = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingReport(true);
    try {
      const res = await fetch('/api/v1/students/returning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId: profile.studentIdNumber,
          targetAcademicYear: reportingAcademicYear,
          targetGrade: reportingTargetGrade,
          initiatedBy: `${profile.fullName} (Self-Reporting Student ACT-11)`,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setReportingNotice(
          `Re-enrollment reporting confirmed! Docket ${data.data.caseId} created. Transferred to Registrar and Finance for 1-month tuition payment confirmation.`
        );
        setTimeout(() => {
          setReportingModalOpen(false);
        }, 2500);
      } else {
        const errMsg =
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || data?.message || 'Failed to submit reporting docket';
        setReportingNotice(`Error: ${errMsg}`);
      }
    } catch (err: any) {
      setReportingNotice(`Error: ${err.message || 'Network error submitting reporting docket'}`);
    } finally {
      setIsSubmittingReport(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title & Institutional Verified Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div className="flex items-start gap-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-stitch-primary to-stitch-primary-800 text-stitch-gold flex items-center justify-center font-bold text-xl shadow-inner font-heading shrink-0">
            {profile.firstName?.[0] || profile.fullName?.[0] || 'S'}
            {profile.lastName?.[0] || profile.middleName?.[0] || ''}
          </div>
          <div>
            <div className="flex items-center gap-2 text-[11px] font-bold text-stitch-gold-700 uppercase tracking-wider mb-0.5">
              <GraduationCap className="w-4 h-4 text-stitch-gold" />
              <span>Student Learning & Records Workspace · ACT-11</span>
            </div>
            <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
              Welcome back, {profile.fullName || profile.firstName || 'Student'}
            </h1>
            <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-600">
              <span className="font-semibold text-slate-900">{profile.grade} ({profile.section})</span>
              <span>·</span>
              <span className="text-stitch-primary font-medium">{profile.stream}</span>
              <span>·</span>
              <span className="text-slate-500 font-mono bg-slate-100 px-2 py-0.5 rounded">ID: {profile.studentIdNumber}</span>
              <span>·</span>
              <span className="flex items-center gap-1 text-slate-500">
                <MapPin className="w-3 h-3 text-slate-400" />
                {profile.campus}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            onClick={() => setReportingModalOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-stitch-gold text-slate-900 text-xs font-bold hover:bg-[#d49629] transition-colors shadow-xs"
          >
            <Sparkles className="w-4 h-4 text-slate-900" />
            <span>Report for New Academic Year</span>
          </Button>

          <Link
            href={profile.studentIdNumber ? `/verify/id-card/${encodeURIComponent(profile.studentIdNumber)}` : '/student/profile'}
            target={profile.studentIdNumber ? '_blank' : undefined}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-stitch-surface border border-stitch-border text-slate-800 text-xs font-bold hover:bg-slate-100 transition-colors shadow-2xs"
          >
            <QrCode className="w-4 h-4 text-stitch-gold-700" />
            <span>Digital ID Card</span>
          </Link>

          <Button
            onClick={() => setQuickUploadModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 transition-colors shadow-xs"
          >
            <Send className="w-4 h-4" />
            <span>Upload Assignment</span>
          </Button>
        </div>
      </div>

      {/* Privilege & Authority Notice */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_11}
        customNotice="Official Student Academic Portal: Direct access to verified schedules, published academic marks, attendance logs, and fee ledger. Official record amendments require Registrar service ticket submission."
      />

      {/* Password Change Advisory Banner */}
      {mustChangePassword && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <strong>Security Action Required:</strong> You signed in with a temporary password issued at registration. Please update your password on your profile page.
          </div>
          <Link
            href="/student/profile"
            className="px-3 py-1.5 rounded-lg bg-[#0C3B2E] text-white font-bold shrink-0 text-center"
          >
            Change Password
          </Link>
        </div>
      )}

      {/* 4 Core Quantitative Metrics (Strictly Numerical — No Letter Grades / GPA) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Cumulative Average</span>
            <Award className="w-4 h-4 text-stitch-gold-700" />
          </div>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-slate-900 font-heading">
              {`${Number(overallAveragePct || 0).toFixed(1)}%`}
            </span>
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
              {Number(overallAveragePct) >= 50 ? 'Passing' : 'Numerical Scale'}
            </span>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
            <span>{latestRankText}</span>
            <Link href="/student/results" className="text-stitch-primary font-bold hover:underline flex items-center gap-0.5">
              <span>Report Card</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </Card>

        {/* Attendance */}
        <Card className="p-5 bg-white border-stitch-border hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Attendance Rate</span>
            <UserCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-slate-900 font-heading">
              {attendanceRate.toFixed(1)}%
            </span>
            <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
              attendanceRate >= 85
                ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                : 'text-amber-700 bg-amber-50 border-amber-200'
            }`}>
              {attendanceRate >= 85 ? 'Eligible (Exam)' : 'At Risk (<85%)'}
            </span>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
            <span>{attendance.filter((a) => a.status === 'Present').length} / {attendance.length} Sessions Logged</span>
            <Link href="/student/attendance" className="text-stitch-primary font-bold hover:underline flex items-center gap-0.5">
              <span>View Log</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </Card>

        {/* Tuition Fee Balance */}
        <Card className="p-5 bg-white border-stitch-border hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Tuition Balance</span>
            <DollarSign className="w-4 h-4 text-slate-700" />
          </div>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-slate-900 font-heading">
              {outstandingBalanceEtb > 0 ? `${outstandingBalanceEtb.toLocaleString()} ETB` : '0 ETB'}
            </span>
            <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
              outstandingBalanceEtb === 0
                ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                : 'text-amber-700 bg-amber-50 border-amber-200'
            }`}>
              {outstandingBalanceEtb === 0 ? 'Fully Cleared' : 'Installment Due'}
            </span>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
            <span>Paid: {totalPaidEtb.toLocaleString()} ETB</span>
            <Link href="/student/finance" className="text-stitch-primary font-bold hover:underline flex items-center gap-0.5">
              <span>Ledger & Slips</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </Card>

        {/* Pending Coursework */}
        <Card className="p-5 bg-white border-stitch-border hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Pending Work</span>
            <BookOpen className="w-4 h-4 text-stitch-primary" />
          </div>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-slate-900 font-heading">
              {pendingAssignmentsCount}
            </span>
            <span className="text-xs font-bold text-stitch-gold-800 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200">
              {nextAssignmentDue ? 'Due Next' : 'All Clear'}
            </span>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between truncate">
            <span className="truncate">{nextAssignmentDue ? nextAssignmentDue.subjectName : 'No pending tasks'}</span>
            <Link href="/student/assignments" className="text-stitch-primary font-bold hover:underline shrink-0 flex items-center gap-0.5">
              <span>Tasks</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </Card>
      </div>

      {/* Main Grid: Today's Schedule & Action Center */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Timetable Today & Action Tasks */}
        <div className="lg:col-span-2 space-y-6">
          {/* Today's Schedule */}
          <Card className="p-6 bg-white border-stitch-border">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-stitch-gold-700" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Today&apos;s Class Schedule · {currentDay}</h2>
                  <p className="text-xs text-slate-500">7 periods scheduled from 08:30 to 15:25</p>
                </div>
              </div>
              <Link
                href="/student/timetable"
                className="text-xs font-bold text-stitch-primary hover:text-stitch-primary-700 flex items-center gap-1"
              >
                <span>Full Weekly View</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="mt-4 divide-y divide-slate-100">
              {todayClasses.map((p) => (
                <div
                  key={p.periodNo}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70 px-2 rounded-lg transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-stitch-surface border border-stitch-border flex flex-col items-center justify-center shrink-0">
                      <span className="text-[10px] text-slate-500 font-bold uppercase">P{p.periodNo}</span>
                      <span className="text-[9px] text-slate-400 font-mono">0{p.periodNo}</span>
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900">{p.subjectName}</span>
                        {p.isLab && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            Laboratory
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                        <span>{p.teacherName}</span>
                        <span>·</span>
                        <span className="font-mono text-slate-600">{p.classroom}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 self-end sm:self-center">
                    <span className="text-xs font-mono font-medium text-slate-600 bg-slate-100 px-2.5 py-1 rounded-md">
                      {p.startTime} – {p.endTime}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Pending Coursework & Deadlines */}
          <Card className="p-6 bg-white border-stitch-border">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-stitch-primary" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Active Coursework & Submissions</h2>
                  <p className="text-xs text-slate-500">Continuous Assessment deliverables (20% weight)</p>
                </div>
              </div>
              <Link
                href="/student/assignments"
                className="text-xs font-bold text-stitch-primary hover:text-stitch-primary-700 flex items-center gap-1"
              >
                <span>All Assignments</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="mt-4 space-y-3">
              {pendingAssignmentsList.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  <CheckCircle className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                  <p className="text-xs font-bold text-slate-700">All Coursework Submitted</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">You have no pending assignments awaiting submission.</p>
                </div>
              ) : (
                pendingAssignmentsList.map((a) => (
                  <div
                    key={a.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-stitch-primary">{a.subjectName}</span>
                        <span className="text-[10px] font-semibold text-slate-500 bg-white border border-slate-200 px-2 py-0.5 rounded">
                          Max: {a.maxScore} Pts
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 mt-1">{a.title}</h4>
                      <p className="text-xs text-slate-600 line-clamp-1 mt-0.5">{a.instructions}</p>
                      <div className="flex items-center gap-2 mt-2 text-[11px] text-slate-500">
                        <Clock className="w-3.5 h-3.5 text-amber-600" />
                        <span className="font-semibold text-amber-800">Due: {a.dueDate}</span>
                        <span>· Instructor: {a.teacherName}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
                      <Button
                        size="sm"
                        onClick={() => {
                          setSelectedAssignmentId(a.id);
                          setQuickUploadModalOpen(true);
                        }}
                        className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                      >
                        Submit Work
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>

        {/* Right Col: Examination Alert, Announcements & Quick Links */}
        <div className="space-y-6">
          {/* Upcoming Examinations */}
          <Card className="p-6 bg-white border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-stitch-gold-700" />
                <h3 className="text-sm font-bold text-slate-900">Upcoming Midterms</h3>
              </div>
              <Link href="/student/examinations" className="text-xs font-bold text-stitch-primary hover:underline">
                View All
              </Link>
            </div>

            <div className="mt-3 space-y-3">
              {upcomingExams.map((exam) => (
                <div key={exam.id} className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">{exam.subjectName}</span>
                    <span className="text-[10px] font-bold text-stitch-primary bg-white border border-stitch-border px-1.5 py-0.5 rounded">
                      {exam.hall}
                    </span>
                  </div>
                  <div className="flex items-center justify-between mt-1 text-[11px] text-slate-600">
                    <span>{exam.date} · {exam.time}</span>
                    <span className="font-mono text-slate-500">Seat #{exam.seatNumber}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 p-3 rounded-lg bg-amber-50/70 border border-amber-200/80 text-[11px] text-amber-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>Physical Student ID Card must be placed on desk 15 minutes before exam start time.</span>
            </div>
          </Card>

          {/* Institutional Announcements Preview */}
          <Card className="p-6 bg-white border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-stitch-primary" />
                <h3 className="text-sm font-bold text-slate-900">Announcements</h3>
              </div>
              <Link href="/student/announcements" className="text-xs font-bold text-stitch-primary hover:underline">
                Feed
              </Link>
            </div>

            <div className="mt-3 space-y-3">
              {recentAnnouncements.map((item) => (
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

          {/* Quick Access Portals */}
          <Card className="p-6 bg-white border-stitch-border">
            <h3 className="text-sm font-bold text-slate-900 mb-3">Student Self-Service Portals</h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <Link
                href="/student/profile"
                className="p-3 rounded-xl bg-stitch-surface border border-stitch-border font-bold text-slate-800 hover:bg-slate-100 transition-colors flex flex-col items-center text-center gap-1.5"
              >
                <GraduationCap className="w-5 h-5 text-stitch-primary" />
                <span>My Profile</span>
              </Link>
              <Link
                href="/student/requests"
                className="p-3 rounded-xl bg-stitch-surface border border-stitch-border font-bold text-slate-800 hover:bg-slate-100 transition-colors flex flex-col items-center text-center gap-1.5"
              >
                <AlertCircle className="w-5 h-5 text-stitch-gold-700" />
                <span>Service Tickets</span>
              </Link>
              <Link
                href="/student/finance"
                className="p-3 rounded-xl bg-stitch-surface border border-stitch-border font-bold text-slate-800 hover:bg-slate-100 transition-colors flex flex-col items-center text-center gap-1.5"
              >
                <DollarSign className="w-5 h-5 text-emerald-700" />
                <span>Fee Ledger</span>
              </Link>
              <Link
                href="/student/keleme"
                className="p-3 rounded-xl bg-stitch-surface border border-stitch-border font-bold text-slate-800 hover:bg-slate-100 transition-colors flex flex-col items-center text-center gap-1.5"
              >
                <Sparkles className="w-5 h-5 text-stitch-gold" />
                <span>Keleme AI</span>
              </Link>
            </div>
          </Card>
        </div>
      </div>

      {/* Enrolled Curriculum & Registered Subjects Section */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-stitch-primary/10 text-stitch-primary flex items-center justify-center font-bold">
              <BookOpen className="w-5 h-5 text-stitch-primary" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 font-heading">
                Official Registered Subjects &amp; Curriculum Load
              </h2>
              <p className="text-xs text-slate-500">
                {currentAcademicYear
                  ? `Current academic year ${currentAcademicYear.academicYearName || currentAcademicYear.academicYear} · ${currentAcademicYear.gradeName || ''}${currentAcademicYear.sectionName ? ` · Section ${currentAcademicYear.sectionName}` : ''}`
                  : 'Active enrollment roster confirmed and sealed by the Registrar Office ACT-04'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-stitch-primary bg-stitch-primary/10 px-3 py-1 rounded-full border border-stitch-primary/20">
              {effectiveSubjects.length} Courses
            </span>
            <span className="text-xs font-bold text-slate-700 bg-slate-100 px-3 py-1 rounded-full border border-slate-200">
              {effectiveSubjects.reduce((acc: number, s: any) => acc + (s.periodsPerWeek || 0), 0)} Periods/Week
            </span>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 border-b border-slate-200">
              <tr>
                <th className="p-3">Course Code</th>
                <th className="p-3">Subject Name</th>
                <th className="p-3">Curriculum Tier</th>
                <th className="p-3 text-center">Periods / Wk</th>
                <th className="p-3 text-center">Semester(s)</th>
                <th className="p-3">Lead Instructor</th>
                <th className="p-3 text-center">Enrollment Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {effectiveSubjects.map((s: any) => (
                <tr key={s.subjectId || s.subjectCode} className="hover:bg-slate-50/70 transition-colors">
                  <td className="p-3 font-mono font-bold text-stitch-primary">{s.subjectCode}</td>
                  <td className="p-3 font-semibold text-slate-900">{s.subjectName}</td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        s.category === 'CORE'
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}
                    >
                      {s.category}
                    </span>
                  </td>
                  <td className="p-3 text-center font-bold text-slate-700">{s.periodsPerWeek}</td>
                  <td className="p-3 text-center text-slate-600">
                    {Array.isArray(s.semesters) && s.semesters.length > 0 ? s.semesters.join(', ') : s.semester || '—'}
                  </td>
                  <td className="p-3 text-slate-600">{s.instructorName || 'Department Faculty'}</td>
                  <td className="p-3 text-center">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                      <Check className="w-3 h-3 text-emerald-600" />
                      Enrolled &amp; Active
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {Array.isArray(historicalCourses) && historicalCourses.length > 0 && (
        <Card className="p-6 bg-white border-stitch-border">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900 font-heading">Previous Academic Years — Course Enrollment</h2>
            <p className="text-xs text-slate-500">
              Courses from earlier MAFED academic years, kept separately from your current enrollment
            </p>
          </div>
          <div className="mt-4 space-y-4">
            {historicalCourses.map((year: any) => (
              <div key={year.studentEnrollmentId} className="rounded-xl border border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2 text-xs">
                  <span className="font-bold text-slate-800">
                    {year.academicYearName || year.academicYear} · {year.gradeName}
                    {year.sectionName ? ` · Section ${year.sectionName}` : ''}
                  </span>
                  <span className="font-semibold text-slate-500">{year.status}</span>
                </div>
                <ul className="divide-y divide-slate-100 text-xs">
                  {(year.courses || []).map((c: any) => (
                    <li key={c.subjectId} className="flex items-center justify-between px-3 py-2">
                      <span>
                        <span className="font-mono font-bold text-stitch-primary mr-2">{c.subjectCode}</span>
                        <span className="text-slate-800">{c.subjectName}</span>
                      </span>
                      <span className="text-slate-500">{(c.semesters || [c.semester]).join(', ')}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Structured Multi-Year Academic History Section */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-stitch-gold/20 text-stitch-gold-700 flex items-center justify-center font-bold">
              <Award className="w-5 h-5 text-stitch-gold-700" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 font-heading">
                Academic History &amp; National Examination Dossier
              </h2>
              <p className="text-xs text-slate-500">
                Longitudinal academic performance record permanently archived under ID {profile.studentIdNumber}
              </p>
            </div>
          </div>
          <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200 self-start sm:self-center flex items-center gap-1">
            <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
            Ministry Authenticated
          </span>
        </div>

        <div className="mt-4 space-y-4">
          {((academicHistory && academicHistory.length > 0 ? academicHistory : priorAcademicTranscripts) || []).length > 0 ? (
            ((academicHistory && academicHistory.length > 0 ? academicHistory : priorAcademicTranscripts) as any[]).map((item: any, idx: number) => (
              <div
                key={idx}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-slate-50 transition-colors space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-200 pb-2 gap-2">
                  <div className="flex items-center gap-2">
                    <School className="w-4 h-4 text-stitch-primary shrink-0" />
                    <span className="font-bold text-slate-900 text-sm">
                      {item.gradeLevel || item.grade} · {item.academicYear}
                    </span>
                    <span className="text-xs text-slate-500 font-normal">({item.schoolName || 'MAFED Academy'})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-white border border-slate-200 text-slate-800">
                      Average: {item.annual?.average ?? item.semester2?.average ?? item.semester1?.average ?? item.average ?? item.averageScore ?? 0}%
                    </span>
                    {(item.annual?.totalMarks ?? item.totalMarks) && (
                      <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-600">
                        Total: {item.annual?.totalMarks ?? item.totalMarks} pts
                      </span>
                    )}
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                      {item.annual?.promotionStatus || item.promotionStatus || item.academicResult || 'Recorded'}
                    </span>
                  </div>
                </div>

                {((item.annual?.subjects || item.semester1?.subjects || item.subjects) || []).length > 0 && (
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                      Subject Marks Breakdown
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {((item.annual?.subjects || item.semester1?.subjects || item.subjects) as any[]).map((sub: any, sIdx: number) => (
                        <div
                          key={sIdx}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs flex items-center gap-1.5 shadow-2xs"
                        >
                          <span className="font-medium text-slate-800">{sub.subjectName}:</span>
                          <span className="font-bold text-stitch-primary font-mono">
                            {sub.annualAverage ?? sub.score}
                          </span>
                          {sub.remarks && (
                            <span className="text-[10px] text-slate-400">({sub.remarks})</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))
          ) : (
            /* Fallback display for inaugural or legacy records */
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <div className="flex items-center gap-2">
                  <School className="w-4 h-4 text-stitch-primary" />
                  <span className="font-bold text-slate-900 text-sm">
                    Grade 8 National Ministry Examination
                  </span>
                  <span className="text-xs text-slate-500">(Ministry Examination Center)</span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                  Passed National Examination · Promoted to High School
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Official Ministry Examination Certificate verified during admission. All academic transcripts for subsequent grades will be appended to this dossier upon term completion.
              </p>
            </div>
          )}
        </div>
      </Card>

      {/* Quick Assignment Upload Modal */}
      {quickUploadModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-stitch-primary" />
                <h3 className="text-base font-bold text-slate-900">Upload Coursework Deliverable</h3>
              </div>
              <button
                onClick={() => setQuickUploadModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {submitSuccess ? (
              <div className="py-8 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">Assignment Uploaded Successfully!</h4>
                <p className="text-xs text-slate-500">
                  Your submission has been archived and sent to the subject instructor for continuous assessment grading.
                </p>
              </div>
            ) : (
              <form onSubmit={handleQuickSubmit} className="space-y-4 mt-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Select Target Assignment
                  </label>
                  <select
                    value={selectedAssignmentId}
                    onChange={(e) => setSelectedAssignmentId(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary focus:border-stitch-primary outline-hidden"
                  >
                    {assignments.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.subjectName}: {a.title} (Due {a.dueDate})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    File Attachment
                  </label>
                  <div className="p-4 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 text-center">
                    <FileText className="w-8 h-8 text-stitch-primary mx-auto mb-1" />
                    <input
                      type="text"
                      value={uploadFileName}
                      onChange={(e) => setUploadFileName(e.target.value)}
                      className="w-full text-xs font-mono text-center p-1 border border-slate-200 rounded bg-white mt-1"
                      placeholder="e.g. Physics_Lab_Report.pdf"
                      required
                    />
                    <p className="text-[10px] text-slate-400 mt-1">Accepted formats: PDF, DOCX, ZIP (Max 15MB)</p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Submission Notes (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={uploadNote}
                    onChange={(e) => setUploadNote(e.target.value)}
                    placeholder="Provide any comments or instructions for your teacher..."
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary focus:border-stitch-primary outline-hidden"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setQuickUploadModalOpen(false)}
                    className="text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    Confirm & Submit
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      )}
      {/* Type 2 Returning Student Re-enrollment Reporting Modal */}
      {reportingModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <Card className="max-w-lg w-full p-6 bg-white border-stitch-border shadow-2xl rounded-2xl space-y-5 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-stitch-gold/20 text-slate-900 flex items-center justify-center font-bold">
                  <GraduationCap className="w-4 h-4 text-[#D99B26]" />
                </div>
                <div>
                  <h3 className="font-serif font-bold text-slate-900 text-base">
                    Report for New Academic Year
                  </h3>
                  <span className="text-[10px] text-slate-500 font-mono">
                    Workflow Type 2: Returning MAFED Scholar Re-Enrollment
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReportingModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 text-sm font-bold p-1"
              >
                ✕
              </button>
            </div>

            {reportingNotice ? (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-center space-y-3">
                <CheckCircle className="w-10 h-10 text-emerald-600 mx-auto" />
                <h4 className="font-bold text-sm text-emerald-900">Reporting Docket Submitted!</h4>
                <p className="text-xs text-emerald-700 leading-relaxed">{reportingNotice}</p>
              </div>
            ) : (
              <form onSubmit={handleReportForNewAcademicYear} className="space-y-4">
                {/* Verified Historical Profile Retrieval (Preserves exact Student ID & Account) */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                  <div className="flex justify-between items-center text-slate-700">
                    <span className="text-slate-500">Student ID (Verified):</span>
                    <span className="font-mono font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200">
                      {profile.studentIdNumber}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-slate-700">
                    <span className="text-slate-500">Completed Grade / Section:</span>
                    <span className="font-bold text-slate-900">{profile.grade} ({profile.section})</span>
                  </div>
                  <div className="flex justify-between items-center text-slate-700">
                    <span className="text-slate-500">Academic Standing (Average):</span>
                    <span className="font-bold text-emerald-700">
                      {overallAveragePct ? `${Number(overallAveragePct).toFixed(1)}%` : 'Promoted'}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 border-t border-slate-200 pt-1.5 flex items-center gap-1">
                    <CheckCircle className="w-3 h-3 text-emerald-600" />
                    <span>Zero duplicate accounts created. Your student history will be linked.</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Upcoming Academic Year
                    </label>
                    <input
                      type="text"
                      value={reportingAcademicYear}
                      onChange={(e) => setReportingAcademicYear(e.target.value)}
                      className="w-full text-xs p-2 rounded-lg border border-slate-300 bg-slate-100 font-medium"
                      readOnly
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Advancing Target Grade
                    </label>
                    <select
                      value={reportingTargetGrade}
                      onChange={(e) => setReportingTargetGrade(e.target.value)}
                      className="w-full text-xs p-2 rounded-lg border border-slate-300 bg-white font-medium"
                    >
                      <option value="Grade 10">Grade 10</option>
                      <option value="Grade 11">Grade 11 (Natural / Social)</option>
                      <option value="Grade 12">Grade 12 (Natural / Social)</option>
                    </select>
                  </div>
                </div>

                <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 text-xs">
                  <p className="font-bold flex items-center gap-1.5 text-amber-950 mb-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                    Next Steps After Reporting:
                  </p>
                  <p className="text-[11px] leading-relaxed">
                    1. The Registrar confirms eligibility for the requested grade.<br />
                    2. Finance verifies payment for Month 1 (Meskerem) tuition.<br />
                    3. Your section allocation will be finalized under your existing ID.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setReportingModalOpen(false)}
                    className="text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={isSubmittingReport}
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    {isSubmittingReport ? 'Submitting...' : 'Confirm & Submit Reporting'}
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
