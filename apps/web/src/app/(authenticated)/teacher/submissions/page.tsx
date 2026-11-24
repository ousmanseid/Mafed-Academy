'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle,
  FileText,
  Search,
  ArrowLeft,
  Clock,
  User,
  Download,
  Save,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useTeacherStore } from '@/lib/use-teacher-store';

export default function SubmissionsGradingPage() {
  const { submissions, gradeSubmission } = useTeacherStore();

  const [search, setSearch] = useState('');
  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);
  const [gradeInput, setGradeInput] = useState(19);
  const [feedbackInput, setFeedbackInput] = useState('Excellent analytical derivation.');
  const [toast, setToast] = useState<string | null>(null);

  const filtered = submissions.filter((s) => {
    return (
      s.studentName.toLowerCase().includes(search.toLowerCase()) ||
      s.studentCode.toLowerCase().includes(search.toLowerCase()) ||
      s.assignmentCode.toLowerCase().includes(search.toLowerCase())
    );
  });

  const handleOpenGrading = (id: string, currentGrade?: number, currentFb?: string) => {
    setSelectedSubId(id);
    setGradeInput(currentGrade || 18);
    setFeedbackInput(currentFb || 'Good work on derivations.');
  };

  const handleConfirmGrade = () => {
    if (!selectedSubId) return;
    gradeSubmission(selectedSubId, gradeInput, feedbackInput);
    setSelectedSubId(null);
    setToast('Student submission recorded locally as evaluated (not connected to a live service).');
    setTimeout(() => setToast(null), 4000);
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
              Coursework Submissions Grading
            </h1>
            <Badge variant="neutral" className="bg-emerald-50 text-emerald-900 border-emerald-200 text-xs">
              MOD-07 Evaluation
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Review uploaded student coursework files, enter numerical marks, and provide qualitative feedback
          </p>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search student or assignment..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-stitch-primary w-64"
          />
        </div>
      </div>

      {/* Toast Feedback */}
      {toast && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            <span>{toast}</span>
          </div>
          <button onClick={() => setToast(null)} className="text-slate-400 hover:text-slate-600 font-bold">
            ×
          </button>
        </div>
      )}

      {/* Submissions Table */}
      <Card className="p-5 border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Student Name</th>
                <th className="py-2.5 px-3">Assignment Code</th>
                <th className="py-2.5 px-3">Submission File</th>
                <th className="py-2.5 px-3">Submitted At</th>
                <th className="py-2.5 px-3">Score</th>
                <th className="py-2.5 px-3">Teacher Feedback</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((sub) => (
                <tr key={sub.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-800">{sub.studentName}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{sub.studentCode}</div>
                  </td>
                  <td className="py-3 px-3 font-mono font-bold text-slate-700">
                    {sub.assignmentCode}
                  </td>
                  <td className="py-3 px-3">
                    <span className="inline-flex items-center gap-1 text-blue-700 font-medium hover:underline cursor-pointer">
                      <FileText className="w-3.5 h-3.5" />
                      {sub.fileName}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-slate-500">{sub.submittedAt}</td>
                  <td className="py-3 px-3 font-mono font-bold text-slate-900">
                    {sub.grade !== undefined ? (
                      <span className="text-emerald-700">{sub.grade} Pts</span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="py-3 px-3 max-w-[200px] truncate text-slate-600">
                    {sub.feedback || 'Pending evaluation.'}
                  </td>
                  <td className="py-3 px-3">
                    {sub.status === 'GRADED' ? (
                      <Badge variant="neutral" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]">
                        Graded
                      </Badge>
                    ) : (
                      <Badge variant="neutral" className="bg-amber-50 text-amber-800 border-amber-200 text-[10px]">
                        Pending Review
                      </Badge>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right">
                    <button
                      onClick={() => handleOpenGrading(sub.id, sub.grade, sub.feedback)}
                      className="px-2.5 py-1 bg-stitch-primary text-white rounded text-[11px] font-semibold hover:bg-stitch-primary-700 transition-colors"
                    >
                      {sub.status === 'GRADED' ? 'Edit Grade' : 'Grade'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Grade Submission Modal */}
      {selectedSubId && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="bg-white p-6 max-w-md w-full space-y-4 shadow-xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 font-serif">Evaluate Student Submission</h3>
              <button onClick={() => setSelectedSubId(null)} className="text-slate-400 hover:text-slate-600 font-bold">
                ×
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Numerical Grade (Max 20)</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={gradeInput}
                  onChange={(e) => setGradeInput(Number(e.target.value))}
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Qualitative Feedback</label>
                <textarea
                  value={feedbackInput}
                  onChange={(e) => setFeedbackInput(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg h-24"
                  placeholder="Provide constructive guidance on mathematical derivation, clarity, and precision..."
                  required
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSelectedSubId(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmGrade}
                className="px-4 py-1.5 rounded-lg bg-stitch-primary text-white hover:bg-stitch-primary-700 text-xs font-semibold"
              >
                Save Evaluation
              </button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
