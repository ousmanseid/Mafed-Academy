'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Award, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { HistoryEntry, PreviousHistoryPlan, HistorySlot } from '@/components/academics/academic-record-views';
import { extractApiError } from './types';
import { HistoryCoursePicker, useGradeCourses } from './history-course-picker';
import { toast } from '@/lib/toast';

type SourceKind = 'TransferHistorical' | 'DirectEntry';
type Semester = 'Semester 1' | 'Semester 2';

interface SubjectRow {
  /** The MAFED course (course storage) this row records marks for. */
  subjectId: string;
  subjectName: string;
  semester1: string;
  semester2: string;
  /**
   * A yearly average printed on an already-saved source report card. It is kept as source data and sent back
   * unchanged; it is never typed: the yearly average shown in the form is calculated from the semester marks.
   */
  yearlyAverage: string;
  maxMarks: string;
}

/** Yearly course average: the mean of the semester marks entered (the server's annual merge uses the same rule). */
function courseYearly(r: SubjectRow, semesters: Semester[]): number | null {
  const vals = semesters
    .map((s) => toNum(r[s === 'Semester 1' ? 'semester1' : 'semester2']))
    .filter((v): v is number => v !== null && Number.isFinite(v));
  return vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100 : null;
}

/** Semester average across courses: total marks / total "out of" × 100 (the server stores the same figure). */
function semesterAverage(rows: SubjectRow[], semester: Semester): number | null {
  const key = semester === 'Semester 1' ? 'semester1' : 'semester2';
  let total = 0;
  let max = 0;
  for (const r of rows) {
    const v = toNum(r[key]);
    const m = toNum(r.maxMarks) ?? 100;
    if (!r.subjectId || v === null || !Number.isFinite(v) || !Number.isFinite(m) || m <= 0) continue;
    total += Math.round(v * 100) / 100;
    max += Math.round(m * 100) / 100;
  }
  return max > 0 ? Math.round((total / max) * 10000) / 100 : null;
}

const emptyRow = (): SubjectRow => ({ subjectId: '', subjectName: '', semester1: '', semester2: '', yearlyAverage: '', maxMarks: '100' });
const toNum = (v: string) => (v.trim() === '' ? null : Number(v));
const str = (v: number | string | null | undefined) => (v === null || v === undefined ? '' : String(v));
const YEAR_RE = /^(\d{4})\s*[-/]\s*(\d{4})$/;

/** What the editor is working on: the Ministry result, or one grade's report card (one or both semesters). */
type Target = { kind: 'ministry' } | { kind: 'report'; gradeNumber: number; semesters: Semester[] };

const targetKey = (t: Target | null) => (!t ? '' : t.kind === 'ministry' ? 'ministry' : `grade${t.gradeNumber}`);

/** Report-card targets that still have at least one semester to add, grouped per grade. */
function addableTargets(plan: PreviousHistoryPlan | null): Array<{ target: Target; label: string; reason: string }> {
  if (!plan) return [];
  const out: Array<{ target: Target; label: string; reason: string }> = [];
  if (plan.addable.some((s) => s.kind === 'MinistryExam')) {
    out.push({ target: { kind: 'ministry' }, label: 'Grade 8 Ministry examination (one score)', reason: 'Grade 8 Ministry examination result' });
  }
  const byGrade = new Map<number, HistorySlot[]>();
  for (const s of plan.addable.filter((x) => x.kind === 'ReportCard')) byGrade.set(s.gradeNumber, [...(byGrade.get(s.gradeNumber) ?? []), s]);
  for (const [g, slots] of [...byGrade.entries()].sort((a, b) => a[0] - b[0])) {
    const semesters = slots.map((s) => s.semester as Semester).sort();
    out.push({
      target: { kind: 'report', gradeNumber: g, semesters },
      label: `Grade ${g} report card — ${semesters.length === 2 ? 'Semester 1 & 2' : `${semesters[0]} only`}`,
      reason: slots[0]!.reason,
    });
  }
  return out;
}

/**
 * Registrar entry of a student's previous academic history. Only the student's applicable records are offered
 * (computed by the server from the current grade, entry grade, admission semester and records already saved):
 * the Grade 8 Ministry examination (one score out of 100, one per student), report cards of grades completed
 * before joining MAFED, and — for a second-semester admission — the admission grade's Semester 1. Future grades
 * never appear. A saved record leaves the add list and is corrected through Edit (saving it again updates it).
 */
export function PreviousRecordsEditor({
  studentId,
  plan,
  editing,
  defaultSchool,
  onCancelEdit,
  onSaved,
}: {
  studentId: string;
  plan: PreviousHistoryPlan | null;
  /** A saved record opened for correction (from the history list). */
  editing?: HistoryEntry | null;
  defaultSchool?: string;
  onCancelEdit?: () => void;
  onSaved?: (text: string) => void | Promise<void>;
}) {
  const options = useMemo(() => addableTargets(plan), [plan]);
  const [target, setTarget] = useState<Target | null>(null);
  const [source, setSource] = useState<SourceKind>('TransferHistorical');
  const [academicYear, setAcademicYear] = useState('');
  const [schoolName, setSchoolName] = useState(defaultSchool || '');
  const [ministryScore, setMinistryScore] = useState('');
  const [rows, setRows] = useState<SubjectRow[]>([emptyRow()]);
  const [s1Rank, setS1Rank] = useState('');
  const [s2Rank, setS2Rank] = useState('');
  const [overallRank, setOverallRank] = useState('');
  const [promotionStatus, setPromotionStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const reset = (next: Target | null) => {
    setTarget(next);
    setRows([emptyRow()]);
    setS1Rank('');
    setS2Rank('');
    setOverallRank('');
    setPromotionStatus('');
    setMinistryScore('');
    setAcademicYear('');
    setSchoolName(defaultSchool || '');
    setSource('TransferHistorical');
  };

  // Add mode follows the first applicable record; it moves on once that record is saved.
  useEffect(() => {
    if (editing) return;
    if (!target || !options.some((o) => targetKey(o.target) === targetKey(target))) reset(options[0]?.target ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options, editing]);

  // Edit mode: prefill from the saved record.
  useEffect(() => {
    if (!editing) return;
    setMessage(null);
    setAcademicYear(editing.academicYear || '');
    setSchoolName(editing.schoolName || '');
    if (editing.isMinistryExam) {
      setTarget({ kind: 'ministry' });
      setMinistryScore(str(editing.ministry?.score));
      setOverallRank(str(editing.ministry?.rank));
      return;
    }
    const g = Number((editing.gradeName.match(/\d+/) ?? ['0'])[0]);
    // Semesters this grade can hold: the saved ones plus any still-applicable one.
    const semesters = (plan?.slots ?? []).filter((s) => s.kind === 'ReportCard' && s.gradeNumber === g).map((s) => s.semester as Semester);
    setTarget({ kind: 'report', gradeNumber: g, semesters: semesters.length ? [...new Set(semesters)].sort() : ['Semester 1', 'Semester 2'] });
    setSource(editing.sourceType === 'DirectEntry' ? 'DirectEntry' : 'TransferHistorical');
    setRows(
      editing.subjects.length
        ? editing.subjects.map((s) => ({
          subjectId: s.subjectId ?? '',
          subjectName: s.subjectName,
          semester1: str(s.semester1),
          semester2: str(s.semester2),
          yearlyAverage: str(s.yearlyAverage),
          maxMarks: str(s.maxMarks || 100),
        }))
        : [emptyRow()],
    );
    setS1Rank(str(editing.semester1?.rank));
    setS2Rank(str(editing.semester2?.rank));
    setOverallRank(str(editing.yearly?.rank));
    setPromotionStatus(editing.promotionStatus || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  const isMinistry = target?.kind === 'ministry';
  const semesters: Semester[] = target?.kind === 'report' ? target.semesters : [];
  const fixedYear =
    target?.kind === 'report'
      ? plan?.slots.find((s) => s.kind === 'ReportCard' && s.gradeNumber === target.gradeNumber && s.fixedAcademicYear)?.fixedAcademicYear ?? null
      : null;
  useEffect(() => {
    if (fixedYear && !editing) setAcademicYear(fixedYear.replace('-', '/'));
  }, [fixedYear, editing]);

  const gradeCourses = useGradeCourses(target?.kind === 'report' ? target.gradeNumber : null);
  const takenIds = useMemo(() => new Set(rows.map((r) => r.subjectId).filter(Boolean)), [rows]);
  // Rows saved before course linking have a name but no course: match the name to the grade's course once loaded.
  useEffect(() => {
    if (!gradeCourses.courses.length) return;
    setRows((prev) =>
      prev.some((r) => !r.subjectId && r.subjectName)
        ? prev.map((r) => {
          if (r.subjectId || !r.subjectName) return r;
          const m = gradeCourses.courses.find((c) => c.name.toLowerCase() === r.subjectName.trim().toLowerCase());
          return m ? { ...r, subjectId: m.id, subjectName: m.name } : r;
        })
        : prev,
    );
  }, [gradeCourses.courses]);

  const update = (idx: number, patch: Partial<SubjectRow>) => setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));

  const validate = (): string | null => {
    const y = academicYear.trim().match(YEAR_RE);
    if (!y || Number(y[2]) !== Number(y[1]) + 1) return 'Enter the academic year as two consecutive years, e.g. 2024/2025.';
    if (!schoolName.trim()) return 'Enter the school that issued the record.';
    if (isMinistry) {
      const score = toNum(ministryScore);
      if (score === null || !Number.isFinite(score) || score < 0 || score > 100) return 'Enter the Grade 8 Ministry examination result: one score between 0 and 100.';
      return null;
    }
    const unlinked = rows.find((r) => !r.subjectId && (r.subjectName.trim() || r.semester1.trim() || r.semester2.trim()));
    if (unlinked) {
      return unlinked.subjectName.trim()
        ? `"${unlinked.subjectName.trim()}" is not a registered course of this grade. Select the matching course from course storage.`
        : 'Select a course for every row that has marks.';
    }
    const filled = rows.filter((r) => r.subjectId);
    if (filled.length === 0) return 'Add at least one course.';
    const names = new Set<string>();
    for (const r of filled) {
      const key = r.subjectId;
      if (names.has(key)) return `${r.subjectName.trim()} is listed twice.`;
      names.add(key);
      // Previous-school marks preserve their original mark and grading scale (default out of 100).
      const parsedScale = toNum(r.maxMarks);
      const max = parsedScale === null ? 100 : parsedScale;
      if (!Number.isFinite(max) || max <= 0 || max > 1000) {
        return `${r.subjectName.trim()}: grading scale must be a positive number up to 1000.`;
      }
      for (const k of ['semester1', 'semester2'] as const) {
        const v = toNum(r[k]);
        if (v !== null && (!Number.isFinite(v) || v < 0 || v > max)) return `${r.subjectName.trim()}: marks must be between 0 and ${max}.`;
      }
    }
    const anyMarks = filled.some((r) => semesters.some((s) => r[s === 'Semester 1' ? 'semester1' : 'semester2'].trim() !== ''));
    if (!anyMarks) return `Enter ${semesters.join(' and/or ')} marks for at least one subject.`;
    return null;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (!target) return;
    const problem = validate();
    if (problem) {
      setMessage({ ok: false, text: problem });
      return;
    }
    const gradeLevel = target.kind === 'ministry' ? 'Grade 8' : `Grade ${target.gradeNumber}`;
    const base = { academicYear: academicYear.trim(), gradeLevel, schoolName: schoolName.trim() };
    const records: any[] = [];
    if (target.kind === 'ministry') {
      records.push({ ...base, sourceType: 'MinistryExam', termName: 'Ministry Examination', semesterRank: overallRank || null, ministryScore: toNum(ministryScore), subjects: [] });
    } else {
      const filled = rows.filter((r) => r.subjectId);
      // Averages are never sent: the server calculates semester and yearly averages from the marks.
      const annual = { overallRank: overallRank || null, promotionStatus: promotionStatus || undefined };
      for (const sem of semesters) {
        const key = sem === 'Semester 1' ? 'semester1' : 'semester2';
        const subjects = filled
          .filter((r) => r[key].trim() !== '')
          .map((r) => ({ subjectId: r.subjectId, subjectName: r.subjectName.trim(), score: toNum(r[key]), maxMarks: toNum(r.maxMarks) ?? 100 }));
        if (subjects.length) {
          records.push({ ...base, sourceType: source, termName: sem, semesterRank: (sem === 'Semester 1' ? s1Rank : s2Rank) || null, subjects, ...annual });
        }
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
        const err = extractApiError(json, 'Could not save previous records');
        toast.error('Previous record not saved', { description: err });
        return;
      }
      const text =
        target.kind === 'ministry'
          ? `${editing ? 'Updated' : 'Saved'} the Grade 8 Ministry examination result: ${ministryScore} / 100.`
          : `${editing ? 'Updated' : 'Saved'} the ${gradeLevel} report card (${records.map((r) => r.termName).join(' & ')}, ${base.academicYear}).`;
      toast.success('Previous academic record saved', { description: text });
      if (!editing) reset(null);
      await onSaved?.(text);
    } finally {
      setSaving(false);
    }
  };

  const input = 'p-1.5 rounded border border-slate-300 text-xs';
  const heading = editing
    ? `Edit ${editing.isMinistryExam ? 'Grade 8 Ministry examination result' : `${editing.gradeName} report card`}`
    : 'Add previous academic record';

  return (
    <form onSubmit={submit} className="p-4 rounded-xl bg-white border border-slate-200 space-y-3 text-xs" data-testid="previous-records-editor">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
            <Award className="w-4 h-4 text-[#0B1843]" /> {heading}
          </h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Only the records that apply to this student are offered: grades completed before joining MAFED, the Grade 8 Ministry result and, for a
            second-semester admission, the admission grade&apos;s first semester. MAFED results come from the approved marks chain.
          </p>
        </div>
        {editing && onCancelEdit && (
          <button type="button" onClick={onCancelEdit} className="text-slate-400 hover:text-slate-700 p-1" aria-label="Cancel editing">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      {message && (
        <div className={`p-2 rounded-lg border font-semibold ${message.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`} role="status">
          {message.text}
        </div>
      )}

      {!editing && options.length === 0 ? (
        <p className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-600" data-testid="history-all-saved">
          {plan
            ? 'All applicable previous records are saved. Use Edit on a record above to correct it.'
            : 'Loading the records that apply to this student…'}
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Record</span>
              {editing ? (
                <p className="p-1.5 rounded border border-slate-200 bg-slate-50 font-semibold">
                  {isMinistry ? 'Grade 8 Ministry examination' : `Grade ${target?.kind === 'report' ? target.gradeNumber : ''} — ${semesters.join(' & ')}`}
                </p>
              ) : (
                <select
                  value={targetKey(target)}
                  onChange={(e) => reset(options.find((o) => targetKey(o.target) === e.target.value)?.target ?? null)}
                  className={`${input} w-full bg-white`}
                  data-testid="history-record-select"
                >
                  {options.map((o) => (
                    <option key={targetKey(o.target)} value={targetKey(o.target)}>
                      {o.label}
                    </option>
                  ))}
                </select>
              )}
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Academic year</span>
              <input
                required
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                placeholder="e.g. 2024/2025"
                disabled={Boolean(fixedYear) && !editing}
                className={`${input} w-full`}
                aria-label="Academic year"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Issuing school</span>
              <input required value={schoolName} onChange={(e) => setSchoolName(e.target.value)} placeholder="School name" className={`${input} w-full`} aria-label="Issuing school" />
            </label>
          </div>
          {!isMinistry && (
            <label className="inline-flex items-center gap-2">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Source</span>
              <select value={source} onChange={(e) => setSource(e.target.value as SourceKind)} className={`${input} bg-white`}>
                <option value="TransferHistorical">Previous school report card</option>
                <option value="DirectEntry">Registrar entry (legacy record)</option>
              </select>
            </label>
          )}

          {isMinistry ? (
            <div className="flex flex-wrap items-end gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
              <label className="space-y-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Ministry examination result</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    required
                    aria-label="Grade 8 Ministry examination score"
                    value={ministryScore}
                    onChange={(e) => setMinistryScore(e.target.value)}
                    className={`${input} w-24 text-right font-mono text-sm`}
                  />
                  <span className="font-mono font-bold text-slate-600">/ 100</span>
                </div>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase">National rank</span>
                <input value={overallRank} onChange={(e) => setOverallRank(e.target.value)} placeholder="optional" className={`${input} w-28`} />
              </label>
              <p className="text-[11px] text-slate-500 max-w-sm">One national score for the whole examination; a student has one Grade 8 Ministry record.</p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
                <span className="text-[10px] font-bold uppercase text-slate-500">
                  Grade {target?.kind === 'report' ? target.gradeNumber : ''} courses from course storage
                </span>
                <select
                  value={departmentFilter}
                  onChange={(e) => setDepartmentFilter(e.target.value)}
                  className={`${input} bg-white`}
                  aria-label="Filter courses by department"
                >
                  <option value="">All departments</option>
                  {gradeCourses.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <span className="text-[11px] text-slate-500">
                  {gradeCourses.loading ? 'Loading courses…' : gradeCourses.error ?? `${gradeCourses.courses.length} courses available`}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px]">
                  <thead className="text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="text-left py-1">Course</th>
                      {semesters.map((s) => (
                        <th key={s} className="text-right py-1">{s}</th>
                      ))}
                      {semesters.length === 2 && (
                        <th className="text-right py-1" title="Calculated automatically from the two semester marks">Yearly avg. (auto)</th>
                      )}
                      <th className="text-right py-1">Out of</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, idx) => (
                      <tr key={idx}>
                        <td className="py-1 pr-2">
                          <HistoryCoursePicker
                            courses={gradeCourses.courses}
                            value={r.subjectId}
                            departmentId={departmentFilter}
                            takenIds={takenIds}
                            label={`Course ${idx + 1}`}
                            onChange={(c) => update(idx, { subjectId: c?.id ?? '', subjectName: c?.name ?? '' })}
                          />
                          {!r.subjectId && r.subjectName && (
                            <p className="mt-0.5 text-[10px] text-amber-700">Saved as “{r.subjectName}”: select the matching course.</p>
                          )}
                        </td>
                        {semesters.map((s) => {
                          const k = s === 'Semester 1' ? 'semester1' : 'semester2';
                          const maxScale = toNum(r.maxMarks) ?? 100;
                          return (
                            <td key={s} className="py-1 px-1">
                              <input type="number" step="0.01" min="0" max={maxScale > 0 ? maxScale : 1000} value={r[k]} onChange={(e) => update(idx, { [k]: e.target.value })} className={`${input} w-20 text-right font-mono`} aria-label={`${s} mark ${idx + 1}`} />
                            </td>
                          );
                        })}
                        {semesters.length === 2 && (
                          <td className="py-1 px-1 text-right font-mono text-slate-700" data-testid={`yearly-auto-${idx}`}>
                            {courseYearly(r, semesters) ?? '—'}
                            {r.yearlyAverage && toNum(r.yearlyAverage) !== courseYearly(r, semesters) && (
                              <span className="block text-[9px] text-slate-400" title="As printed on the source report card (kept as source data)">
                                printed {r.yearlyAverage}
                              </span>
                            )}
                          </td>
                        )}
                        <td className="py-1 px-1 text-right font-mono text-slate-700">
                          <div className="inline-flex items-center justify-end gap-1">
                            <span className="text-slate-400">/</span>
                            <input
                              type="number"
                              step="0.01"
                              min="1"
                              max="1000"
                              value={r.maxMarks}
                              onChange={(e) => update(idx, { maxMarks: e.target.value })}
                              className={`${input} w-16 text-right font-mono`}
                              aria-label={`Grading scale out of for row ${idx + 1}`}
                              title="Original grading scale on the source report card (e.g. 100, 60, 50)"
                            />
                          </div>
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
                  <Plus className="w-3.5 h-3.5" /> Add course
                </button>
              </div>
              <div className="flex flex-wrap gap-3 rounded-lg bg-slate-50 border border-slate-100 px-3 py-2 text-[11px] text-slate-600" data-testid="history-auto-averages">
                {semesters.map((s) => (
                  <span key={s}>
                    {s} average: <strong className="font-mono text-slate-900">{semesterAverage(rows, s) ?? '—'}</strong>
                  </span>
                ))}
                {semesters.length === 2 && (
                  <span>
                    Yearly average:{' '}
                    <strong className="font-mono text-slate-900">
                      {(() => {
                        const a = semesterAverage(rows, 'Semester 1');
                        const b = semesterAverage(rows, 'Semester 2');
                        const v = [a, b].filter((x): x is number => x !== null);
                        return v.length ? Math.round((v.reduce((x, y) => x + y, 0) / v.length) * 100) / 100 : '—';
                      })()}
                    </strong>
                  </span>
                )}
                <span className="text-slate-400">Calculated automatically from the marks. Ranks are only copied from the source report card.</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {semesters.includes('Semester 1') && (
                  <label className="space-y-1">
                    <span className="text-[10px] font-bold text-slate-500 uppercase">Semester 1 rank on source card</span>
                    <input value={s1Rank} onChange={(e) => setS1Rank(e.target.value)} placeholder="e.g. 4 / 52" className={`${input} w-full`} />
                  </label>
                )}
                {semesters.includes('Semester 2') && (
                  <label className="space-y-1">
                    <span className="text-[10px] font-bold text-slate-500 uppercase">Semester 2 rank on source card</span>
                    <input value={s2Rank} onChange={(e) => setS2Rank(e.target.value)} placeholder="e.g. 3 / 52" className={`${input} w-full`} />
                  </label>
                )}
                {semesters.length === 2 && (
                  <>
                    <label className="space-y-1">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">Yearly rank on source card</span>
                      <input value={overallRank} onChange={(e) => setOverallRank(e.target.value)} placeholder="optional" className={`${input} w-full`} />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">Promotion</span>
                      <select value={promotionStatus} onChange={(e) => setPromotionStatus(e.target.value)} className={`${input} w-full bg-white`}>
                        <option value="">Not stated</option>
                        <option value="Promoted">Promoted</option>
                        <option value="Retained">Retained</option>
                      </select>
                    </label>
                  </>
                )}
              </div>
            </>
          )}

          <div className="flex justify-end gap-2">
            {editing && onCancelEdit && (
              <Button type="button" variant="outline" onClick={onCancelEdit}>
                Cancel
              </Button>
            )}
            <Button type="submit" disabled={saving || !target} className="bg-[#0B1843] text-white font-bold" data-testid="history-save">
              {saving ? 'Saving…' : editing ? 'Save changes' : isMinistry ? 'Save Ministry result' : 'Save previous record'}
            </Button>
          </div>
        </>
      )}
    </form>
  );
}
