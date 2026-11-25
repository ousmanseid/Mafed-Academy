'use client';

import React, { useState } from 'react';
import {
  Award,
  CheckCircle,
  Clock,
  Printer,
  FileText,
  ShieldCheck,
  HelpCircle,
  Lock,
  ArrowRight,
  TrendingUp,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useParentStore } from '@/lib/use-parent-store';

export default function ParentResultsPage() {
  const {
    activeWard,
    activeResults,
    isAcademicAccessAllowed,
    createParentRequest,
  } = useParentStore();

  const [inquiryModalOpen, setInquiryModalOpen] = useState(false);
  const [targetSubject, setTargetSubject] = useState(activeResults[0]?.subjectName || '');
  const [inquiryNotes, setInquiryNotes] = useState('');
  const [inquirySuccess, setInquirySuccess] = useState<string | null>(null);

  const totalCredits = activeResults.reduce((sum, r) => sum + r.credits, 0);

  const handleInquirySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inquiryNotes) return;

    const ticketNo = createParentRequest(
      activeWard.studentCode,
      'Academic Inquiry',
      'MEDIUM',
      `Academic Review Inquiry for ${activeWard.fullName} (${targetSubject || 'Continuous Assessment'})`,
      inquiryNotes
    );
    setInquirySuccess(ticketNo);
    setTimeout(() => {
      setInquirySuccess(null);
      setInquiryModalOpen(false);
      setInquiryNotes('');
    }, 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  if (!isAcademicAccessAllowed) {
    return (
      <div className="space-y-6 max-w-7xl mx-auto pb-12">
        <Card className="p-8 bg-amber-50/60 border-2 border-dashed border-amber-300 rounded-2xl text-center space-y-3">
          <Lock className="w-10 h-10 text-amber-700 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900 font-heading">
            Academic Performance Records Restricted (IC-04)
          </h2>
          <p className="text-xs text-amber-800 max-w-lg mx-auto">
            Under MAFED institutional data access policy IC-04, published academic report cards and examination marks are protected until guardianship documents for <strong>{activeWard.fullName}</strong> are verified by the Registrar Office.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Award className="w-4 h-4 text-stitch-gold" />
            <span>Dual-Certified Term Report Cards · MOD-09, IC-05</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Academic Report for {activeWard.fullName}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {activeWard.grade} · {activeWard.section} · {activeWard.stream} · Campus: {activeWard.campus}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={() => setInquiryModalOpen(true)}
            variant="outline"
            className="text-xs font-bold border-slate-300"
          >
            <HelpCircle className="w-4 h-4 mr-1 text-slate-600" />
            Inquire About Marks
          </Button>

          <Button
            onClick={handlePrint}
            className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 shadow-xs"
          >
            <Printer className="w-4 h-4 mr-1.5" />
            Print Official Report Card
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_12}
        customNotice="Parent Grade Inspection: Displays final published results dual-certified by the Academic Department Head and Registrar. Unapproved drafts and raw teacher moderation spreadsheets are strictly hidden."
      />

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Semester I Average</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-slate-900 font-heading">
              {activeResults.length > 0
                ? `${(activeResults.reduce((s, r) => s + Number(r.totalScore || 0), 0) / activeResults.length).toFixed(1)}%`
                : '0.0%'}
            </span>
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
              Numerical Scale
            </span>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Total Score Evaluation (/100%)
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Cohort Standing</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              {activeWard.cohortRank.split(' ')[0]} {activeWard.cohortRank.split(' ')[1]}
            </span>
            <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200">
              Top Tier
            </span>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            {activeWard.cohortRank}
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Credit Hours</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-3xl font-extrabold text-slate-900 font-heading">{totalCredits}</span>
            <span className="text-xs font-bold text-stitch-primary bg-stitch-surface px-2.5 py-0.5 rounded-full border border-stitch-border">
              {activeWard.stream.split(' ')[0]}
            </span>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            {activeResults.length} Enrolled Courses
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Publication Status</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-xl font-extrabold text-emerald-600 font-heading">Certified</span>
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
              Official
            </span>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Dual Sign-off: Dept Head &amp; Registrar
          </div>
        </Card>
      </div>

      {/* Official Results Breakdown Table */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-stitch-primary" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Certified Continuous Assessment Breakdown</h3>
              <p className="text-xs text-slate-500">Assignment (20%), Midterm (30%), Final Exam (50%) = 100%</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
            <CheckCircle className="w-3.5 h-3.5" />
            Official &amp; Published
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Subject &amp; Code</th>
                <th className="py-2.5 px-3">Instructor</th>
                <th className="py-2.5 px-3">Credits</th>
                <th className="py-2.5 px-3">Assign (20)</th>
                <th className="py-2.5 px-3">Midterm (30)</th>
                <th className="py-2.5 px-3">Final (50)</th>
                <th className="py-2.5 px-3 font-bold text-slate-900">Total (100)</th>
                <th className="py-2.5 px-3">Percentage</th>
                <th className="py-2.5 px-3 text-right">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeResults.map((r) => (
                <tr key={r.subjectCode} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 font-bold text-slate-900">
                    {r.subjectName}
                    <span className="block text-[10px] font-mono text-slate-400">{r.subjectCode}</span>
                  </td>
                  <td className="py-3 px-3 text-slate-600">{r.teacherName}</td>
                  <td className="py-3 px-3 font-mono font-semibold">{r.credits}</td>
                  <td className="py-3 px-3 font-mono text-slate-700">{r.assignmentScore}</td>
                  <td className="py-3 px-3 font-mono text-slate-700">{r.midtermScore}</td>
                  <td className="py-3 px-3 font-mono text-slate-700">{r.finalExamScore}</td>
                  <td className="py-3 px-3 font-mono font-bold text-slate-900 text-sm">
                    {r.totalScore}
                  </td>
                  <td className="py-3 px-3">
                    <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {r.totalScore}%
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right text-slate-600">{r.remarks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Inquiry Modal */}
      {inquiryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-stitch-gold-700" />
                <h3 className="text-base font-bold text-slate-900">
                  Inquire About Academic Marks for {activeWard.fullName}
                </h3>
              </div>
              <button
                onClick={() => setInquiryModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {inquirySuccess ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">Academic Inquiry Logged!</h4>
                <p className="text-xs text-slate-500">
                  Ticket <strong className="font-mono text-slate-800">{inquirySuccess}</strong> routed to the Academic Vice Principal and subject department.
                </p>
              </div>
            ) : (
              <form onSubmit={handleInquirySubmit} className="space-y-4 mt-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Subject
                  </label>
                  <select
                    value={targetSubject}
                    onChange={(e) => setTargetSubject(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  >
                    {activeResults.map((r) => (
                      <option key={r.subjectCode} value={r.subjectName}>
                        {r.subjectName} ({r.subjectCode}) · Total: {r.totalScore}/100 ({r.totalScore}%)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Inquiry Notes &amp; Specific Questions
                  </label>
                  <textarea
                    rows={4}
                    value={inquiryNotes}
                    onChange={(e) => setInquiryNotes(e.target.value)}
                    required
                    placeholder="Provide details regarding continuous assessment assignments, midterm breakdown, or request teacher feedback..."
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setInquiryModalOpen(false)}
                    className="text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    Submit Academic Inquiry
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
