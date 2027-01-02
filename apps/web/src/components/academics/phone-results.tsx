'use client';

import { useT } from '@/lib/i18n';
import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { DecisionBadge, type ResultOutcome } from './outcome-badge';
import { averageNote, fmt, MarkValue, type AnnualDecisionView, type SemesterSummary, type SubjectMeta, type YearCell, type YearStudentRow } from './year-results-table';

type Period = 's1' | 's2' | 'year';
const PERIODS: Array<{ key: Period; label: string }> = [{ key: 's1', label: 'Semester 1' }, { key: 's2', label: 'Semester 2' }, { key: 'year', label: 'Year' }];

const place = (rank: number | null, of: number | null | undefined) => (rank === null ? null : of ? `${rank} of ${of}` : String(rank));

/** Average, total and ranks of a semester or of the year, by the same rules as the results table. */
export function periodFigures(row: YearStudentRow, period: Period, sectionSize: number | null, gradeSize: number | null) {
  if (period === 'year') {
    const y = row.yearly;
    return {
      average: y.complete ? fmt(y.average) : null, total: y.complete ? fmt(y.total) : null,
      section: place(y.sectionRank, y.rankedSectionCount ?? sectionSize), grade: place(y.gradeRank, y.rankedGradeCount ?? gradeSize), waiting: null,
    };
  }
  const s: SemesterSummary = period === 's1' ? row.semester1 : row.semester2;
  const prev = s.previousSchool;
  return {
    average: fmt(prev?.average ?? (s.complete ? s.average : null)),
    total: prev && prev.total !== null ? (prev.maxTotal ? `${fmt(prev.total)} / ${fmt(prev.maxTotal)}` : fmt(prev.total)) : s.complete ? fmt(s.total) : null,
    section: s.includesPreviousSchool ? prev?.rank ?? null : place(s.sectionRank, s.rankedSectionCount ?? sectionSize),
    grade: s.includesPreviousSchool ? null : place(s.gradeRank, s.rankedGradeCount ?? gradeSize),
    waiting: !s.complete && s.entered > 0 ? `${s.entered} of ${s.subjects} subjects have a mark` : null,
  };
}

/** What a reader wants first: the year when it is finished, otherwise the newest semester with a mark. */
export function firstPeriod(row: YearStudentRow): Period {
  if (row.yearly.complete) return 'year';
  return row.semester2.entered > 0 ? 's2' : 's1';
}

function Parts({ cell }: { cell: YearCell }) {
  const c = cell.components;
  const parts = [['Test', c?.test], ['Assignment', c?.assignment], ['Final', c?.finalExam]] as const;
  if (!c || parts.every(([, v]) => v === null || v === undefined)) return <p className="text-sm text-slate-700"><MarkValue cell={cell} detailed /></p>;
  return (
    <dl className="grid grid-cols-3 gap-2">
      {parts.map(([name, v]) => <div key={name}><dt className="text-xs text-slate-600">{name}</dt><dd className="text-sm font-semibold tabular-nums text-slate-900">{fmt(v) ?? '–'}</dd></div>)}
    </dl>
  );
}

/** The results of one grade on a phone: the answer first, then one line for each subject. Wider screens and print use the table. */
export function PhoneResults({ row, subjects, sectionSize, gradeSize, decision }: { row: YearStudentRow; subjects: SubjectMeta[]; sectionSize: number | null; gradeSize: number | null; decision?: AnnualDecisionView | null }) {
  const tr = useT();
  const [period, setPeriod] = useState<Period>(() => firstPeriod(row));
  const names = new Map(subjects.map((s) => [s.subjectId, s.name]));
  const f = periodFigures(row, period, sectionSize, gradeSize);
  const note = averageNote(row);
  const decided = decision && ['Pass', 'Fail'].includes(decision.decisionOutcome);
  return (
    <div className="space-y-4" data-testid="phone-results">
      <div role="group" aria-label={tr('Period')} className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
        {PERIODS.map((p) => (
          <button key={p.key} type="button" aria-pressed={period === p.key} onClick={() => setPeriod(p.key)} className={`min-h-10 rounded-lg text-sm ${period === p.key ? 'bg-white font-bold text-stitch-primary shadow-xs' : 'font-medium text-slate-700'}`}>{tr(p.label)}</button>
        ))}
      </div>
      <div className="rounded-2xl bg-stitch-primary p-4 text-white" aria-live="polite">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-slate-200">{period === 'year' ? tr('Year average') : tr('Average')}</p>
            <p className="font-heading text-4xl font-extrabold tabular-nums">{f.average ?? '–'}</p>
          </div>
          {period === 'year' && decided && <DecisionBadge outcome={decision.decisionOutcome as ResultOutcome} progression={decision.progressionStatus} />}
        </div>
        {f.average === null && <p className="mt-1 text-sm text-slate-200">{tr(f.waiting) ?? (period === 'year' ? tr('Ready when both semesters are published.') : tr('No marks yet.'))}</p>}
        <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-white/20 pt-3">
          {([['Total', f.total], ['Section rank', f.section], ['Grade rank', f.grade]] as const).map(([k, v]) => <div key={k}><dt className="text-xs text-slate-200">{tr(k)}</dt><dd className="text-sm font-bold tabular-nums">{tr(v) ?? '–'}</dd></div>)}
        </dl>
      </div>
      <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
        {row.subjects.map((s) => {
          const cell = period === 's2' ? s.s2 : s.s1;
          const value = period === 'year' ? s.average : cell.value;
          return (
            <li key={s.subjectId}>
              <details className="group">
                <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1 text-sm font-semibold text-slate-900">{tr(names.get(s.subjectId)) ?? tr('Subject')}</span>
                  <span className={`text-right tabular-nums text-slate-900 ${value === null ? 'text-sm' : 'text-base font-bold'}`}>{period === 'year' ? fmt(value) ?? '–' : <MarkValue cell={cell} detailed={cell.value === null} />}</span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="bg-slate-50 px-4 py-3">
                  {period === 'year' ? (
                    <dl className="grid grid-cols-2 gap-2">
                      {[s.s1, s.s2].map((c, i) => <div key={i}><dt className="text-xs text-slate-600">{tr('Semester {0}', [i + 1])}</dt><dd className="text-sm font-semibold text-slate-900"><MarkValue cell={c} detailed /></dd></div>)}
                    </dl>
                  ) : <Parts cell={cell} />}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      {note && <p className="text-sm text-amber-900">{tr(note)}</p>}
    </div>
  );
}
