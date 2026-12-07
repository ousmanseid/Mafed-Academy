'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Plus,
  Award,
  RefreshCw,
  UserCheck,
  Search,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  AcademicYearDto,
  GradeDto,
  SectionDto,
  StreamDto,
  StudentHistoryResponse,
  extractApiError,
} from './types';

export function StudentRecordsModal({
  studentIdOrCode,
  years,
  grades,
  onClose,
  onSaved,
}: {
  studentIdOrCode: string;
  years: AcademicYearDto[];
  grades: GradeDto[];
  onClose?: () => void;
  onSaved?: () => Promise<void>;
}) {
  const [history, setHistory] = useState<StudentHistoryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  // Add / Edit Semester Numerical Scores
  const [recYear, setRecYear] = useState(years.find((y) => y.isCurrent)?.name || '2026/2027');
  const [recGrade, setRecGrade] = useState(grades[0]?.name || 'Grade 9');
  const [recTerm, setRecTerm] = useState<'Semester 1' | 'Semester 2'>('Semester 1');
  const [recSchool, setRecSchool] = useState('MAFED Academy');
  const [recSubjects, setRecSubjects] = useState<Array<{ subjectName: string; score: number; maxMarks: number }>>([
    { subjectName: 'Mathematics', score: 85, maxMarks: 100 },
    { subjectName: 'English', score: 88, maxMarks: 100 },
  ]);
  const [isSaving, setIsSaving] = useState(false);

  const loadHistory = useCallback(async () => {
    if (!studentIdOrCode) return;
    setIsLoading(true);
    try {
      const res = await fetch(
        `/api/v1/registrar/students/${encodeURIComponent(studentIdOrCode)}/records`,
        { credentials: 'include' },
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.data) {
        setHistory(json.data);
      }
    } finally {
      setIsLoading(false);
    }
  }, [studentIdOrCode]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!history) return;
    setIsSaving(true);
    setNotice(null);
    try {
      const res = await fetch('/api/v1/registrar/academic-records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          studentId: history.student.id,
          academicYear: recYear,
          gradeLevel: recGrade,
          schoolName: recSchool,
          termName: recTerm,
          sourceType: recSchool.toLowerCase().includes('mafed') ? 'MAFED' : 'TransferHistorical',
          subjects: recSubjects.filter((s) => s.subjectName.trim()),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setNotice(`Error: ${extractApiError(json, 'Could not save academic record')}`);
        return;
      }
      setNotice(`Saved ${recTerm} numerical scores for ${recGrade} (${recYear}) with updated rank & annual summary.`);
      await loadHistory();
      if (onSaved) await onSaved();
    } finally {
      setIsSaving(false);
    }
  };

  const summaries = history?.annualSummaries || history?.groupedByYear || [];

  const inner = (
    <div className="space-y-6">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div>
          <span className="font-mono text-xs font-bold text-[#0B1843]">
            {history?.student.studentCode || studentIdOrCode}
          </span>
          <h3 className="text-lg font-bold text-slate-900 font-serif">
            Numerical Academic Records — {history?.student.fullName || 'Loading...'}
          </h3>
          <p className="text-[11px] text-slate-500">
            Strictly numerical scores, totals, averages, and cohort ranks (Semester 1, Semester 2 &amp; Annual Combined).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadHistory()}>
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </Button>
          {onClose && (
            <button onClick={onClose} className="text-slate-400 hover:text-slate-700 p-1">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-semibold">
          {notice}
        </div>
      )}

      {/* Multi-Year Numerical Transcripts */}
      {isLoading ? (
        <p className="text-xs text-slate-500 py-4">Loading academic records from PostgreSQL...</p>
      ) : summaries.length === 0 ? (
        <p className="text-xs text-slate-400 italic">No recorded semester transcripts yet. Add one below.</p>
      ) : (
        <div className="space-y-5">
          {summaries.map((grp: any, idx: number) => (
            <Card key={idx} className="p-4 border-slate-200 bg-slate-50/60 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                <div>
                  <span className="font-bold text-sm text-slate-900">
                    {grp.academicYear} · {grp.gradeLevel}
                  </span>
                  <span className="text-slate-500 ml-2">
                    ({grp.schoolName || 'MAFED Academy'}{grp.sectionName ? ` · ${grp.sectionName}` : ''})
                  </span>
                </div>
                {grp.annual && (
                  <div className="flex flex-wrap gap-2 font-mono font-bold">
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900">
                      Annual Total: {grp.annual.totalMarks} / {grp.annual.maxTotalMarks}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#0B1843] text-white">
                      Annual Avg: {grp.annual.average}%
                    </span>
                    {grp.annual.annualRank && (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                        Annual Rank: #{grp.annual.annualRank} / {grp.annual.cohortSize}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  { label: 'Semester 1', data: grp.semester1 },
                  { label: 'Semester 2', data: grp.semester2 },
                ].map((sem) => (
                  <div key={sem.label} className="bg-white rounded-xl border border-slate-200 p-3 space-y-2">
                    <div className="flex items-center justify-between font-bold text-slate-800 border-b pb-1.5">
                      <span>{sem.label}</span>
                      {sem.data ? (
                        <span className="font-mono text-[11px] text-[#0B1843]">
                          Total {sem.data.totalMarks}/{sem.data.maxTotalMarks} · Avg {sem.data.average}% ·{' '}
                          {sem.data.rank ? `Rank #${sem.data.rank}/${sem.data.cohortSize}` : 'Unranked'}
                        </span>
                      ) : (
                        <span className="text-slate-400 font-normal">Not Recorded</span>
                      )}
                    </div>
                    {sem.data?.subjects?.map((sub: any, sIdx: number) => (
                      <div key={sIdx} className="flex justify-between py-0.5 text-[11px]">
                        <span className="text-slate-700 font-medium">{sub.subjectName}</span>
                        <span className="font-mono font-bold text-slate-900">
                          {sub.score} / {sub.maxMarks || 100}
                          {sub.rank ? ` (#${sub.rank})` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Enter / Update Numerical Record Form */}
      <form onSubmit={handleSaveRecord} className="p-4 rounded-xl bg-white border border-slate-200 space-y-3 text-xs">
        <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
          <Award className="w-4 h-4 text-[#0B1843]" />
          Enter / Update Semester Subject Scores
        </h4>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <input
            type="text"
            value={recYear}
            onChange={(e) => setRecYear(e.target.value)}
            placeholder="Year e.g. 2026/2027"
            className="p-2 rounded border border-slate-300"
          />
          <select
            value={recGrade}
            onChange={(e) => setRecGrade(e.target.value)}
            className="p-2 rounded border border-slate-300 bg-white"
          >
            {grades.map((g) => (
              <option key={g.id} value={g.name}>{g.name}</option>
            ))}
          </select>
          <select
            value={recTerm}
            onChange={(e) => setRecTerm(e.target.value as any)}
            className="p-2 rounded border border-slate-300 bg-white"
          >
            <option value="Semester 1">Semester 1</option>
            <option value="Semester 2">Semester 2</option>
          </select>
          <input
            type="text"
            value={recSchool}
            onChange={(e) => setRecSchool(e.target.value)}
            placeholder="School Name"
            className="p-2 rounded border border-slate-300"
          />
        </div>

        <div className="space-y-2">
          {recSubjects.map((s, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <input
                type="text"
                value={s.subjectName}
                onChange={(e) =>
                  setRecSubjects((prev) =>
                    prev.map((item, i) => (i === idx ? { ...item, subjectName: e.target.value } : item)),
                  )
                }
                placeholder="Subject Name"
                className="flex-1 p-1.5 rounded border border-slate-300"
              />
              <input
                type="number"
                value={s.score}
                onChange={(e) =>
                  setRecSubjects((prev) =>
                    prev.map((item, i) =>
                      i === idx ? { ...item, score: Number(e.target.value) } : item,
                    ),
                  )
                }
                placeholder="Score"
                className="w-20 p-1.5 rounded border border-slate-300 font-mono"
              />
              <span className="text-slate-400">/</span>
              <input
                type="number"
                value={s.maxMarks}
                onChange={(e) =>
                  setRecSubjects((prev) =>
                    prev.map((item, i) =>
                      i === idx ? { ...item, maxMarks: Number(e.target.value) } : item,
                    ),
                  )
                }
                placeholder="Max"
                className="w-20 p-1.5 rounded border border-slate-300 font-mono"
              />
              <button
                type="button"
                onClick={() => setRecSubjects((p) => p.filter((_, i) => i !== idx))}
                className="text-rose-600 font-bold px-1.5"
              >
                ×
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setRecSubjects((p) => [...p, { subjectName: '', score: 0, maxMarks: 100 }])}
            className="text-[#0B1843] font-bold hover:underline inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Add Subject Row
          </button>
        </div>

        <div className="flex justify-end">
          <Button type="submit" disabled={isSaving} className="bg-[#0B1843] text-white font-bold">
            {isSaving ? 'Saving...' : 'Save Semester Record'}
          </Button>
        </div>
      </form>
    </div>
  );

  if (!onClose) return inner;

  return (
    <div className="fixed inset-0 bg-slate-900/65 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-6 shadow-2xl border border-slate-200">
        {inner}
      </div>
    </div>
  );
}

export function ReturningAndWithdrawnPanel({
  years,
  grades,
  sections,
  streams,
  onNotice,
  onRefreshRoster,
}: {
  years: AcademicYearDto[];
  grades: GradeDto[];
  sections: SectionDto[];
  streams: StreamDto[];
  onNotice: (msg: string) => void;
  onRefreshRoster: () => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [reactivatingStudent, setReactivatingStudent] = useState<any | null>(null);
  const [targetYearId, setTargetYearId] = useState(years.find((y) => y.isCurrent)?.id || years[0]?.id || '');
  const [targetGradeId, setTargetGradeId] = useState(grades[0]?.id || '');
  const [targetSectionId, setTargetSectionId] = useState('');
  const [targetStreamId, setTargetStreamId] = useState('');
  const [remarks, setRemarks] = useState('');

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSearching(true);
    try {
      const res = await fetch(
        `/api/v1/registrar/returning/withdrawn?q=${encodeURIComponent(query.trim())}`,
        { credentials: 'include' },
      );
      const json = await res.json().catch(() => null);
      if (res.ok && Array.isArray(json?.data)) {
        setMatches(json.data);
      }
    } finally {
      setIsSearching(false);
    }
  };

  React.useEffect(() => {
    void handleSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const targetGrade = grades.find((g) => g.id === targetGradeId);
  const availSections = sections.filter(
    (s) => s.isActive && (!targetYearId || s.academicYearId === targetYearId) && (!targetGradeId || s.gradeId === targetGradeId),
  );

  const handleReactivate = async () => {
    if (!reactivatingStudent) return;
    const res = await fetch('/api/v1/registrar/returning/reactivate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        studentId: reactivatingStudent.id,
        targetAcademicYearId: targetYearId,
        targetGradeId,
        targetSectionId: targetSectionId || availSections[0]?.id || undefined,
        targetStreamId: targetGrade?.requiresStream ? targetStreamId || undefined : undefined,
        remarks: remarks.trim() || 'Reactivated returning student preserving full academic history.',
      }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || json?.success === false) {
      onNotice(`Error: ${extractApiError(json, 'Could not reactivate student')}`);
      return;
    }
    onNotice(
      `Student ${reactivatingStudent.fullName} (${reactivatingStudent.studentCode}) reactivated cleanly with all prior records preserved.`,
    );
    setReactivatingStudent(null);
    await handleSearch();
    await onRefreshRoster();
  };

  return (
    <Card className="p-6 bg-white border-slate-200 space-y-5 text-xs">
      <div>
        <h3 className="text-base font-bold text-slate-900 font-serif flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-[#0B1843]" />
          Withdrawn &amp; Returning Student Search &amp; Reactivation
        </h3>
        <p className="text-slate-500 mt-0.5">
          Search existing, previously enrolled, or withdrawn students by Student ID, Name, Email, or Phone and reactivate without duplicating student records.
        </p>
      </div>

      <form onSubmit={handleSearch} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by Student Code (MAFED/...), Name, Email, or Phone..."
            className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300"
          />
        </div>
        <Button type="submit" disabled={isSearching} className="bg-[#0B1843] text-white font-bold">
          {isSearching ? 'Searching...' : 'Search'}
        </Button>
      </form>

      <div className="space-y-2.5">
        {matches.length === 0 ? (
          <p className="text-slate-400 italic py-4">No matching withdrawn or prior students found.</p>
        ) : (
          matches.map((st) => (
            <div
              key={st.id}
              className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-[#0B1843]">{st.studentCode}</span>
                  <span className="font-bold text-slate-900 text-sm">{st.fullName}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      st.currentLifecycleStatus === 'Withdrawn'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {st.currentLifecycleStatus}
                  </span>
                </div>
                {st.withdrawalReason && (
                  <p className="text-[11px] text-amber-900 mt-1">
                    Withdrawal ({st.withdrawalDate ? new Date(st.withdrawalDate).toLocaleDateString() : 'Recorded'}):{' '}
                    {st.withdrawalReason}
                  </p>
                )}
              </div>
              <Button
                size="sm"
                onClick={() => {
                  setReactivatingStudent(st);
                  setRemarks('');
                }}
                className="bg-[#0B1843] text-white font-bold text-xs shrink-0"
              >
                Reactivate &amp; Assign Grade/Section
              </Button>
            </div>
          ))
        )}
      </div>

      {reactivatingStudent && (
        <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-300 space-y-3">
          <div className="flex justify-between items-center">
            <span className="font-bold text-emerald-950">
              Reactivating {reactivatingStudent.fullName} ({reactivatingStudent.studentCode})
            </span>
            <button onClick={() => setReactivatingStudent(null)} className="font-bold text-slate-500">✕</button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              value={targetYearId}
              onChange={(e) => setTargetYearId(e.target.value)}
              className="p-2 rounded border border-slate-300 bg-white"
            >
              {years.map((y) => (
                <option key={y.id} value={y.id}>{y.name}</option>
              ))}
            </select>
            <select
              value={targetGradeId}
              onChange={(e) => setTargetGradeId(e.target.value)}
              className="p-2 rounded border border-slate-300 bg-white"
            >
              {grades.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
            <select
              value={targetSectionId || availSections[0]?.id || ''}
              onChange={(e) => setTargetSectionId(e.target.value)}
              className="p-2 rounded border border-slate-300 bg-white"
            >
              <option value="">Auto-assign active section</option>
              {availSections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.occupied}/{s.capacity})
                </option>
              ))}
            </select>
          </div>
          {targetGrade?.requiresStream && (
            <select
              value={targetStreamId}
              onChange={(e) => setTargetStreamId(e.target.value)}
              className="w-full p-2 rounded border border-slate-300 bg-white"
            >
              <option value="">-- Select Stream --</option>
              {streams.map((st) => (
                <option key={st.id} value={st.id}>{st.name}</option>
              ))}
            </select>
          )}
          <input
            type="text"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Reactivation notes..."
            className="w-full p-2 rounded border border-slate-300 bg-white"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setReactivatingStudent(null)}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => void handleReactivate()} className="bg-[#0B1843] text-white font-bold">
              Confirm Reactivation
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
