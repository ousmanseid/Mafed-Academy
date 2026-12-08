'use client';

import React, { useState } from 'react';
import { Award, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { extractApiError } from './types';

type RecordKind = 'TransferHistorical' | 'MinistryExam' | 'DirectEntry';

interface SubjectRow {
  subjectName: string;
  semester1: string;
  semester2: string;
  yearlyAverage: string;
  rank: string;
  score: string;
  maxMarks: string;
}

const emptyRow = (): SubjectRow => ({
  subjectName: '',
  semester1: '',
  semester2: '',
  yearlyAverage: '',
  rank: '',
  score: '',
  maxMarks: '100',
});

const toNum = (v: string) => (v.trim() === '' ? null : Number(v));

/**
 * Registrar entry of a student's previous academic history: the Grade 8 Ministry examination, and
 * for each earlier grade the previous school's Semester 1 / Semester 2 report card with yearly
 * averages and ranks exactly as printed. Saved atomically through
 * POST /registrar/students/:id/previous-records. Blank cells stay blank (never invented).
 */
export function PreviousRecordsEditor({
  studentId,
  gradeOptions,
  defaultSchool,
  onSaved,
}: {
  studentId: string;
  gradeOptions: string[];
  defaultSchool?: string;
  onSaved?: () => void | Promise<void>;
}) {
  const [kind, setKind] = useState<RecordKind>('TransferHistorical');
  const [academicYear, setAcademicYear] = useState('');
  const [gradeLevel, setGradeLevel] = useState(gradeOptions[0] || 'Grade 9');
  const [schoolName, setSchoolName] = useState(defaultSchool || '');
  const [rows, setRows] = useState<SubjectRow[]>([emptyRow()]);
  const [s1Rank, setS1Rank] = useState('');
  const [s2Rank, setS2Rank] = useState('');
  const [annualAverage, setAnnualAverage] = useState('');
  const [overallRank, setOverallRank] = useState('');
  const [promotionStatus, setPromotionStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const isMinistry = kind === 'MinistryExam';
  const grades = isMinistry ? ['Grade 8'] : gradeOptions;

  const update = (idx: number, patch: Partial<SubjectRow>) =>
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));

  const reset = () => {
    setRows([emptyRow()]);
    setS1Rank('');
    setS2Rank('');
    setAnnualAverage('');
    setOverallRank('');
    setPromotionStatus('');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    const filled = rows.filter((r) => r.subjectName.trim());
    if (filled.length === 0) {
      setMessage({ ok: false, text: 'Add at least one subject.' });
      return;
    }
    const base = {
      academicYear: academicYear.trim(),
      gradeLevel: isMinistry ? 'Grade 8' : gradeLevel,
      schoolName: schoolName.trim(),
      sourceType: kind,
    };
    const records: any[] = [];
    if (isMinistry) {
      const missing = filled.filter((r) => r.score.trim() === '');
      if (missing.length) {
        setMessage({ ok: false, text: `Enter the Ministry score for ${missing.map((r) => r.subjectName).join(', ')}.` });
        return;
      }
      records.push({
        ...base,
        termName: 'Ministry Examination',
        semesterRank: overallRank || null,
        subjects: filled.map((r) => ({
          subjectName: r.subjectName.trim(),
          score: toNum(r.score),
          maxMarks: toNum(r.maxMarks) ?? 100,
        })),
      });
    } else {
      const sem = (key: 'semester1' | 'semester2') =>
        filled
          .filter((r) => r[key].trim() !== '')
          .map((r) => ({
            subjectName: r.subjectName.trim(),
            score: toNum(r[key]),
            maxMarks: toNum(r.maxMarks) ?? 100,
            yearlyAverage: toNum(r.yearlyAverage),
            rank: r.rank.trim() ? Number(r.rank) || null : null,
          }));
      const s1 = sem('semester1');
      const s2 = sem('semester2');
      const annual = {
        annualAverage: toNum(annualAverage),
        overallRank: overallRank || null,
        promotionStatus: promotionStatus || undefined,
      };
      if (s1.length) records.push({ ...base, termName: 'Semester 1', semesterRank: s1Rank || null, subjects: s1, ...annual });
      if (s2.length) records.push({ ...base, termName: 'Semester 2', semesterRank: s2Rank || null, subjects: s2, ...annual });
      if (records.length === 0) {
        setMessage({ ok: false, text: 'Enter Semester 1 and/or Semester 2 marks for at least one subject.' });
        return;
      }
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/v1/registrar/students/${encodeURIComponent(studentId)}/previous-records`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ records }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setMessage({ ok: false, text: extractApiError(json, 'Could not save previous records') });
        return;
      }
      setMessage({
        ok: true,
        text: isMinistry
          ? `Saved Grade 8 Ministry examination results (${base.academicYear}).`
          : `Saved ${base.gradeLevel} report card (${base.academicYear}, ${base.schoolName}).`,
      });
      reset();
      await onSaved?.();
    } finally {
      setSaving(false);
    }
  };

  const input = 'p-1.5 rounded border border-slate-300 text-xs';
  return (
    <form onSubmit={submit} className="p-4 rounded-xl bg-white border border-slate-200 space-y-3 text-xs">
      <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
        <Award className="w-4 h-4 text-[#0B1843]" /> Record previous academic history
      </h4>
      <p className="text-[11px] text-slate-500">
        For Grade 8 Ministry results and earlier grades completed at another school (or before MAFED records began).
        Current-year MAFED marks come only from the approved Teacher → Department Head → Head of Grade → Registrar chain.
      </p>
      {message && (
        <div
          className={`p-2 rounded-lg border font-semibold ${
            message.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {message.text}
        </div>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <label className="space-y-1">
          <span className="text-[10px] font-bold text-slate-500 uppercase">Record type</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as RecordKind)} className={`${input} w-full bg-white`}>
            <option value="TransferHistorical">Previous school report card</option>
            <option value="MinistryExam">Grade 8 Ministry examination</option>
            <option value="DirectEntry">Registrar entry (legacy record)</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[10px] font-bold text-slate-500 uppercase">Academic year</span>
          <input required value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} placeholder="e.g. 2024/2025" className={`${input} w-full`} />
        </label>
        <label className="space-y-1">
          <span className="text-[10px] font-bold text-slate-500 uppercase">Grade</span>
          <select value={isMinistry ? 'Grade 8' : gradeLevel} onChange={(e) => setGradeLevel(e.target.value)} disabled={isMinistry} className={`${input} w-full bg-white`}>
            {grades.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[10px] font-bold text-slate-500 uppercase">Issuing school</span>
          <input required value={schoolName} onChange={(e) => setSchoolName(e.target.value)} placeholder="School name" className={`${input} w-full`} />
        </label>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="text-[10px] uppercase text-slate-500">
            <tr>
              <th className="text-left py-1">Subject</th>
              {isMinistry ? (
                <th className="text-right py-1">Score</th>
              ) : (
                <>
                  <th className="text-right py-1">Semester 1</th>
                  <th className="text-right py-1">Semester 2</th>
                  <th className="text-right py-1">Yearly avg.</th>
                  <th className="text-right py-1">Rank</th>
                </>
              )}
              <th className="text-right py-1">Out of</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr key={idx}>
                <td className="py-1 pr-2">
                  <input value={r.subjectName} onChange={(e) => update(idx, { subjectName: e.target.value })} placeholder="Subject" className={`${input} w-full`} />
                </td>
                {isMinistry ? (
                  <td className="py-1 px-1">
                    <input type="number" step="0.01" min="0" value={r.score} onChange={(e) => update(idx, { score: e.target.value })} className={`${input} w-20 text-right font-mono`} />
                  </td>
                ) : (
                  <>
                    {(['semester1', 'semester2', 'yearlyAverage'] as const).map((k) => (
                      <td key={k} className="py-1 px-1">
                        <input type="number" step="0.01" min="0" value={r[k]} onChange={(e) => update(idx, { [k]: e.target.value })} className={`${input} w-20 text-right font-mono`} />
                      </td>
                    ))}
                    <td className="py-1 px-1">
                      <input type="number" min="1" value={r.rank} onChange={(e) => update(idx, { rank: e.target.value })} className={`${input} w-16 text-right font-mono`} />
                    </td>
                  </>
                )}
                <td className="py-1 px-1">
                  <input type="number" min="1" value={r.maxMarks} onChange={(e) => update(idx, { maxMarks: e.target.value })} className={`${input} w-16 text-right font-mono`} />
                </td>
                <td className="py-1 pl-1">
                  <button type="button" aria-label="Remove subject" onClick={() => setRows((p) => (p.length > 1 ? p.filter((_, i) => i !== idx) : p))} className="text-rose-600 p-1">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" onClick={() => setRows((p) => [...p, emptyRow()])} className="mt-1 text-[#0B1843] font-bold hover:underline inline-flex items-center gap-1">
          <Plus className="w-3.5 h-3.5" /> Add subject
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {!isMinistry && (
          <>
            <label className="space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Semester 1 rank</span>
              <input value={s1Rank} onChange={(e) => setS1Rank(e.target.value)} placeholder="e.g. 4 / 52" className={`${input} w-full`} />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Semester 2 rank</span>
              <input value={s2Rank} onChange={(e) => setS2Rank(e.target.value)} placeholder="e.g. 3 / 52" className={`${input} w-full`} />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Yearly average</span>
              <input type="number" step="0.01" min="0" max="100" value={annualAverage} onChange={(e) => setAnnualAverage(e.target.value)} className={`${input} w-full`} />
            </label>
          </>
        )}
        <label className="space-y-1">
          <span className="text-[10px] font-bold text-slate-500 uppercase">{isMinistry ? 'National rank' : 'Yearly rank'}</span>
          <input value={overallRank} onChange={(e) => setOverallRank(e.target.value)} placeholder="optional" className={`${input} w-full`} />
        </label>
        {!isMinistry && (
          <label className="space-y-1">
            <span className="text-[10px] font-bold text-slate-500 uppercase">Promotion</span>
            <select value={promotionStatus} onChange={(e) => setPromotionStatus(e.target.value)} className={`${input} w-full bg-white`}>
              <option value="">Not stated</option>
              <option value="Promoted">Promoted</option>
              <option value="Retained">Retained</option>
            </select>
          </label>
        )}
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={saving} className="bg-[#0B1843] text-white font-bold">
          {saving ? 'Saving…' : 'Save previous record'}
        </Button>
      </div>
    </form>
  );
}
