'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle,
  XCircle,
  Clock,
  ArrowLeft,
  Shield,
  Search,
  Filter,
  FileCheck,
  AlertTriangle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useDeptHeadStore } from '@/lib/use-depthead-store';

export default function MarkModerationDocketPage() {
  const { moderationBatches, moderateBatch } = useDeptHeadStore();

  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [notesInput, setNotesInput] = useState('');
  const [decisionType, setDecisionType] = useState<'VERIFIED' | 'RETURNED_FOR_REVISION'>('VERIFIED');
  const [feedback, setFeedback] = useState<string | null>(null);

  const filtered = moderationBatches.filter((b) => {
    const matchesSearch =
      b.batchCode.toLowerCase().includes(search.toLowerCase()) ||
      b.courseTitle.toLowerCase().includes(search.toLowerCase()) ||
      b.instructorName.toLowerCase().includes(search.toLowerCase()) ||
      b.gradeSection.toLowerCase().includes(search.toLowerCase());

    if (filterStatus === 'ALL') return matchesSearch;
    return matchesSearch && b.status === filterStatus;
  });

  const handleOpenModal = (id: string, decision: 'VERIFIED' | 'RETURNED_FOR_REVISION') => {
    setSelectedBatchId(id);
    setDecisionType(decision);
    setNotesInput(
      decision === 'VERIFIED'
        ? 'Normal Gaussian mark distribution verified. Formative continuous assessment complies with 20% weighting.'
        : 'Discrepancy detected in final examination weighting. Please adjust scores to comply with MOE standard.'
    );
  };

  const handleConfirmDecision = () => {
    if (!selectedBatchId) return;
    moderateBatch(selectedBatchId, decisionType, notesInput);
    setSelectedBatchId(null);
    setFeedback(`Batch ${selectedBatchId}: this action is not connected to a live service. No moderation decision was recorded.`);
    setTimeout(() => setFeedback(null), 5000);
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
              Assessment Mark Batch Moderation Docket
            </h1>
            <Badge variant="neutral" className="bg-purple-50 text-purple-900 border-purple-200 text-xs">
              Rule BR-005 / WF-06
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Official department moderation review for sealed teacher Continuous Assessment submissions
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search batch or instructor..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-stitch-primary w-56"
            />
          </div>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING_MODERATION">Pending Review</option>
            <option value="VERIFIED">Verified & Passed</option>
            <option value="RETURNED_FOR_REVISION">Returned for Revision</option>
          </select>
        </div>
      </div>

      {/* Authority Rule Notice */}
      <div className="p-4 rounded-xl bg-purple-50/80 border border-purple-200 text-purple-900 text-xs flex items-start gap-3">
        <Shield className="w-5 h-5 text-purple-700 shrink-0 mt-0.5" />
        <div>
          <div className="font-bold text-sm text-purple-950">Statutory Department Moderation Duty (WF-06, BR-005)</div>
          <p className="mt-0.5 leading-relaxed text-purple-900">
            Under business rule <strong>BR-005</strong>, raw mark batches submitted by subject teachers are sealed from 
            subsequent teacher tampering. The Department Head verifies statistical spread, standard deviation, and adherence 
            to formative/summative weighting. Verified batches proceed to the Head of Grade (`ACT-10`) and Registrar (`ACT-04`) 
            for final report card compilation.
          </p>
        </div>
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

      {/* Table */}
      <Card className="p-5 border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Batch Code</th>
                <th className="py-2.5 px-3">Subject / Course</th>
                <th className="py-2.5 px-3">Section</th>
                <th className="py-2.5 px-3">Instructor</th>
                <th className="py-2.5 px-3 text-center">Students</th>
                <th className="py-2.5 px-3 text-center">Avg Mark</th>
                <th className="py-2.5 px-3 text-center">Pass Rate</th>
                <th className="py-2.5 px-3">Moderation Notes</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-slate-900">{b.batchCode}</td>
                  <td className="py-3 px-3 font-semibold text-slate-800">{b.courseTitle}</td>
                  <td className="py-3 px-3">{b.gradeSection}</td>
                  <td className="py-3 px-3">{b.instructorName}</td>
                  <td className="py-3 px-3 text-center font-mono">{b.studentCount}</td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-slate-900">
                    {b.averageScore}%
                  </td>
                  <td className="py-3 px-3 text-center font-mono font-semibold text-emerald-700">
                    {b.passRatePct}%
                  </td>
                  <td className="py-3 px-3 max-w-[200px] truncate text-slate-500">
                    {b.moderatorNotes || 'Pending initial review.'}
                  </td>
                  <td className="py-3 px-3">
                    {b.status === 'PENDING_MODERATION' && (
                      <Badge variant="neutral" className="bg-amber-50 text-amber-800 border-amber-200 text-[10px]">
                        Pending Review
                      </Badge>
                    )}
                    {b.status === 'VERIFIED' && (
                      <Badge variant="neutral" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]">
                        Verified & Passed
                      </Badge>
                    )}
                    {b.status === 'RETURNED_FOR_REVISION' && (
                      <Badge variant="neutral" className="bg-red-50 text-red-800 border-red-200 text-[10px]">
                        Returned
                      </Badge>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right">
                    {b.status === 'PENDING_MODERATION' ? (
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleOpenModal(b.id, 'VERIFIED')}
                          className="px-2.5 py-1 bg-emerald-600 text-white rounded font-medium text-[10px] hover:bg-emerald-700 transition-colors"
                        >
                          Verify
                        </button>
                        <button
                          onClick={() => handleOpenModal(b.id, 'RETURNED_FOR_REVISION')}
                          className="px-2 py-1 bg-red-100 text-red-700 rounded font-medium text-[10px] hover:bg-red-200 transition-colors"
                        >
                          Return
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-400 font-mono">Audited</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Moderation Decision Modal */}
      {selectedBatchId && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="bg-white p-6 max-w-md w-full space-y-4 shadow-xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 font-serif">
                {decisionType === 'VERIFIED' ? 'Certify Mark Batch' : 'Return Batch for Revision'}
              </h3>
              <button onClick={() => setSelectedBatchId(null)} className="text-slate-400 hover:text-slate-600 font-bold">
                ×
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <p className="text-slate-600">
                Batch Reference: <strong className="font-mono">{selectedBatchId}</strong>
              </p>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Department Head Moderation Findings & Notes (BR-005)
                </label>
                <textarea
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg h-24"
                  required
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSelectedBatchId(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDecision}
                className={`px-4 py-1.5 rounded-lg text-white text-xs font-semibold ${
                  decisionType === 'VERIFIED'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                {decisionType === 'VERIFIED' ? 'Certify & Forward to Grade Head' : 'Return to Instructor'}
              </button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
