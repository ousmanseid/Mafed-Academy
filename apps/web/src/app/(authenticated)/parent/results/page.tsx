'use client';

import React, { useState } from 'react';
import {
  Award,
  CheckCircle,
  Printer,
  ShieldCheck,
  HelpCircle,
  Lock,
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

  const [selectedYearIdx, setSelectedYearIdx] = useState(0);
  const [activeSemesterTab, setActiveSemesterTab] = useState<'SEMESTER_1' | 'SEMESTER_2' | 'ANNUAL_SUMMARY'>('SEMESTER_1');

  const [inquiryModalOpen, setInquiryModalOpen] = useState(false);
  const [inquiryNotes, setInquiryNotes] = useState('');
  const [inquirySuccess, setInquirySuccess] = useState<string | null>(null);

  if (!isAcademicAccessAllowed) {
    return (
      <div className="space-y-6 max-w-7xl mx-auto pb-12">
        <Card className="p-8 bg-amber-50/60 border-2 border-dashed border-amber-300 rounded-2xl text-center space-y-3">
          <Lock className="w-10 h-10 text-amber-700 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900 font-heading">
            Academic Performance Records Restricted (IC-04)
          </h2>
          <p className="text-xs text-amber-800 max-w-lg mx-auto">
            Under MAFED institutional data access policy IC-04, published numerical report cards are protected until guardianship documents for{' '}
            <strong>{activeWard.fullName || 'this student'}</strong> are verified by the Registrar Office.
          </p>
        </Card>
      </div>
    );
  }

  const activeGroup = activeResults[selectedYearIdx] || activeResults[0] || null;
  const activeSemesterData =
    activeSemesterTab === 'SEMESTER_1'
      ? activeGroup?.semester1
      : activeSemesterTab === 'SEMESTER_2'
      ? activeGroup?.semester2
      : activeGroup?.annual;

  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inquiryNotes.trim()) return;
    const ticketNo = await createParentRequest(
      activeWard.studentCode,
      'Academic Inquiry',
      'MEDIUM',
      `Academic Review Inquiry for ${activeWard.fullName} (${activeGroup?.academicYear || ''})`,
      inquiryNotes.trim(),
    );
    setInquirySuccess(ticketNo);
    setTimeout(() => {
      setInquirySuccess(null);
      setInquiryModalOpen(false);
      setInquiryNotes('');
    }, 1500);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Award className="w-4 h-4 text-stitch-gold" />
            <span>Certified Numerical Academic Transcripts · ACT-12</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Numerical Results for {activeWard.fullName}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {activeWard.grade} · {activeWard.section} · Permanent ID: <span className="font-mono font-bold text-[#0C3B2E]">{activeWard.studentCode}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button onClick={() => setInquiryModalOpen(true)} variant="outline" className="text-xs font-bold">
            <HelpCircle className="w-4 h-4 mr-1" /> Inquire About Marks
          </Button>
          <Button onClick={() => window.print()} className="bg-stitch-primary text-white text-xs font-bold">
            <Printer className="w-4 h-4 mr-1.5" /> Print Report Card
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_12}
        customNotice="MAFED Numerical Grading Standard: Guardian Portal displays strictly numerical scores, variable maximum marks, percentages, totals, averages, and cohort ranks (no letter grades or GPA)."
      />

      {activeResults.length === 0 ? (
        <Card className="p-8 text-center text-xs text-slate-500">
          No numerical academic records have been published for {activeWard.fullName} yet.
        </Card>
      ) : (
        <div className="space-y-5">
          {/* Academic Year Selector */}
          <div className="flex flex-wrap gap-2">
            {activeResults.map((yr: any, idx: number) => (
              <button
                key={`${yr.academicYear}-${yr.gradeLevel}-${idx}`}
                type="button"
                onClick={() => setSelectedYearIdx(idx)}
                className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                  selectedYearIdx === idx
                    ? 'bg-[#0C3B2E] text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {yr.gradeLevel} ({yr.academicYear})
              </button>
            ))}
          </div>

          {/* Semester / Annual Tabs */}
          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 text-xs font-bold">
            {[
              { key: 'SEMESTER_1', label: 'Semester 1 Results' },
              { key: 'SEMESTER_2', label: 'Semester 2 Results' },
              { key: 'ANNUAL_SUMMARY', label: 'Annual Combined Summary' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveSemesterTab(tab.key as any)}
                className={`px-4 py-2 rounded-lg cursor-pointer ${
                  activeSemesterTab === tab.key
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeGroup && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card className="p-5 bg-white border-stitch-border">
                  <span className="text-[11px] font-bold text-slate-400 uppercase block">Total Marks</span>
                  <div className="text-2xl font-extrabold text-slate-900 font-mono mt-2">
                    {activeSemesterData
                      ? `${activeSemesterData.totalMarks} / ${activeSemesterData.maxTotalMarks}`
                      : 'Not Recorded'}
                  </div>
                </Card>

                <Card className="p-5 bg-white border-stitch-border">
                  <span className="text-[11px] font-bold text-slate-400 uppercase block">Average Percentage</span>
                  <div className="text-2xl font-extrabold text-[#0C3B2E] font-mono mt-2">
                    {activeSemesterData ? `${Number(activeSemesterData.average || 0).toFixed(1)}%` : '—'}
                  </div>
                </Card>

                <Card className="p-5 bg-white border-stitch-border">
                  <span className="text-[11px] font-bold text-slate-400 uppercase block">Cohort Class Rank</span>
                  <div className="text-2xl font-extrabold text-amber-700 font-mono mt-2">
                    {activeSemesterTab === 'ANNUAL_SUMMARY'
                      ? activeSemesterData?.annualRank
                        ? `#${activeSemesterData.annualRank} / ${activeSemesterData.cohortSize}`
                        : 'Unranked'
                      : activeSemesterData?.rank
                      ? `#${activeSemesterData.rank} / ${activeSemesterData.cohortSize}`
                      : 'Unranked'}
                  </div>
                </Card>

                <Card className="p-5 bg-white border-stitch-border">
                  <span className="text-[11px] font-bold text-slate-400 uppercase block">Promotion / Standing</span>
                  <div className="flex items-center gap-2 mt-2">
                    <span className="text-lg font-extrabold text-emerald-700">
                      {activeSemesterData?.promotionStatus ||
                        (Number(activeSemesterData?.average || 0) >= 50 ? 'Passing' : 'Pending')}
                    </span>
                    <CheckCircle className="w-5 h-5 text-emerald-600" />
                  </div>
                </Card>
              </div>

              <Card className="p-6 bg-white border-stitch-border">
                <div className="flex items-center gap-2 pb-4 border-b border-slate-100">
                  <ShieldCheck className="w-5 h-5 text-[#0C3B2E]" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {activeSemesterTab === 'ANNUAL_SUMMARY'
                        ? 'Annual Subject Averages (Sem 1 + Sem 2)'
                        : `${activeSemesterTab === 'SEMESTER_1' ? 'Semester 1' : 'Semester 2'} Numerical Subject Marks`}{' '}
                      — {activeGroup.gradeLevel} ({activeGroup.academicYear})
                    </h3>
                    <p className="text-xs text-slate-500">School: {activeGroup.schoolName || 'MAFED Academy'}</p>
                  </div>
                </div>

                {!activeSemesterData ? (
                  <p className="text-xs text-slate-400 italic py-6">No numerical scores recorded for this semester yet.</p>
                ) : activeSemesterTab === 'ANNUAL_SUMMARY' ? (
                  <div className="overflow-x-auto mt-4">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b text-[10px] uppercase text-slate-500">
                        <tr>
                          <th className="py-2.5 px-3">Subject</th>
                          <th className="py-2.5 px-3">Semester 1</th>
                          <th className="py-2.5 px-3">Semester 2</th>
                          <th className="py-2.5 px-3">Annual Average</th>
                          <th className="py-2.5 px-3 text-right">Max Marks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(activeSemesterData.subjects || []).map((s: any, idx: number) => (
                          <tr key={idx}>
                            <td className="py-3 px-3 font-bold text-slate-900">{s.subjectName}</td>
                            <td className="py-3 px-3 font-mono">{s.semester1Score ?? '—'}</td>
                            <td className="py-3 px-3 font-mono">{s.semester2Score ?? '—'}</td>
                            <td className="py-3 px-3 font-mono font-bold text-[#0C3B2E]">{s.annualAverage}</td>
                            <td className="py-3 px-3 font-mono text-right">{s.maxMarks || 100}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="overflow-x-auto mt-4">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b text-[10px] uppercase text-slate-500">
                        <tr>
                          <th className="py-2.5 px-3">Subject</th>
                          <th className="py-2.5 px-3">Numerical Score</th>
                          <th className="py-2.5 px-3">Max Marks</th>
                          <th className="py-2.5 px-3">Percentage</th>
                          <th className="py-2.5 px-3 text-right">Subject Rank</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(activeSemesterData.subjects || []).map((s: any, idx: number) => {
                          const maxM = Number(s.maxMarks || 100);
                          const pct = maxM > 0 ? Math.round((Number(s.score || 0) / maxM) * 1000) / 10 : 0;
                          return (
                            <tr key={idx}>
                              <td className="py-3 px-3 font-bold text-slate-900">{s.subjectName}</td>
                              <td className="py-3 px-3 font-mono font-bold text-slate-900">{s.score}</td>
                              <td className="py-3 px-3 font-mono text-slate-600">{maxM}</td>
                              <td className="py-3 px-3 font-mono font-bold text-[#0C3B2E]">{pct.toFixed(1)}%</td>
                              <td className="py-3 px-3 font-mono text-right">{s.rank ? `#${s.rank}` : '—'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </>
          )}
        </div>
      )}

      {inquiryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Inquire About Marks — {activeWard.fullName}</h3>
              <button onClick={() => setInquiryModalOpen(false)} className="text-slate-400 font-bold">✕</button>
            </div>
            {inquirySuccess ? (
              <div className="py-6 text-center text-emerald-700 font-bold">Inquiry Submitted ({inquirySuccess})!</div>
            ) : (
              <form onSubmit={handleInquirySubmit} className="space-y-4 mt-4">
                <textarea
                  rows={4}
                  required
                  value={inquiryNotes}
                  onChange={(e) => setInquiryNotes(e.target.value)}
                  placeholder="Enter your marks inquiry for the Registrar & Subject Department..."
                  className="w-full p-2.5 border border-slate-300 rounded-lg"
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setInquiryModalOpen(false)}>Cancel</Button>
                  <Button type="submit" className="bg-stitch-primary text-white font-bold">Submit Inquiry</Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
