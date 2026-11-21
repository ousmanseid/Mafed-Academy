'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Plus,
  Calendar,
  CheckCircle,
  Users,
  ArrowLeft,
  Clock,
  FileText,
  AlertCircle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useTeacherStore } from '@/lib/use-teacher-store';

export default function TeacherAssignmentsPage() {
  const { assignments, createAssignment } = useTeacherStore();

  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({
    title: 'Exponential Functions & Logarithms Practice Problem Set',
    gradeSection: 'Grade 10-A',
    subject: 'Mathematics',
    maxScore: 20,
    dueDate: '2026-12-05',
    description: 'Solve questions 1 through 10 from Unit 5 review. Include complete graphical analysis.',
  });
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const created = createAssignment(formData);
    setShowModal(false);
    setFeedback(`Assignment ${created.assignmentCode} published to ${created.gradeSection} portal (MOD-07).`);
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
              Assignments & Coursework Tasks
            </h1>
            <Badge variant="neutral" className="bg-blue-50 text-blue-900 border-blue-200 text-xs">
              MOD-07 Curriculum
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Publish academic assignments, problem sets, and homework to student portals
          </p>
        </div>

        <button
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-stitch-gold text-slate-950 hover:bg-[#c98d20] shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          Create Assignment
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

      {/* Assignments List */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {assignments.map((asn) => (
          <Card key={asn.id} className="p-5 border-slate-200 bg-white space-y-3 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-slate-500">{asn.assignmentCode}</span>
                {asn.status === 'ACTIVE' ? (
                  <Badge variant="neutral" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]">
                    Active
                  </Badge>
                ) : (
                  <Badge variant="neutral" className="bg-slate-100 text-slate-600 border-slate-200 text-[10px]">
                    Closed
                  </Badge>
                )}
              </div>

              <h3 className="font-bold text-sm text-slate-900 line-clamp-2">{asn.title}</h3>

              <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">{asn.description}</p>
            </div>

            <div className="space-y-3 pt-3 border-t border-slate-100 text-xs text-slate-500">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1 font-medium text-slate-700">
                  <Users className="w-3.5 h-3.5 text-slate-400" />
                  {asn.gradeSection}
                </span>
                <span className="font-mono font-bold text-slate-900">Max: {asn.maxScore} Pts</span>
              </div>

              <div className="flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  Due: {asn.dueDate}
                </span>
                <span className="font-semibold text-emerald-700">
                  {asn.submissionCount} / {asn.totalStudents} Submitted
                </span>
              </div>

              <Link
                href="/teacher/submissions"
                className="w-full inline-flex items-center justify-center py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 transition-colors"
              >
                View Submissions
              </Link>
            </div>
          </Card>
        ))}
      </div>

      {/* Create Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="bg-white p-6 max-w-lg w-full space-y-4 shadow-xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 font-serif">Create Coursework Assignment</h3>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Assignment Title</label>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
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
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Subject</label>
                  <input
                    type="text"
                    value={formData.subject}
                    onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Max Score (Points)</label>
                  <input
                    type="number"
                    value={formData.maxScore}
                    onChange={(e) => setFormData({ ...formData, maxScore: Number(e.target.value) })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={formData.dueDate}
                    onChange={(e) => setFormData({ ...formData, dueDate: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Instructions & Rubric</label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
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
                  Publish Assignment
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
