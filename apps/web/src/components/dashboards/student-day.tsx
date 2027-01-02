'use client';

import { useT } from '@/lib/i18n';
import React from 'react';
import Link from '@/components/ui/link';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AssignmentItem, TimetablePeriod } from '@/lib/student-data';
import { EmptyNote, LoadingLines, Panel, PanelLink, useSchoolClock } from './parts';
import { lessonStates } from './teacher-today';

/** The student's school day as a strip of lessons, headed by the one that matters now. */
export function StudentDay({ timetable, loading }: { timetable: TimetablePeriod[]; loading: boolean }) {
  const tr = useT();
  const clock = useSchoolClock();
  const weekday = clock?.day.split(/[ ,]/)[0];
  const lessons = timetable.filter((p) => p.dayOfWeek === weekday).sort((a, b) => a.periodNo - b.periodNo);
  const states = lessonStates(lessons, clock?.minutes ?? null);
  const at = states.includes('now') ? states.indexOf('now') : states.indexOf('next');
  const main = at >= 0 ? lessons[at] : undefined;
  const headline = main
    ? `${states[at] === 'now' ? 'Now' : 'Next'}: ${main.subjectName}`
    : lessons.length > 0
      ? 'Lessons are finished for today'
      : timetable.length > 0
        ? 'No lessons today'
        : loading
          ? 'Your lessons…'
          : 'Your timetable is not published yet';

  return (
    <section aria-label={tr('Today\'s lessons')} className="rounded-xl border border-violet-200 bg-violet-50 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-violet-900">{tr(clock?.day) ?? tr('Today')}</p>
          <h2 className="mt-1 text-xl font-extrabold text-slate-900 sm:text-2xl">{tr(headline)}</h2>
          {main && (
            <p className="mt-1 text-sm text-slate-700">
              {tr('{0} to {1}{2}{3}', [main.startTime, main.endTime, main.classroom ? ` · ${main.classroom}` : '', main.teacherName ? ` · ${main.teacherName}` : ''])}
            </p>
          )}
        </div>
        <PanelLink href="/student/timetable">{tr('Full week')}</PanelLink>
      </div>
      {lessons.length > 0 && (
        <ol className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {lessons.map((p, i) => (
            <li
              key={p.periodNo}
              aria-current={states[i] === 'now' ? 'time' : undefined}
              className={cn(
                'min-w-0 rounded-lg border px-3 py-2',
                states[i] === 'now' ? 'border-violet-800 bg-violet-800 text-white' : states[i] === 'finished' ? 'border-transparent bg-violet-100 text-slate-600' : 'border-violet-200 bg-white text-slate-900',
              )}
            >
              <span className="block text-xs tabular-nums">{p.startTime}{states[i] === 'finished' && <span className="sr-only">{' '}{tr('(finished)')}</span>}</span>
              <span className="block break-words text-sm font-bold leading-snug">{tr(p.subjectName)}</span>
              <span className="block break-words text-xs">{p.classroom}{p.isLab ? tr(' · Lab') : ''}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** The day on the school's clock (UTC+3 all year), whatever the computer is set to. */
const dayNumber = (d: Date) => Math.floor((d.getTime() + 3 * 3_600_000) / 86_400_000);

/** How far away a due date is, in the words a student would use. */
export function dueIn(dueDate: string, now: Date): { text: string; tone: 'late' | 'soon' | 'later' } {
  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) return { text: 'No date', tone: 'later' };
  const days = dayNumber(due) - dayNumber(now);
  if (due.getTime() < now.getTime() && days < 0) return { text: days === -1 ? '1 day late' : `${-days} days late`, tone: 'late' };
  if (days === 0) return { text: 'Today', tone: 'soon' };
  if (days === 1) return { text: 'Tomorrow', tone: 'soon' };
  return { text: `${days} days`, tone: 'later' };
}

const dueText = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Addis_Ababa', day: 'numeric', month: 'short', ...(iso.length > 10 ? { hour: '2-digit', minute: '2-digit' } : {}) }).format(d);
};

export function StudentDueWork({ assignments, loading, onSubmit }: { assignments: AssignmentItem[]; loading: boolean; onSubmit: (id: string) => void }) {
  const tr = useT();
  const now = new Date();
  const time = (a: AssignmentItem) => new Date(a.dueDate).getTime() || Infinity;
  const rows = [...assignments].sort((a, b) => time(a) - time(b));
  return (
    <Panel title={tr('Work to hand in')} action={<PanelLink href="/student/assignments">{tr('All assignments')}</PanelLink>}>
      {rows.length === 0 ? (
        loading ? <LoadingLines /> : <EmptyNote>{tr('You have nothing to hand in.')}</EmptyNote>
      ) : (
        <ul className="divide-y divide-slate-100">
          {rows.map((a) => {
            const due = dueIn(a.dueDate, now);
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                <span
                  className={cn(
                    'w-24 shrink-0 rounded-lg px-2 py-2 text-center text-xs font-bold',
                    due.tone === 'late' ? 'bg-rose-50 text-rose-800' : due.tone === 'soon' ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700',
                  )}
                >
                  {tr(due.text)}
                </span>
                <div className="min-w-0 flex-1 basis-48">
                  <p className="text-sm font-bold text-slate-900">{tr(a.title)}</p>
                  <p className="text-xs text-slate-600">
                    {tr('{0} · {1} · out of {2} · due {3}{4}', [a.subjectName, a.teacherName, a.maxScore, tr(dueText(a.dueDate)), a.submission?.status === 'ResubmissionRequested' ? tr(' · returned to you') : ''])}
                  </p>
                </div>
                <button type="button" onClick={() => onSubmit(a.id)} className="rounded-lg border border-[#0B1843] px-3 py-1.5 text-xs font-bold text-[#0B1843] hover:bg-slate-50">
                  {tr('Hand in')}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

export interface StandingRow {
  label: string;
  value: string;
  note: string;
  href: string;
}

/** The student's own three numbers, as quiet lines beside the work. */
export function StudentStanding({ rows }: { rows: StandingRow[] }) {
  const tr = useT();
  return (
    <Panel title={tr('How I am doing')}>
      <ul className="divide-y divide-slate-100">
        {rows.map((r) => (
          <li key={r.label}>
            <Link href={r.href} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-3 hover:bg-slate-50">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-slate-900">{tr(r.label)}</span>
                <span className="block text-xs text-slate-500">{tr(r.note)}</span>
              </span>
              <strong className="shrink-0 text-lg font-extrabold text-slate-900">{tr(r.value)}</strong>
              <ArrowRight className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
