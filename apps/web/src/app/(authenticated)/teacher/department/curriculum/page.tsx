'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useDeptHeadStore } from '@/lib/use-depthead-store';
import { BookOpen, Plus, ArrowLeft, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TeacherDepartmentCurriculumPage() {
  const { curriculum, loading, error, addCurriculumMapping } = useDeptHeadStore();
  const [isAdding, setIsAdding] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [gradeId, setGradeId] = useState('');
  const [subjectId, setSubjectId] = useState('NEW');
  const [subjectCode, setSubjectCode] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [weeklyPeriods, setWeeklyPeriods] = useState(4);
  const [passingMark, setPassingMark] = useState(50);

  useEffect(() => {
    if (!gradeId && curriculum.grades.length > 0) {
      setGradeId(curriculum.grades[0]!.id);
    }
  }, [curriculum.grades, gradeId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradeId) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await addCurriculumMapping({
        gradeId,
        ...(subjectId === 'NEW'
          ? { subjectCode, subjectName }
          : { subjectId }),
        weeklyPeriods: Number(weeklyPeriods),
        passingMark: Number(passingMark),
      });
      setFeedback('Department curriculum allocation saved in PostgreSQL.');
      setIsAdding(false);
      setSubjectCode('');
      setSubjectName('');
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
          <Link href="/teacher/department" className="text-xs font-bold text-[#0C3B2E] hover:underline inline-flex items-center gap-1 mb-2">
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
          className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#D99B26]" />
          {isAdding ? 'Cancel' : 'Map Subject to Grade'}
        </Button>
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

      {isAdding && (
        <Card className="p-6 bg-white border-emerald-200 shadow-sm">
          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Grade Level</label>
              <select
                value={gradeId}
                onChange={(e) => setGradeId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
              >
                {curriculum.grades.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Subject</label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
              >
                <option value="NEW">+ Create New Department Subject</option>
                {curriculum.subjects.map((s) => (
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
                max={15}
                value={weeklyPeriods}
                onChange={(e) => setWeeklyPeriods(Number(e.target.value))}
                required
              />
            </div>

            {subjectId === 'NEW' && (
              <>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Subject Code</label>
                  <Input
                    placeholder="e.g., PHYS-11"
                    value={subjectCode}
                    onChange={(e) => setSubjectCode(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Subject Name</label>
                  <Input
                    placeholder="e.g., Applied Physics"
                    value={subjectName}
                    onChange={(e) => setSubjectName(e.target.value)}
                    required
                  />
                </div>
              </>
            )}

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
              <Button type="submit" disabled={submitting} className="bg-[#0C3B2E] text-white text-xs font-bold px-6 cursor-pointer">
                {submitting ? 'Saving...' : 'Save Curriculum Mapping'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card className="bg-white border-slate-200 shadow-sm overflow-x-auto">
        {loading && curriculum.curricula.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
            <span>Loading department curriculum...</span>
          </div>
        ) : curriculum.curricula.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No curriculum entries mapped for your department yet.
          </div>
        ) : (
          <table className="w-full text-left border-collapse min-w-[700px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-5">Subject</th>
                <th className="py-3.5 px-4">Grade &amp; Stream</th>
                <th className="py-3.5 px-4">Weekly Periods</th>
                <th className="py-3.5 px-4">Passing Mark</th>
                <th className="py-3.5 px-5">Academic Year</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {curriculum.curricula.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="py-3.5 px-5 font-bold text-slate-900 flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[#0C3B2E]" />
                    <span>{c.subjectCode} · {c.subjectName}</span>
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">{c.gradeName} ({c.streamName})</td>
                  <td className="py-3.5 px-4 font-mono font-bold text-[#0C3B2E]">{c.weeklyPeriods} periods/wk</td>
                  <td className="py-3.5 px-4 font-mono">{c.passingMark}%</td>
                  <td className="py-3.5 px-5 text-slate-500">{c.academicYearName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
