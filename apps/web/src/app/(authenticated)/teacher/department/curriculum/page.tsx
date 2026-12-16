'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useDeptHeadStore } from '@/lib/use-depthead-store';
import { BookOpen, Plus, ArrowLeft, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TeacherDepartmentCurriculumPage() {
  const { curriculum, loading, error, addCurriculumMapping, updateCurriculumMapping, loadCurriculum } =
    useDeptHeadStore();
  const [isAdding, setIsAdding] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [filterYearId, setFilterYearId] = useState('');
  const [filterGradeId, setFilterGradeId] = useState('');
  const [filterStreamId, setFilterStreamId] = useState('');

  const [academicYearId, setAcademicYearId] = useState('');
  const [gradeId, setGradeId] = useState('');
  const [streamId, setStreamId] = useState('');
  const [semester, setSemester] = useState('Both');
  const [subjectId, setSubjectId] = useState('');
  const [weeklyPeriods, setWeeklyPeriods] = useState(4);
  const [passingMark, setPassingMark] = useState(50);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editPeriods, setEditPeriods] = useState(4);
  const [editPassingMark, setEditPassingMark] = useState(50);

  useEffect(() => {
    if (!academicYearId && curriculum.academicYears.length > 0) {
      const cur = curriculum.academicYears.find((y) => y.isCurrent) || curriculum.academicYears[0];
      if (cur) setAcademicYearId(cur.id);
    }
    if (!gradeId && curriculum.grades.length > 0) {
      setGradeId(curriculum.grades[0]!.id);
    }
  }, [curriculum.academicYears, curriculum.grades, academicYearId, gradeId]);

  const selectedGrade = curriculum.grades.find((g) => g.id === gradeId);
  const needsStream = Boolean(
    selectedGrade?.requiresStream || (selectedGrade && selectedGrade.gradeNumber >= 11),
  );

  const visibleCurricula = React.useMemo(() => {
    return curriculum.curricula.filter((c) => {
      if (filterYearId && c.academicYearId && c.academicYearId !== filterYearId) return false;
      if (filterGradeId && c.gradeId && c.gradeId !== filterGradeId) return false;
      if (filterStreamId && c.streamId !== filterStreamId) return false;
      return true;
    });
  }, [curriculum.curricula, filterYearId, filterGradeId, filterStreamId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradeId) return;
    if (!subjectId) {
      setFormError('Choose a course from the official catalog.');
      return;
    }
    if (needsStream && !streamId) {
      setFormError('Select Natural Science or Social Science stream for Grade 11–12.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await addCurriculumMapping({
        academicYearId: academicYearId || undefined,
        gradeId,
        streamId: needsStream ? streamId : undefined,
        semester,
        subjectId,
        weeklyPeriods: Number(weeklyPeriods),
        passingMark: Number(passingMark),
      });
      setFeedback('Department curriculum allocation saved in PostgreSQL.');
      setIsAdding(false);
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save curriculum allocation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <Link href="/teacher/department" className="text-xs font-bold text-[#0B1843] hover:underline inline-flex items-center gap-1 mb-2">
            <ArrowLeft className="w-3.5 h-3.5" /> Department Head Overview
          </Link>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
            Department Curriculum &amp; Syllabi
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Manage subject mappings, weekly period allocations, and passing marks within your department scope.
          </p>
        </div>

        <Button
          onClick={() => setIsAdding((prev) => !prev)}
          className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#B07D4F]" />
          {isAdding ? 'Cancel' : 'Map Subject to Grade'}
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

      {isAdding && (
        <Card className="p-6 bg-white border-emerald-200 shadow-sm">
          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Academic Year</label>
              <select
                value={academicYearId}
                onChange={(e) => setAcademicYearId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
              >
                {curriculum.academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}{y.isCurrent ? ' (Current)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Grade Level</label>
              <select
                value={gradeId}
                onChange={(e) => {
                  setGradeId(e.target.value);
                  setStreamId('');
                }}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
              >
                {curriculum.grades.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            {needsStream && (curriculum.streams?.length ?? 0) > 0 ? (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Stream (Grades 11–12)</label>
                <select
                  value={streamId}
                  onChange={(e) => setStreamId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
                  required
                >
                  <option value="">-- Select Stream --</option>
                  {(curriculum.streams ?? []).map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Semester Scope</label>
                <select
                  value={semester}
                  onChange={(e) => setSemester(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
                >
                  <option value="Both">Full year (both semesters)</option>
                  <option value="Semester 1">Semester 1</option>
                  <option value="Semester 2">Semester 2</option>
                </select>
              </div>
            )}
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Subject</label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
              >
                <option value="">Choose a course from the official catalog…</option>
                {curriculum.subjects.filter((s: any) => s.isActive !== false).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Weekly Periods</label>
              <Input
                type="number"
                min={1}
                max={10}
                value={weeklyPeriods}
                onChange={(e) => setWeeklyPeriods(Number(e.target.value))}
                required
              />
            </div>

            <p className="sm:col-span-2 text-[11px] text-slate-500">
              New courses are added to the official school catalog by the Registrar (Course Management).
            </p>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Passing Mark (%)</label>
              <Input
                type="number"
                min={1}
                max={100}
                value={passingMark}
                onChange={(e) => setPassingMark(Number(e.target.value))}
              />
            </div>

            <div className="md:col-span-3 flex justify-end">
              <Button type="submit" disabled={submitting} className="bg-[#0B1843] text-white text-xs font-bold px-6 cursor-pointer">
                {submitting ? 'Saving...' : 'Save Curriculum Mapping'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card className="p-4 bg-white border-slate-200 shadow-sm flex flex-wrap items-center gap-3">
        <select
          aria-label="Filter by academic year"
          value={filterYearId}
          onChange={(e) => {
            const val = e.target.value;
            setFilterYearId(val);
            void loadCurriculum({ academicYearId: val || undefined, gradeId: filterGradeId || undefined, streamId: filterStreamId || undefined });
          }}
          className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white font-semibold"
        >
          <option value="">All Academic Years</option>
          {curriculum.academicYears.map((y) => (
            <option key={y.id} value={y.id}>
              {y.name}{y.isCurrent ? ' (Current)' : ''}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by grade"
          value={filterGradeId}
          onChange={(e) => {
            const val = e.target.value;
            setFilterGradeId(val);
            void loadCurriculum({ academicYearId: filterYearId || undefined, gradeId: val || undefined, streamId: filterStreamId || undefined });
          }}
          className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white font-semibold"
        >
          <option value="">All Grades (9–12)</option>
          {curriculum.grades.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        {(curriculum.streams?.length ?? 0) > 0 && (
          <select
            aria-label="Filter by stream"
            value={filterStreamId}
            onChange={(e) => {
              const val = e.target.value;
              setFilterStreamId(val);
              void loadCurriculum({ academicYearId: filterYearId || undefined, gradeId: filterGradeId || undefined, streamId: val || undefined });
            }}
            className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white font-semibold"
          >
            <option value="">All Streams</option>
            {(curriculum.streams ?? []).map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </select>
        )}
        <span className="ml-auto text-[11px] font-semibold text-slate-500">
          Showing {visibleCurricula.length} curriculum course(s)
        </span>
      </Card>

      <Card className="bg-white border-slate-200 shadow-sm overflow-x-auto">
        {loading && visibleCurricula.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
            <span>Loading department curriculum...</span>
          </div>
        ) : visibleCurricula.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No curriculum entries matched the selected filters.
          </div>
        ) : (
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-5">Subject</th>
                <th className="py-3.5 px-4">Grade &amp; Stream</th>
                <th className="py-3.5 px-4">Semester</th>
                <th className="py-3.5 px-4">Weekly Periods</th>
                <th className="py-3.5 px-4">Passing Mark</th>
                <th className="py-3.5 px-4">Academic Year</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {visibleCurricula.map((c) => {
                const isEditing = editingId === c.id;
                const isRowActive = c.isActive !== false;
                return (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-5 font-bold text-slate-900">
                      <div className="flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-[#0B1843] shrink-0" />
                        <span>{c.subjectCode} · {c.subjectName}</span>
                        {!isRowActive && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">
                            Inactive
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-700">{c.gradeName} ({c.streamName})</td>
                    <td className="py-3.5 px-4 text-slate-600">{!c.semester || c.semester === 'Both' ? 'Full year' : c.semester}</td>
                    <td className="py-3.5 px-4 font-mono font-bold text-[#0B1843]">
                      {isEditing ? (
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={editPeriods}
                          onChange={(e) => setEditPeriods(Number(e.target.value))}
                          className="w-16 px-2 py-1 rounded border border-slate-300 text-xs"
                        />
                      ) : (
                        `${c.weeklyPeriods} periods/wk`
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono">
                      {isEditing ? (
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={editPassingMark}
                          onChange={(e) => setEditPassingMark(Number(e.target.value))}
                          className="w-16 px-2 py-1 rounded border border-slate-300 text-xs"
                        />
                      ) : (
                        `${c.passingMark}%`
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-500">{c.academicYearName}</td>
                    <td className="py-3.5 px-5 text-right space-x-2 whitespace-nowrap">
                      {isEditing ? (
                        <>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={async () => {
                              setSubmitting(true);
                              setFormError(null);
                              try {
                                await updateCurriculumMapping(c.id, {
                                  weeklyPeriods: editPeriods,
                                  passingMark: editPassingMark,
                                });
                                setEditingId(null);
                                setFeedback(`Updated ${c.subjectCode} allocation.`);
                              } catch (err) {
                                setFormError(err instanceof Error ? err.message : 'Unable to update curriculum row.');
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
                            onClick={() => setEditingId(null)}
                            className="text-slate-500 font-bold hover:underline"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(c.id);
                              setEditPeriods(c.weeklyPeriods);
                              setEditPassingMark(c.passingMark);
                            }}
                            className="text-[#0B1843] font-bold hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={async () => {
                              setSubmitting(true);
                              setFormError(null);
                              try {
                                await updateCurriculumMapping(c.id, { isActive: !isRowActive });
                                setFeedback(`${c.subjectCode} ${isRowActive ? 'deactivated' : 'activated'}.`);
                              } catch (err) {
                                setFormError(err instanceof Error ? err.message : 'Unable to toggle curriculum status.');
                              } finally {
                                setSubmitting(false);
                              }
                            }}
                            className={`font-bold hover:underline ${isRowActive ? 'text-amber-700' : 'text-emerald-700'}`}
                          >
                            {isRowActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
