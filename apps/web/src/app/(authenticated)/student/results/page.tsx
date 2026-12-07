'use client';

import React, { useState, useMemo } from 'react';
import {
  Award,
  CheckCircle,
  Printer,
  ShieldCheck,
  FileText,
  BookOpen,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useStudentStore } from '@/lib/use-student-store';

export default function StudentResultsPage() {
  const { results, profile, academicHistory, priorAcademicTranscripts } = useStudentStore();

  const normalizedYears = useMemo(() => {
    if (Array.isArray(academicHistory) && academicHistory.length > 0) {
      return academicHistory;
    }
    if (Array.isArray(priorAcademicTranscripts) && priorAcademicTranscripts.length > 0) {
      const grouped = new Map<string, any>();
      for (const r of priorAcademicTranscripts) {
        const key = `${r.academicYear || ''}||${r.gradeLevel || r.grade || ''}`;
        if (!grouped.has(key)) {
          grouped.set(key, {
            academicYear: r.academicYear || 'Current',
            gradeLevel: r.gradeLevel || r.grade || profile.grade || 'Enrolled',
            sectionName: r.sectionName || profile.section || null,
            schoolName: r.schoolName || 'MAFED Academy',
            semester1: null,
            semester2: null,
            annual: null,
          });
        }
        const entry = grouped.get(key)!;
        if (r.termName === 'Semester 1') entry.semester1 = r;
        else if (r.termName === 'Semester 2') entry.semester2 = r;
      }
      return Array.from(grouped.values());
    }
    return [];
  }, [academicHistory, priorAcademicTranscripts, profile.grade, profile.section]);

  const [selectedIdx, setSelectedIdx] = useState(0);
  const [activeSemesterTab, setActiveSemesterTab] = useState<'SEMESTER_1' | 'SEMESTER_2' | 'ANNUAL_SUMMARY'>('SEMESTER_1');

  const activeGroup = normalizedYears[selectedIdx] || normalizedYears[0] || null;
  const activeSemesterData =
    activeSemesterTab === 'SEMESTER_1'
      ? activeGroup?.semester1
      : activeSemesterTab === 'SEMESTER_2'
      ? activeGroup?.semester2
      : activeGroup?.annual;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold text-stitch-gold-700 uppercase tracking-wider mb-0.5">
            <Award className="w-4 h-4 text-stitch-gold" />
            <span>Certified Numerical Transcripts &amp; Results · ACT-11</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Official Academic Results &amp; Multi-Year Records
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Scholar: <strong className="text-slate-900">{profile.fullName || 'Student'}</strong> · Permanent ID:{' '}
            <span className="font-mono text-stitch-primary font-bold">{profile.studentIdNumber || 'N/A'}</span> ·{' '}
            {profile.grade} ({profile.section})
          </p>
        </div>

        <Button
          onClick={() => typeof window !== 'undefined' && window.print()}
          className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
        >
          <Printer className="w-4 h-4 mr-1.5" />
          Print Numerical Report Card
        </Button>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_11}
        customNotice="MAFED Numerical Grading Standard: Official transcripts strictly present numerical scores, total marks, percentages, cohort rankings, and annual combined averages."
      />

      {normalizedYears.length === 0 && results.length === 0 ? (
        <Card className="p-8 text-center text-xs text-slate-500">
          No published exam scores or historical semester transcripts have been recorded on your account yet.
        </Card>
      ) : (
        <>
          {normalizedYears.length > 0 && (
            <div className="space-y-5">
              {/* Academic Year Selector */}
              <div className="flex flex-wrap items-center gap-2">
                {normalizedYears.map((yr: any, idx: number) => (
                  <button
                    key={`${yr.academicYear}-${yr.gradeLevel}-${idx}`}
                    type="button"
                    onClick={() => setSelectedIdx(idx)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      selectedIdx === idx
                        ? 'bg-[#0B1843] text-white shadow-xs'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {yr.gradeLevel} ({yr.academicYear})
                  </button>
                ))}
              </div>

              {/* Semester Selector */}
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
                    className={`px-4 py-2 rounded-lg transition-colors cursor-pointer ${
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
                <div className="space-y-5">
                  {/* Numerical KPI Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <Card className="p-5 bg-white border-stitch-border">
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                        Total Marks Scored
                      </span>
                      <div className="text-2xl font-extrabold text-slate-900 font-mono mt-2">
                        {activeSemesterData
                          ? `${activeSemesterData.totalMarks} / ${activeSemesterData.maxTotalMarks}`
                          : 'Not Recorded'}
                      </div>
                    </Card>

                    <Card className="p-5 bg-white border-stitch-border">
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                        Average Percentage
                      </span>
                      <div className="text-2xl font-extrabold text-[#0B1843] font-mono mt-2">
                        {activeSemesterData ? `${Number(activeSemesterData.average || 0).toFixed(1)}%` : '—'}
                      </div>
                    </Card>

                    <Card className="p-5 bg-white border-stitch-border">
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                        Cohort Class Rank
                      </span>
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
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                        Academic Standing
                      </span>
                      <div className="flex items-center gap-2 mt-2">
                        <span className="text-lg font-extrabold text-emerald-700">
                          {activeSemesterData?.promotionStatus ||
                            (Number(activeSemesterData?.average || 0) >= 50 ? 'Passing' : 'Pending')}
                        </span>
                        <CheckCircle className="w-5 h-5 text-emerald-600" />
                      </div>
                    </Card>
                  </div>

                  {/* Subject Table */}
                  <Card className="p-6 bg-white border-stitch-border">
                    <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="w-5 h-5 text-[#0B1843]" />
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 font-heading">
                            {activeSemesterTab === 'ANNUAL_SUMMARY'
                              ? 'Annual Subject Averages (Sem 1 + Sem 2)'
                              : `${activeSemesterTab === 'SEMESTER_1' ? 'Semester 1' : 'Semester 2'} Subject Marks`}{' '}
                            — {activeGroup.gradeLevel} ({activeGroup.academicYear})
                          </h3>
                          <p className="text-xs text-slate-500">School: {activeGroup.schoolName || 'MAFED Academy'}</p>
                        </div>
                      </div>
                    </div>

                    {!activeSemesterData ? (
                      <p className="text-xs text-slate-400 italic py-6">
                        No marks recorded for this term yet.
                      </p>
                    ) : activeSemesterTab === 'ANNUAL_SUMMARY' ? (
                      <div className="overflow-x-auto mt-4">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 border-b text-[10px] uppercase text-slate-500">
                            <tr>
                              <th className="py-2.5 px-3">Subject Name</th>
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
                                <td className="py-3 px-3 font-mono font-bold text-[#0B1843]">{s.annualAverage}%</td>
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
                              <th className="py-2.5 px-3">Subject Name</th>
                              <th className="py-2.5 px-3">Numerical Score</th>
                              <th className="py-2.5 px-3">Percentage</th>
                              <th className="py-2.5 px-3">Subject Rank</th>
                              <th className="py-2.5 px-3 text-right">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(activeSemesterData.subjects || []).map((s: any, idx: number) => {
                              const maxM = Number(s.maxMarks || 100);
                              const pct = maxM > 0 ? Math.round((Number(s.score || 0) / maxM) * 1000) / 10 : 0;
                              return (
                                <tr key={idx}>
                                  <td className="py-3 px-3 font-bold text-slate-900">{s.subjectName}</td>
                                  <td className="py-3 px-3 font-mono font-bold text-slate-900">
                                    {s.score} / {maxM}
                                  </td>
                                  <td className="py-3 px-3 font-mono font-bold text-[#0B1843]">{pct}%</td>
                                  <td className="py-3 px-3 font-mono">{s.rank ? `#${s.rank}` : '—'}</td>
                                  <td className="py-3 px-3 text-right">
                                    <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${pct >= 50 ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
                                      {pct >= 50 ? 'Passed' : 'Needs Support'}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </Card>
                </div>
              )}
            </div>
          )}

          {/* Published Classroom Examination Results */}
          {results.length > 0 && (
            <Card className="p-6 bg-white border-stitch-border space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#0B1843]" />
                Published Classroom Examination Results ({results.length})
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Subject</th>
                      <th className="py-2 px-3">Assessment</th>
                      <th className="py-2 px-3">Score</th>
                      <th className="py-2 px-3 text-right">Percentage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {results.map((r: any) => (
                      <tr key={r.id || r.subjectCode}>
                        <td className="py-2.5 px-3 font-bold text-slate-900">{r.subjectName}</td>
                        <td className="py-2.5 px-3 text-slate-600">{r.examinationName || 'Assessment'}</td>
                        <td className="py-2.5 px-3 font-mono font-bold">
                          {r.finalScore ?? r.totalScore} / {r.maxMarks || 100}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-right text-[#0B1843]">
                          {r.percentage ?? r.finalScore ?? r.totalScore}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      {/* Numerical Evaluation Policy Reference (No Letter Grades / No GPA) */}
      <Card className="p-6 bg-white border-stitch-border">
        <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
          <FileText className="w-4 h-4 text-stitch-gold-700" />
          MAFED Institutional Numerical Evaluation Policy
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
            <span className="font-bold text-slate-900 block">Distinction (90% – 100%)</span>
            <span className="text-slate-500">Computed from exact numerical subject totals and percentages.</span>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
            <span className="font-bold text-slate-900 block">Satisfactory / Passing (&ge; 50%)</span>
            <span className="text-slate-500">Minimum threshold across weighted assessments and final exams.</span>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
            <span className="font-bold text-slate-900 block">Cohort &amp; Subject Ranking</span>
            <span className="text-slate-500">Ranked directly by cumulative numerical score and percentage average.</span>
          </div>
        </div>
      </Card>
    </div>
  );
}
