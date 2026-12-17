'use client';

import React, { useState, useEffect } from 'react';
import { useTeacherStore } from '@/lib/use-teacher-store';
import {
  Plus,
  FileText,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Upload,
  Download,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TeacherAssignmentsPage() {
  const {
    teacherAssignments,
    coursework,
    loading,
    error,
    createAssignment,
    attachAssignmentMaterial,
    updateAssignmentStatus,
  } = useTeacherStore();

  const [isCreating, setIsCreating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingForId, setUploadingForId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [teacherAssignmentId, setTeacherAssignmentId] = useState('');
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [maxScore, setMaxScore] = useState(20);
  const [dueAt, setDueAt] = useState('2026-12-20');
  const [allowLate, setAllowLate] = useState(false);
  const [initialStatus, setInitialStatus] = useState<'Published' | 'Draft'>('Published');
  const [supportingFile, setSupportingFile] = useState<File | null>(null);

  useEffect(() => {
    if (!teacherAssignmentId && teacherAssignments.length > 0) {
      setTeacherAssignmentId(teacherAssignments[0]!.id);
    }
  }, [teacherAssignments, teacherAssignmentId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherAssignmentId || !title.trim() || !instructions.trim()) return;

    setSubmitting(true);
    setFormError(null);
    try {
      const created = await createAssignment({
        teacherAssignmentId,
        title: title.trim(),
        instructions: instructions.trim(),
        maxScore: Number(maxScore),
        dueAt,
        allowLate,
        status: initialStatus,
      });

      if (supportingFile && created?.id) {
        const fd = new FormData();
        fd.append('file', supportingFile);
        fd.append('title', `${title.trim()} — Supporting Material`);
        await attachAssignmentMaterial(created.id, fd);
      }

      setFeedback(
        initialStatus === 'Draft'
          ? 'Coursework saved as Draft. Publish it when ready for students.'
          : 'Coursework assignment published to assigned class students.',
      );
      setIsCreating(false);
      setTitle('');
      setInstructions('');
      setSupportingFile(null);
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create assignment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAttachExisting = async (assignmentId: string, file: File | null) => {
    if (!file) return;
    setUploadingForId(assignmentId);
    setFormError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await attachAssignmentMaterial(assignmentId, fd);
      setFeedback('Supporting file uploaded and linked to assignment.');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to attach file.');
    } finally {
      setUploadingForId(null);
    }
  };

  const handleToggleStatus = async (assignmentId: string, nextStatus: 'Published' | 'Closed') => {
    setFormError(null);
    try {
      await updateAssignmentStatus(assignmentId, nextStatus);
      setFeedback(`Assignment status updated to ${nextStatus}.`);
      setTimeout(() => setFeedback(null), 3000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to update status.');
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Classroom Coursework · MOD-07
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Assignments &amp; Tasks
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Publish homework, projects, and supporting materials linked to your assigned sections, subjects, and academic year.
          </p>
        </div>

        <Button
          onClick={() => setIsCreating((prev) => !prev)}
          className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4 text-[#B07D4F]" />
          <span>{isCreating ? 'Cancel' : 'Create Assignment'}</span>
        </Button>
      </div>

      {feedback && (
        <div className="bg-[#F2F4FA] border border-[#D4DCF0] rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-[#0B1843]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {(error || formError) && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{formError || error}</span>
        </div>
      )}

      {isCreating && (
        <Card className="p-6 bg-white border-emerald-200 shadow-sm">
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Target Section &amp; Subject
              </label>
              <select
                value={teacherAssignmentId}
                onChange={(e) => setTeacherAssignmentId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs font-medium bg-white"
              >
                {teacherAssignments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.subjectName} — {a.sectionName} ({a.academicYearName})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Assignment Title
              </label>
              <Input
                placeholder="e.g., Unit 3 Calculus Problem Set"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Maximum Score
              </label>
              <Input
                type="number"
                min={1}
                value={maxScore}
                onChange={(e) => setMaxScore(Number(e.target.value))}
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Due Date
              </label>
              <Input
                type="date"
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
                required
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Instructions
              </label>
              <textarea
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                rows={3}
                required
                placeholder="Detailed expectations and submission guidelines..."
                className="w-full p-3 rounded-lg border border-slate-200 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Supporting Material (Optional · PDF/PNG/JPEG)
              </label>
              <input
                type="file"
                accept=".pdf,image/png,image/jpeg,application/pdf"
                onChange={(e) => setSupportingFile(e.target.files?.[0] || null)}
                className="text-xs text-slate-600"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <input
                    id="allow-late"
                    type="checkbox"
                    checked={allowLate}
                    onChange={(e) => setAllowLate(e.target.checked)}
                  />
                  <label htmlFor="allow-late" className="text-xs text-slate-700 font-medium">
                    Allow late submissions
                  </label>
                </div>
                <select
                  aria-label="Assignment visibility"
                  value={initialStatus}
                  onChange={(e) => setInitialStatus(e.target.value as 'Published' | 'Draft')}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold bg-white"
                >
                  <option value="Published">Publish Immediately</option>
                  <option value="Draft">Save as Draft</option>
                </select>
              </div>
              <Button
                type="submit"
                disabled={submitting || !teacherAssignmentId}
                className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 text-xs font-bold px-6 cursor-pointer"
              >
                {submitting ? 'Saving...' : initialStatus === 'Draft' ? 'Save Draft' : 'Publish Assignment'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading && coursework.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Loading published assignments...</span>
        </Card>
      ) : coursework.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No assignments published yet. Click Create Assignment to issue coursework to your classes.
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {coursework.map((item) => (
            <Card key={item.id} className="p-5 bg-white border-slate-200 shadow-sm space-y-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0]">
                      {item.subjectName} · {item.sectionName}
                    </span>
                    {item.academicYearName && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                        {item.academicYearName}{item.termName ? ` · ${item.termName}` : ''}
                      </span>
                    )}
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      Max {item.maxScore} pts
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                        item.status === 'Published'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 mt-2 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#0B1843]" />
                    <span>{item.title}</span>
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">{item.instructions}</p>
                  <p className="text-[11px] font-mono text-slate-500 mt-2 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    Due: {new Date(item.dueAt).toLocaleDateString()} · Late Allowed: {item.allowLate ? 'Yes' : 'No'}
                    {(item.lateSubmissionsCount ?? 0) > 0 && ` · ${item.lateSubmissionsCount} Late`}
                  </p>
                </div>
                <div className="text-right shrink-0 space-y-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {item.gradedCount} / {item.submissionsCount} Graded
                    </p>
                    <p className="text-[11px] text-amber-700 font-medium">
                      {item.pendingCount} pending review
                    </p>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    {item.status === 'Published' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleToggleStatus(item.id, 'Closed')}
                        className="text-[11px] h-7 px-2.5 font-bold cursor-pointer"
                      >
                        Close Submissions
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => handleToggleStatus(item.id, 'Published')}
                        className="bg-[#0B1843] text-white text-[11px] h-7 px-2.5 font-bold cursor-pointer"
                      >
                        Publish
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  {(item.supportingMaterials || []).map((mat) => (
                    <a
                      key={mat.id}
                      href={mat.downloadUrl || '#'}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0B1843] bg-[#F2F4FA] border border-[#D4DCF0] px-2.5 py-1 rounded-lg hover:bg-[#E4E9F5]"
                    >
                      <Download className="w-3 h-3" /> {mat.originalFilename}
                    </a>
                  ))}
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600 hover:text-[#0B1843] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingForId === item.id ? 'Uploading...' : 'Attach Supporting File'}</span>
                  <input
                    type="file"
                    accept=".pdf,image/png,image/jpeg,application/pdf"
                    disabled={uploadingForId === item.id}
                    onChange={(e) => {
                      void handleAttachExisting(item.id, e.target.files?.[0] || null);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
