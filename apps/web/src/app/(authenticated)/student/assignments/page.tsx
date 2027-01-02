'use client';

import { useT } from '@/lib/i18n';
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
  Filter,
} from 'lucide-react';
import { FilterBar, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useStudentStore, STUDENT_UPLOAD_ACCEPT, STUDENT_UPLOAD_HINT } from '@/lib/use-student-store';
import { AssignmentItem } from '@/lib/student-data';

export default function StudentAssignmentsPage() {
  const tr = useT();
  const { assignments, submitAssignment } = useStudentStore();
  const [filterTab, setFilterTab] = useState<'ALL' | 'PENDING' | 'SUBMITTED' | 'GRADED'>('ALL');

  // Submit Modal state
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [targetAssignment, setTargetAssignment] = useState<AssignmentItem | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedVersion, setSubmittedVersion] = useState<{ versionNo: number; isLate: boolean } | null>(null);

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

  const filters = useFilters({ search: '', subject: '' });
  const inTab =
    filterTab === 'ALL' ? assignments : filterTab === 'PENDING' ? pendingList : filterTab === 'SUBMITTED' ? submittedList : gradedList;
  const displayedAssignments = inTab.filter(
    (a) =>
      matchesSearch(filters.applied.search, a.title, a.teacherName) &&
      (!filters.applied.subject || a.subjectName === filters.applied.subject),
  );

  const handleOpenSubmit = (assignment: AssignmentItem) => {
    setTargetAssignment(assignment);
    setSelectedFiles([]);
    setNotes('');
    setSubmitError(null);
    setSubmittedVersion(null);
    setSubmitModalOpen(true);
  };

  const closeSubmitModal = () => {
    if (submitting) return;
    setSubmitModalOpen(false);
    setTargetAssignment(null);
    setSubmittedVersion(null);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetAssignment || selectedFiles.length === 0 || submitting) return;
    if (selectedFiles.length > 5) {
      setSubmitError(tr('Upload at most 5 files per assignment submission.'));
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await submitAssignment(targetAssignment.id, selectedFiles, notes);
      setSubmittedVersion(result);
    } catch (err) {
      setSubmitError(err instanceof Error ? tr(err.message) : tr('Your submission could not be recorded.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="page-head flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            {tr('Assignments')}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-stitch-primary bg-stitch-surface border border-stitch-border px-3 py-2 rounded-xl">
            {tr('{0} Pending Submission', [pendingList.length])}
          </span>
        </div>
      </div>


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
          {tr('All Coursework ({0})', [assignments.length])}
        </button>
        <button
          onClick={() => setFilterTab('PENDING')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 ${
            filterTab === 'PENDING'
              ? 'bg-stitch-primary text-white shadow-xs'
              : 'bg-white text-slate-700 hover:bg-slate-50 border border-stitch-border'
          }`}
        >
          {tr('Pending / Action Required ({0})', [pendingList.length])}
        </button>
        <button
          onClick={() => setFilterTab('SUBMITTED')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 ${
            filterTab === 'SUBMITTED'
              ? 'bg-stitch-primary text-white shadow-xs'
              : 'bg-white text-slate-700 hover:bg-slate-50 border border-stitch-border'
          }`}
        >
          {tr('Submitted & In Review ({0})', [submittedList.length])}
        </button>
        <button
          onClick={() => setFilterTab('GRADED')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 ${
            filterTab === 'GRADED'
              ? 'bg-stitch-primary text-white shadow-xs'
              : 'bg-white text-slate-700 hover:bg-slate-50 border border-stitch-border'
          }`}
        >
          {tr('Graded with Feedback ({0})', [gradedList.length])}
        </button>
      </div>

      {assignments.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={displayedAssignments.length}
          fields={[
            { id: 'search', type: 'search', label: tr('Search'), placeholder: tr('Title or teacher') },
            { id: 'subject', type: 'select', label: tr('Subject'), allLabel: tr('All subjects'), options: optionsFrom(assignments, (a) => a.subjectName) },
          ]}
        />
      )}

      {/* Assignment List */}
      <div className="space-y-4">
        {displayedAssignments.map((assignment) => {
          const submission = assignment.submission;
          const isGraded = submission?.status === 'Graded';
          const isSubmitted = submission?.status === 'Submitted';
          const isPending = !submission || submission?.status === 'ResubmissionRequested';
          const dueAt = new Date(assignment.dueDate);
          const pastDue = !isNaN(dueAt.getTime()) && Date.now() > dueAt.getTime();
          const acceptsSubmissions = assignment.status === 'Published' && (!pastDue || assignment.allowLate);

          return (
            <Card
              key={assignment.id}
              className="p-6 bg-white border-stitch-border hover:border-stitch-primary/40 transition-all shadow-2xs"
            >
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-stitch-primary bg-stitch-surface border border-stitch-border px-2.5 py-0.5 rounded-lg">
                      {tr(assignment.subjectName)}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                      {tr('Max: {0} Pts', [assignment.maxScore])}
                    </span>

                    {/* Status Pill */}
                    {isGraded && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                        <Award className="w-3.5 h-3.5" />
                        {tr('Graded: {0} / {1} Pts', [submission.score, assignment.maxScore])}
                      </span>
                    )}

                    {isSubmitted && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-2.5 py-0.5 rounded-full">
                        <CheckCircle className="w-3.5 h-3.5" />
                        {tr('Submitted (version {0}) · Under review', [submission.versionNo])}
                      </span>
                    )}

                    {isPending && (
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-bold border px-2.5 py-0.5 rounded-full ${
                          submission?.status === 'ResubmissionRequested'
                            ? 'bg-purple-50 text-purple-800 border-purple-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        {submission?.status === 'ResubmissionRequested'
                          ? tr('Resubmission Requested')
                          : tr('Pending Submission')}
                      </span>
                    )}
                  </div>

                  <h2 className="text-base font-bold text-slate-900">{tr(assignment.title)}</h2>
                  <p className="text-xs text-slate-600 leading-relaxed">{assignment.instructions}</p>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 pt-1">
                    <span className="flex items-center gap-1">
                      <User className="w-3.5 h-3.5 text-slate-500" />
                      <span>{tr('Instructor: {0}', [assignment.teacherName || tr('Not assigned')])}</span>
                    </span>
                    <span>·</span>
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-slate-500" />
                      <span>{tr('Assigned: {0}', [assignment.assignedDate])}</span>
                    </span>
                    <span>·</span>
                    <span className="flex items-center gap-1 font-semibold text-amber-800">
                      <Clock className="w-3.5 h-3.5 text-amber-600" />
                      <span>
                        {tr('Due: {0}', [isNaN(dueAt.getTime()) ? assignment.dueDate : dueAt.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })])}
                      </span>
                    </span>
                  </div>

                  {assignment.learningMaterials && assignment.learningMaterials.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-xs pt-1">
                      <Download className="w-3.5 h-3.5 text-slate-500" />
                      {assignment.learningMaterials.map((m, idx) =>
                        m.url ? (
                          <a key={idx} href={m.url} target="_blank" rel="noreferrer" className="text-stitch-primary font-semibold hover:underline">
                            {m.name}
                          </a>
                        ) : (
                          <span key={idx} className="text-slate-600">{m.name}</span>
                        ),
                      )}
                    </div>
                  )}

                  {/* Submission metadata if exists */}
                  {submission && (
                    <div className="mt-3 p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <FileText className="w-4 h-4 text-stitch-primary" />
                          {(submission.files && submission.files.length > 0
                            ? submission.files
                            : [{ name: submission.fileName, size: submission.fileSize, url: '' }]
                          ).map((f, idx) =>
                            f.url ? (
                              <a
                                key={idx}
                                href={f.url}
                                target="_blank"
                                rel="noreferrer"
                                className="font-mono font-bold text-stitch-primary hover:underline"
                              >
                                {f.name}
                                {f.size ? <span className="text-slate-500 font-normal"> ({f.size})</span> : null}
                              </a>
                            ) : (
                              <span key={idx} className="font-mono font-bold text-slate-800">
                                {f.name}
                                {f.size ? <span className="text-slate-500 font-normal"> ({f.size})</span> : null}
                              </span>
                            ),
                          )}
                          <span className="text-[10px] font-bold bg-slate-200 px-1.5 py-0.5 rounded">
                            {tr('Version {0}', [submission.versionNo])}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {tr('Submitted on {0} at {1}', [tr(new Date(submission.submittedAt).toLocaleDateString()), new Date(submission.submittedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })])}
                          {submission.isLate && (
                            <span className="text-red-600 font-bold ml-1">{tr('(Late Submission)')}</span>
                          )}
                        </p>
                        {submission.status === 'ResubmissionRequested' && submission.teacherFeedback && (
                          <p className="text-[11px] text-purple-800 font-semibold mt-1">
                            {tr('Revision requested: “{0}”', [submission.teacherFeedback])}
                          </p>
                        )}
                      </div>

                      {isGraded && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setFeedbackAssignment(assignment)}
                          className="text-xs font-bold border-emerald-300 text-emerald-800 bg-emerald-50/50 hover:bg-[#F2F4FA]"
                        >
                          {tr('View Teacher Feedback')}
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                {/* Right Action */}
                <div className="flex flex-col sm:flex-row lg:flex-col items-end gap-2 shrink-0">
                  {isPending && acceptsSubmissions && (
                    <Button
                      onClick={() => handleOpenSubmit(assignment)}
                      className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 shadow-xs w-full sm:w-auto"
                    >
                      <UploadCloud className="w-4 h-4 mr-1.5" />
                      {tr('Upload Submission')}
                    </Button>
                  )}

                  {isPending && !acceptsSubmissions && (
                    <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg">
                      {assignment.status === 'Closed' ? tr('Closed for submissions') : tr('Deadline passed')}
                    </span>
                  )}

                  {isSubmitted && acceptsSubmissions && (
                    <Button
                      onClick={() => handleOpenSubmit(assignment)}
                      variant="outline"
                      className="text-xs font-bold border-slate-300 w-full sm:w-auto"
                    >
                      <UploadCloud className="w-4 h-4 mr-1.5 text-slate-600" />
                      {tr('Upload New Version (v{0})', [(submission?.versionNo || 0) + 1])}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4" data-dialog role="dialog" aria-modal="true" aria-label={tr('Upload assignment')}>
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <UploadCloud className="w-5 h-5 text-stitch-primary" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">{tr('Upload assignment')}</h2>
                  <p className="text-xs text-slate-500">{tr(targetAssignment.subjectName)}: {tr(targetAssignment.title)}</p>
                </div>
              </div>
              <button
                onClick={closeSubmitModal}
                className="text-slate-500 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {submittedVersion ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h3 className="text-sm font-bold text-slate-900">{tr('Work submitted')}</h3>
                <p className="text-xs text-slate-500">
                  {tr('Version {0} was recorded{1}', [submittedVersion.versionNo, submittedVersion.isLate ? tr(' as a late submission') : ''])}
                  {targetAssignment.teacherName ? (
                    <>
                      {' '}{tr('for')}{' '}<strong>{targetAssignment.teacherName}</strong>
                    </>
                  ) : null}
                  .
                </p>
                <Button onClick={closeSubmitModal} className="bg-stitch-primary text-white text-xs font-bold mt-2">
                  {tr('Close')}
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmitForm} className="space-y-4 mt-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {tr('File')}
                  </label>
                  <div className="p-4 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 text-center">
                    <FileText className="w-8 h-8 text-stitch-primary mx-auto mb-1" />
                    <input
                      aria-label={tr('File')}
                      type="file"
                      multiple
                      accept={STUDENT_UPLOAD_ACCEPT}
                      onChange={(e) => setSelectedFiles(Array.from(e.target.files ?? []).slice(0, 5))}
                      required
                      disabled={submitting}
                      className="w-full text-xs p-1.5 border border-slate-200 rounded-lg bg-white mt-1"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">
                      {tr('Up to 5 files · Accepted formats: {0}', [STUDENT_UPLOAD_HINT])}
                    </p>
                    {selectedFiles.length > 0 && (
                      <ul className="mt-2 text-left text-[11px] text-slate-700 space-y-0.5">
                        {selectedFiles.map((f, idx) => (
                          <li key={idx} className="truncate font-mono">
                            {idx + 1}. {f.name}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {tr('Student Notes / References for Teacher (Optional)')}
                  </label>
                  <textarea
                    aria-label={tr('Student Notes / References for Teacher (Optional)')}
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={tr('Mention specific questions, citations, or methodology details...')}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                {submitError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{tr(submitError)}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={closeSubmitModal}
                    disabled={submitting}
                    className="text-xs"
                  >
                    {tr('Cancel')}
                  </Button>
                  <Button
                    type="submit"
                    disabled={submitting || selectedFiles.length === 0}
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    {submitting ? tr('Uploading...') : tr('Confirm & Submit ({0})', [selectedFiles.length])}
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      )}

      {/* Teacher Feedback Modal */}
      {feedbackAssignment && feedbackAssignment.submission && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4" data-dialog role="dialog" aria-modal="true" aria-label={tr('Graded Assessment Feedback')}>
          <Card className="max-w-md w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Award className="w-5 h-5 text-stitch-gold-700" />
                <h2 className="text-base font-bold text-slate-900">{tr('Graded Assessment Feedback')}</h2>
              </div>
              <button
                onClick={() => setFeedbackAssignment(null)}
                className="text-slate-500 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 text-center">
                <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">
                  {tr('Achieved Mark')}
                </span>
                <span className="text-3xl font-extrabold text-emerald-700 font-heading mt-1 block">
                  {feedbackAssignment.submission.score} / {feedbackAssignment.maxScore}
                </span>
                <span className="text-xs text-emerald-600 font-semibold">
                  {tr('{0}% Score', [(((feedbackAssignment.submission.score || 0) / feedbackAssignment.maxScore) * 100).toFixed(0)])}
                </span>
              </div>

              <div>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  {tr('Teacher Feedback Comments')}
                </span>
                <div className="mt-1 p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-700 leading-relaxed italic">
                  &ldquo;{feedbackAssignment.submission.teacherFeedback || tr('No written comments provided.')}&rdquo;
                </div>
                <p className="text-[10px] text-slate-500 mt-1">
                  {tr('Evaluated by: {0}', [feedbackAssignment.teacherName])}
                </p>
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-100">
                <Button
                  onClick={() => setFeedbackAssignment(null)}
                  className="bg-stitch-primary text-white text-xs font-bold"
                >
                  {tr('Close Feedback')}
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
