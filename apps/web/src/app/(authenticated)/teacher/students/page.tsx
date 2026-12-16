'use client';

import React, { useState } from 'react';
import { useTeacherStore } from '@/lib/use-teacher-store';
import {
  Users,
  Search,
  MessageSquarePlus,
  CheckCircle2,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TeacherStudentsPage() {
  const { students, teacherAssignments, loading, error, addPastoralNote } = useTeacherStore();
  const [search, setSearch] = useState('');
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('ALL');
  const [activeEnrollmentId, setActiveEnrollmentId] = useState<string | null>(null);
  const [noteType, setNoteType] = useState('Pastoral');
  const [summary, setSummary] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const selectedAssignment = teacherAssignments.find((a) => a.id === selectedAssignmentId) || null;
  const filtered = students.filter((s) => {
    if (selectedAssignment) {
      if (s.sectionId !== selectedAssignment.sectionId) return false;
      if (s.registeredSubjectIds && s.registeredSubjectIds.length > 0 && !s.registeredSubjectIds.includes(selectedAssignment.subjectId)) {
        return false;
      }
    }
    return (
      s.fullName.toLowerCase().includes(search.toLowerCase()) ||
      s.studentCode.toLowerCase().includes(search.toLowerCase()) ||
      s.sectionName.toLowerCase().includes(search.toLowerCase())
    );
  });

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEnrollmentId || !summary.trim()) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await addPastoralNote({
        studentEnrollmentId: activeEnrollmentId,
        noteType,
        summary: summary.trim(),
      });
      setFeedback('Pastoral observation recorded in PostgreSQL.');
      setActiveEnrollmentId(null);
      setSummary('');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save pastoral note.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
          BR-017 Scoped Class Rosters · MOD-07
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          Assigned Students &amp; Pastoral Notes
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Students enrolled exclusively in your assigned teaching sections with live attendance summaries and behavioral notes.
        </p>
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

      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-center gap-3 flex-1">
          <Search className="w-4 h-4 text-slate-400" />
          <Input
            placeholder="Search assigned students by name, code, or section..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 text-xs border-slate-200"
          />
        </div>
        {teacherAssignments.length > 0 && (
          <select
            aria-label="Filter by assigned class"
            value={selectedAssignmentId}
            onChange={(e) => setSelectedAssignmentId(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-semibold bg-slate-50"
          >
            <option value="ALL">All Assigned Classes ({students.length})</option>
            {teacherAssignments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.subjectName} — {a.sectionName} ({a.academicYearName})
              </option>
            ))}
          </select>
        )}
      </div>

      {activeEnrollmentId && (
        <Card className="p-6 bg-emerald-50/40 border-emerald-200 shadow-sm">
          <form onSubmit={handleSaveNote} className="space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Record Student Pastoral / Academic Note</h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <select
                value={noteType}
                onChange={(e) => setNoteType(e.target.value)}
                className="h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
              >
                <option value="Pastoral">Pastoral</option>
                <option value="Academic">Academic</option>
                <option value="Behavioral">Behavioral</option>
                <option value="Recognition">Recognition</option>
              </select>
              <Input
                placeholder="Observation summary..."
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="md:col-span-3 bg-white"
                required
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={submitting} className="bg-[#0B1843] text-white text-xs font-bold cursor-pointer">
                {submitting ? 'Saving...' : 'Save Note'}
              </Button>
              <Button type="button" variant="outline" onClick={() => setActiveEnrollmentId(null)} className="text-xs font-bold">
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading && students.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Loading scoped student rosters...</span>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          {selectedAssignment
            ? `No students are currently registered for ${selectedAssignment.subjectName} in ${selectedAssignment.sectionName}.`
            : 'No assigned students matched your filter.'}
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filtered.map((stu) => (
            <Card key={stu.studentEnrollmentId} className="p-5 bg-white border-slate-200 shadow-sm space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-[#0B1843]">{stu.studentCode}</span>
                    <h3 className="text-base font-bold text-slate-900">{stu.fullName}</h3>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {stu.sectionName}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Attendance Rate: <strong>{stu.attendanceRate}%</strong> · Recorded Absences: {stu.absenceCount}
                  </p>
                </div>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setActiveEnrollmentId(stu.studentEnrollmentId);
                    setSummary('');
                  }}
                  className="text-xs font-bold cursor-pointer shrink-0"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5 mr-1.5 text-[#0B1843]" />
                  Add Note
                </Button>
              </div>

              {stu.pastoralNotes.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-1.5">
                  {stu.pastoralNotes.map((n) => (
                    <div key={n.id} className="text-xs bg-slate-50 px-3 py-2 rounded-lg flex items-center justify-between gap-2">
                      <span>
                        <strong className="text-[#0B1843]">[{n.noteType}]</strong> {n.summary}
                      </span>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {new Date(n.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
