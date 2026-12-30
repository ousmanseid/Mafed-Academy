'use client';

import React from 'react';
import Link from '@/components/ui/link';
import { cn } from '@/lib/utils';
import type { DeptHeadOverviewData, DeptModerationBatch } from '@/lib/use-depthead-store';
import type { GradeHeadOverviewData } from '@/lib/use-gradehead-store';
import { EmptyNote, LoadingLines, Panel, PanelLink, WorkList } from './parts';

/** Statuses the server counts as waiting for the Department Head. */
const WITH_DEPARTMENT = new Set(['Submitted', 'ReturnedToDeptHead']);

export interface SubjectQueue {
  subject: string;
  sheets: DeptModerationBatch[];
}

/** The mark sheets waiting for a check, by subject; the longest waiting first. */
export function sheetsBySubject(batches: DeptModerationBatch[]): SubjectQueue[] {
  const bySubject = new Map<string, DeptModerationBatch[]>();
  for (const b of batches) {
    if (WITH_DEPARTMENT.has(b.status)) bySubject.set(b.subjectName, [...(bySubject.get(b.subjectName) ?? []), b]);
  }
  const at = (b: DeptModerationBatch) => new Date(b.submittedAt).getTime() || 0;
  return [...bySubject]
    .map(([subject, sheets]) => ({ subject, sheets: sheets.sort((a, b) => at(a) - at(b)) }))
    .sort((a, b) => at(a.sheets[0]!) - at(b.sheets[0]!));
}

export function DepartmentSheets({ batches, waiting, loading }: { batches: DeptModerationBatch[]; waiting: number | null; loading: boolean }) {
  const groups = sheetsBySubject(batches);
  return (
    <Panel title="Mark sheets waiting for you" action={<PanelLink href="/teacher/department/moderation">Open all</PanelLink>}>
      {groups.length === 0 ? (
        loading ? <LoadingLines rows={4} /> : <EmptyNote>{waiting === 0 ? 'No mark sheet is waiting for your check.' : 'The waiting mark sheets could not be listed. Open all to see them.'}</EmptyNote>
      ) : (
        <div className="space-y-5">
          {groups.map((g) => (
            <section key={g.subject} aria-label={g.subject}>
              <h3 className="flex items-baseline justify-between border-b border-slate-200 pb-1.5 text-sm font-bold text-slate-900">
                {g.subject} <span className="text-xs font-semibold text-slate-500">{g.sheets.length} waiting</span>
              </h3>
              <ul>
                {g.sheets.slice(0, 5).map((b) => (
                  <li key={b.id}>
                    <Link href="/teacher/department/moderation" className="-mx-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 rounded-lg px-2 py-2.5 hover:bg-slate-50 sm:grid-cols-[10rem_minmax(0,1fr)_auto]">
                      <span className="text-sm font-semibold text-slate-900">{b.sectionName}</span>
                      <span className="col-span-2 row-start-2 min-w-0 text-xs text-slate-600 sm:col-span-1 sm:row-start-auto sm:text-sm">
                        {b.submittedByName}{b.isSelfSubmission ? ' (you)' : ''} · {b.examinationName}
                      </span>
                      <span className="text-right text-sm tabular-nums text-slate-700">
                        {b.studentCount} students · average <strong className="text-slate-900">{b.averageScore}</strong>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {g.sheets.length > 5 && <p className="mt-1 text-xs text-slate-500">and {g.sheets.length - 5} more</p>}
            </section>
          ))}
        </div>
      )}
    </Panel>
  );
}

export function DepartmentTeaching({ metrics }: { metrics: DeptHeadOverviewData['metrics'] | null }) {
  if (!metrics) return <Panel title="Teaching"><LoadingLines /></Panel>;
  const covered = metrics.subjectsCount > 0 ? metrics.subjectCoveragePercent ?? null : null;
  return (
    <>
      <Panel title="Also to do">
        <WorkList
          items={[
            { key: 'plans', label: 'Lesson plans to review', detail: `${metrics.totalLessonPlansCount} plans in the department`, count: metrics.pendingLessonReviewsCount, href: '/teacher/department/lesson-reviews' },
            { key: 'gaps', label: 'Classes without a teacher', count: metrics.uncoveredSlotsCount ?? null, href: '/teacher/department/faculty' },
            { key: 'free', label: 'Teachers without a class', detail: `${metrics.facultyCount} teachers in total`, count: metrics.unassignedFacultyCount ?? null, href: '/teacher/department/faculty' },
          ]}
        />
      </Panel>
      <Panel title="The department">
        <div className="flex items-baseline justify-between text-sm text-slate-700">
          <span>Classes with a teacher</span>
          <strong className="text-lg text-slate-900">{covered === null ? '—' : `${covered}%`}</strong>
        </div>
        <div className="mt-1.5 h-2.5 rounded bg-slate-100" aria-hidden="true">
          <div className="h-full rounded bg-[#257de0]" style={{ width: `${covered ?? 0}%` }} />
        </div>
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between"><dt className="text-slate-600">Average mark</dt><dd className="font-bold text-slate-900">{metrics.averageScorePercent > 0 ? `${metrics.averageScorePercent}%` : '—'}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-600">Mark sheets approved</dt><dd className="font-bold text-slate-900">{metrics.approvedModerationCount.toLocaleString()}</dd></div>
        </dl>
      </Panel>
    </>
  );
}

export interface GradeSectionRow {
  id: string;
  name: string;
  students: number | null;
  capacity: number | null;
  /** null: nothing recorded yet. */
  attendance: number | null;
  sheets: number;
  approved: number;
  average: number | null;
  alerts: number;
}

/** One line per section, put together from the grade's own three lists. */
export function gradeSectionRows(
  marks: Array<{ sectionId: string; sectionName: string; submissionCount: number; gradeApprovedCount: number; averageScore: number }>,
  attendance: Array<{ sectionId: string; sectionName: string; attendanceRatePercent: number | null; alertStudentsCount: number }>,
  places: Array<{ id: string; name: string; enrolledCount: number; capacity: number }>,
): GradeSectionRow[] {
  const names = new Map<string, string>();
  for (const p of places) names.set(p.id, p.name);
  for (const x of [...attendance, ...marks]) if (!names.has(x.sectionId)) names.set(x.sectionId, x.sectionName);
  return [...names]
    .map(([id, name]) => {
      const m = marks.find((x) => x.sectionId === id);
      const a = attendance.find((x) => x.sectionId === id);
      const p = places.find((x) => x.id === id);
      return {
        id,
        name,
        students: p?.enrolledCount ?? null,
        capacity: p?.capacity ?? null,
        attendance: a?.attendanceRatePercent ?? null,
        sheets: m?.submissionCount ?? 0,
        approved: m?.gradeApprovedCount ?? 0,
        average: m && m.submissionCount > 0 ? m.averageScore : null,
        alerts: a?.alertStudentsCount ?? 0,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export function GradeSections({ rows, loading }: { rows: GradeSectionRow[]; loading: boolean }) {
  return (
    <Panel title="Sections side by side" action={<PanelLink href="/teacher/grade/sections">Section lists</PanelLink>}>
      {rows.length === 0 ? (
        loading ? <LoadingLines rows={4} /> : <EmptyNote>This grade has no section yet.</EmptyNote>
      ) : (
        <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
          <table className="w-full min-w-[34rem] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="py-2 pr-3 font-semibold">Section</th>
                <th className="py-2 pr-3 font-semibold">Students</th>
                <th className="py-2 pr-3 font-semibold">Attendance</th>
                <th className="py-2 pr-3 font-semibold">Mark sheets approved</th>
                <th className="py-2 text-right font-semibold">Average</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className="py-3 pr-3 font-bold text-slate-900">{r.name}</th>
                  <td className="py-3 pr-3 tabular-nums text-slate-700">{r.students === null ? '…' : `${r.students} of ${r.capacity}`}</td>
                  <td className="py-3 pr-3 tabular-nums">
                    <span className={cn('font-semibold', r.attendance === null ? 'text-slate-500' : 'text-slate-900')}>{r.attendance === null ? 'None yet' : `${r.attendance}%`}</span>
                    {r.alerts > 0 && <Link href="/teacher/grade/attendance" className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-900">{r.alerts} often absent</Link>}
                  </td>
                  <td className="py-3 pr-3">
                    {r.sheets === 0 ? <span className="text-slate-500">None sent yet</span> : (
                      <span className="flex items-center gap-2">
                        <span className="h-2 w-20 rounded bg-slate-100" aria-hidden="true"><span className="block h-full rounded bg-[#257de0]" style={{ width: `${(r.approved / r.sheets) * 100}%` }} /></span>
                        <span className="tabular-nums text-slate-700">{r.approved} of {r.sheets}</span>
                      </span>
                    )}
                  </td>
                  <td className="py-3 text-right font-bold tabular-nums text-slate-900">{r.average === null ? '—' : r.average}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

export function GradeCare({ metrics }: { metrics: GradeHeadOverviewData['metrics'] | null }) {
  return (
    <Panel title="Needs your attention">
      {metrics ? (
        <WorkList
          items={[
            { key: 'marks', label: 'Mark sheets to approve', detail: `${metrics.pendingDeptHeadStageCount ?? 0} still with the Department Head`, count: metrics.pendingGradeMarkApprovals, href: '/teacher/grade/academics' },
            { key: 'cases', label: 'Open student cases', count: metrics.openDisciplinaryCasesCount, href: '/teacher/grade/cases' },
            { key: 'support', label: 'Students getting extra support', detail: 'Academic probation', count: metrics.activeProbationCount, href: '/teacher/grade/probation' },
            { key: 'parents', label: 'Meetings with parents', count: metrics.pendingConferencesCount, href: '/teacher/grade/conferences' },
            { key: 'gaps', label: 'Lessons without a teacher', count: metrics.uncoveredSubjectSlotsCount ?? null, href: '/teacher/grade/academics' },
          ]}
        />
      ) : (
        <LoadingLines rows={4} />
      )}
    </Panel>
  );
}
