'use client';

import React, { useCallback, useState } from 'react';
import { useFirstAnswer } from '@/lib/first-answers';
import { readable } from '@/lib/display-text';
import { StudentAcademicRecordsView } from '@/components/academics/academic-record-views';
import { useStudentYearResults } from '@/components/academics/year-results-table';
import Link from '@/components/ui/link';
import {
  GraduationCap,
  QrCode,
  DollarSign,
  CheckCircle,
  FileText,
  AlertCircle,
  MapPin,
  Sparkles,
  Send,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StreamChoiceCard } from '@/components/academics/stream-choice-card';
import { DashboardWelcome } from '@/components/layout/dashboard-welcome';
import { StudentDay, StudentDueWork, StudentStanding } from '@/components/dashboards/student-day';
import { EmptyNote, LoadingLines, Panel, PanelLink, QuickLinks, SoonAfter, WhenReady } from '@/components/dashboards/parts';
import { useStudentStore, STUDENT_UPLOAD_ACCEPT, STUDENT_UPLOAD_HINT } from '@/lib/use-student-store';

export default function StudentDashboardPage() {
  const {
    isLoading,
    profile,
    timetable,
    assignments,
    announcements,
    attendanceRate,
    attendanceSummary,
    outstandingBalanceEtb,
    totalPaidEtb,
    feeTotalsLoaded,
    submitAssignment,
    mustChangePassword,
  } = useStudentStore();

  // The average and rank come from the results table further down the page: one read, one calculation.
  const yearResults = useStudentYearResults();
  const resultRow = yearResults.data?.table?.student ?? null;
  const semesterSummary = !resultRow
    ? null
    : resultRow.semester2.average !== null
      ? { semester: 'Semester 2', ...resultRow.semester2 }
      : { semester: 'Semester 1', ...resultRow.semester1 };
  const latestRankText = semesterSummary?.gradeRank
    ? `${semesterSummary.semester} rank ${semesterSummary.gradeRank}${semesterSummary.rankedGradeCount ? ` / ${semesterSummary.rankedGradeCount}` : ''}`
    : 'Rank appears when results are published';

  const firstStream = useFirstAnswer('/api/v1/students/me/stream-choice');
  const [streamKnown, setStreamKnown] = useState(Boolean(firstStream));
  const streamAnswered = useCallback(() => setStreamKnown(true), []);
  const ready = !isLoading && streamKnown && !yearResults.loading;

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

  const pendingAssignmentsList = assignments.filter(
    (a) => !a.submission || a.submission.status === 'ResubmissionRequested'
  );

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
        icon={GraduationCap}
        accent="violet"
        meta={<>
          {(profile.grade || profile.section) && (
            <span className="font-semibold text-slate-900">
              {profile.grade || 'Grade pending'}
              {profile.section ? ` (${profile.section})` : ''}
            </span>
          )}
          {profile.stream && <span className="text-stitch-primary font-medium">{profile.stream}</span>}
          {profile.studentIdNumber && (
            <span className="text-slate-500 font-mono bg-slate-100 px-2 py-0.5 rounded">ID: {profile.studentIdNumber}</span>
          )}
          {profile.campus && (
            <span className="flex items-center gap-1 text-slate-500">
              <MapPin className="w-3 h-3 text-slate-500" />
              {profile.campus}
            </span>
          )}
        </>}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={profile.cardVerifyUrl || '/profile'}
              target={profile.cardVerifyUrl ? '_blank' : undefined}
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

      <div hidden={!ready} className="empty:hidden">
        <StreamChoiceCard onAnswered={streamAnswered} />
      </div>

      <WhenReady ready={ready}>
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

      <StudentDay timetable={timetable} loading={isLoading} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <StudentDueWork assignments={pendingAssignmentsList} loading={isLoading} onSubmit={openQuickUpload} />
        </div>
        <StudentStanding
          rows={[
            {
              label: 'Semester average',
              value: semesterSummary?.average !== null && semesterSummary?.average !== undefined ? `${Number(semesterSummary.average).toFixed(1)}%` : yearResults.loading ? '…' : '—',
              note: latestRankText,
              href: '/student/results',
            },
            {
              label: 'Attendance',
              value: attendanceSummary.total > 0 ? `${attendanceRate.toFixed(1)}%` : isLoading ? '…' : '—',
              note:
                attendanceSummary.total > 0
                  ? `${attendanceSummary.present + attendanceSummary.late} of ${attendanceSummary.total} lessons${attendanceRate < 85 ? ' · below 85%' : ''}`
                  : 'No records yet',
              href: '/student/attendance',
            },
            {
              label: 'Fees to pay',
              value: !feeTotalsLoaded ? '…' : outstandingBalanceEtb > 0 ? `ETB ${outstandingBalanceEtb.toLocaleString()}` : 'Nothing',
              note: feeTotalsLoaded ? `Paid: ETB ${totalPaidEtb.toLocaleString()}` : 'Loading fees…',
              href: '/student/finance',
            },
          ]}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Panel title="Announcements" className="lg:col-span-2" action={<PanelLink href="/student/announcements">View all</PanelLink>}>
          {recentAnnouncements.length === 0 ? (
            isLoading ? <LoadingLines rows={2} /> : <EmptyNote>No announcements yet.</EmptyNote>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentAnnouncements.map((item) => (
                <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="text-sm font-bold text-slate-900">{item.title}</p>
                  <p className="text-xs text-slate-500">{readable(item.category)}{item.publishedDate ? ` · ${item.publishedDate}` : ''}</p>
                  {item.summary && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{item.summary}</p>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Quick links">
          <QuickLinks
            links={[
              { href: '/profile', label: 'Profile', icon: GraduationCap },
              { href: '/student/requests', label: 'Requests', icon: AlertCircle },
              { href: '/student/finance', label: 'Fees', icon: DollarSign },
              { href: '/student/keleme', label: 'Keleme', icon: Sparkles },
            ]}
          />
        </Panel>
      </div>

      {/* Registered Courses (with Registrar-approved marks) & Academic History */}
      <SoonAfter>
        <Card className="below-fold p-6 bg-white border-stitch-border">
          <StudentAcademicRecordsView results={yearResults} />
        </Card>
      </SoonAfter>

      </WhenReady>

      {/* Quick Assignment Upload Modal */}
      {quickUploadModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4" data-dialog role="dialog" aria-modal="true" aria-label="Upload Coursework Deliverable">
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-stitch-primary" />
                <h2 className="text-base font-bold text-slate-900">Upload Coursework Deliverable</h2>
              </div>
              <button
                onClick={closeQuickUpload}
                className="text-slate-500 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {submittedVersion !== null ? (
              <div className="py-8 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h3 className="text-sm font-bold text-slate-900">Assignment submitted</h3>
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
                    aria-label="Select Target Assignment"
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
                      aria-label="File Attachment"
                      type="file"
                      accept={STUDENT_UPLOAD_ACCEPT}
                      onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                      className="w-full text-xs p-1 border border-slate-200 rounded bg-white mt-1"
                      required
                      disabled={uploading}
                    />
                    <p className="text-[10px] text-slate-500 mt-1">Accepted formats: {STUDENT_UPLOAD_HINT}</p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Submission Notes (Optional)
                  </label>
                  <textarea
                    aria-label="Submission Notes (Optional)"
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
