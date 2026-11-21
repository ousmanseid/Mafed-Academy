'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  FileSpreadsheet,
  Plus,
  Calendar,
  CheckCircle,
  Clock,
  ArrowLeft,
  BookOpen,
  Award,
  Layers,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useTeacherStore } from '@/lib/use-teacher-store';

export default function LessonPlansSyllabusPage() {
  const { lessonPlans, createLessonPlan } = useTeacherStore();

  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({
    weekNumber: 14,
    topic: 'Geometric Sequences and Series in Financial Modeling',
    gradeSection: 'Grade 10-A',
    moeStandard: 'MOE-ETH-SEC-MATH-G10-U6.1',
    objectivesText:
      'Derive nth term of geometric sequence; Calculate sum of infinite convergent series; Apply to amortization schedules.',
  });
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const objectives = formData.objectivesText
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);

    const created = createLessonPlan({
      weekNumber: formData.weekNumber,
      topic: formData.topic,
      gradeSection: formData.gradeSection,
      learningObjectives: objectives,
      moeStandard: formData.moeStandard,
    });

    setShowModal(false);
    setFeedback(`Lesson Plan ${created.lessonCode} drafted and submitted for Department Head review (MOD-06).`);
    setTimeout(() => setFeedback(null), 5000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/teacher" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Lesson Plans & Syllabus Pacing
            </h1>
            <Badge variant="neutral" className="bg-emerald-50 text-emerald-900 border-emerald-200 text-xs">
              MOD-06 Curriculum
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Weekly instructional scaffolding, pedagogy objectives, and Ethiopian Ministry of Education curriculum mapping
          </p>
        </div>

        <button
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-stitch-gold text-slate-950 hover:bg-[#c98d20] shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          Draft Lesson Plan
        </button>
      </div>

      {/* Toast Feedback */}
      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            <span>{feedback}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-slate-400 hover:text-slate-600 font-bold">
            ×
          </button>
        </div>
      )}

      {/* Lesson Plans Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {lessonPlans.map((plan) => (
          <Card key={plan.id} className="p-5 border-slate-200 bg-white space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-slate-500">Week {plan.weekNumber}</span>
                {plan.status === 'Approved' && (
                  <Badge variant="neutral" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]">
                    Dept Approved
                  </Badge>
                )}
                {plan.status === 'In_Progress' && (
                  <Badge variant="neutral" className="bg-amber-50 text-amber-800 border-amber-200 text-[10px]">
                    In Review
                  </Badge>
                )}
                {plan.status === 'Draft' && (
                  <Badge variant="neutral" className="bg-slate-100 text-slate-700 border-slate-200 text-[10px]">
                    Draft
                  </Badge>
                )}
              </div>

              <div>
                <h3 className="font-bold text-sm text-slate-900 font-serif">{plan.topic}</h3>
                <div className="text-[11px] text-slate-500 mt-0.5">{plan.gradeSection}</div>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Core Learning Objectives
                </div>
                <ul className="list-disc list-inside space-y-1 text-xs text-slate-600">
                  {plan.learningObjectives.map((obj, i) => (
                    <li key={i} className="leading-snug">
                      {obj}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
              <span className="font-mono text-slate-400 font-medium">{plan.moeStandard}</span>
              <span className="font-mono font-bold text-slate-700">{plan.lessonCode}</span>
            </div>
          </Card>
        ))}
      </div>

      {/* Draft Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="bg-white p-6 max-w-lg w-full space-y-4 shadow-xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 font-serif">Draft Weekly Lesson Plan (MOD-06)</h3>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Instructional Week #</label>
                  <input
                    type="number"
                    value={formData.weekNumber}
                    onChange={(e) => setFormData({ ...formData, weekNumber: Number(e.target.value) })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Target Section</label>
                  <select
                    value={formData.gradeSection}
                    onChange={(e) => setFormData({ ...formData, gradeSection: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="Grade 10-A">Grade 10-A</option>
                    <option value="Grade 10-B">Grade 10-B</option>
                    <option value="Grade 11-STEM">Grade 11-STEM</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Lesson Topic</label>
                <input
                  type="text"
                  value={formData.topic}
                  onChange={(e) => setFormData({ ...formData, topic: e.target.value })}
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ethiopian MOE Standard Code</label>
                <input
                  type="text"
                  value={formData.moeStandard}
                  onChange={(e) => setFormData({ ...formData, moeStandard: e.target.value })}
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Learning Objectives (Semicolon-separated ;)
                </label>
                <textarea
                  value={formData.objectivesText}
                  onChange={(e) => setFormData({ ...formData, objectivesText: e.target.value })}
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg h-24"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-stitch-primary text-white hover:bg-stitch-primary-700 font-semibold"
                >
                  Submit for Department Review
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
