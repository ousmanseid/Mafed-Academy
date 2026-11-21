'use client';

import React, { useState } from 'react';
import {
  Award,
  CheckCircle,
  Clock,
  Printer,
  HelpCircle,
  FileText,
  ShieldCheck,
  TrendingUp,
  AlertCircle,
  User,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useStudentStore } from '@/lib/use-student-store';

export default function StudentResultsPage() {
  const { results, termGpa, profile, submitResultCorrectionRequest } = useStudentStore();

  // Appeal Modal State
  const [appealModalOpen, setAppealModalOpen] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState(results[0]?.subjectName || '');
  const [appealReason, setAppealReason] = useState('');
  const [appealSuccess, setAppealSuccess] = useState(false);

  const totalCredits = results.reduce((sum, r) => sum + r.credits, 0);

  const handleAppealSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSubject || !appealReason) return;

    const matched = results.find((r) => r.subjectName === selectedSubject);
    const code = matched ? matched.subjectCode : 'GEN';
    submitResultCorrectionRequest(selectedSubject, code, appealReason);
    setAppealSuccess(true);
    setTimeout(() => {
      setAppealSuccess(false);
      setAppealModalOpen(false);
      setAppealReason('');
    }, 1800);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Award className="w-4 h-4 text-stitch-gold" />
            <span>Academic Performance & Published Report Card · MOD-09, IC-05</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Official Semester I Academic Results
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Grade {profile.grade} · Section {profile.section} · {profile.stream} · Academic Year: {profile.academicYear}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={() => setAppealModalOpen(true)}
            variant="outline"
            className="text-xs font-bold border-slate-300"
          >
            <HelpCircle className="w-4 h-4 mr-1 text-slate-600" />
            Request Grade Review Appeal
          </Button>

          <Button
            onClick={handlePrint}
            className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 shadow-xs"
          >
            <Printer className="w-4 h-4 mr-1.5" />
            Print Report Card
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_11}
        customNotice="Dual-Certified Official Marks: Grades are sealed and published jointly by the Academic Department Head and Registrar Office. Formal re-marking appeals must be lodged within 10 calendar days of publication."
      />

      {/* Highlights / GPA Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Semester I GPA</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-slate-900 font-heading">{termGpa}</span>
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
              High Honors
            </span>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Scale: 4.00 Max Point
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Credit Hours</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-slate-900 font-heading">{totalCredits}</span>
            <span className="text-xs font-bold text-stitch-primary bg-stitch-surface px-2.5 py-0.5 rounded-full border border-stitch-border">
              STEM Stream
            </span>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            7 Academic Subjects
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Class Standing</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-slate-900 font-heading">Rank #2</span>
            <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200">
              Top 5%
            </span>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Cohort: Section 11-A (38 Scholars)
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Publication Status</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-xl font-extrabold text-emerald-600 font-heading">Sealed</span>
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
              Official
            </span>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Dual Sign-off: Dept Head & Registrar
          </div>
        </Card>
      </div>

      {/* Official Results Table */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-stitch-primary" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Certified Continuous Assessment Breakdown</h3>
              <p className="text-xs text-slate-500">Weighting: Assignment (20%), Midterm (30%), Final Exam (50%) = 100%</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
            <CheckCircle className="w-3.5 h-3.5" />
            All Marks Published
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Subject & Code</th>
                <th className="py-2.5 px-3">Instructor</th>
                <th className="py-2.5 px-3">Credits</th>
                <th className="py-2.5 px-3">Assign (20)</th>
                <th className="py-2.5 px-3">Midterm (30)</th>
                <th className="py-2.5 px-3">Final (50)</th>
                <th className="py-2.5 px-3 font-bold text-slate-900">Total (100)</th>
                <th className="py-2.5 px-3">Grade</th>
                <th className="py-2.5 px-3">GPA Point</th>
                <th className="py-2.5 px-3 text-right">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {results.map((r) => (
                <tr key={r.subjectCode} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3.5 px-3">
                    <span className="font-bold text-slate-900 block">{r.subjectName}</span>
                    <span className="text-[10px] font-mono text-slate-400 block">{r.subjectCode}</span>
                  </td>
                  <td className="py-3.5 px-3 text-slate-600">{r.teacherName}</td>
                  <td className="py-3.5 px-3 font-mono font-semibold">{r.credits}</td>
                  <td className="py-3.5 px-3 font-mono text-slate-700">{r.assignmentScore}</td>
                  <td className="py-3.5 px-3 font-mono text-slate-700">{r.midtermScore}</td>
                  <td className="py-3.5 px-3 font-mono text-slate-700">{r.finalExamScore}</td>
                  <td className="py-3.5 px-3 font-mono font-bold text-slate-900 text-sm">
                    {r.totalScore}
                  </td>
                  <td className="py-3.5 px-3">
                    <span className="px-2 py-0.5 rounded text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {r.gradeLetter}
                    </span>
                  </td>
                  <td className="py-3.5 px-3 font-mono font-bold text-slate-700">{r.gpaPoint.toFixed(1)}</td>
                  <td className="py-3.5 px-3 text-right">
                    <span className="text-[11px] font-medium text-slate-600">{r.remarks}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Institutional Grading Scale Reference */}
      <Card className="p-6 bg-white border-stitch-border">
        <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
          <FileText className="w-4 h-4 text-stitch-gold-700" />
          Institutional Secondary Grading Scale (Ethiopian MoE Standard)
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-center">
            <span className="text-base font-extrabold text-emerald-700 font-heading block">A+</span>
            <span className="text-slate-600 font-bold block">90 – 100%</span>
            <span className="text-[10px] text-slate-400 block">4.0 GPA · Excellent</span>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-center">
            <span className="text-base font-extrabold text-emerald-600 font-heading block">A</span>
            <span className="text-slate-600 font-bold block">85 – 89%</span>
            <span className="text-[10px] text-slate-400 block">4.0 GPA · Very Good</span>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-center">
            <span className="text-base font-extrabold text-blue-600 font-heading block">B+</span>
            <span className="text-slate-600 font-bold block">80 – 84%</span>
            <span className="text-[10px] text-slate-400 block">3.5 GPA · Good</span>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-center">
            <span className="text-base font-extrabold text-blue-500 font-heading block">B</span>
            <span className="text-slate-600 font-bold block">75 – 79%</span>
            <span className="text-[10px] text-slate-400 block">3.0 GPA · Above Average</span>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-center">
            <span className="text-base font-extrabold text-amber-600 font-heading block">C</span>
            <span className="text-slate-600 font-bold block">60 – 74%</span>
            <span className="text-[10px] text-slate-400 block">2.0 GPA · Satisfactory</span>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-center">
            <span className="text-base font-extrabold text-red-600 font-heading block">F</span>
            <span className="text-slate-600 font-bold block">&lt; 60%</span>
            <span className="text-[10px] text-slate-400 block">0.0 GPA · Unsatisfactory</span>
          </div>
        </div>
      </Card>

      {/* Grade Appeal Modal */}
      {appealModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-stitch-gold-700" />
                <h3 className="text-base font-bold text-slate-900">Request Grade Review Appeal</h3>
              </div>
              <button
                onClick={() => setAppealModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {appealSuccess ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">Appeal Lodged Successfully!</h4>
                <p className="text-xs text-slate-500">
                  Your re-marking request for <strong>{selectedSubject}</strong> has been assigned to the Academic Department Head and Moderation Committee.
                </p>
              </div>
            ) : (
              <form onSubmit={handleAppealSubmit} className="space-y-4 mt-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Select Target Subject
                  </label>
                  <select
                    value={selectedSubject}
                    onChange={(e) => setSelectedSubject(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  >
                    {results.map((r) => (
                      <option key={r.subjectCode} value={r.subjectName}>
                        {r.subjectName} ({r.subjectCode}) · Current: {r.totalScore} ({r.gradeLetter})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Grievance Justification & Discrepancy Detail
                  </label>
                  <textarea
                    rows={4}
                    value={appealReason}
                    onChange={(e) => setAppealReason(e.target.value)}
                    required
                    placeholder="Specify whether the discrepancy is in Assignment, Midterm, or Final Exam paper, with specific question numbers..."
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAppealModalOpen(false)}
                    className="text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    Submit Formal Appeal
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
