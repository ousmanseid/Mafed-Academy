'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useTeacherStore } from '@/lib/use-teacher-store';
import {
  BookOpen,
  Plus,
  Send,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Upload,
  Download,
  FileText,
  Pencil,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TeacherLessonsPage() {
  const {
    teacherAssignments,
    lessonPlans,
    materials,
    loading,
    error,
    createLessonPlan,
    submitLessonPlan,
    uploadMaterial,
    updateMaterial,
  } = useTeacherStore();

  const [isCreating, setIsCreating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [teacherAssignmentId, setTeacherAssignmentId] = useState('');
  const [weekNumber, setWeekNumber] = useState(1);
  const [title, setTitle] = useState('');
  const [objectives, setObjectives] = useState('');
  const [materialsSummary, setMaterialsSummary] = useState('');

  // Teaching Materials Upload & Update state (Req F)
  const [isUploadingMat, setIsUploadingMat] = useState(false);
  const [editingMaterialId, setEditingMaterialId] = useState<string | null>(null);
  const [matAssignmentId, setMatAssignmentId] = useState('');
  const [matTitle, setMatTitle] = useState('');
  const [matDescription, setMatDescription] = useState('');
  const [matFile, setMatFile] = useState<File | null>(null);
  const [matFilterSubject, setMatFilterSubject] = useState<string>('ALL');
  const [savingMat, setSavingMat] = useState(false);

  useEffect(() => {
    if (!teacherAssignmentId && teacherAssignments.length > 0) {
      setTeacherAssignmentId(teacherAssignments[0]!.id);
    }
    if (!matAssignmentId && teacherAssignments.length > 0) {
      setMatAssignmentId(teacherAssignments[0]!.id);
    }
  }, [teacherAssignments, teacherAssignmentId, matAssignmentId]);

  const subjectOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of teacherAssignments) map.set(a.subjectId, a.subjectName);
    return [...map.entries()];
  }, [teacherAssignments]);

  const filteredMaterials = useMemo(() => {
    if (matFilterSubject === 'ALL') return materials;
    return materials.filter((m) => m.subjectId === matFilterSubject);
  }, [materials, matFilterSubject]);

  const handleCreate = async (e: React.FormEvent, submitNow = false) => {
    e.preventDefault();
    if (!teacherAssignmentId || !title.trim() || !objectives.trim()) return;

    setSubmitting(true);
    setFormError(null);
    try {
      await createLessonPlan({
        teacherAssignmentId,
        weekNumber: Number(weekNumber),
        title: title.trim(),
        objectives: objectives.trim(),
        materialsSummary: materialsSummary.trim(),
        submitNow,
      });
      setFeedback(
        submitNow
          ? 'Lesson plan saved and submitted for Department Head review.'
          : 'Lesson plan saved as Draft in PostgreSQL.',
      );
      setIsCreating(false);
      setTitle('');
      setObjectives('');
      setMaterialsSummary('');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save lesson plan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitDraft = async (id: string) => {
    setFormError(null);
    try {
      await submitLessonPlan(id);
      setFeedback('Lesson plan submitted for Department Head approval.');
      setTimeout(() => setFeedback(null), 3000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit lesson plan.');
    }
  };

  const handleMaterialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matAssignmentId || !matTitle.trim()) return;
    if (!editingMaterialId && !matFile) {
      setFormError('Please select a PDF, PNG, or JPEG teaching material file to upload.');
      return;
    }

    setSavingMat(true);
    setFormError(null);
    try {
      const fd = new FormData();
      fd.append('teacherAssignmentId', matAssignmentId);
      fd.append('title', matTitle.trim());
      if (matDescription.trim()) fd.append('description', matDescription.trim());
      if (matFile) fd.append('file', matFile);

      if (editingMaterialId) {
        await updateMaterial(editingMaterialId, fd);
        setFeedback('Teaching material updated in secure storage.');
      } else {
        await uploadMaterial(fd);
        setFeedback('Teaching material published to assigned class students.');
      }
      setIsUploadingMat(false);
      setEditingMaterialId(null);
      setMatTitle('');
      setMatDescription('');
      setMatFile(null);
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save teaching material.');
    } finally {
      setSavingMat(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Curriculum Pacing &amp; Teaching Materials · MOD-07
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Lesson Plans &amp; Teaching Materials
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Author weekly instructional plans and upload verified teaching materials organized by subject, grade, and section.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => {
              setEditingMaterialId(null);
              setMatTitle('');
              setMatDescription('');
              setMatFile(null);
              setIsUploadingMat((prev) => !prev);
            }}
            variant="outline"
            className="rounded-xl px-4 py-2 text-xs font-bold border-slate-200 flex items-center gap-2 cursor-pointer"
          >
            <Upload className="w-4 h-4 text-[#0C3B2E]" />
            <span>{isUploadingMat ? 'Cancel Upload' : 'Upload Material'}</span>
          </Button>
          <Button
            onClick={() => setIsCreating((prev) => !prev)}
            className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#D99B26]" />
            <span>{isCreating ? 'Cancel' : 'Author Lesson Plan'}</span>
          </Button>
        </div>
      </div>

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-[#0C3B2E]">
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

      {/* Teaching Material Upload / Edit Form */}
      {isUploadingMat && (
        <Card className="p-6 bg-white border-emerald-200 shadow-sm">
          <form onSubmit={handleMaterialSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <h2 className="text-sm font-bold text-slate-900">
                {editingMaterialId ? 'Update Teaching Material' : 'Publish New Teaching Material (PDF/PNG/JPEG, Max 10MB)'}
              </h2>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Subject, Grade &amp; Section
              </label>
              <select
                value={matAssignmentId}
                onChange={(e) => setMatAssignmentId(e.target.value)}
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
                Material Title
              </label>
              <Input
                placeholder="e.g., Chapter 4 Study Guide & Worksheets"
                value={matTitle}
                onChange={(e) => setMatTitle(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Notes / Summary
              </label>
              <Input
                placeholder="Topics covered or reading instructions..."
                value={matDescription}
                onChange={(e) => setMatDescription(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                {editingMaterialId ? 'Replace File (Optional)' : 'Select File (Required)'}
              </label>
              <input
                type="file"
                accept=".pdf,image/png,image/jpeg,application/pdf"
                onChange={(e) => setMatFile(e.target.files?.[0] || null)}
                required={!editingMaterialId}
                className="text-xs text-slate-600 pt-1.5"
              />
            </div>
            <div className="md:col-span-2 flex justify-end gap-2">
              <Button
                type="submit"
                disabled={savingMat || !matAssignmentId}
                className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold cursor-pointer"
              >
                {savingMat ? 'Uploading & Scanning...' : editingMaterialId ? 'Save Changes' : 'Publish Material'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Teaching Materials Library */}
      <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#0C3B2E]" />
              <span>Published Teaching Materials ({filteredMaterials.length})</span>
            </h2>
            <p className="text-xs text-slate-500">Organized by subject, grade, and section with secure signed downloads.</p>
          </div>
          <select
            value={matFilterSubject}
            onChange={(e) => setMatFilterSubject(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-semibold bg-slate-50"
          >
            <option value="ALL">All Assigned Subjects</option>
            {subjectOptions.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>

        {filteredMaterials.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            No teaching materials uploaded yet. Click Upload Material to share resources with your assigned classes.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredMaterials.map((mat) => (
              <div key={mat.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-[#0C3B2E] border border-emerald-200">
                    {mat.subjectName} · {mat.sectionName}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">
                    {Math.max(1, Math.round(mat.byteSize / 1024))} KB
                  </span>
                </div>
                <h3 className="text-sm font-bold text-slate-900">{mat.title}</h3>
                {mat.description && <p className="text-xs text-slate-600">{mat.description}</p>}
                <div className="flex items-center justify-between pt-1">
                  {mat.downloadUrl ? (
                    <a
                      href={mat.downloadUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#0C3B2E] hover:underline"
                    >
                      <Download className="w-3.5 h-3.5" /> {mat.originalFilename}
                    </a>
                  ) : (
                    <span className="text-xs text-slate-400">{mat.originalFilename}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMaterialId(mat.id);
                      setMatAssignmentId(mat.teacherAssignmentId);
                      setMatTitle(mat.title);
                      setMatDescription(mat.description || '');
                      setMatFile(null);
                      setIsUploadingMat(true);
                    }}
                    className="text-xs font-bold text-slate-600 hover:text-[#0C3B2E] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {isCreating && (
        <Card className="p-6 bg-white border-emerald-200 shadow-sm">
          <form onSubmit={(e) => handleCreate(e, false)} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Class &amp; Subject
              </label>
              <select
                value={teacherAssignmentId}
                onChange={(e) => setTeacherAssignmentId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs font-medium bg-white"
              >
                {teacherAssignments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.subjectName} — {a.sectionName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Week Number
              </label>
              <Input
                type="number"
                min={1}
                max={42}
                value={weekNumber}
                onChange={(e) => setWeekNumber(Number(e.target.value))}
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Lesson Title
              </label>
              <Input
                placeholder="e.g., Trigonometric Identities & Proofs"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Learning Objectives &amp; Methodology
              </label>
              <textarea
                value={objectives}
                onChange={(e) => setObjectives(e.target.value)}
                rows={3}
                required
                placeholder="Curriculum competencies, formative checks, and classroom activities..."
                className="w-full p-3 rounded-lg border border-slate-200 text-xs"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Teaching Aids / References
              </label>
              <Input
                placeholder="Textbook chapters, lab apparatus, worksheets..."
                value={materialsSummary}
                onChange={(e) => setMaterialsSummary(e.target.value)}
              />
            </div>
            <div className="md:col-span-3 flex justify-end gap-2">
              <Button
                type="submit"
                disabled={submitting || !teacherAssignmentId}
                variant="outline"
                className="text-xs font-bold cursor-pointer"
              >
                Save as Draft
              </Button>
              <Button
                type="button"
                disabled={submitting || !teacherAssignmentId}
                onClick={(e) => handleCreate(e, true)}
                className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 mr-1.5" /> Save &amp; Submit to Dept Head
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading && lessonPlans.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
          <span>Loading lesson plans...</span>
        </Card>
      ) : lessonPlans.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No lesson plans created yet.
        </Card>
      ) : (
        <div className="space-y-4">
          {lessonPlans.map((lp) => (
            <Card key={lp.id} className="p-5 bg-white border-slate-200 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      Week {lp.weekNumber}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-[#0C3B2E] border border-emerald-200">
                      {lp.subjectName} · {lp.sectionName}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        lp.status === 'Approved'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : lp.status === 'RevisionRequested'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {lp.status}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 mt-2 flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[#0C3B2E]" />
                    <span>{lp.title}</span>
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">{lp.objectives}</p>
                  {lp.reviewComment && (
                    <p className="text-xs text-red-700 mt-2 bg-red-50 border border-red-100 rounded-lg px-3 py-1.5">
                      <strong>Department Head Feedback:</strong> {lp.reviewComment}
                    </p>
                  )}
                </div>

                {(lp.status === 'Draft' || lp.status === 'RevisionRequested') && (
                  <Button
                    onClick={() => handleSubmitDraft(lp.id)}
                    size="sm"
                    className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold shrink-0 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5 mr-1.5" /> Submit for Review
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
