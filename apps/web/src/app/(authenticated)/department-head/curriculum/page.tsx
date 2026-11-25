'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  ArrowLeft,
  CheckCircle,
  Clock,
  AlertTriangle,
  Award,
  Layers,
  Edit2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useDeptHeadStore } from '@/lib/use-depthead-store';

export default function CurriculumSyllabiPage() {
  const { syllabi, updateSyllabusCoverage } = useDeptHeadStore();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [unitsInput, setUnitsInput] = useState(4);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleUpdate = () => {
    if (!selectedId) return;
    updateSyllabusCoverage(selectedId, unitsInput);
    setSelectedId(null);
    setFeedback('This action is not connected to a live service. No pacing record was saved.');
    setTimeout(() => setFeedback(null), 4000);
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
              Curriculum Syllabi & Pacing Guides
            </h1>
            <Badge variant="neutral" className="bg-emerald-50 text-emerald-900 border-emerald-200 text-xs">
              MOD-06 Standards
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Department-wide syllabus coverage tracking aligned with the Ethiopian Ministry of Education curriculum framework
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

      {/* Syllabi Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {syllabi.map((syl) => (
          <Card key={syl.id} className="p-5 border-slate-200 bg-white space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <span className="font-mono text-xs font-bold text-slate-500">{syl.syllabusCode}</span>
                <h3 className="font-bold text-base text-slate-900 font-serif mt-0.5">
                  {syl.subject} · {syl.gradeLevel}
                </h3>
                <div className="text-xs text-slate-500 mt-0.5">Lead: {syl.leadInstructor}</div>
              </div>

              {syl.status === 'ON_TRACK' && (
                <Badge variant="neutral" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-xs">
                  On Track
                </Badge>
              )}
              {syl.status === 'BEHIND_SCHEDULE' && (
                <Badge variant="neutral" className="bg-amber-50 text-amber-800 border-amber-200 text-xs">
                  Behind Schedule
                </Badge>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Curriculum Pacing Progress</span>
                <span className="font-mono">{syl.coveragePct}% ({syl.completedUnits} of {syl.totalUnits} Units)</span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    syl.coveragePct >= 50 ? 'bg-emerald-600' : 'bg-amber-500'
                  }`}
                  style={{ width: `${syl.coveragePct}%` }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-500">
              <span className="font-mono text-[11px] text-slate-400">Framework: {syl.moeFrameworkVersion}</span>
              <button
                onClick={() => {
                  setSelectedId(syl.id);
                  setUnitsInput(syl.completedUnits);
                }}
                className="inline-flex items-center gap-1 font-semibold text-stitch-primary hover:underline"
              >
                <Edit2 className="w-3.5 h-3.5" />
                Update Units
              </button>
            </div>
          </Card>
        ))}
      </div>

      {/* Modal */}
      {selectedId && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="bg-white p-6 max-w-sm w-full space-y-4 shadow-xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 font-serif">Update Completed Syllabus Units</h3>
              <button onClick={() => setSelectedId(null)} className="text-slate-400 hover:text-slate-600 font-bold">
                ×
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Completed Instructional Units (Count)
              </label>
              <input
                type="number"
                min={0}
                max={15}
                value={unitsInput}
                onChange={(e) => setUnitsInput(Number(e.target.value))}
                className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleUpdate}
                className="px-4 py-1.5 rounded-lg bg-stitch-primary text-white text-xs font-semibold hover:bg-stitch-primary-700"
              >
                Save Progress
              </button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
