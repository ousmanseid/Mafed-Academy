'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useDeptHeadStore } from '@/lib/use-depthead-store';
import {
  Users,
  Mail,
  ArrowLeft,
  AlertTriangle,
  Loader2,
  BookOpen,
  CheckCircle2,
  Plus,
  Trash2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function TeacherDepartmentFacultyPage() {
  const {
    faculty,
    overview,
    assignmentOptions,
    loading,
    error,
    loadAssignmentOptions,
    assignTeacher,
    reassignAssignment,
    deactivateAssignment,
  } = useDeptHeadStore();

  const [employeeId, setEmployeeId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [gradeId, setGradeId] = useState('');
  const [streamFilterId, setStreamFilterId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [academicYearId, setAcademicYearId] = useState('');
  const [assignmentRole, setAssignmentRole] = useState<'Primary' | 'CoTeacher'>('Primary');
  const [editingAssignmentId, setEditingAssignmentId] = useState<string | null>(null);
  const [editTeacherId, setEditTeacherId] = useState('');
  const [editRole, setEditRole] = useState<'Primary' | 'CoTeacher'>('Primary');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);

  useEffect(() => {
    if (!assignmentOptions) return;
    if (!employeeId && assignmentOptions.faculty.length > 0) {
      setEmployeeId(assignmentOptions.faculty[0]!.employeeId);
    }
    if (!academicYearId && assignmentOptions.academicYears.length > 0) {
      const current =
        assignmentOptions.academicYears.find((y) => y.isActive) ||
        assignmentOptions.academicYears[0];
      if (current) setAcademicYearId(current.id);
    }
  }, [assignmentOptions, employeeId, academicYearId]);

  // Grades come from the API; older payloads without `grades` fall back to grades seen on sections.
  const gradeOptions: Array<{ id: string; name: string }> = React.useMemo(() => {
    if (!assignmentOptions) return [];
    if (assignmentOptions.grades && assignmentOptions.grades.length > 0) return assignmentOptions.grades;
    const seen = new Map<string, string>();
    for (const sec of assignmentOptions.sections) {
      if (sec.gradeId && !seen.has(sec.gradeId)) seen.set(sec.gradeId, sec.gradeName);
    }
    return Array.from(seen, ([id, name]) => ({ id, name }));
  }, [assignmentOptions]);

  // Only sections that belong to the chosen grade, optional stream, and chosen academic year can be picked.
  const sectionOptions = React.useMemo(() => {
    if (!assignmentOptions) return [];
    return assignmentOptions.sections.filter(
      (sec) =>
        (!gradeId || !sec.gradeId || sec.gradeId === gradeId) &&
        (!streamFilterId || !sec.streamId || sec.streamId === streamFilterId) &&
        (!academicYearId || !sec.academicYearId || sec.academicYearId === academicYearId),
    );
  }, [assignmentOptions, gradeId, streamFilterId, academicYearId]);

  const selectedSection = sectionOptions.find((s) => s.id === sectionId) || null;

  // Subjects must strictly come from the registered curriculum for the selected grade/stream/year when provided.
  const curriculumSubjectOptions = React.useMemo(() => {
    if (!assignmentOptions) return [];
    const currs = assignmentOptions.curricula;
    if (!currs || currs.length === 0) return assignmentOptions.subjects;
    const activeStreamId = selectedSection?.streamId || streamFilterId || null;
    const filtered = currs.filter(
      (c) =>
        (!academicYearId || c.academicYearId === academicYearId) &&
        (!gradeId || c.gradeId === gradeId) &&
        (c.streamId === null || !activeStreamId || c.streamId === activeStreamId),
    );
    const seen = new Map<string, { id: string; code: string; name: string }>();
    for (const c of filtered) {
      if (!seen.has(c.subjectId)) {
        seen.set(c.subjectId, { id: c.subjectId, code: c.subjectCode, name: c.subjectName });
      }
    }
    return Array.from(seen.values());
  }, [assignmentOptions, academicYearId, gradeId, selectedSection, streamFilterId]);

  useEffect(() => {
    if (!gradeId && gradeOptions.length > 0) setGradeId(gradeOptions[0]!.id);
  }, [gradeOptions, gradeId]);

  useEffect(() => {
    if (!sectionOptions.some((sec) => sec.id === sectionId)) {
      setSectionId(sectionOptions[0]?.id || '');
    }
  }, [sectionOptions, sectionId]);

  useEffect(() => {
    if (curriculumSubjectOptions.length === 0) {
      setSubjectId('');
    } else if (!curriculumSubjectOptions.some((s) => s.id === subjectId)) {
      setSubjectId(curriculumSubjectOptions[0]!.id);
    }
  }, [curriculumSubjectOptions, subjectId]);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeId || !subjectId || !sectionId || !academicYearId) {
      setAssignError('Choose a teacher, subject, academic year, grade and a section of that grade.');
      return;
    }
    setSubmitting(true);
    setAssignError(null);
    setFeedback(null);
    try {
      await assignTeacher({
        academicYearId,
        gradeId: gradeId || undefined,
        sectionId,
        subjectId,
        employeeId,
        assignmentRole,
      });
      setFeedback('Assignment saved. The teacher has been notified and will see this class on their dashboard.');
      setTimeout(() => setFeedback(null), 4000);
    } catch (err) {
      setAssignError(err instanceof Error ? err.message : 'Unable to assign teacher.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeactivate = async (assignmentId: string) => {
    setAssignError(null);
    try {
      await deactivateAssignment(assignmentId);
      setFeedback('Teaching assignment deactivated.');
      setTimeout(() => setFeedback(null), 3000);
    } catch (err) {
      setAssignError(err instanceof Error ? err.message : 'Unable to remove assignment.');
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <Link
          href="/teacher/department"
          className="text-xs font-bold text-[#0B1843] hover:underline inline-flex items-center gap-1 mb-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Department Head Overview
        </Link>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
          {overview?.appointment.departmentName || 'Department'} Faculty &amp; Subject Assignments
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Department teachers, subject qualifications, active workload, and qualified teaching assignments (BR-017).
        </p>
      </div>

      {(error || assignError) && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{assignError || error}</span>
        </div>
      )}

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-emerald-800">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {assignmentOptions?.coverage && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card className="p-4 bg-white border-slate-200 shadow-sm">
            <p className="text-[10px] font-bold uppercase text-slate-500">Department Subject Coverage</p>
            <p className="text-2xl font-serif font-black text-[#0B1843] mt-1">
              {assignmentOptions.coverage.coveragePercent}%
            </p>
            <p className="text-xs text-slate-600 mt-1">
              {assignmentOptions.coverage.coveredSlotsCount} / {assignmentOptions.coverage.totalExpectedSlots} section-subject slots covered
            </p>
          </Card>
          <Card className="p-4 bg-white border-slate-200 shadow-sm">
            <p className="text-[10px] font-bold uppercase text-slate-500">Teachers Without Assignments</p>
            <p className="text-2xl font-serif font-black text-amber-600 mt-1">
              {assignmentOptions.coverage.teachersWithoutAssignments.length}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              {assignmentOptions.coverage.teachersWithoutAssignments.length > 0
                ? assignmentOptions.coverage.teachersWithoutAssignments.map((t) => t.fullName).join(', ')
                : 'All active department faculty assigned'}
            </p>
          </Card>
          <Card className="p-4 bg-white border-slate-200 shadow-sm">
            <p className="text-[10px] font-bold uppercase text-slate-500">Duplicate Assignment Check</p>
            <p className="text-2xl font-serif font-black text-slate-900 mt-1">
              {assignmentOptions.coverage.duplicateAssignments.length}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              {assignmentOptions.coverage.duplicateAssignments.length > 0
                ? `${assignmentOptions.coverage.duplicateAssignments.length} duplicate Primary allocation(s) found`
                : 'Zero duplicate Primary assignments'}
            </p>
          </Card>
        </div>
      )}

      {assignmentOptions?.coverage && assignmentOptions.coverage.uncoveredSlots.length > 0 && (
        <Card className="p-4 bg-amber-50 border-amber-200 text-xs space-y-2">
          <p className="font-bold text-amber-900">
            Uncovered Department Subject Slots ({assignmentOptions.coverage.uncoveredSlots.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {assignmentOptions.coverage.uncoveredSlots.slice(0, 12).map((slot, idx) => (
              <span
                key={`${slot.sectionId}-${slot.subjectId}-${idx}`}
                className="px-2.5 py-1 rounded-lg bg-white border border-amber-200 text-amber-900 font-semibold"
              >
                {slot.sectionLabel}: {slot.subjectName}
              </span>
            ))}
          </div>
        </Card>
      )}

      {assignmentOptions && assignmentOptions.faculty.length > 0 && assignmentOptions.subjects.length > 0 && (
        <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#0B1843]" />
              <span>Assign Qualified Teacher to Section &amp; Subject</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enforces teacher major / subject qualification alignment, department boundary, duplicate prevention, and workload limits.
            </p>
          </div>

          <form onSubmit={handleAssign} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Academic Year &amp; Role</label>
              <div className="flex gap-1.5">
                <select
                  value={academicYearId}
                  onChange={(e) => {
                    const nextYear = e.target.value;
                    setAcademicYearId(nextYear);
                    void loadAssignmentOptions(nextYear || undefined);
                  }}
                  className="flex-1 px-2 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  {assignmentOptions.academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
                <select
                  value={assignmentRole}
                  onChange={(e) => setAssignmentRole(e.target.value as 'Primary' | 'CoTeacher')}
                  className="px-2 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  <option value="Primary">Primary</option>
                  <option value="CoTeacher">Co-Teacher</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Grade{(assignmentOptions.streams?.length ?? 0) > 0 ? ' & Stream' : ''}</label>
              <div className="flex gap-1.5">
                <select
                  value={gradeId}
                  onChange={(e) => {
                    setGradeId(e.target.value);
                    setStreamFilterId('');
                  }}
                  className="flex-1 px-2 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  {gradeOptions.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                {(assignmentOptions.streams?.length ?? 0) > 0 && (
                  <select
                    aria-label="Filter stream"
                    value={streamFilterId}
                    onChange={(e) => setStreamFilterId(e.target.value)}
                    className="px-2 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                  >
                    <option value="">All Streams</option>
                    {(assignmentOptions.streams ?? []).map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Section</label>
              <select
                value={sectionId}
                onChange={(e) => setSectionId(e.target.value)}
                disabled={sectionOptions.length === 0}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
              >
                {sectionOptions.length === 0 ? (
                  <option value="">No sections for this grade and year</option>
                ) : (
                  sectionOptions.map((sec) => (
                    <option key={sec.id} value={sec.id}>
                      {sec.label}{sec.streamName ? ` · ${sec.streamName}` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Registered Subject</label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                disabled={curriculumSubjectOptions.length === 0}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
              >
                {curriculumSubjectOptions.length === 0 ? (
                  <option value="">No curriculum courses registered</option>
                ) : (
                  curriculumSubjectOptions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Teacher</label>
              <select
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
              >
                {assignmentOptions.faculty.map((f) => {
                  const isQualified = subjectId && f.qualifiedSubjectIds?.includes(subjectId);
                  return (
                    <option key={f.employeeId} value={f.employeeId}>
                      {isQualified ? '✓ ' : ''}{f.fullName} ({f.teachingMajor || f.employeeCode})
                      {f.assignmentStatus === 'AWAITING_ASSIGNMENT' ? ' · awaiting assignment' : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <Button
              type="submit"
              disabled={submitting || !sectionId || !subjectId}
              className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 text-xs font-bold rounded-xl py-2.5 flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5 text-[#B07D4F]" />
              <span>{submitting ? 'Assigning...' : 'Assign Subject'}</span>
            </Button>
          </form>
        </Card>
      )}

      {loading && faculty.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Loading department teaching assignments...</span>
        </Card>
      ) : faculty.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No faculty members are currently assigned to this department.
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {faculty.map((member) => (
            <Card key={member.employeeId} className="p-5 bg-white border-slate-200 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#0B1843]" />
                  <span>{member.fullName}</span>
                </h3>
                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                  {member.assignmentStatus && (
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        member.assignmentStatus === 'ASSIGNED'
                          ? 'bg-sky-50 text-sky-800'
                          : 'bg-orange-50 text-orange-800'
                      }`}
                    >
                      {member.assignmentStatus === 'ASSIGNED' ? 'Assigned' : 'Awaiting Assignment'}
                    </span>
                  )}
                  {member.accountStatus && member.accountStatus !== 'Active' && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800">
                      {member.accountStatus === 'PendingActivation' ? 'Account Pending' : member.accountStatus}
                    </span>
                  )}
                  <span className="font-mono text-xs font-bold text-[#0B1843] bg-[#F2F4FA] px-2 py-0.5 rounded border border-[#D4DCF0]">
                    {member.employeeCode}
                  </span>
                </div>
              </div>
              {member.email && (
                <p className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5" /> {member.email}
                </p>
              )}
              <div className="text-xs text-slate-700 space-y-1 pt-1">
                <p>
                  <strong>Teaching Major:</strong> {member.teachingMajor || 'Department Faculty'}
                  {member.maxWorkload !== undefined && (
                    <span className="ml-2 text-[11px] font-mono text-slate-500">
                      (Load: {member.activeAssignmentCount ?? member.subjects.length}/{member.maxWorkload})
                    </span>
                  )}
                </p>
                {member.qualifiedSubjectNames && member.qualifiedSubjectNames.length > 0 && (
                  <p>
                    <strong>Qualified Subjects:</strong> {member.qualifiedSubjectNames.join(', ')}
                  </p>
                )}
                <p>
                  <strong>Active Subjects:</strong>{' '}
                  {member.subjects.length > 0 ? member.subjects.join(', ') : 'Awaiting assignment'}
                </p>
                <p className="text-slate-600">
                  <strong>Sections ({member.sections.length}):</strong>{' '}
                  {member.sections.length > 0 ? member.sections.join(', ') : 'None assigned yet'}
                </p>
              </div>

              {member.assignments && member.assignments.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-1">
                  {member.assignments.map((asgn) => {
                    const isEditing = editingAssignmentId === asgn.id;
                    return (
                      <div
                        key={asgn.id}
                        className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-slate-50 rounded-lg px-2.5 py-1.5"
                      >
                        <span>
                          <strong>{asgn.subjectName}</strong> · {asgn.sectionLabel} ({asgn.assignmentRole})
                        </span>
                        {isEditing ? (
                          <div className="flex items-center gap-1.5">
                            <select
                              value={editTeacherId}
                              onChange={(e) => setEditTeacherId(e.target.value)}
                              className="px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[11px]"
                            >
                              {(assignmentOptions?.faculty ?? faculty).map((f) => (
                                <option key={f.employeeId} value={f.employeeId}>
                                  {f.fullName}
                                </option>
                              ))}
                            </select>
                            <select
                              value={editRole}
                              onChange={(e) => setEditRole(e.target.value as 'Primary' | 'CoTeacher')}
                              className="px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[11px]"
                            >
                              <option value="Primary">Primary</option>
                              <option value="CoTeacher">Co-Teacher</option>
                            </select>
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={async () => {
                                setSubmitting(true);
                                setAssignError(null);
                                try {
                                  await reassignAssignment(asgn.id, {
                                    employeeId: editTeacherId || undefined,
                                    assignmentRole: editRole,
                                  });
                                  setEditingAssignmentId(null);
                                  setFeedback(`Updated assignment for ${asgn.subjectName} (${asgn.sectionLabel}).`);
                                } catch (err) {
                                  setAssignError(err instanceof Error ? err.message : 'Unable to update assignment.');
                                } finally {
                                  setSubmitting(false);
                                }
                              }}
                              className="text-emerald-700 font-bold hover:underline"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingAssignmentId(null)}
                              className="text-slate-500 font-bold hover:underline"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingAssignmentId(asgn.id);
                                setEditTeacherId(member.employeeId);
                                setEditRole(asgn.assignmentRole === 'CoTeacher' ? 'CoTeacher' : 'Primary');
                              }}
                              className="text-[#0B1843] hover:underline font-bold"
                            >
                              Reassign
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeactivate(asgn.id)}
                              className="text-red-600 hover:text-red-800 inline-flex items-center gap-1 font-bold"
                              title="Deactivate teaching assignment"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Unassign</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
