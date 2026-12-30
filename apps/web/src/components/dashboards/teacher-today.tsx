'use client';

import React from 'react';
import Link from '@/components/ui/link';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { TeacherOverviewData, TeacherScheduleSlot } from '@/lib/use-teacher-store';
import { EmptyNote, LoadingLines, Panel, PanelLink, toMinutes, useSchoolClock, WorkList, type WorkItem } from './parts';

export type LessonState = 'finished' | 'now' | 'next' | 'later';

/** Where each lesson of the day stands at this minute; only the first lesson still to come is "next". */
export function lessonStates(slots: Array<Pick<TeacherScheduleSlot, 'startTime' | 'endTime'>>, minutes: number | null): LessonState[] {
  let nextGiven = false;
  return slots.map((slot) => {
    const start = toMinutes(slot.startTime);
    const end = toMinutes(slot.endTime);
    if (minutes === null || start === null || end === null) return 'later';
    if (minutes >= end) return 'finished';
    if (minutes >= start) return 'now';
    if (nextGiven) return 'later';
    nextGiven = true;
    return 'next';
  });
}

const STATE_LABEL: Record<LessonState, string | null> = { now: 'Now', next: 'Next', finished: 'Finished', later: null };

/** The teacher's day as a timeline, with the lesson that is on now standing out. */
export function TeacherToday({ overview, loading }: { overview: TeacherOverviewData | null; loading: boolean }) {
  const clock = useSchoolClock();
  const slots = [...(overview?.todaysSchedule ?? [])].sort((a, b) => (toMinutes(a.startTime) ?? 0) - (toMinutes(b.startTime) ?? 0));
  const states = lessonStates(slots, clock?.minutes ?? null);

  return (
    <Panel title={clock ? clock.day : 'Today'} action={<PanelLink href="/teacher/timetable">Full timetable</PanelLink>}>
      {!overview ? (
        loading ? <LoadingLines rows={4} /> : <EmptyNote>Your lessons could not be loaded.</EmptyNote>
      ) : slots.length === 0 ? (
        <EmptyNote>{overview.metrics.weeklyPeriodsCount > 0 ? 'You have no lessons today.' : 'No timetable with your lessons is published yet.'}</EmptyNote>
      ) : (
        <ol>
          {slots.map((slot, i) => {
            const state = states[i]!;
            return (
              <li key={slot.id} aria-current={state === 'now' ? 'time' : undefined} className="grid grid-cols-[3.25rem_1rem_minmax(0,1fr)] gap-x-3">
                <div className="pt-3 text-right text-sm tabular-nums">
                  <span className="block font-bold text-slate-900">{slot.startTime}</span>
                  <span className="block text-xs text-slate-500">{slot.endTime}</span>
                </div>
                <div className="relative flex justify-center" aria-hidden="true">
                  <span className={cn('absolute w-0.5 bg-slate-200', i === 0 ? 'top-5' : 'top-0', i === slots.length - 1 ? 'h-5' : 'bottom-0', i === 0 && i === slots.length - 1 && 'hidden')} />
                  <span className={cn('relative mt-4 h-3 w-3 rounded-full border-2', state === 'now' ? 'border-[#257de0] bg-[#257de0]' : state === 'finished' ? 'border-slate-400 bg-slate-400' : 'border-slate-400 bg-white')} />
                </div>
                <div className={cn('mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg px-3 py-2.5', state === 'now' ? 'bg-[#e8f1fc]' : 'bg-white')}>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900">
                      {slot.subjectName}
                      {STATE_LABEL[state] && (
                        <span className={cn('ml-2 text-xs font-semibold', state === 'now' ? 'text-[#1b5296]' : 'text-slate-500')}>{STATE_LABEL[state]}</span>
                      )}
                    </p>
                    <p className="text-xs text-slate-600">
                      {slot.sectionName} · Period {slot.periodNo}
                      {slot.roomCode ? ` · Room ${slot.roomCode}${slot.building ? ` (${slot.building})` : ''}` : ''}
                    </p>
                  </div>
                  {slot.attendanceRecorded === true ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800"><Check className="h-3.5 w-3.5" aria-hidden="true" /> Attendance taken</span>
                  ) : slot.attendanceRecorded === false && (state === 'now' || state === 'finished') ? (
                    <Link href="/teacher/attendance" className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100">Take attendance</Link>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function teacherWork(overview: TeacherOverviewData): WorkItem[] {
  const m = overview.metrics;
  // Without a published timetable the server counts the classes instead; on a day without lessons there is nothing to take.
  const noLessonsToday = overview.todaysSchedule.length === 0 && m.weeklyPeriodsCount > 0;
  const returned = m.returnedMarkSubmissions ?? 0;
  const items: WorkItem[] = [
    { key: 'attendance', label: 'Attendance to take today', detail: `${plural(m.totalStudentsCount, 'student')} in your classes`, count: noLessonsToday ? 0 : m.attendanceNotRecorded ?? null, href: '/teacher/attendance' },
    { key: 'marks', label: 'Mark sheets to finish', detail: returned > 0 ? `${returned} returned to you for correction` : undefined, count: m.marksOutstanding ?? null, href: '/teacher/gradebook' },
    { key: 'grading', label: 'Student work to grade', count: m.assignmentsAwaitingGrading ?? m.pendingGradingCount, href: '/teacher/submissions' },
  ];
  if ((overview.timetableConflictsCount ?? 0) > 0) {
    items.push({ key: 'conflicts', label: 'Clashes in your timetable', count: overview.timetableConflictsCount!, href: '/teacher/timetable' });
  }
  return items;
}

export function TeacherWork({ overview, loading }: { overview: TeacherOverviewData | null; loading: boolean }) {
  return (
    <Panel title="To do">
      {overview ? <WorkList items={teacherWork(overview)} /> : loading ? <LoadingLines /> : <EmptyNote>Your tasks could not be loaded.</EmptyNote>}
    </Panel>
  );
}

export function TeacherClasses({ overview, loading }: { overview: TeacherOverviewData | null; loading: boolean }) {
  const classes = overview?.assignments ?? [];
  return (
    <Panel title="Active Class Assignments" action={<PanelLink href="/teacher/students">Student roster</PanelLink>}>
      {!overview ? (
        loading ? <LoadingLines rows={2} /> : <EmptyNote>Your classes could not be loaded.</EmptyNote>
      ) : classes.length === 0 ? (
        <EmptyNote>No class has been given to you yet.</EmptyNote>
      ) : (
        <ul className="grid gap-x-8 sm:grid-cols-2">
          {classes.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-4 border-t border-slate-100 py-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900">{a.sectionName} <span className="font-medium text-slate-700">{a.subjectName}</span></p>
                <p className="text-xs text-slate-500">
                  {[a.departmentName, a.academicYearName, a.assignmentRole, a.weeklyPeriodsCount ? plural(a.weeklyPeriodsCount, 'lesson') + ' a week' : null, a.classroom ? `Room ${a.classroom}` : null].filter(Boolean).join(' · ')}
                </p>
              </div>
              <p className="shrink-0 text-right text-xs text-slate-500"><span className="block text-lg font-bold leading-none text-slate-900 tabular-nums">{a.enrolledStudentsCount}</span>students</p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
