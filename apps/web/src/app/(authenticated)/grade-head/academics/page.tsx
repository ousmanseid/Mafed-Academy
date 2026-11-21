'use client';

import React, { useState } from 'react';
import {
  CheckCircle,
  BarChart3,
  Layers,
  Award,
  AlertTriangle,
  ArrowRight,
  FileCheck,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';

interface SubjectCohortComparison {
  subject: string;
  stream: string;
  secAAvg: number;
  secBAvg: number;
  secCAvg: number;
  secDAvg: number;
  cohortAvg: number;
  passRatePct: number;
  status: 'CONSENSUS_REACHED' | 'DISCREPANCY_FLAGGED';
}

const INITIAL_SUBJECT_COMPARISONS: SubjectCohortComparison[] = [
  {
    subject: 'Mathematics & Advanced Calculus',
    stream: 'STEM',
    secAAvg: 82.4,
    secBAvg: 80.8,
    secCAvg: 74.2,
    secDAvg: 75.1,
    cohortAvg: 78.1,
    passRatePct: 94.7,
    status: 'CONSENSUS_REACHED',
  },
  {
    subject: 'Advanced Chemistry',
    stream: 'STEM',
    secAAvg: 79.5,
    secBAvg: 77.2,
    secCAvg: 0,
    secDAvg: 0,
    cohortAvg: 78.4,
    passRatePct: 92.1,
    status: 'CONSENSUS_REACHED',
  },
  {
    subject: 'Applied Physics',
    stream: 'STEM',
    secAAvg: 81.0,
    secBAvg: 79.4,
    secCAvg: 0,
    secDAvg: 0,
    cohortAvg: 80.2,
    passRatePct: 93.4,
    status: 'CONSENSUS_REACHED',
  },
  {
    subject: 'Economics & Development Policy',
    stream: 'Social Science',
    secAAvg: 0,
    secBAvg: 0,
    secCAvg: 83.2,
    secDAvg: 81.6,
    cohortAvg: 82.4,
    passRatePct: 96.0,
    status: 'CONSENSUS_REACHED',
  },
  {
    subject: 'Horn of Africa & World History',
    stream: 'Social Science',
    secAAvg: 0,
    secBAvg: 0,
    secCAvg: 85.0,
    secDAvg: 84.2,
    cohortAvg: 84.6,
    passRatePct: 97.4,
    status: 'CONSENSUS_REACHED',
  },
  {
    subject: 'English for Academic Communication',
    stream: 'Common',
    secAAvg: 86.2,
    secBAvg: 85.8,
    secCAvg: 84.9,
    secDAvg: 85.1,
    cohortAvg: 85.5,
    passRatePct: 98.7,
    status: 'CONSENSUS_REACHED',
  },
];

export default function CohortAcademicsPage() {
  const { sections, metrics } = useGradeHeadStore();
  const [comparisons, setComparisons] = useState<SubjectCohortComparison[]>(INITIAL_SUBJECT_COMPARISONS);
  const [endorsed, setEndorsed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const handleEndorseConsensus = () => {
    setEndorsed(true);
    setNotice('Grade 11 cohort academic marks endorsed by Head of Grade. Transmitted to Registrar ACT-04.');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <CheckCircle className="w-4 h-4" />
            <span>MOD-08 / WF-06 / BR-005 · Grade Cohort Academic Consensus</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Cohort Academic Standing & Multi-Section Moderation
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Cross-section assessment standardization, GPA harmonization across 11-A through 11-D, and promotion endorsement
          </p>
        </div>
        <div>
          <button
            type="button"
            disabled={endorsed}
            onClick={handleEndorseConsensus}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold shadow-sm transition-colors ${
              endorsed
                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 cursor-not-allowed'
                : 'bg-stitch-primary text-white hover:bg-stitch-primary-600'
            }`}
          >
            <FileCheck className="w-4 h-4" />
            <span>{endorsed ? 'Cohort Consensus Endorsed' : 'Endorse Cohort Consensus'}</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Cohort Section GPA Comparison Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {sections.map((sec) => (
          <Card key={sec.sectionCode} className="p-4 bg-white border-stitch-border">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-stitch-gold-700">Section {sec.sectionCode}</span>
              <span className="text-[10px] bg-slate-100 text-slate-600 font-bold px-2 py-0.5 rounded">
                {sec.stream.includes('STEM') ? 'STEM' : 'Social'}
              </span>
            </div>
            <div className="mt-3 flex items-baseline justify-between">
              <div>
                <span className="text-2xl font-extrabold text-slate-900 font-heading">{sec.averageGpa.toFixed(2)}</span>
                <span className="text-[10px] text-slate-400 block">Class Mean GPA</span>
              </div>
              <div className="text-right">
                <span className="text-sm font-bold text-emerald-600">{sec.attendancePct}%</span>
                <span className="text-[10px] text-slate-400 block">Attendance</span>
              </div>
            </div>
            <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
              Homeroom: <strong className="text-slate-700">{sec.homeroomTeacher}</strong>
            </div>
          </Card>
        ))}
      </div>

      {/* Subject Cross-Section Comparative Table */}
      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-stitch-gold-700" />
            <span>Cross-Section Subject Mark Standardization Matrix</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Statistical distribution comparison to ensure parity between parallel sections under BR-005
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Subject</th>
                <th className="p-3.5">Stream</th>
                <th className="p-3.5 text-center">Sec 11-A</th>
                <th className="p-3.5 text-center">Sec 11-B</th>
                <th className="p-3.5 text-center">Sec 11-C</th>
                <th className="p-3.5 text-center">Sec 11-D</th>
                <th className="p-3.5 text-center">Cohort Mean</th>
                <th className="p-3.5 text-center">Pass Rate</th>
                <th className="p-3.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {comparisons.map((row) => (
                <tr key={row.subject} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-3.5 font-bold text-slate-900">{row.subject}</td>
                  <td className="p-3.5">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                      {row.stream}
                    </span>
                  </td>
                  <td className="p-3.5 text-center font-mono">
                    {row.secAAvg ? `${row.secAAvg}%` : '—'}
                  </td>
                  <td className="p-3.5 text-center font-mono">
                    {row.secBAvg ? `${row.secBAvg}%` : '—'}
                  </td>
                  <td className="p-3.5 text-center font-mono">
                    {row.secCAvg ? `${row.secCAvg}%` : '—'}
                  </td>
                  <td className="p-3.5 text-center font-mono">
                    {row.secDAvg ? `${row.secDAvg}%` : '—'}
                  </td>
                  <td className="p-3.5 text-center font-bold text-stitch-primary font-mono">
                    {row.cohortAvg}%
                  </td>
                  <td className="p-3.5 text-center font-bold text-emerald-600 font-mono">
                    {row.passRatePct}%
                  </td>
                  <td className="p-3.5 text-right">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                      <CheckCircle className="w-3 h-3" />
                      Consensus
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
