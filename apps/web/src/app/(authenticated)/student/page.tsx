'use client';

import React, { useState } from 'react';
import { StudentAcademicRecordsPanel } from '@/components/academics/academic-record-views';
import { useSemesterResults } from '@/components/academics/semester-results-view';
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
  MapPin,
  Sparkles,
  UserCheck,
  Send,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DashboardWelcome } from '@/components/layout/dashboard-welcome';
import { useStudentStore, STUDENT_UPLOAD_ACCEPT, STUDENT_UPLOAD_HINT } from '@/lib/use-student-store';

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
    attendanceRate,
    outstandingBalanceEtb,
    totalPaidEtb,
    feeTotalsLoaded,
    pendingAssignmentsCount,
    nextAssignmentDue,
    latestPublishedResult,
    submitAssignment,
    priorAcademicTranscripts,
    enrolledSubjects,
    historicalCourses,
    currentAcademicYear,
    mustChangePassword,
  } = useStudentStore();

  const effectiveSubjects = enrolledSubjects || [];
  // The average and the one overall rank come from the same published semester results as the Results page.
  const { data: semesterResults } = useSemesterResults();
  const semesterSummary = semesterResults?.summary ?? null;
  const latestRankText = semesterSummary?.overallRank
    ? `${semesterSummary.semester} rank ${semesterSummary.overallRank} / ${semesterSummary.rankedStudents}`
    : 'Rank appears when results are published';

  const [quickUploadModalOpen, setQuickUploadModalOpen] = useState(false);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadNote, setUploadNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [submittedVersion, setSubmittedVersion] = useState<number | null>(null);

  // Coursework that still accepts a submission: published, not graded, and before the due date unless late work is allowed.
  const submittableAssignments = assignments.filter((a) => {
    if (a.status !== 'Published' || a.submission?.status === 'Graded') return false;
    const due = new Date(a.dueDate).getTime();
    return a.allowLate || isNaN(due) || Date.now() <= due;
  });
  const effectiveAssignmentId = selectedAssignmentId || submittableAssignments[0]?.id || '';

  const openQuickUpload = (assignmentId?: string) => {
    setSelectedAssignmentId(assignmentId || '');
    setUploadFile(null);
    setUploadNote('');
    setUploadError(null);
    setSubmittedVersion(null);
    setQuickUploadModalOpen(true);
  };

  const closeQuickUpload = () => {
    if (uploading) return;
    setQuickUploadModalOpen(false);
    setSubmittedVersion(null);
  };

  // Today's timetable periods (by the device's current weekday)
  const currentDay = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const todayClasses = timetable
    .filter((p) => p.dayOfWeek === currentDay)
    .sort((a, b) => a.periodNo - b.periodNo);

  const pendingAssignmentsList = assignments.filter(
    (a) => !a.submission || a.submission.status === 'ResubmissionRequested'
  );

  const upcomingExams = examinations.slice(0, 3);
  const recentAnnouncements = announcements.slice(0, 2);

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveAssignmentId || !uploadFile || uploading) return;
    setUploading(true);
    setUploadError(null);
    try {
      const result = await submitAssignment(effectiveAssignmentId, uploadFile, uploadNote);
      setSubmittedVersion(result.versionNo);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Your submission could not be recorded.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <DashboardWelcome
        meta={<>
          <span className="font-semibold text-slate-900">{profile.grade} ({profile.section})</span>
          {profile.stream && <span className="text-stitch-primary font-medium">{profile.stream}</span>}
          {profile.studentIdNumber && (
            <span className="text-slate-500 font-mono bg-slate-100 px-2 py-0.5 rounded">ID: {profile.studentIdNumber}</span>
          )}
          {profile.campus && (
            <span className="flex items-center gap-1 text-slate-500">
              <MapPin className="w-3 h-3 text-slate-400" />
              {profile.campus}
            </span>
          )}
        </>}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={profile.cardSerial ? `/verify/id-card/${encodeURIComponent(profile.cardSerial)}` : '/profile'}
              target={profile.cardSerial ? '_blank' : undefined}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-stitch-surface border border-stitch-border text-slate-800 text-xs font-bold hover:bg-slate-100 transition-colors shadow-2xs"
            >
              <QrCode className="w-4 h-4 text-stitch-gold-700" />
              <span>Digital ID Card</span>
            </Link>

            <Button
              onClick={() => openQuickUpload()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 transition-colors shadow-xs"
            >
              <Send className="w-4 h-4" />
              <span>Upload Assignment</span>
            </Button>
          </div>
        }
      />

      {/* Password Change Advisory Banner */}
      {mustChangePassword && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <strong>Security Action Required:</strong> You signed in with a temporary password issued at registration. Please update your password on your profile page.
          </div>
          <Link
            href="/profile?tab=password"
            className="px-3 py-1.5 rounded-lg bg-[#0B1843] text-white font-bold shrink-0 text-center"
          >
            Change Password
          </Link>
        </div>
      )}

      {/* 4 Core Quantitative Metrics (Strictly Numerical — No Letter Grades / GPA) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Semester Average</span>
            <Award className="w-4 h-4 text-stitch-gold-700" />
          </div>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-slate-900 font-heading">
              {semesterSummary?.semesterAverage !== null && semesterSummary?.semesterAverage !== undefined
                ? `${Number(semesterSummary.semesterAverage).toFixed(1)}%`
                : '—'}
            </span>
            {semesterSummary && (
              <span className="text-xs font-bold text-slate-600 bg-slate-50 px-2.5 py-0.5 rounded-full border border-slate-200">
                {semesterSummary.semester}
              </span>
            )}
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
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Fee Balance</span>
            <DollarSign className="w-4 h-4 text-slate-700" />
          </div>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-slate-900 font-heading">
              {!feeTotalsLoaded ? '…' : outstandingBalanceEtb > 0 ? `${outstandingBalanceEtb.toLocaleString()} ETB` : '0 ETB'}
            </span>
            {feeTotalsLoaded && (
              <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                outstandingBalanceEtb === 0
                  ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                  : 'text-amber-700 bg-amber-50 border-amber-200'
              }`}>
                {outstandingBalanceEtb === 0 ? 'No balance due' : 'Payment due'}
              </span>
            )}
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
            <span>{feeTotalsLoaded ? `Paid: ${totalPaidEtb.toLocaleString()} ETB` : 'Loading fees…'}</span>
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
                        onClick={() => openQuickUpload(a.id)}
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
                <h3 className="text-sm font-bold text-slate-900">Upcoming Examinations</h3>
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
                    {exam.hall ? (
                      <span className="text-[10px] font-bold text-stitch-primary bg-white border border-stitch-border px-1.5 py-0.5 rounded">
                        {exam.hall}
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold text-slate-500">{exam.paperTitle}</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between mt-1 text-[11px] text-slate-600">
                    <span>{[exam.date, exam.time].filter(Boolean).join(' · ')}</span>
                    {exam.seatNumber ? <span className="font-mono text-slate-500">Seat #{exam.seatNumber}</span> : null}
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
                href="/profile"
                className="p-3 rounded-xl bg-stitch-surface border border-stitch-border font-bold text-slate-800 hover:bg-slate-100 transition-colors flex flex-col items-center text-center gap-1.5"
              >
                <GraduationCap className="w-5 h-5 text-stitch-primary" />
                <span>Profile</span>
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

      {/* Registered Courses (with Registrar-approved marks) & Academic History */}
      <Card className="p-6 bg-white border-stitch-border">
        <StudentAcademicRecordsPanel />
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
                onClick={closeQuickUpload}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {submittedVersion !== null ? (
              <div className="py-8 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">Assignment submitted</h4>
                <p className="text-xs text-slate-500">
                  Version {submittedVersion} was recorded and is now visible to your subject teacher.
                </p>
                <Button onClick={closeQuickUpload} className="bg-stitch-primary text-white text-xs font-bold mt-2">
                  Close
                </Button>
              </div>
            ) : (
              <form onSubmit={handleQuickSubmit} className="space-y-4 mt-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Select Target Assignment
                  </label>
                  <select
                    value={effectiveAssignmentId}
                    onChange={(e) => setSelectedAssignmentId(e.target.value)}
                    required
                    disabled={uploading}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary focus:border-stitch-primary outline-hidden"
                  >
                    {submittableAssignments.length === 0 ? (
                      <option value="">No coursework is open for submission</option>
                    ) : (
                      submittableAssignments.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.subjectName}: {a.title} (Due {new Date(a.dueDate).toLocaleDateString()})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    File Attachment
                  </label>
                  <div className="p-4 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 text-center">
                    <FileText className="w-8 h-8 text-stitch-primary mx-auto mb-1" />
                    <input
                      type="file"
                      accept={STUDENT_UPLOAD_ACCEPT}
                      onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                      className="w-full text-xs p-1 border border-slate-200 rounded bg-white mt-1"
                      required
                      disabled={uploading}
                    />
                    <p className="text-[10px] text-slate-400 mt-1">Accepted formats: {STUDENT_UPLOAD_HINT}</p>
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

                {uploadError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{uploadError}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={closeQuickUpload}
                    disabled={uploading}
                    className="text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={uploading || !uploadFile || !effectiveAssignmentId}
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    {uploading ? 'Uploading...' : 'Confirm & Submit'}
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
