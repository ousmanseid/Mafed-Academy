'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  FileSpreadsheet,
  CheckCircle,
  XCircle,
  Clock,
  ArrowLeft,
  Search,
  Filter,
  User,
  BookOpen,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useDeptHeadStore } from '@/lib/use-depthead-store';

export default function LessonPlanReviewsPage() {
  const { lessonPlanReviews, reviewLessonPlan } = useDeptHeadStore();

  const [search, setSearch] = useState('');
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [feedbackNotes, setFeedbackNotes] = useState('');
  const [decision, setDecision] = useState<'APPROVED' | 'NEEDS_REVISION'>('APPROVED');
  const [toast, setToast] = useState<string | null>(null);

  const filtered = lessonPlanReviews.filter((p) => {
    return (
      p.instructorName.toLowerCase().includes(search.toLowerCase()) ||
      p.subject.toLowerCase().includes(search.toLowerCase()) ||
      p.topic.toLowerCase().includes(search.toLowerCase()) ||
      p.lessonPlanCode.toLowerCase().includes(search.toLowerCase())
    );
  });

  const handleOpenReview = (id: string, dec: 'APPROVED' | 'NEEDS_REVISION') => {
    setSelectedPlanId(id);
    setDecision(dec);
    setFeedbackNotes(
      dec === 'APPROVED'
        ? 'Pedagogical objectives match Ethiopian MOE curriculum standard. Approved for instruction.'
        : 'Please elaborate on laboratory safety precautions and differentiated learning support.'
    );
  };

  const handleConfirmReview = () => {
    if (!selectedPlanId) return;
    reviewLessonPlan(selectedPlanId, decision, feedbackNotes);
    setSelectedPlanId(null);
    setToast(`Lesson plan ${selectedPlanId}: this action is not connected to a live service. No review was recorded.`);
    setTimeout(() => setToast(null), 4000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/department-head" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Lesson Plan Quality Reviews
            </h1>
            <Badge variant="neutral" className="bg-blue-50 text-blue-900 border-blue-200 text-xs">
              MOD-06 Inspection
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Weekly review and certification of secondary faculty lesson plans and instructional scaffolding
          </p>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search instructor, subject, or code..."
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

      {/* Table */}
      <Card className="p-5 border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Plan Code</th>
                <th className="py-2.5 px-3">Instructor</th>
                <th className="py-2.5 px-3">Subject / Section</th>
                <th className="py-2.5 px-3 text-center">Week #</th>
                <th className="py-2.5 px-3">Lesson Topic</th>
                <th className="py-2.5 px-3">Submitted At</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Review Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((plan) => (
                <tr key={plan.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-slate-900">
                    {plan.lessonPlanCode}
                  </td>
                  <td className="py-3 px-3 font-semibold text-slate-800">
                    {plan.instructorName}
                  </td>
                  <td className="py-3 px-3">
                    {plan.subject} ({plan.gradeSection})
                  </td>
                  <td className="py-3 px-3 text-center font-mono">Week {plan.weekNumber}</td>
                  <td className="py-3 px-3 max-w-[220px] truncate text-slate-700 font-medium">
                    {plan.topic}
                  </td>
                  <td className="py-3 px-3 text-slate-500">{plan.submittedAt}</td>
                  <td className="py-3 px-3">
                    {plan.status === 'APPROVED' && (
                      <Badge variant="neutral" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]">
                        Approved
                      </Badge>
                    )}
                    {plan.status === 'PENDING_REVIEW' && (
                      <Badge variant="neutral" className="bg-amber-50 text-amber-800 border-amber-200 text-[10px]">
                        Pending Review
                      </Badge>
                    )}
                    {plan.status === 'NEEDS_REVISION' && (
                      <Badge variant="neutral" className="bg-red-50 text-red-800 border-red-200 text-[10px]">
                        Needs Revision
                      </Badge>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right">
                    {plan.status === 'PENDING_REVIEW' ? (
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleOpenReview(plan.id, 'APPROVED')}
                          className="px-2.5 py-1 bg-emerald-600 text-white rounded font-medium text-[10px] hover:bg-emerald-700 transition-colors"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => handleOpenReview(plan.id, 'NEEDS_REVISION')}
                          className="px-2 py-1 bg-amber-100 text-amber-800 rounded font-medium text-[10px] hover:bg-amber-200 transition-colors"
                        >
                          Revise
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-400 font-mono">On record</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Review Modal */}
      {selectedPlanId && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="bg-white p-6 max-w-md w-full space-y-4 shadow-xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 font-serif">
                {decision === 'APPROVED' ? 'Approve Weekly Lesson Plan' : 'Request Lesson Plan Revision'}
              </h3>
              <button onClick={() => setSelectedPlanId(null)} className="text-slate-400 hover:text-slate-600 font-bold">
                ×
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <p className="text-slate-600">
                Plan Code: <strong className="font-mono">{selectedPlanId}</strong>
              </p>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Department Head Feedback & Pedagogical Guidance
                </label>
                <textarea
                  value={feedbackNotes}
                  onChange={(e) => setFeedbackNotes(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg h-24"
                  required
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSelectedPlanId(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReview}
                className={`px-4 py-1.5 rounded-lg text-white text-xs font-semibold ${
                  decision === 'APPROVED'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                {decision === 'APPROVED' ? 'Certify Lesson Plan' : 'Send Revision Notes'}
              </button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
