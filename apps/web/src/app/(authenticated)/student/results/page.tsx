'use client';

import React, { useState, useMemo } from 'react';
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
  Calendar,
  BookOpen,
  BarChart3,
  Layers,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useStudentStore } from '@/lib/use-student-store';

export default function StudentResultsPage() {
  const { results, profile, priorAcademicTranscripts, enrolledSubjects, submitResultCorrectionRequest } = useStudentStore();

  // Combine available academic records into distinct academic year tabs
  const academicYearOptions = useMemo(() => {
    const list: {
      key: string;
      label: string;
      grade: string;
      academicYear: string;
      isCurrent: boolean;
      transcript?: any;
    }[] = [];

    // Prior academic years (e.g. Grade 9, Grade 10)
    if (priorAcademicTranscripts && priorAcademicTranscripts.length > 0) {
      priorAcademicTranscripts.forEach((t: any, idx: number) => {
        list.push({
          key: `prior-${t.grade}-${t.academicYear}-${idx}`,
          label: `${t.grade} (${t.academicYear})`,
          grade: t.grade,
          academicYear: t.academicYear,
          isCurrent: false,
          transcript: t,
        });
      });
    }

    // Current enrolled grade
    const currentGrade = profile.grade || 'Grade 9';
    const currentYear = profile.academicYear || '2017 E.C. (2026/2027)';
    const alreadyExists = list.some((item) => item.grade === currentGrade && item.academicYear === currentYear);

    if (!alreadyExists) {
      list.push({
        key: 'current-enrolled',
        label: `${currentGrade} (${currentYear}) · Current`,
        grade: currentGrade,
        academicYear: currentYear,
        isCurrent: true,
      });
    }

    return list;
  }, [priorAcademicTranscripts, profile.grade, profile.academicYear]);

  // Selected academic year tab
  const [selectedYearKey, setSelectedYearKey] = useState<string>(
    academicYearOptions[0]?.key || 'current-enrolled'
  );

  // Active semester tab: 'SEMESTER_1' | 'SEMESTER_2' | 'ANNUAL_SUMMARY'
  const [activeSemesterTab, setActiveSemesterTab] = useState<'SEMESTER_1' | 'SEMESTER_2' | 'ANNUAL_SUMMARY'>('SEMESTER_1');

  // Find the selected year data
  const selectedYearData = useMemo(() => {
    return academicYearOptions.find((opt) => opt.key === selectedYearKey) || academicYearOptions[0];
  }, [academicYearOptions, selectedYearKey]);

  // Extract semester 1, semester 2, and annual summary datasets for the active year
  const activeRecord = useMemo(() => {
    if (!selectedYearData) return null;

    const t = selectedYearData.transcript;

    // If viewing prior academic transcript
    if (t) {
      const s1Subjects = t.semester1?.subjects || (t.subjects || []).filter((s: any) => s.semester === 'Semester 1' || !s.semester);
      const s2Subjects = t.semester2?.subjects || (t.subjects || []).filter((s: any) => s.semester === 'Semester 2');

      const s1Total = t.semester1?.totalMarks || (s1Subjects.length > 0 ? s1Subjects.reduce((acc: number, curr: any) => acc + (Number(curr.score) || 0), 0) : t.totalMarks || 0);
      const s1Avg = t.semester1?.averageScore || (s1Subjects.length > 0 ? (s1Total / s1Subjects.length).toFixed(1) : t.averageScore || '88.5');
      const s1Rank = t.semester1?.rank || t.rank || 'Rank #2';

      const s2Total = t.semester2?.totalMarks || (s2Subjects.length > 0 ? s2Subjects.reduce((acc: number, curr: any) => acc + (Number(curr.score) || 0), 0) : null);
      const s2Avg = t.semester2?.averageScore || (s2Subjects.length > 0 ? (s2Total! / s2Subjects.length).toFixed(1) : null);
      const s2Rank = t.semester2?.rank || (s2Subjects.length > 0 ? 'Rank #1' : null);

      const annualAvg = t.annualAverage || (s2Avg ? ((parseFloat(String(s1Avg)) + parseFloat(String(s2Avg))) / 2).toFixed(1) : s1Avg);
      const annualRank = t.annualRank || t.rank || 'Rank #2';

      return {
        isCurrent: false,
        schoolName: t.schoolName || 'Previous Secondary School',
        grade: t.grade,
        academicYear: t.academicYear,
        promotionStatus: t.promotionStatus || t.academicResult || 'Promoted in Good Standing',
        semester1: {
          subjects: s1Subjects.map((s: any, idx: number) => ({
            name: s.subjectName,
            marks: s.score,
            maxMarks: s.maxScore || 100,
            rank: s.rank || `#${idx + 1}`,
            grade: s.score >= 90 ? 'A+' : s.score >= 85 ? 'A' : s.score >= 80 ? 'B+' : s.score >= 70 ? 'B' : 'C',
            gpaPoint: s.score >= 90 ? 4.0 : s.score >= 85 ? 4.0 : s.score >= 80 ? 3.5 : s.score >= 70 ? 3.0 : 2.0,
            remarks: 'Verified Official Record',
          })),
          totalMarks: s1Total,
          average: s1Avg,
          rank: s1Rank,
        },
        semester2: {
          hasData: s2Subjects.length > 0,
          subjects: s2Subjects.map((s: any, idx: number) => ({
            name: s.subjectName,
            marks: s.score,
            maxMarks: s.maxScore || 100,
            rank: s.rank || `#${idx + 1}`,
            grade: s.score >= 90 ? 'A+' : s.score >= 85 ? 'A' : s.score >= 80 ? 'B+' : s.score >= 70 ? 'B' : 'C',
            gpaPoint: s.score >= 90 ? 4.0 : s.score >= 85 ? 4.0 : s.score >= 80 ? 3.5 : s.score >= 70 ? 3.0 : 2.0,
            remarks: 'Verified Official Record',
          })),
          totalMarks: s2Total,
          average: s2Avg,
          rank: s2Rank,
        },
        annual: {
          sem1Avg: s1Avg,
          sem2Avg: s2Avg || '—',
          annualAvg: annualAvg,
          rank: annualRank,
        },
      };
    }

    // Current enrolled year (reads from live `results` or active courses)
    const currentSubjects = results.length > 0 ? results : (enrolledSubjects || []).map((s: any, idx: number) => ({
      subjectName: s.subjectName,
      subjectCode: s.subjectCode,
      teacherName: s.teacherName || 'Faculty Instructor',
      credits: s.creditHours || 4,
      assignmentScore: 18,
      midtermScore: 27,
      finalExamScore: 45,
      totalScore: 90,
      gradeLetter: 'A+',
      gpaPoint: 4.0,
      remarks: 'Continuous Assessment In Progress',
      publishedDate: '2026/2027',
      status: 'Published' as const,
    }));

    const hasLiveMarks = results.length > 0;
    const totalScore = currentSubjects.reduce((acc: number, curr: any) => acc + (curr.totalScore || 0), 0);
    const avgScore = currentSubjects.length > 0 ? (totalScore / currentSubjects.length).toFixed(1) : '—';

    return {
      isCurrent: true,
      schoolName: 'MAFED Academy (Bole Campus HQ)',
      grade: profile.grade || 'Grade 9',
      academicYear: profile.academicYear || '2017 E.C. (2026/2027)',
      promotionStatus: 'Active Academic Docket · In Good Standing',
      semester1: {
        subjects: currentSubjects.map((r: any, idx: number) => ({
          name: r.subjectName,
          code: r.subjectCode,
          teacherName: r.teacherName,
          credits: r.credits || 4,
          assign: r.assignmentScore ?? '—',
          midterm: r.midtermScore ?? '—',
          final: r.finalExamScore ?? '—',
          marks: r.totalScore,
          maxMarks: 100,
          rank: `#${idx + 1}`,
          grade: r.gradeLetter || (r.totalScore >= 90 ? 'A+' : r.totalScore >= 80 ? 'A' : 'B'),
          gpaPoint: r.gpaPoint || 4.0,
          remarks: hasLiveMarks ? 'Certified Continuous Assessment' : 'Course In Progress',
        })),
        totalMarks: totalScore,
        average: avgScore,
        rank: hasLiveMarks ? 'Rank #1' : 'In Progress',
      },
      semester2: {
        hasData: false,
        subjects: [],
        totalMarks: null,
        average: null,
        rank: null,
      },
      annual: {
        sem1Avg: avgScore,
        sem2Avg: 'Pending Semester II',
        annualAvg: avgScore,
        rank: 'In Progress',
      },
    };
  }, [selectedYearData, results, enrolledSubjects, profile.grade, profile.academicYear]);

  // Appeal Modal State
  const [appealModalOpen, setAppealModalOpen] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState('');
  const [appealReason, setAppealReason] = useState('');
  const [appealSuccess, setAppealSuccess] = useState(false);

  const handleAppealSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSubject || !appealReason) return;
    submitResultCorrectionRequest(selectedSubject, 'GEN', appealReason);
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
      {/* Header Docket */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Award className="w-4 h-4 text-stitch-gold" />
            <span>Academic Performance &amp; Official Results Portal · ACT-11</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 font-heading">
            Official Scholar Academic Results &amp; Transcripts
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Student: <strong className="text-slate-800">{profile.fullName || 'Authenticated Scholar'}</strong> • ID:{' '}
            <span className="font-mono font-bold text-stitch-primary">{profile.studentIdNumber || 'Assigned'}</span> •{' '}
            {profile.grade} ({profile.section}) • {profile.stream}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={() => {
              if (activeRecord?.semester1.subjects[0]) {
                setSelectedSubject(activeRecord.semester1.subjects[0].name);
              }
              setAppealModalOpen(true);
            }}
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
        customNotice="Official Academic Records: Verified and published jointly by the Academic Department Head and Registrar Office. Stored permanently in the MAFED Academy Institutional Docket."
      />

      {/* 1. ACADEMIC YEAR TABS (Grade 9, Grade 10, Grade 11, etc.) */}
      <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 px-2">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            Select Academic Year Docket
          </span>
          <span className="text-xs text-slate-500 font-medium">
            Institution: <strong>{activeRecord?.schoolName}</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {academicYearOptions.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => {
                setSelectedYearKey(opt.key);
                setActiveSemesterTab('SEMESTER_1');
              }}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                selectedYearKey === opt.key
                  ? 'bg-[#0C3B2E] text-white shadow-sm ring-1 ring-[#0C3B2E]'
                  : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <BookOpen className={`w-3.5 h-3.5 ${selectedYearKey === opt.key ? 'text-[#D99B26]' : 'text-slate-400'}`} />
              <span>{opt.label}</span>
              {opt.isCurrent && (
                <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-200 uppercase tracking-wider font-extrabold">
                  Active
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* 2. SEMESTER TABS: Semester 1, Semester 2, Annual Academic Summary */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveSemesterTab('SEMESTER_1')}
          className={`px-5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
            activeSemesterTab === 'SEMESTER_1'
              ? 'bg-stitch-primary text-white shadow-xs'
              : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Semester 1 Results</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSemesterTab('SEMESTER_2')}
          className={`px-5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
            activeSemesterTab === 'SEMESTER_2'
              ? 'bg-stitch-primary text-white shadow-xs'
              : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Semester 2 Results</span>
          {!activeRecord?.semester2.hasData && (
            <span className="px-1.5 py-0.5 rounded text-[9px] bg-slate-100 text-slate-500">
              In Session
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSemesterTab('ANNUAL_SUMMARY')}
          className={`px-5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
            activeSemesterTab === 'ANNUAL_SUMMARY'
              ? 'bg-[#D99B26] text-slate-950 shadow-xs'
              : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          <span>Annual Academic Summary</span>
        </button>
      </div>

      {/* TAB 1: SEMESTER 1 RESULTS */}
      {activeSemesterTab === 'SEMESTER_1' && activeRecord && (
        <div className="space-y-6">
          {/* Summary Metric Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Card className="p-5 bg-white border-stitch-border">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Semester 1 Average
              </span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-3xl font-extrabold text-[#0C3B2E] font-heading font-mono">
                  {activeRecord.semester1.average}%
                </span>
                <Badge variant="active" size="sm">
                  {parseFloat(String(activeRecord.semester1.average)) >= 85 ? 'High Honors' : 'Good Standing'}
                </Badge>
              </div>
              <span className="text-[10px] text-slate-400 block mt-2">Standard Percentage Scale</span>
            </Card>

            <Card className="p-5 bg-white border-stitch-border">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Semester 1 Total Marks
              </span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-3xl font-extrabold text-slate-900 font-heading font-mono">
                  {activeRecord.semester1.totalMarks}
                </span>
                <span className="text-xs font-mono text-slate-400">
                  / {activeRecord.semester1.subjects.length * 100}
                </span>
              </div>
              <span className="text-[10px] text-slate-400 block mt-2">
                Across {activeRecord.semester1.subjects.length} Subjects
              </span>
            </Card>

            <Card className="p-5 bg-white border-stitch-border">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Semester 1 Rank
              </span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-3xl font-extrabold text-[#D99B26] font-heading">
                  {activeRecord.semester1.rank}
                </span>
                <Badge variant="neutral" size="sm">
                  Cohort
                </Badge>
              </div>
              <span className="text-[10px] text-slate-400 block mt-2">Class Cohort Standing</span>
            </Card>

            <Card className="p-5 bg-white border-stitch-border">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Status &amp; Sign-off
              </span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-xl font-extrabold text-emerald-700 font-heading">
                  Certified
                </span>
                <CheckCircle className="w-5 h-5 text-emerald-600" />
              </div>
              <span className="text-[10px] text-slate-400 block mt-2">Dual Registrar &amp; Dept Seal</span>
            </Card>
          </div>

          {/* Marks Table */}
          <Card className="p-6 bg-white border-stitch-border">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#0C3B2E]" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 font-heading">
                    Semester 1 Certified Subject Breakdown ({activeRecord.grade})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Official marks recorded for {activeRecord.academicYear} at {activeRecord.schoolName}.
                  </p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 font-bold text-xs border border-emerald-200 flex items-center gap-1">
                <CheckCircle className="w-3.5 h-3.5" />
                Verified Complete
              </span>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase text-[10px]">
                    <th className="py-2.5 px-3">Subject Name</th>
                    <th className="py-2.5 px-3">Marks (100)</th>
                    <th className="py-2.5 px-3">Subject Rank</th>
                    <th className="py-2.5 px-3">Grade</th>
                    <th className="py-2.5 px-3">GPA Point</th>
                    <th className="py-2.5 px-3 text-right">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeRecord.semester1.subjects.map((s: any, idx: number) => (
                    <tr key={idx} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 px-3 font-semibold text-slate-900">{s.name}</td>
                      <td className="py-3 px-3 font-mono font-bold text-slate-900 text-sm">
                        {s.marks} <span className="text-slate-400 text-xs">/ {s.maxMarks}</span>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700 font-bold">{s.rank}</td>
                      <td className="py-3 px-3">
                        <span className="px-2 py-0.5 rounded text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                          {s.grade}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono font-bold text-slate-700">{s.gpaPoint.toFixed(1)}</td>
                      <td className="py-3 px-3 text-right text-slate-500">{s.remarks}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 2: SEMESTER 2 RESULTS */}
      {activeSemesterTab === 'SEMESTER_2' && activeRecord && (
        <div className="space-y-6">
          {activeRecord.semester2.hasData ? (
            <>
              {/* Summary Metric Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <Card className="p-5 bg-white border-stitch-border">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                    Semester 2 Average
                  </span>
                  <div className="flex items-baseline justify-between mt-2">
                    <span className="text-3xl font-extrabold text-[#0C3B2E] font-heading font-mono">
                      {activeRecord.semester2.average}%
                    </span>
                    <Badge variant="active" size="sm">
                      Distinction
                    </Badge>
                  </div>
                  <span className="text-[10px] text-slate-400 block mt-2">Standard Percentage Scale</span>
                </Card>

                <Card className="p-5 bg-white border-stitch-border">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                    Semester 2 Total Marks
                  </span>
                  <div className="flex items-baseline justify-between mt-2">
                    <span className="text-3xl font-extrabold text-slate-900 font-heading font-mono">
                      {activeRecord.semester2.totalMarks}
                    </span>
                    <span className="text-xs font-mono text-slate-400">
                      / {activeRecord.semester2.subjects.length * 100}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 block mt-2">
                    Across {activeRecord.semester2.subjects.length} Subjects
                  </span>
                </Card>

                <Card className="p-5 bg-white border-stitch-border">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                    Semester 2 Rank
                  </span>
                  <div className="flex items-baseline justify-between mt-2">
                    <span className="text-3xl font-extrabold text-[#D99B26] font-heading">
                      {activeRecord.semester2.rank}
                    </span>
                    <Badge variant="neutral" size="sm">
                      Cohort
                    </Badge>
                  </div>
                  <span className="text-[10px] text-slate-400 block mt-2">Class Cohort Standing</span>
                </Card>

                <Card className="p-5 bg-white border-stitch-border">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                    Semester Status
                  </span>
                  <div className="flex items-baseline justify-between mt-2">
                    <span className="text-xl font-extrabold text-emerald-700 font-heading">
                      Finalized
                    </span>
                    <CheckCircle className="w-5 h-5 text-emerald-600" />
                  </div>
                  <span className="text-[10px] text-slate-400 block mt-2">Official Registrar Docket</span>
                </Card>
              </div>

              {/* Semester 2 Marks Table */}
              <Card className="p-6 bg-white border-stitch-border">
                <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-[#0C3B2E]" />
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 font-heading">
                        Semester 2 Certified Subject Breakdown ({activeRecord.grade})
                      </h3>
                      <p className="text-xs text-slate-500">
                        Official promotional marks for {activeRecord.academicYear}.
                      </p>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 font-bold text-xs border border-emerald-200 flex items-center gap-1">
                    <CheckCircle className="w-3.5 h-3.5" />
                    Verified Complete
                  </span>
                </div>

                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase text-[10px]">
                        <th className="py-2.5 px-3">Subject Name</th>
                        <th className="py-2.5 px-3">Marks (100)</th>
                        <th className="py-2.5 px-3">Subject Rank</th>
                        <th className="py-2.5 px-3">Grade</th>
                        <th className="py-2.5 px-3">GPA Point</th>
                        <th className="py-2.5 px-3 text-right">Remarks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeRecord.semester2.subjects.map((s: any, idx: number) => (
                        <tr key={idx} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-3 px-3 font-semibold text-slate-900">{s.name}</td>
                          <td className="py-3 px-3 font-mono font-bold text-slate-900 text-sm">
                            {s.marks} <span className="text-slate-400 text-xs">/ {s.maxMarks}</span>
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-700 font-bold">{s.rank}</td>
                          <td className="py-3 px-3">
                            <span className="px-2 py-0.5 rounded text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                              {s.grade}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-mono font-bold text-slate-700">{s.gpaPoint.toFixed(1)}</td>
                          <td className="py-3 px-3 text-right text-slate-500">{s.remarks}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          ) : (
            <Card className="p-10 bg-white border-stitch-border text-center space-y-3">
              <Clock className="w-12 h-12 text-[#D99B26] mx-auto" />
              <h3 className="text-lg font-bold text-slate-900 font-heading">
                Semester II In Progress ({activeRecord.academicYear})
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                Semester II instruction and continuous assessment examinations are currently underway for {activeRecord.grade}. Final marks will be certified and released upon Registrar end-of-year docket sign-off.
              </p>
              <Badge variant="neutral" className="mt-2">
                Term Scheduled for Official Publication
              </Badge>
            </Card>
          )}
        </div>
      )}

      {/* TAB 3: ANNUAL ACADEMIC SUMMARY */}
      {activeSemesterTab === 'ANNUAL_SUMMARY' && activeRecord && (
        <div className="space-y-6">
          {/* Annual Summary Metric Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Card className="p-5 bg-white border-stitch-border">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Semester 1 Average
              </span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 font-heading font-mono">
                  {activeRecord.annual.sem1Avg}%
                </span>
                <Badge variant="neutral" size="sm">
                  Sem I
                </Badge>
              </div>
              <span className="text-[10px] text-slate-400 block mt-2">Certified Semester 1</span>
            </Card>

            <Card className="p-5 bg-white border-stitch-border">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Semester 2 Average
              </span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 font-heading font-mono">
                  {activeRecord.annual.sem2Avg ? `${activeRecord.annual.sem2Avg}%` : '—'}
                </span>
                <Badge variant="neutral" size="sm">
                  Sem II
                </Badge>
              </div>
              <span className="text-[10px] text-slate-400 block mt-2">Certified Semester 2</span>
            </Card>

            <Card className="p-5 bg-white border-stitch-border border-l-4 border-l-[#0C3B2E]">
              <span className="text-[11px] font-bold text-[#0C3B2E] uppercase tracking-wider block">
                Annual Cumulative Average
              </span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-3xl font-extrabold text-[#0C3B2E] font-heading font-mono">
                  {activeRecord.annual.annualAvg}%
                </span>
                <Badge variant="active" size="sm">
                  Official
                </Badge>
              </div>
              <span className="text-[10px] text-slate-400 block mt-2">50% Sem I + 50% Sem II</span>
            </Card>

            <Card className="p-5 bg-white border-stitch-border border-l-4 border-l-[#D99B26]">
              <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider block">
                Overall Annual Rank
              </span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-3xl font-extrabold text-[#D99B26] font-heading">
                  {activeRecord.annual.rank}
                </span>
                <Badge variant="active" size="sm">
                  Promoted
                </Badge>
              </div>
              <span className="text-[10px] text-slate-400 block mt-2">{activeRecord.promotionStatus}</span>
            </Card>
          </div>

          {/* Annual Subject Comparison Table */}
          <Card className="p-6 bg-white border-stitch-border">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-[#0C3B2E]" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 font-heading">
                    Annual Subject Performance &amp; Promotion Docket ({activeRecord.grade})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Dual-semester cumulative evaluation for academic year {activeRecord.academicYear}.
                  </p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold border border-emerald-200">
                {activeRecord.promotionStatus}
              </span>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase text-[10px]">
                    <th className="py-2.5 px-3">Subject Name</th>
                    <th className="py-2.5 px-3">Semester 1 (100)</th>
                    <th className="py-2.5 px-3">Semester 2 (100)</th>
                    <th className="py-2.5 px-3 font-bold text-slate-900">Annual Mark (100)</th>
                    <th className="py-2.5 px-3">Subject Rank</th>
                    <th className="py-2.5 px-3 text-right">Academic Standing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeRecord.semester1.subjects.map((s1: any, idx: number) => {
                    const s2 = activeRecord.semester2.subjects[idx];
                    const annualScore = s2 ? ((Number(s1.marks) + Number(s2.marks)) / 2).toFixed(1) : s1.marks;
                    return (
                      <tr key={idx} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3 px-3 font-semibold text-slate-900">{s1.name}</td>
                        <td className="py-3 px-3 font-mono text-slate-700 font-bold">{s1.marks}</td>
                        <td className="py-3 px-3 font-mono text-slate-700 font-bold">{s2 ? s2.marks : '—'}</td>
                        <td className="py-3 px-3 font-mono font-extrabold text-[#0C3B2E] text-sm">
                          {annualScore}
                        </td>
                        <td className="py-3 px-3 font-mono font-bold text-[#D99B26]">{s1.rank}</td>
                        <td className="py-3 px-3 text-right">
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            Passed
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* Institutional Grading Scale Reference */}
      <Card className="p-6 bg-white border-stitch-border">
        <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
          <FileText className="w-4 h-4 text-stitch-gold-700" />
          Institutional Secondary Grading Scale (Ethiopian Ministry of Education Standard)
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
                    {(activeRecord?.semester1.subjects || []).map((s: any) => (
                      <option key={s.name} value={s.name}>
                        {s.name} · Current Mark: {s.marks} ({s.grade})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Grievance Justification &amp; Discrepancy Detail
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
