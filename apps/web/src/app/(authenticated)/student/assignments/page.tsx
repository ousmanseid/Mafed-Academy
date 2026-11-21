'use client';

import React, { useState } from 'react';
import {
  BookOpen,
  Calendar,
  Clock,
  User,
  UploadCloud,
  CheckCircle,
  FileText,
  AlertCircle,
  Download,
  Award,
  ChevronRight,
  Filter,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useStudentStore } from '@/lib/use-student-store';
import { AssignmentItem } from '@/lib/student-data';

export default function StudentAssignmentsPage() {
  const { assignments, submitAssignment } = useStudentStore();
  const [filterTab, setFilterTab] = useState<'ALL' | 'PENDING' | 'SUBMITTED' | 'GRADED'>('ALL');

  // Submit Modal state
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [targetAssignment, setTargetAssignment] = useState<AssignmentItem | null>(null);
  const [fileName, setFileName] = useState('');
  const [notes, setNotes] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState(false);

  // Feedback details modal state
  const [feedbackAssignment, setFeedbackAssignment] = useState<AssignmentItem | null>(null);

  const pendingList = assignments.filter(
    (a) => !a.submission || a.submission.status === 'ResubmissionRequested'
  );
  const submittedList = assignments.filter(
    (a) => a.submission && a.submission.status === 'Submitted'
  );
  const gradedList = assignments.filter(
    (a) => a.submission && a.submission.status === 'Graded'
  );

  const displayedAssignments =
    filterTab === 'ALL'
      ? assignments
      : filterTab === 'PENDING'
      ? pendingList
      : filterTab === 'SUBMITTED'
      ? submittedList
      : gradedList;

  const handleOpenSubmit = (assignment: AssignmentItem) => {
    setTargetAssignment(assignment);
    const defaultName = `${assignment.subjectName.replace(/\s+/g, '_')}_Assignment_v${
      (assignment.submission?.versionNo || 0) + 1
    }.pdf`;
    setFileName(defaultName);
    setNotes('');
    setSubmitModalOpen(true);
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetAssignment || !fileName) return;

    submitAssignment(targetAssignment.id, fileName, '3.2 MB', notes);
    setSubmitSuccess(true);
    setTimeout(() => {
      setSubmitSuccess(false);
      setSubmitModalOpen(false);
      setTargetAssignment(null);
    }, 1800);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <BookOpen className="w-4 h-4 text-stitch-gold" />
            <span>Continuous Assessment & Coursework · FR-012, FR-013</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Assignments & Lab Deliverables
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Continuous assessment homework, laboratory reports, and STEM projects (20% term mark)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-stitch-primary bg-stitch-surface border border-stitch-border px-3 py-2 rounded-xl">
            {pendingList.length} Pending Submission
          </span>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_11}
        customNotice="Assignment Portal: File deliverables are versioned. Late submissions are timestamped against the institutional server clock and subject to departmental penalty guidelines."
      />

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          onClick={() => setFilterTab('ALL')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 ${
            filterTab === 'ALL'
              ? 'bg-stitch-primary text-white shadow-xs'
              : 'bg-white text-slate-700 hover:bg-slate-50 border border-stitch-border'
          }`}
        >
          All Coursework ({assignments.length})
        </button>
        <button
          onClick={() => setFilterTab('PENDING')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 ${
            filterTab === 'PENDING'
              ? 'bg-stitch-primary text-white shadow-xs'
              : 'bg-white text-slate-700 hover:bg-slate-50 border border-stitch-border'
          }`}
        >
          Pending / Action Required ({pendingList.length})
        </button>
        <button
          onClick={() => setFilterTab('SUBMITTED')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 ${
            filterTab === 'SUBMITTED'
              ? 'bg-stitch-primary text-white shadow-xs'
              : 'bg-white text-slate-700 hover:bg-slate-50 border border-stitch-border'
          }`}
        >
          Submitted & In Review ({submittedList.length})
        </button>
        <button
          onClick={() => setFilterTab('GRADED')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 ${
            filterTab === 'GRADED'
              ? 'bg-stitch-primary text-white shadow-xs'
              : 'bg-white text-slate-700 hover:bg-slate-50 border border-stitch-border'
          }`}
        >
          Graded with Feedback ({gradedList.length})
        </button>
      </div>

      {/* Assignment List */}
      <div className="space-y-4">
        {displayedAssignments.map((assignment) => {
          const submission = assignment.submission;
          const isGraded = submission?.status === 'Graded';
          const isSubmitted = submission?.status === 'Submitted';
          const isPending = !submission || submission?.status === 'ResubmissionRequested';

          return (
            <Card
              key={assignment.id}
              className="p-6 bg-white border-stitch-border hover:border-stitch-primary/40 transition-all shadow-2xs"
            >
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-stitch-primary bg-stitch-surface border border-stitch-border px-2.5 py-0.5 rounded-lg">
                      {assignment.subjectName}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                      Max: {assignment.maxScore} Pts
                    </span>

                    {/* Status Pill */}
                    {isGraded && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                        <Award className="w-3.5 h-3.5" />
                        Graded: {submission.score} / {assignment.maxScore} Pts
                      </span>
                    )}

                    {isSubmitted && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-2.5 py-0.5 rounded-full">
                        <CheckCircle className="w-3.5 h-3.5" />
                        Submitted (v{submission.versionNo}) · Under Review
                      </span>
                    )}

                    {isPending && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 px-2.5 py-0.5 rounded-full">
                        <Clock className="w-3.5 h-3.5" />
                        Pending Submission
                      </span>
                    )}
                  </div>

                  <h3 className="text-base font-bold text-slate-900">{assignment.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{assignment.instructions}</p>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 pt-1">
                    <span className="flex items-center gap-1">
                      <User className="w-3.5 h-3.5 text-slate-400" />
                      <span>Instructor: {assignment.teacherName}</span>
                    </span>
                    <span>·</span>
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      <span>Assigned: {assignment.assignedDate}</span>
                    </span>
                    <span>·</span>
                    <span className="flex items-center gap-1 font-semibold text-amber-800">
                      <Clock className="w-3.5 h-3.5 text-amber-600" />
                      <span>Due: {assignment.dueDate}</span>
                    </span>
                  </div>

                  {/* Submission metadata if exists */}
                  {submission && (
                    <div className="mt-3 p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <FileText className="w-4 h-4 text-stitch-primary" />
                          <span className="font-mono font-bold text-slate-800">{submission.fileName}</span>
                          <span className="text-slate-400">({submission.fileSize})</span>
                          <span className="text-[10px] font-bold bg-slate-200 px-1.5 py-0.5 rounded">
                            Version {submission.versionNo}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Submitted on {new Date(submission.submittedAt).toLocaleDateString()} at{' '}
                          {new Date(submission.submittedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          {submission.isLate && (
                            <span className="text-red-600 font-bold ml-1">(Late Submission)</span>
                          )}
                        </p>
                      </div>

                      {isGraded && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setFeedbackAssignment(assignment)}
                          className="text-xs font-bold border-emerald-300 text-emerald-800 bg-emerald-50/50 hover:bg-emerald-50"
                        >
                          View Teacher Feedback
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                {/* Right Action */}
                <div className="flex flex-col sm:flex-row lg:flex-col items-end gap-2 shrink-0">
                  {isPending && (
                    <Button
                      onClick={() => handleOpenSubmit(assignment)}
                      className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 shadow-xs w-full sm:w-auto"
                    >
                      <UploadCloud className="w-4 h-4 mr-1.5" />
                      Upload Submission
                    </Button>
                  )}

                  {isSubmitted && (
                    <Button
                      onClick={() => handleOpenSubmit(assignment)}
                      variant="outline"
                      className="text-xs font-bold border-slate-300 w-full sm:w-auto"
                    >
                      <UploadCloud className="w-4 h-4 mr-1.5 text-slate-600" />
                      Upload New Version (v{(submission?.versionNo || 0) + 1})
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Upload Submission Modal */}
      {submitModalOpen && targetAssignment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <UploadCloud className="w-5 h-5 text-stitch-primary" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">Upload Coursework Deliverable</h3>
                  <p className="text-xs text-slate-500">{targetAssignment.subjectName}: {targetAssignment.title}</p>
                </div>
              </div>
              <button
                onClick={() => setSubmitModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {submitSuccess ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">Work Successfully Submitted!</h4>
                <p className="text-xs text-slate-500">
                  Version {(targetAssignment.submission?.versionNo || 0) + 1} has been delivered to instructor{' '}
                  <strong>{targetAssignment.teacherName}</strong>.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmitForm} className="space-y-4 mt-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Deliverable Document File
                  </label>
                  <div className="p-4 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 text-center">
                    <FileText className="w-8 h-8 text-stitch-primary mx-auto mb-1" />
                    <input
                      type="text"
                      value={fileName}
                      onChange={(e) => setFileName(e.target.value)}
                      required
                      placeholder="e.g. Physics_Lab_Report_v1.pdf"
                      className="w-full text-xs font-mono text-center p-1.5 border border-slate-200 rounded-lg bg-white mt-1"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">Accepted formats: PDF, DOCX, ZIP (Max 15MB)</p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Student Notes / References for Teacher (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Mention specific questions, citations, or methodology details..."
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setSubmitModalOpen(false)}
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

      {/* Teacher Feedback Modal */}
      {feedbackAssignment && feedbackAssignment.submission && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <Card className="max-w-md w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Award className="w-5 h-5 text-stitch-gold-700" />
                <h3 className="text-base font-bold text-slate-900">Graded Assessment Feedback</h3>
              </div>
              <button
                onClick={() => setFeedbackAssignment(null)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 text-center">
                <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">
                  Achieved Mark
                </span>
                <span className="text-3xl font-extrabold text-emerald-700 font-heading mt-1 block">
                  {feedbackAssignment.submission.score} / {feedbackAssignment.maxScore}
                </span>
                <span className="text-xs text-emerald-600 font-semibold">
                  {(((feedbackAssignment.submission.score || 0) / feedbackAssignment.maxScore) * 100).toFixed(0)}% Score
                </span>
              </div>

              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Teacher Feedback Comments
                </span>
                <div className="mt-1 p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-700 leading-relaxed italic">
                  &ldquo;{feedbackAssignment.submission.teacherFeedback || 'No written comments provided.'}&rdquo;
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  Evaluated by: {feedbackAssignment.teacherName}
                </p>
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-100">
                <Button
                  onClick={() => setFeedbackAssignment(null)}
                  className="bg-stitch-primary text-white text-xs font-bold"
                >
                  Close Feedback
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
