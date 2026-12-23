'use client';

import { sectionLabel } from '@/lib/display-text';
import { confirmDialog, promptDialog } from '@/components/ui/confirm-dialog';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { showThenRefresh } from '@/lib/client-cache';
import { useProgressiveRows } from '@/lib/use-progressive-rows';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Lock,
  Printer,
  RefreshCw,
  Search,
  Send,
  Undo2,
  X,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { toast } from '@/lib/toast';

/**
 * Unified academic-year results interface shared across Head of Grade, Registrar, Teacher, Student and Guardian:
 *  - Subjects as rows (or columns in class view) with First Semester, Second Semester and Average side by side.
 *  - Totals, averages, section rank and grade rank calculated identically on the backend.
 *  - Previous-school transfer marks preserve original score, grading scale, school name, distinct styling & read-only lock.
 *  - Submission progress, missing-subject tracking, student inspection modal, and forwarding/publication actions live in-place.
 */

type CellState =
  | 'published'
  | 'grade_approved'
  | 'pending_approval'
  | 'awaiting_department'
  | 'with_teacher'
  | 'not_submitted'
  | 'previous_school'
  | 'missing'
  | 'not_registered';

interface YearCellComponents {
  test: number | null;
  assignment: number | null;
  finalExam: number | null;
  finalExamMax: number | null;
}

interface YearCell {
  value: number | null;
  state: CellState;
  origin: 'mafed' | 'previous_school' | null;
  workflowStage?: string | null;
  examinationId?: string | null;
  markSubmissionId?: string | null;
  teacherName?: string | null;
  components?: YearCellComponents | null;
  source?: {
    score: number;
    maxMarks: number;
    schoolName: string | null;
    sourceType?: string | null;
    readOnly?: boolean;
  } | null;
}

interface SemesterSummary {
  total: number | null;
  rawTotal?: number | null;
  rawMaxTotal?: number | null;
  average: number | null;
  subjects: number;
  entered: number;
  complete: boolean;
  gradeRank: number | null;
  sectionRank: number | null;
  rankedGradeCount?: number | null;
  rankedSectionCount?: number | null;
  includesPreviousSchool: boolean;
  publicationStatus?: 'Published' | 'GradeApproved' | 'DepartmentApproved' | 'InProgress' | 'NotStarted' | 'PreviousSchool';
}

interface CourseSheetWorkflowItem {
  sectionId: string;
  sectionName: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  teacherName: string | null;
  examinationId: string | null;
  examinationName: string | null;
  markSubmissionId: string | null;
  status: string;
  expectedStudents: number;
  submittedLines: number;
  averageScore: number | null;
  lastReturnComment: string | null;
}

interface SemesterWorkflowBlock {
  semester: 'Semester 1' | 'Semester 2';
  examinations: Array<{ id: string; name: string; status: string }>;
  primaryExaminationId: string | null;
  totalCourses: number;
  publishedCount: number;
  gradeApprovedCount: number;
  deptApprovedCount: number;
  awaitingDeptCount: number;
  withTeacherCount: number;
  notSubmittedCount: number;
  returnedCount: number;
  completeStudents: number;
  totalStudents: number;
  readyToForward: boolean;
  readyToPublish: boolean;
  publicationStatus: string;
  blockingReasons: string[];
  sheets: CourseSheetWorkflowItem[];
}

export interface YearStudentRow {
  enrollmentId: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  sectionId: string | null;
  sectionName: string | null;
  admissionSemester?: number | null;
  subjects: Array<{ subjectId: string; s1: YearCell; s2: YearCell; average: number | null }>;
  semester1: SemesterSummary;
  semester2: SemesterSummary;
  yearly: {
    total: number | null;
    average: number | null;
    complete: boolean;
    gradeRank: number | null;
    sectionRank: number | null;
    rankedGradeCount?: number | null;
    rankedSectionCount?: number | null;
  };
}

interface SubjectMeta {
  subjectId: string;
  code: string;
  name: string;
}

interface ClassTable {
  academicYearId: string;
  academicYearName: string | null;
  gradeId: string;
  gradeName: string | null;
  includesPending: boolean;
  subjects: SubjectMeta[];
  students: YearStudentRow[];
  gradeCohortSize: number;
  sectionId: string | null;
  sections: Array<{ id: string; name: string; students: number; gradeId?: string; gradeName?: string | null }>;
  semesters?: {
    semester1: SemesterWorkflowBlock;
    semester2: SemesterWorkflowBlock;
  };
  generatedAt: string;
}

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? null : Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, ''));
const dash = <span className="text-slate-300">—</span>;

const WORKFLOW_BADGE: Record<string, { label: string; style: string }> = {
  Published: { label: 'Published', style: 'bg-[#0B1843] text-white' },
  GradeApproved: { label: 'With Registrar', style: 'bg-emerald-100 text-emerald-900 border border-emerald-200' },
  SubjectApproved: { label: 'Dept Approved', style: 'bg-indigo-100 text-indigo-900 border border-indigo-200' },
  Submitted: { label: 'Awaiting Dept Head', style: 'bg-sky-100 text-sky-900 border border-sky-200' },
  ReturnedToDeptHead: { label: 'Returned to Dept', style: 'bg-amber-100 text-amber-900 border border-amber-200' },
  ReturnedToTeacher: { label: 'Returned to Teacher', style: 'bg-rose-100 text-rose-900 border border-rose-200' },
  Draft: { label: 'Draft (With Teacher)', style: 'bg-slate-100 text-slate-700' },
  NotSubmitted: { label: 'Not Submitted', style: 'bg-slate-100 text-slate-500' },
};

const PUB_LABEL: Record<NonNullable<SemesterSummary['publicationStatus']>, { text: string; style: string }> = {
  Published: { text: 'Published', style: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  GradeApproved: { text: 'With Registrar', style: 'bg-teal-50 text-teal-800 border-teal-200' },
  DepartmentApproved: { text: 'Ready for Grade Head', style: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  InProgress: { text: 'In Progress', style: 'bg-amber-50 text-amber-900 border-amber-200' },
  PreviousSchool: { text: 'Previous School', style: 'bg-amber-100 text-amber-950 border-amber-300' },
  NotStarted: { text: 'Pending', style: 'bg-slate-100 text-slate-600 border-slate-200' },
};

async function postJson<T>(url: string, payload: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || body?.success === false) {
    throw new Error(body?.error?.message || body?.message || 'Request failed.');
  }
  return (body && typeof body === 'object' && 'data' in body ? body.data : body) as T;
}

function CellView({ cell, compact = false, showComponents = false }: { cell: YearCell; compact?: boolean; showComponents?: boolean }) {
  if (cell.state === 'not_registered') return <span className="text-slate-300 text-[10px]" title="Not registered this semester">n/a</span>;
  if (cell.value === null) {
    const label =
      cell.state === 'awaiting_department'
        ? compact ? 'Dept' : 'awaiting dept'
        : cell.state === 'with_teacher'
          ? compact ? 'Draft' : 'with teacher'
          : cell.state === 'not_submitted'
            ? compact ? 'Miss' : 'not submitted'
            : compact ? 'Pend' : 'pending';
    const cls =
      cell.state === 'awaiting_department'
        ? 'bg-sky-50 text-sky-700'
        : cell.state === 'with_teacher'
          ? 'bg-rose-50 text-rose-700'
          : 'bg-amber-50 text-amber-700';
    return (
      <span
        className={`inline-block px-1 py-0.5 rounded text-[9px] font-bold ${cls}`}
        title={cell.teacherName ? `${label} — Teacher: ${cell.teacherName}` : label}
      >
        {label}
      </span>
    );
  }

  if (cell.state === 'previous_school' && cell.source) {
    const scaleText = `${fmt(cell.source.score)} / ${fmt(cell.source.maxMarks)}`;
    const tooltip = `PREVIOUS SCHOOL (${cell.source.schoolName || 'External'}): ${scaleText} — Read-only`;
    return (
      <span
        title={tooltip}
        className="inline-flex flex-col items-end gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-amber-950"
      >
        <span className="inline-flex items-center gap-1 font-mono font-bold">
          <span>{cell.source.maxMarks !== 100 || !compact ? scaleText : fmt(cell.source.score)}</span>
          <Lock className="w-2.5 h-2.5 text-amber-700 shrink-0" aria-label="Read-only previous school mark" />
        </span>
        {!compact && (
          <span className="text-[8px] tracking-wide font-extrabold text-amber-800">
            <span className="uppercase">PREVIOUS SCHOOL</span>{cell.source.schoolName ? ` · ${cell.source.schoolName}` : ''}
          </span>
        )}
      </span>
    );
  }

  const title =
    cell.state === 'grade_approved'
      ? 'Approved by Head of Grade — awaiting Registrar publication'
      : cell.state === 'pending_approval'
        ? 'Approved by Department Head — ready for Head of Grade'
        : 'Approved & Published by Registrar';

  return (
    <span title={title} className="inline-flex flex-col items-end">
      <span className="inline-flex items-center gap-1">
        <span className={cell.state === 'pending_approval' || cell.state === 'grade_approved' ? 'text-indigo-900 font-semibold' : 'font-semibold text-slate-900'}>
          {fmt(cell.value)}
        </span>
        {cell.state === 'pending_approval' && (
          <span className="text-[8px] px-1 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold">
            {compact ? 'Dept.' : 'Not yet approved'}
          </span>
        )}
        {cell.state === 'grade_approved' && (
          <span className="text-[8px] px-1 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
            {compact ? 'Approved' : 'With Registrar'}
          </span>
        )}
      </span>
      {showComponents && cell.components && (
        <span className="text-[10px] text-slate-500 font-sans">
          {[
            cell.components.test !== null ? `Test ${fmt(cell.components.test)}` : null,
            cell.components.assignment !== null ? `Assignment ${fmt(cell.components.assignment)}` : null,
            cell.components.finalExam !== null ? `Final ${fmt(cell.components.finalExam)}` : null,
          ].filter(Boolean).join(' · ')}
        </span>
      )}
    </span>
  );
}

function rankText(rank: number | null, of: number | null) {
  if (rank === null) return null;
  return of ? `${rank} / ${of}` : String(rank);
}

/** One student's subject × semester table with totals, averages and ranks. */
export function StudentYearTable({
  row,
  subjects,
  sectionSize,
  gradeSize,
  showComponents = false,
}: {
  row: YearStudentRow;
  subjects: SubjectMeta[];
  sectionSize: number | null;
  gradeSize: number | null;
  showComponents?: boolean;
}) {
  const byId = new Map(subjects.map((s) => [s.subjectId, s]));
  const anyPrevious = row.subjects.some((s) => s.s1.origin === 'previous_school' || s.s2.origin === 'previous_school');
  const anyPending = row.subjects.some((s) => s.s1.state === 'pending_approval' || s.s2.state === 'pending_approval' || s.s1.state === 'grade_approved' || s.s2.state === 'grade_approved');
  const summaryCell = (sum: SemesterSummary, key: 'total' | 'average') => {
    if (!sum.complete) {
      return sum.entered > 0 ? <span className="text-[10px] text-amber-700">{sum.entered}/{sum.subjects} subjects</span> : dash;
    }
    if (key === 'total' && sum.includesPreviousSchool && sum.rawTotal !== undefined && sum.rawMaxTotal !== undefined && sum.rawMaxTotal !== sum.subjects * 100) {
      return (
        <span>
          {fmt(sum.rawTotal)} <span className="text-[10px] text-slate-500">/ {fmt(sum.rawMaxTotal)}</span>
        </span>
      );
    }
    return fmt(sum[key]);
  };
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-xs" data-testid="year-results-table">
          <thead className="text-[10px] uppercase tracking-wide text-slate-500 bg-slate-50">
            <tr>
              <th className="py-2 px-3 text-left">Subject</th>
              <th className="py-2 px-3 text-right">First Semester</th>
              <th className="py-2 px-3 text-right">Second Semester</th>
              <th className="py-2 px-3 text-right">Average</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {row.subjects.map((s) => {
              const hasPrev = s.s1.origin === 'previous_school' || s.s2.origin === 'previous_school';
              return (
                <tr key={s.subjectId} className={hasPrev ? 'bg-amber-50/30' : ''}>
                  <td className="py-2 px-3 font-medium text-slate-800">
                    <span>{byId.get(s.subjectId)?.name ?? 'Subject'}</span>
                    {byId.get(s.subjectId)?.code && (
                      <span className="ml-1.5 font-mono text-[10px] text-slate-400">{byId.get(s.subjectId)?.code}</span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-right font-mono align-top"><CellView cell={s.s1} showComponents={showComponents} /></td>
                  <td className="py-2 px-3 text-right font-mono align-top"><CellView cell={s.s2} showComponents={showComponents} /></td>
                  <td className="py-2 px-3 text-right font-mono font-bold align-top">{fmt(s.average) ?? dash}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t-2 border-slate-300 font-mono bg-slate-50/60">
            <tr>
              <td className="py-2 px-3 font-sans font-bold text-slate-700">Total</td>
              <td className="py-2 px-3 text-right font-bold">{summaryCell(row.semester1, 'total')}</td>
              <td className="py-2 px-3 text-right font-bold">{summaryCell(row.semester2, 'total')}</td>
              <td className="py-2 px-3 text-right font-bold">{row.yearly.complete ? fmt(row.yearly.total) : dash}</td>
            </tr>
            <tr>
              <td className="py-2 px-3 font-sans font-bold text-slate-700">Average</td>
              <td className="py-2 px-3 text-right font-bold">{summaryCell(row.semester1, 'average')}</td>
              <td className="py-2 px-3 text-right font-bold">{summaryCell(row.semester2, 'average')}</td>
              <td className="py-2 px-3 text-right font-bold text-[#0B1843]">{row.yearly.complete ? `${fmt(row.yearly.average)}%` : dash}</td>
            </tr>
            <tr>
              <td className="py-2 px-3 font-sans font-bold text-slate-700">Rank in section</td>
              <td className="py-2 px-3 text-right">{rankText(row.semester1.sectionRank, row.semester1.rankedSectionCount ?? sectionSize) ?? dash}</td>
              <td className="py-2 px-3 text-right">{rankText(row.semester2.sectionRank, row.semester2.rankedSectionCount ?? sectionSize) ?? dash}</td>
              <td className="py-2 px-3 text-right font-bold">{rankText(row.yearly.sectionRank, row.yearly.rankedSectionCount ?? sectionSize) ?? dash}</td>
            </tr>
            <tr>
              <td className="py-2 px-3 font-sans font-bold text-slate-700">Rank in grade</td>
              <td className="py-2 px-3 text-right">{rankText(row.semester1.gradeRank, row.semester1.rankedGradeCount ?? gradeSize) ?? dash}</td>
              <td className="py-2 px-3 text-right">{rankText(row.semester2.gradeRank, row.semester2.rankedGradeCount ?? gradeSize) ?? dash}</td>
              <td className="py-2 px-3 text-right font-bold">{rankText(row.yearly.gradeRank, row.yearly.rankedGradeCount ?? gradeSize) ?? dash}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-[10px] text-slate-500 leading-relaxed">
        Totals, averages and ranks appear once every required subject of the semester has an approved result; the Average column is the mean of both semesters.
        {anyPrevious && ' Previous-school marks keep the original score and grading scale from the issuing school (read-only for teachers & Grade Head); semesters containing previous-school marks are excluded from MAFED cohort ranks.'}
        {anyPending && ' Marks marked \'Not yet approved\' or \'With Registrar\' are not published to students yet.'}
      </p>
    </div>
  );
}

export interface AnnualDecisionView {
  id: string;
  status: string;
  decisionOutcome: string;
  progressionStatus: string;
  mathAnnualAverage: number | null;
  mathPassed: boolean | null;
  englishAnnualAverage: number | null;
  englishPassed: boolean | null;
  overallAnnualAverage: number | null;
  overallPassed: boolean | null;
  passingThresholdUsed: number;
  supplementaryApplied: boolean;
  failedSubjects: Array<{ subjectId: string; code: string; name: string; annualAverage: number | null }>;
  blockingReasons: string[];
  evaluatedAt: string | null;
  progressedAt: string | null;
  progressionEnrollmentId: string | null;
  targetAcademicYear?: { id: string; name: string | null; code: string | null } | null;
  targetGrade?: { id: string; name: string; gradeNumber: number } | null;
  targetSection?: { id: string; name: string } | null;
  supplementaryExams: Array<{
    id: string;
    subjectId: string;
    subjectCode: string;
    subjectName: string;
    attemptNo: number;
    originalAnnualAverage: number | null;
    supplementaryScore: number | null;
    maxMarks: number;
    effectiveAnnualAverage: number | null;
    passed: boolean | null;
    status: string;
    examDate: string | null;
    remarks: string | null;
  }>;
}

function progressionDisplayBadges(decision: AnnualDecisionView): Array<{ text: string; cls: string }> {
  const badges: Array<{ text: string; cls: string }> = [];
  if (decision.status === 'Passed') {
    badges.push({ text: 'Passed', cls: 'bg-emerald-50 text-emerald-900 border-emerald-200' });
  } else if (decision.status === 'SupplementaryPending' || decision.status === 'SupplementaryEligible') {
    badges.push({ text: 'Supplementary Examination Pending', cls: 'bg-amber-50 text-amber-900 border-amber-200' });
  } else if (decision.status === 'Failed') {
    badges.push({ text: 'Failed', cls: 'bg-rose-50 text-rose-900 border-rose-200' });
  } else {
    badges.push({ text: 'Pending Official Results', cls: 'bg-slate-50 text-slate-700 border-slate-200' });
  }

  switch (decision.progressionStatus) {
    case 'EligibleForPromotion':
      badges.push({ text: 'Eligible for Promotion', cls: 'bg-emerald-100 text-emerald-950 border-emerald-300' });
      break;
    case 'EligibleForGraduation':
      badges.push({ text: 'Eligible for Graduation', cls: 'bg-emerald-100 text-emerald-950 border-emerald-300' });
      break;
    case 'Promoted':
      badges.push({ text: 'Promoted', cls: 'bg-indigo-100 text-indigo-950 border-indigo-300' });
      break;
    case 'Graduated':
      badges.push({ text: 'Graduated', cls: 'bg-indigo-100 text-indigo-950 border-indigo-300' });
      break;
    case 'Repeating':
      badges.push({ text: 'Repeating Grade', cls: 'bg-amber-100 text-amber-950 border-amber-300' });
      break;
    case 'EligibleForRepeating':
      badges.push({ text: 'Repeating Eligible', cls: 'bg-rose-100 text-rose-950 border-rose-300' });
      break;
    default:
      break;
  }
  return badges;
}

export function AnnualStandingCard({ decision }: { decision: AnnualDecisionView | null | undefined }) {
  if (!decision) return null;
  const badges = progressionDisplayBadges(decision);
  const thr = decision.passingThresholdUsed ?? 50;
  const isFinalOutcome = decision.decisionOutcome === 'Pass' || decision.decisionOutcome === 'Fail';
  const targetLabel = [
    decision.targetGrade?.name,
    decision.targetSection?.name ? `${sectionLabel(decision.targetSection.name)}` : null,
    decision.targetAcademicYear?.name || decision.targetAcademicYear?.code,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
      data-testid="annual-standing-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Official Annual Academic Standing
          </p>
          {targetLabel && (decision.progressionStatus === 'Promoted' || decision.progressionStatus === 'Repeating') && (
            <p className="text-xs font-semibold text-slate-800 mt-0.5">
              Next Academic Year Placement: <strong className="text-[#0B1843]">{targetLabel}</strong>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {badges.map((b) => (
            <span
              key={b.text}
              className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${b.cls}`}
            >
              {b.text}
            </span>
          ))}
        </div>
      </div>

      {isFinalOutcome ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <div className="p-2.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between">
            <span className="text-slate-600">Mathematics (min {thr}%)</span>
            <span
              className={`font-mono font-bold ${
                decision.mathPassed === true
                  ? 'text-emerald-700'
                  : decision.mathPassed === false
                    ? 'text-rose-700'
                    : 'text-slate-500'
              }`}
            >
              {decision.mathAnnualAverage !== null ? `${fmt(decision.mathAnnualAverage)}%` : 'N/A'}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between">
            <span className="text-slate-600">Overall Average (min {thr}%)</span>
            <span
              className={`font-mono font-bold ${
                decision.overallPassed === true
                  ? 'text-emerald-700'
                  : decision.overallPassed === false
                    ? 'text-rose-700'
                    : 'text-slate-500'
              }`}
            >
              {decision.overallAnnualAverage !== null ? `${fmt(decision.overallAnnualAverage)}%` : 'N/A'}
            </span>
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-600">
          {decision.blockingReasons[0] ||
            'Annual promotion outcome will be calculated automatically after both Semester 1 and Semester 2 official results are published.'}
        </p>
      )}

      {decision.decisionOutcome === 'Fail' && decision.failedSubjects.length > 0 && (
        <div className="text-xs text-rose-800 bg-rose-50/70 border border-rose-200 rounded-lg p-2.5">
          <span className="font-bold">Criteria Not Met: </span>
          {decision.failedSubjects
            .map((fs) => `${fs.name} (${fs.annualAverage !== null ? `${fmt(fs.annualAverage)}%` : 'Pending'})`)
            .join(', ')}
          {decision.overallPassed === false &&
            decision.overallAnnualAverage !== null &&
            ` · Overall Annual Average ${fmt(decision.overallAnnualAverage)}% (< ${thr}%)`}
        </div>
      )}

      {decision.supplementaryExams.length > 0 && (
        <div className="space-y-1.5 text-xs">
          <p className="font-bold text-slate-700">Supplementary Examination Records</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {decision.supplementaryExams.map((sx) => (
              <div
                key={sx.id}
                className="p-2 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2"
              >
                <div>
                  <span className="font-bold text-slate-900 block">
                    {sx.subjectName} (Attempt {sx.attemptNo})
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Original: {sx.originalAnnualAverage !== null ? `${fmt(sx.originalAnnualAverage)}%` : '—'}
                    {sx.supplementaryScore !== null ? ` · Supplementary: ${fmt(sx.supplementaryScore)}/${sx.maxMarks}` : ''}
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    sx.passed === true
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : sx.passed === false
                        ? 'bg-rose-50 text-rose-800 border-rose-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {sx.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Fetches and renders only the verified Annual Standing banner (used on Guardian Dashboard overview). */
export function StudentProgressionSummaryWidget({ studentId }: { studentId?: string }) {
  const [decision, setDecision] = useState<AnnualDecisionView | null>(null);

  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current;
    const q = studentId ? `?studentId=${encodeURIComponent(studentId)}` : '';
    // A failed read leaves the dashboard as it is.
    await showThenRefresh<any>(
      `/api/v1/students/me/progression${q}`,
      (body) => {
        if (mine === seq.current && body?.data) setDecision(body.data.decision ?? null);
      },
      { fresh: true },
    );
  }, [studentId]);

  useEffect(() => {
    void load();
  }, [load]);
  useRealtimeSync(['results', 'academics', 'registrar', 'students', 'parents'], () => void load());

  return <AnnualStandingCard decision={decision} />;
}

/** The signed-in student's (or a guardian's / staff member's chosen student's) year results. */
export function StudentYearResults({ studentId }: { studentId?: string }) {
  const [yearId, setYearId] = useState<string>('');
  const [data, setData] = useState<{
    years: Array<{ id: string; name: string | null; isCurrent: boolean }>;
    table: { academicYearName: string | null; gradeName: string | null; subjects: SubjectMeta[]; student: YearStudentRow | null; sectionSize: number; gradeCohortSize: number } | null;
    annualDecision?: AnnualDecisionView | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    const q = new URLSearchParams();
    if (studentId) q.set('studentId', studentId);
    if (yearId) q.set('academicYearId', yearId);
    try {
      const res = await showThenRefresh<any>(
        `/api/v1/students/me/year-results${q.size ? `?${q}` : ''}`,
        (body) => {
          if (mine !== seq.current) return;
          setData(body?.data ?? null);
          setError(null);
        },
        { fresh: true, fallbackError: 'Results could not be loaded.' },
      );
      if (mine !== seq.current) return;
      if (!res.ok) throw new Error(res.error);
    } catch (err) {
      if (mine === seq.current) setError((err as Error).message);
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [studentId, yearId]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);
  // A Registrar publication or previous-school entry updates the unified record immediately without page refresh.
  useRealtimeSync(['results', 'academics', 'registrar', 'students', 'parents'], () => void load());

  if (loading && !data) return <p className="text-xs text-slate-500 py-3 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading results…</p>;
  if (error && !data) {
    return (
      <p className="text-xs text-rose-700 flex items-center gap-2">
        {error}
        <button type="button" className="underline" onClick={() => void load()}>Retry</button>
      </p>
    );
  }
  const t = data?.table;
  const st = t?.student;
  const s1Status = st?.semester1.publicationStatus ? PUB_LABEL[st.semester1.publicationStatus] : null;
  const s2Status = st?.semester2.publicationStatus ? PUB_LABEL[st.semester2.publicationStatus] : null;

  return (
    <div className="space-y-3" data-testid="student-year-results">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span>
            {t ? <><strong className="text-slate-900">{t.gradeName}</strong> · {t.academicYearName}{st?.sectionName ? ` · ${sectionLabel(st.sectionName)}` : ''}</> : 'No enrollment found.'}
          </span>
          {s1Status && (
            <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${s1Status.style}`}>
              Sem. 1: {s1Status.text}
            </span>
          )}
          {s2Status && (
            <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${s2Status.style}`}>
              Sem. 2: {s2Status.text}
            </span>
          )}
        </div>
        {data && data.years.length > 1 && (
          <select
            aria-label="Academic year"
            className="text-xs border border-slate-200 rounded px-2 py-1 bg-white"
            value={yearId}
            onChange={(e) => setYearId(e.target.value)}
            data-print-hide
          >
            <option value="">Current year</option>
            {data.years.map((y) => (
              <option key={y.id} value={y.id}>{y.name}{y.isCurrent ? ' (current)' : ''}</option>
            ))}
          </select>
        )}
      </div>
      <AnnualStandingCard decision={data?.annualDecision} />
      {st && st.subjects.length > 0 ? (
        <StudentYearTable row={st} subjects={t!.subjects} sectionSize={t!.sectionSize} gradeSize={t!.gradeCohortSize} showComponents />
      ) : (
        t && <p className="text-xs text-slate-500">No approved results or registered subjects for this year yet.</p>
      )}
    </div>
  );
}

type ClassMode = 'gradehead' | 'registrar' | 'teacher';

/**
 * Unified Class Academic Results Console:
 * Displays every student in the class across all registered courses, First Semester, Second Semester,
 * Yearly Average, section/grade ranks, previous-school marks, missing-subject tracking, and workflow actions.
 */
export function ClassYearResults({ mode, grades }: { mode: ClassMode; grades?: Array<{ id: string; name: string }> }) {
  const [gradeId, setGradeId] = useState<string>(grades?.[0]?.id ?? '');
  const [sectionId, setSectionId] = useState<string>('');
  const [yearId, setYearId] = useState<string>('');
  const [semesterFilter, setSemesterFilter] = useState<'all' | 'Semester 1' | 'Semester 2'>('all');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<'matrix' | 'summary'>('matrix');
  const [table, setTable] = useState<ClassTable | null>(null);
  const [years, setYears] = useState<Array<{ id: string; name: string | null; isCurrent: boolean }>>([]);
  const [gradeOptions, setGradeOptions] = useState<Array<{ id: string; name: string }>>(grades ?? []);
  const [teacherSections, setTeacherSections] = useState<Array<{ id: string; name: string; gradeName: string | null }>>([]);
  const [inspectEnrollmentId, setInspectEnrollmentId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [forwardComment, setForwardComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    if (!gradeId && grades?.[0]) setGradeId(grades[0].id);
  }, [grades, gradeId]);

  const load = useCallback(async () => {
    if (mode === 'registrar' && !gradeId) return;
    const mine = ++seq.current;
    const q = new URLSearchParams();
    if (yearId) q.set('academicYearId', yearId);
    if (sectionId) q.set('sectionId', sectionId);
    if (gradeId && mode !== 'teacher') q.set('gradeId', gradeId);
    const url = mode === 'registrar' ? '/api/v1/registrar/results/year' : mode === 'gradehead' ? '/api/v1/gradehead/year-results' : '/api/v1/teacher/year-results';
    try {
      const valid = (t: any): boolean => Boolean(t) && Array.isArray(t.students) && Array.isArray(t.subjects);
      let readable = true;
      const res = await showThenRefresh<any>(
        `${url}?${q}`,
        (body) => {
          if (mine !== seq.current) return;
          const data = body?.data ?? body;
          readable = mode === 'teacher' || valid(data);
          if (!readable) return;
          if (mode === 'teacher') {
            setTeacherSections(Array.isArray(data?.sections) ? data.sections : []);
            setTable(valid(data?.table) ? data.table : null);
          } else {
            setTable(data);
            setYears(data.years ?? []);
            if (mode === 'gradehead' && Array.isArray(data.grades)) setGradeOptions(data.grades);
          }
          setError(null);
          setLoading(false);
        },
        { fresh: true, fallbackError: 'Results could not be loaded.' },
      );
      if (mine !== seq.current) return;
      if (!res.ok) throw new Error(res.error);
      if (!readable) throw new Error('The results could not be read.');
    } catch (err) {
      if (mine === seq.current) setError((err as Error).message);
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [mode, gradeId, sectionId, yearId]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);
  // Teacher submissions, Department Head / Head of Grade approvals, Registrar publication & transfer records refresh live.
  useRealtimeSync(['academics', 'results', 'registrar', 'students'], () => void load());

  const activeSectionId = sectionId || table?.sectionId || '';

  const activeSemBlock = useMemo(() => {
    if (!table?.semesters) return null;
    if (semesterFilter === 'Semester 1') return table.semesters.semester1;
    if (semesterFilter === 'Semester 2') return table.semesters.semester2;
    // When viewing All Year, surface Semester 2 if active/started, otherwise Semester 1.
    const s2 = table.semesters.semester2;
    const s1 = table.semesters.semester1;
    if (s2.deptApprovedCount > 0 || s2.gradeApprovedCount > 0 || (s1.publicationStatus === 'Published' && s2.totalCourses > 0 && s2.publicationStatus !== 'NotStarted')) {
      return s2;
    }
    return s1;
  }, [table?.semesters, semesterFilter]);

  const students = useMemo(() => {
    const all = table?.students ?? [];
    const term = search.trim().toLowerCase();
    const matchesStatus = (r: YearStudentRow) => {
      if (statusFilter === 'ALL') return true;
      const semSum = semesterFilter === 'Semester 1' ? r.semester1 : semesterFilter === 'Semester 2' ? r.semester2 : null;
      if (statusFilter === 'COMPLETE') return semSum ? semSum.complete : r.semester1.complete && r.semester2.complete;
      if (statusFilter === 'INCOMPLETE') return semSum ? !semSum.complete : !r.semester1.complete || !r.semester2.complete;
      if (statusFilter === 'DEPT_APPROVED') {
        return r.subjects.some((sub) =>
          (semesterFilter !== 'Semester 2' && sub.s1.state === 'pending_approval') ||
          (semesterFilter !== 'Semester 1' && sub.s2.state === 'pending_approval'),
        );
      }
      if (statusFilter === 'GRADE_APPROVED') {
        return r.subjects.some((sub) =>
          (semesterFilter !== 'Semester 2' && sub.s1.state === 'grade_approved') ||
          (semesterFilter !== 'Semester 1' && sub.s2.state === 'grade_approved'),
        );
      }
      if (statusFilter === 'PUBLISHED') {
        return semSum
          ? semSum.publicationStatus === 'Published'
          : r.semester1.publicationStatus === 'Published' || r.semester2.publicationStatus === 'Published';
      }
      if (statusFilter === 'PREVIOUS_SCHOOL') {
        return r.semester1.includesPreviousSchool || r.semester2.includesPreviousSchool;
      }
      return true;
    };
    const filtered = all.filter(
      (s) =>
        (!term || s.studentName.toLowerCase().includes(term) || s.studentCode.toLowerCase().includes(term)) &&
        matchesStatus(s),
    );
    const key = (r: YearStudentRow) => {
      if (semesterFilter === 'Semester 1') return r.semester1.sectionRank ?? r.semester1.gradeRank ?? Number.MAX_SAFE_INTEGER;
      if (semesterFilter === 'Semester 2') return r.semester2.sectionRank ?? r.semester2.gradeRank ?? Number.MAX_SAFE_INTEGER;
      return r.yearly.sectionRank ?? r.semester2.sectionRank ?? r.semester1.sectionRank ?? Number.MAX_SAFE_INTEGER;
    };
    return [...filtered].sort((a, b) => key(a) - key(b) || a.studentName.localeCompare(b.studentName));
  }, [table, search, statusFilter, semesterFilter]);
  const drawnStudents = useProgressiveRows(students);

  const inspectIndex = useMemo(
    () => (inspectEnrollmentId ? students.findIndex((s) => s.enrollmentId === inspectEnrollmentId) : -1),
    [students, inspectEnrollmentId],
  );
  const inspectedStudent = inspectIndex >= 0 ? students[inspectIndex]! : null;

  const subjectAverages = useMemo(() => {
    const out = new Map<string, { s1: number | null; s2: number | null; avg: number | null; s1Count: number; s2Count: number }>();
    if (!table) return out;
    for (const sub of table.subjects) {
      const s1Vals: number[] = [];
      const s2Vals: number[] = [];
      const avgVals: number[] = [];
      for (const st of students) {
        const cell = st.subjects.find((x) => x.subjectId === sub.subjectId);
        if (!cell) continue;
        if (cell.s1.value !== null) s1Vals.push(cell.s1.value);
        if (cell.s2.value !== null) s2Vals.push(cell.s2.value);
        if (cell.average !== null) avgVals.push(cell.average);
      }
      const meanOf = (arr: number[]) => (arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 100) / 100 : null);
      out.set(sub.subjectId, {
        s1: meanOf(s1Vals),
        s2: meanOf(s2Vals),
        avg: meanOf(avgVals),
        s1Count: s1Vals.length,
        s2Count: s2Vals.length,
      });
    }
    return out;
  }, [table, students]);

  const sectionSize = table?.students.length ?? 0;
  const complete1 = (table?.students ?? []).filter((s) => s.semester1.complete).length;
  const complete2 = (table?.students ?? []).filter((s) => s.semester2.complete).length;
  const sectionOptions = mode === 'teacher' ? teacherSections.map((s) => ({ id: s.id, name: `${s.gradeName ?? ''} ${s.name}`.trim() })) : (table?.sections ?? []).map((s) => ({ id: s.id, name: s.name }));

  const handleForwardSemester = async (block: SemesterWorkflowBlock) => {
    if (!block.primaryExaminationId || !activeSectionId) return;
    setBusy(true);
    try {
      const res = await postJson<{ forwarded: number }>('/api/v1/gradehead/consolidated/forward', {
        examinationId: block.primaryExaminationId,
        sectionId: activeSectionId,
        gradeId: table?.gradeId || gradeId || undefined,
        comments: forwardComment.trim() || undefined,
      });
      toast.success(`${block.semester} results approved & forwarded (${res.forwarded} course(s) sent to Registrar).`);
      setForwardComment('');
      setLoading(true);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to forward results.');
    } finally {
      setBusy(false);
    }
  };

  const handlePublishSemester = async (block: SemesterWorkflowBlock) => {
    if (!block.primaryExaminationId || !activeSectionId || !table) return;
    if (!(await confirmDialog({ title: `Publish ${block.semester} results?`, message: 'Students of this section and their verified guardians will see them immediately.', confirmLabel: 'Publish results' }))) return;
    setBusy(true);
    try {
      await postJson('/api/v1/registrar/transcripts/publish', {
        examinationId: block.primaryExaminationId,
        gradeId: table.gradeId,
        sectionId: activeSectionId,
      });
      toast.success(`${block.semester} results officially published to students and guardians.`);
      setLoading(true);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to publish results.');
    } finally {
      setBusy(false);
    }
  };

  const handleReturnSheet = async (sheet: CourseSheetWorkflowItem) => {
    if (!sheet.markSubmissionId) return;
    const reason = await promptDialog({
      title: `Return ${sheet.subjectName}?`,
      message: `The marks of ${sheet.sectionName} go back to the Department Head.`,
      label: 'Reason',
      required: true,
      minLength: 5,
      confirmLabel: 'Return marks',
    });
    if (!reason || reason.trim().length < 5) return;
    setBusy(true);
    try {
      const url = mode === 'gradehead' ? '/api/v1/gradehead/academics' : '/api/v1/registrar/results/return';
      const payload =
        mode === 'gradehead'
          ? { markSubmissionId: sheet.markSubmissionId, decision: 'Returned', comments: reason.trim() }
          : { markSubmissionId: sheet.markSubmissionId, comments: reason.trim() };
      await postJson(url, payload);
      toast.success(`${sheet.subjectName} returned to the Department Head.`);
      setLoading(true);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to return sheet.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5 bg-white border-slate-200 shadow-sm space-y-4" data-testid="class-year-results">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Unified Academic Results — Subject, First Semester, Second Semester &amp; Average
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {table ? `${table.gradeName ?? ''} · ${table.academicYearName ?? ''}` : 'Loading class cohort...'}
            {table && ` · ${sectionSize} students · Sem. 1 complete: ${complete1}/${sectionSize} · Sem. 2 complete: ${complete2}/${sectionSize}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2" data-print-hide>
          {mode !== 'teacher' && gradeOptions.length > 1 && (
            <select aria-label="Grade" className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white" value={gradeId} onChange={(e) => { setGradeId(e.target.value); setSectionId(''); }}>
              {gradeOptions.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          )}
          {sectionOptions.length > 0 && (
            <select aria-label="Section" className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white" value={activeSectionId} onChange={(e) => setSectionId(e.target.value)}>
              {mode === 'registrar' && <option value="">All sections</option>}
              {sectionOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
          {years.length > 1 && (
            <select aria-label="Academic year" className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white" value={yearId} onChange={(e) => setYearId(e.target.value)}>
              <option value="">Current year</option>
              {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
            </select>
          )}
          <select aria-label="Semester" className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white font-semibold" value={semesterFilter} onChange={(e) => setSemesterFilter(e.target.value as any)}>
            <option value="all">All Year (S1 · S2 · Avg)</option>
            <option value="Semester 1">First Semester</option>
            <option value="Semester 2">Second Semester</option>
          </select>
          <select aria-label="Results status" className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ALL">All statuses</option>
            <option value="COMPLETE">Complete results</option>
            <option value="INCOMPLETE">Missing / incomplete</option>
            <option value="DEPT_APPROVED">Dept approved (Grade Head queue)</option>
            <option value="GRADE_APPROVED">With Registrar</option>
            <option value="PUBLISHED">Published</option>
            <option value="PREVIOUS_SCHOOL">Has Previous School marks</option>
          </select>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
            <input aria-label="Find student" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search student or ID" className="text-xs border border-slate-200 rounded-lg pl-8 pr-2.5 py-1.5 w-40" />
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-[11px]">
            <button
              type="button"
              onClick={() => setViewMode('matrix')}
              className={`px-2 py-1 rounded-md font-semibold ${viewMode === 'matrix' ? 'bg-white shadow-xs text-[#0B1843]' : 'text-slate-600'}`}
            >
              Subjects Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode('summary')}
              className={`px-2 py-1 rounded-md font-semibold ${viewMode === 'summary' ? 'bg-white shadow-xs text-[#0B1843]' : 'text-slate-600'}`}
            >
              Summary
            </button>
          </div>
          <button type="button" onClick={() => { setLoading(true); void load(); }} className="text-xs inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button type="button" onClick={() => window.print()} className="text-xs inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900">
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
        </div>
      </div>

      {/* Submission Progress & Direct Approval Bar */}
      {activeSemBlock && mode !== 'teacher' && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3" data-print-hide data-testid="semester-readiness-panel">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-900">{activeSemBlock.semester} Subject Submission Progress</span>
                <span className="text-[11px] font-mono font-bold text-[#0B1843]">
                  {activeSemBlock.deptApprovedCount + activeSemBlock.gradeApprovedCount + activeSemBlock.publishedCount} / {activeSemBlock.totalCourses} course sheet(s) received
                </span>
                <span className="text-[11px] text-slate-600">
                  · Complete students: <strong>{activeSemBlock.completeStudents} / {activeSemBlock.totalStudents}</strong>
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[10px]">
                {activeSemBlock.publishedCount > 0 && <span className="px-2 py-0.5 rounded bg-[#0B1843] text-white font-bold">{activeSemBlock.publishedCount} Published</span>}
                {activeSemBlock.gradeApprovedCount > 0 && <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 font-bold">{activeSemBlock.gradeApprovedCount} With Registrar</span>}
                {activeSemBlock.deptApprovedCount > 0 && <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 font-bold">{activeSemBlock.deptApprovedCount} Ready for Grade Head</span>}
                {activeSemBlock.awaitingDeptCount > 0 && <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-900 font-bold">{activeSemBlock.awaitingDeptCount} Awaiting Dept Head</span>}
                {activeSemBlock.withTeacherCount > 0 && <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-900 font-bold">{activeSemBlock.withTeacherCount} With Teacher</span>}
                {activeSemBlock.notSubmittedCount > 0 && <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 font-bold">{activeSemBlock.notSubmittedCount} Not Submitted</span>}
              </div>
            </div>

            {activeSectionId && mode === 'gradehead' && (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={forwardComment}
                  onChange={(e) => setForwardComment(e.target.value)}
                  placeholder="Optional note to Registrar"
                  className="h-8 w-44 text-xs bg-white"
                />
                <Button
                  size="sm"
                  disabled={busy || !activeSemBlock.readyToForward}
                  onClick={() => void handleForwardSemester(activeSemBlock)}
                  title={activeSemBlock.readyToForward ? `Forward completed ${activeSemBlock.semester} results to Registrar` : 'All required subjects must be Department-Head approved first'}
                  className="bg-[#0B1843] text-white text-xs font-bold disabled:opacity-50"
                  data-testid="forward-semester-btn"
                >
                  <Send className="w-3.5 h-3.5 mr-1.5" />
                  Approve &amp; Forward {activeSemBlock.semester} to Registrar
                </Button>
              </div>
            )}

            {activeSectionId && mode === 'registrar' && (
              <Button
                size="sm"
                disabled={busy || !activeSemBlock.readyToPublish}
                onClick={() => void handlePublishSemester(activeSemBlock)}
                title={activeSemBlock.readyToPublish ? `Publish ${activeSemBlock.semester} results to students` : 'All courses must be Head-of-Grade approved before publishing'}
                className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50"
                data-testid="publish-semester-btn"
              >
                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                Approve &amp; Publish {activeSemBlock.semester} Results
              </Button>
            )}
          </div>

          {/* Progress Bar */}
          {activeSemBlock.totalCourses > 0 && (
            <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden flex">
              <div className="bg-[#0B1843] h-full" style={{ width: `${(activeSemBlock.publishedCount / activeSemBlock.totalCourses) * 100}%` }} />
              <div className="bg-emerald-600 h-full" style={{ width: `${(activeSemBlock.gradeApprovedCount / activeSemBlock.totalCourses) * 100}%` }} />
              <div className="bg-indigo-600 h-full" style={{ width: `${(activeSemBlock.deptApprovedCount / activeSemBlock.totalCourses) * 100}%` }} />
              <div className="bg-sky-400 h-full" style={{ width: `${(activeSemBlock.awaitingDeptCount / activeSemBlock.totalCourses) * 100}%` }} />
            </div>
          )}

          {/* Incomplete / Blocking Subjects Indicator */}
          {activeSemBlock.blockingReasons.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Missing / pending before finalization: </span>
                <span>{activeSemBlock.blockingReasons.join(' · ')}</span>
              </div>
            </div>
          )}

          {/* Per-Course Sheet Tracker (never duplicates students — maps strictly 1:1 to section courses) */}
          {activeSemBlock.sheets.length > 0 && (
            <details className="rounded-lg border border-slate-200 bg-white">
              <summary className="cursor-pointer px-3 py-2 text-[11px] font-bold text-slate-700 flex items-center justify-between">
                <span>Subject Submission Status ({activeSemBlock.sheets.length} course sheet(s))</span>
                <span className="text-[10px] font-normal text-slate-500">Click to inspect teacher status or return a subject sheet</span>
              </summary>
              <div className="overflow-x-auto border-t border-slate-100">
                <table className="w-full text-[11px]">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="py-1.5 px-3 text-left">Section</th>
                      <th className="py-1.5 px-3 text-left">Subject</th>
                      <th className="py-1.5 px-3 text-left">Assigned Teacher</th>
                      <th className="py-1.5 px-3 text-right">Students</th>
                      <th className="py-1.5 px-3 text-right">Mean</th>
                      <th className="py-1.5 px-3 text-left">Stage</th>
                      <th className="py-1.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeSemBlock.sheets.map((sh) => {
                      const badge = WORKFLOW_BADGE[sh.status] ?? { label: sh.status, style: 'bg-slate-100 text-slate-700' };
                      const canReturn =
                        sh.markSubmissionId &&
                        ((mode === 'gradehead' && sh.status === 'SubjectApproved') ||
                          (mode === 'registrar' && sh.status === 'GradeApproved'));
                      return (
                        <tr key={`${sh.sectionId}|${sh.subjectId}`}>
                          <td className="py-1.5 px-3">{sh.sectionName}</td>
                          <td className="py-1.5 px-3 font-semibold text-slate-900">{sh.subjectName}</td>
                          <td className="py-1.5 px-3 text-slate-600">{sh.teacherName || 'Unassigned'}</td>
                          <td className="py-1.5 px-3 text-right font-mono">{sh.submittedLines}/{sh.expectedStudents}</td>
                          <td className="py-1.5 px-3 text-right font-mono">{fmt(sh.averageScore) ?? '—'}</td>
                          <td className="py-1.5 px-3">
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${badge.style}`}>{badge.label}</span>
                            {sh.lastReturnComment && sh.status.startsWith('Returned') && (
                              <span className="block text-[10px] text-amber-800 mt-0.5">“{sh.lastReturnComment}”</span>
                            )}
                          </td>
                          <td className="py-1.5 px-3 text-right">
                            {canReturn ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleReturnSheet(sh)}
                                className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 hover:underline disabled:opacity-50"
                              >
                                <Undo2 className="w-3 h-3" /> Return
                              </button>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </div>
      )}

      {error && <p className="text-xs text-rose-700">{error}</p>}
      {loading && !table && <p className="text-xs text-slate-500 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading results…</p>}
      {!loading && mode === 'teacher' && !table && !error && <p className="text-xs text-slate-500">You have no teaching assignments this year.</p>}

      {/* Class Results Matrix or Summary Table */}
      {table && (
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-xs" data-testid="unified-class-table">
            <thead className="text-[10px] uppercase tracking-wide text-slate-500 bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="py-2 px-2.5 text-center sticky left-0 z-10 bg-slate-50 border-r border-slate-200">Rank</th>
                <th className="py-2 px-3 text-left sticky left-10 z-10 bg-slate-50 border-r border-slate-200 min-w-[175px]">Student</th>
                {mode === 'registrar' && !table.sectionId && <th className="py-2 px-2 text-left">Section</th>}
                {viewMode === 'matrix' &&
                  table.subjects.map((sub) => (
                    <th key={sub.subjectId} className="py-2 px-2 text-right whitespace-nowrap border-l border-slate-100" title={sub.name}>
                      <span className="block font-bold text-slate-700">{sub.name}</span>
                      <span className="block text-[9px] font-normal text-slate-400">
                        {semesterFilter === 'Semester 1' ? 'Sem. 1' : semesterFilter === 'Semester 2' ? 'Sem. 2' : 'S1 · S2 · Avg'}
                      </span>
                    </th>
                  ))}
                {semesterFilter !== 'Semester 2' && (
                  <>
                    <th className="py-2 px-2 text-right border-l border-slate-200">S1 Total</th>
                    <th className="py-2 px-2 text-right">S1 Avg</th>
                    <th className="py-2 px-2 text-right">S1 Rank</th>
                  </>
                )}
                {semesterFilter !== 'Semester 1' && (
                  <>
                    <th className="py-2 px-2 text-right border-l border-slate-200">S2 Total</th>
                    <th className="py-2 px-2 text-right">S2 Avg</th>
                    <th className="py-2 px-2 text-right">S2 Rank</th>
                  </>
                )}
                {semesterFilter === 'all' && (
                  <>
                    <th className="py-2 px-2 text-right border-l border-slate-200">Year Avg</th>
                    <th className="py-2 px-2 text-right">Year Rank</th>
                  </>
                )}
                <th className="py-2 px-2 text-center border-l border-slate-200" data-print-hide>Record</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {drawnStudents.map((s) => {
                const subById = new Map(s.subjects.map((x) => [x.subjectId, x]));
                const rankDisplay =
                  semesterFilter === 'Semester 1'
                    ? s.semester1.sectionRank ?? s.semester1.gradeRank
                    : semesterFilter === 'Semester 2'
                      ? s.semester2.sectionRank ?? s.semester2.gradeRank
                      : s.yearly.sectionRank ?? s.semester2.sectionRank ?? s.semester1.sectionRank;
                const partial = (x: SemesterSummary) => (x.complete ? null : x.entered > 0 ? `${x.entered}/${x.subjects}` : null);
                const hasPrev = s.semester1.includesPreviousSchool || s.semester2.includesPreviousSchool;
                const isIncomplete =
                  semesterFilter === 'Semester 1'
                    ? !s.semester1.complete
                    : semesterFilter === 'Semester 2'
                      ? !s.semester2.complete
                      : !s.semester1.complete || !s.semester2.complete;

                return (
                  <tr
                    key={s.enrollmentId}
                    className={`hover:bg-slate-50 cursor-pointer ${hasPrev ? 'bg-amber-50/20' : isIncomplete ? 'bg-slate-50/30' : ''}`}
                    onClick={() => setInspectEnrollmentId(s.enrollmentId)}
                  >
                    <td className="py-2 px-2.5 text-center font-mono font-bold text-[#0B1843] sticky left-0 z-10 bg-white border-r border-slate-100">
                      {rankDisplay ?? '—'}
                    </td>
                    <td className="py-2 px-3 sticky left-10 z-10 bg-white border-r border-slate-100">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-slate-900">{s.studentName}</span>
                        {hasPrev && (
                          <span className="text-[9px] px-1 py-0.5 rounded bg-amber-100 text-amber-900 font-bold" title="Contains read-only previous school records">
                            TRANSFER
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-mono text-slate-500">{s.studentCode}</span>
                    </td>
                    {mode === 'registrar' && !table.sectionId && <td className="py-2 px-2 whitespace-nowrap">{s.sectionName ?? '—'}</td>}
                    {viewMode === 'matrix' &&
                      table.subjects.map((col) => {
                        const cell = subById.get(col.subjectId);
                        if (!cell) {
                          return <td key={col.subjectId} className="py-2 px-2 text-right text-slate-300 border-l border-slate-100">n/a</td>;
                        }
                        if (semesterFilter === 'Semester 1') {
                          return <td key={col.subjectId} className="py-2 px-2 text-right font-mono border-l border-slate-100"><CellView cell={cell.s1} compact /></td>;
                        }
                        if (semesterFilter === 'Semester 2') {
                          return <td key={col.subjectId} className="py-2 px-2 text-right font-mono border-l border-slate-100"><CellView cell={cell.s2} compact /></td>;
                        }
                        return (
                          <td key={col.subjectId} className="py-2 px-2 text-right font-mono border-l border-slate-100 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1 text-[11px]">
                              <span><CellView cell={cell.s1} compact /></span>
                              <span className="text-slate-300">|</span>
                              <span><CellView cell={cell.s2} compact /></span>
                              <span className="text-slate-300">|</span>
                              <span className="font-bold text-[#0B1843]">{fmt(cell.average) ?? '—'}</span>
                            </div>
                          </td>
                        );
                      })}
                    {semesterFilter !== 'Semester 2' && (
                      <>
                        <td className="py-2 px-2 text-right font-mono border-l border-slate-200">
                          {s.semester1.complete ? (
                            s.semester1.includesPreviousSchool &&
                            s.semester1.rawTotal !== undefined &&
                            s.semester1.rawMaxTotal !== undefined &&
                            s.semester1.rawMaxTotal !== s.semester1.subjects * 100 ? (
                              <span>
                                {fmt(s.semester1.rawTotal)}{' '}
                                <span className="text-[10px] text-slate-500">/ {fmt(s.semester1.rawMaxTotal)}</span>
                              </span>
                            ) : (
                              fmt(s.semester1.total)
                            )
                          ) : (
                            <span className="text-[10px] text-amber-700">{partial(s.semester1) ?? '—'}</span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-right font-mono">{fmt(s.semester1.average) ?? dash}</td>
                        <td className="py-2 px-2 text-right font-mono">{s.semester1.sectionRank ?? dash}</td>
                      </>
                    )}
                    {semesterFilter !== 'Semester 1' && (
                      <>
                        <td className="py-2 px-2 text-right font-mono border-l border-slate-200">
                          {s.semester2.complete ? (
                            s.semester2.includesPreviousSchool &&
                            s.semester2.rawTotal !== undefined &&
                            s.semester2.rawMaxTotal !== undefined &&
                            s.semester2.rawMaxTotal !== s.semester2.subjects * 100 ? (
                              <span>
                                {fmt(s.semester2.rawTotal)}{' '}
                                <span className="text-[10px] text-slate-500">/ {fmt(s.semester2.rawMaxTotal)}</span>
                              </span>
                            ) : (
                              fmt(s.semester2.total)
                            )
                          ) : (
                            <span className="text-[10px] text-amber-700">{partial(s.semester2) ?? '—'}</span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-right font-mono">{fmt(s.semester2.average) ?? dash}</td>
                        <td className="py-2 px-2 text-right font-mono">{s.semester2.sectionRank ?? dash}</td>
                      </>
                    )}
                    {semesterFilter === 'all' && (
                      <>
                        <td className="py-2 px-2 text-right font-mono font-bold border-l border-slate-200">{fmt(s.yearly.average) ?? dash}</td>
                        <td className="py-2 px-2 text-right font-mono font-bold">{s.yearly.sectionRank ?? dash}</td>
                      </>
                    )}
                    <td className="py-2 px-2 text-center border-l border-slate-200" data-print-hide>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setInspectEnrollmentId(s.enrollmentId); }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0B1843] hover:underline"
                      >
                        <Eye className="w-3.5 h-3.5" /> Open
                      </button>
                    </td>
                  </tr>
                );
              })}
              {students.length === 0 && (
                <tr><td colSpan={30} className="py-6 text-center text-slate-500">No students match the selected filters.</td></tr>
              )}
            </tbody>
            {students.length > 0 && viewMode === 'matrix' && (
              <tfoot className="bg-slate-50 border-t-2 border-slate-200 text-[10px] font-mono text-slate-700">
                <tr>
                  <td className="py-2 px-2.5 sticky left-0 bg-slate-50 border-r border-slate-200" />
                  <td className="py-2 px-3 font-sans font-bold sticky left-10 bg-slate-50 border-r border-slate-200">
                    Class Mean ({students.length} students)
                  </td>
                  {mode === 'registrar' && !table.sectionId && <td />}
                  {table.subjects.map((sub) => {
                    const stats = subjectAverages.get(sub.subjectId);
                    const val =
                      semesterFilter === 'Semester 1'
                        ? fmt(stats?.s1)
                        : semesterFilter === 'Semester 2'
                          ? fmt(stats?.s2)
                          : `${fmt(stats?.s1) ?? '—'} | ${fmt(stats?.s2) ?? '—'} | ${fmt(stats?.avg) ?? '—'}`;
                    return <td key={sub.subjectId} className="py-2 px-2 text-right font-bold border-l border-slate-100">{val ?? '—'}</td>;
                  })}
                  {semesterFilter !== 'Semester 2' && <td colSpan={3} className="py-2 px-2 text-right border-l border-slate-200">{complete1}/{sectionSize} complete</td>}
                  {semesterFilter !== 'Semester 1' && <td colSpan={3} className="py-2 px-2 text-right border-l border-slate-200">{complete2}/{sectionSize} complete</td>}
                  {semesterFilter === 'all' && <td colSpan={2} className="py-2 px-2 text-right border-l border-slate-200" />}
                  <td data-print-hide />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}

      <p className="text-[10px] text-slate-500">
        Click any student row to inspect their complete Subject × Semester academic record without leaving the class view. Totals and ranks appear only when every required subject of the semester is complete; sections containing previous-school marks are clearly labeled and excluded from MAFED cohort rankings.
      </p>

      {/* Individual Student Record Modal Preserving Class Context */}
      {inspectedStudent && table && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          data-testid="student-record-modal"
          onClick={() => setInspectEnrollmentId(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-slate-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[#0B1843]">{inspectedStudent.studentCode}</span>
                  {inspectedStudent.sectionName && (
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-700">
                      {sectionLabel(inspectedStudent.sectionName)}
                    </span>
                  )}
                  {(inspectedStudent.semester1.includesPreviousSchool || inspectedStudent.semester2.includesPreviousSchool) && (
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-950 border border-amber-300 text-[10px] font-bold">
                      PREVIOUS SCHOOL INTEGRATED
                    </span>
                  )}
                </div>
                <h4 className="text-lg font-bold text-slate-900 mt-1">{inspectedStudent.studentName}</h4>
                <p className="text-xs text-slate-500">
                  {table.gradeName} · {table.academicYearName} · Complete Unified Subject Record
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={inspectIndex <= 0}
                  onClick={() => setInspectEnrollmentId(students[inspectIndex - 1]!.enrollmentId)}
                  aria-label="Previous student"
                >
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <span className="text-[11px] font-mono text-slate-500 px-1">
                  {inspectIndex + 1} / {students.length}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={inspectIndex >= students.length - 1}
                  onClick={() => setInspectEnrollmentId(students[inspectIndex + 1]!.enrollmentId)}
                  aria-label="Next student"
                >
                  <ChevronRight className="w-4 h-4" />
                </Button>
                <button
                  type="button"
                  onClick={() => setInspectEnrollmentId(null)}
                  className="ml-2 p-1 text-slate-400 hover:text-slate-700"
                  aria-label="Close modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <StudentYearTable
              row={inspectedStudent}
              subjects={table.subjects}
              sectionSize={table.students.filter((x) => x.sectionId === inspectedStudent.sectionId).length}
              gradeSize={table.gradeCohortSize}
              showComponents
            />
          </div>
        </div>
      )}
    </Card>
  );
}
