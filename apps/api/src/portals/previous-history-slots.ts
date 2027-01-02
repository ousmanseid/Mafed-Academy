import { Errors } from '@mafed/shared';

/**
 * Which previous academic records a student can have, from their actual progression at MAFED:
 *
 *  - Grade 8 Ministry examination: one record per student (always applicable to a Grade 9–12 student).
 *  - School report cards (Semester 1 / Semester 2) for every grade completed BEFORE the student joined MAFED
 *    (entry grade − 1 down to Grade 9). Grade 8 is never a report card (Ministry only).
 *  - Second-semester admission: a student who joined in Semester 2 of their entry grade also has that grade's
 *    Semester 1 from the previous school (e.g. Grade 9 Semester 1 for a Grade 9 student joining in Semester 2).
 *  - A student who left for another school: the grade they left in and the grades after it, until they came back.
 *  - Grades studied at MAFED are never "previous history" (they come from approved results), and grades above
 *    the current grade never appear.
 *
 * Records already saved are reported as `saved` (edited from the history list, not offered again in the add list).
 */

export const HISTORY_SEMESTERS = ['Semester 1', 'Semester 2'] as const;
export type HistorySemester = (typeof HISTORY_SEMESTERS)[number];

export interface HistorySlot {
  key: string;
  kind: 'MinistryExam' | 'ReportCard';
  gradeNumber: number;
  gradeName: string;
  semester: HistorySemester | 'Ministry Examination';
  /** Why this record applies (shown to the Registrar). */
  reason: string;
  /** Academic year the record must belong to, when it is fixed (second-semester admission). */
  fixedAcademicYear: string | null;
  /** Studied at another school after leaving MAFED: the record is from this academic year or a later one. */
  leftInYear?: string | null;
  saved: boolean;
  /** Ids of the saved records of this slot (for edit / delete). */
  recordIds: string[];
}

export interface PreviousHistoryPlan {
  currentGrade: number | null;
  entryGrade: number | null;
  entryAcademicYear: string | null;
  /** 1 or 2; null when the student has no enrollment. */
  admissionSemester: 1 | 2 | null;
  admissionSemesterSource: 'Recorded' | 'Derived' | null;
  slots: HistorySlot[];
  /** Slots that can still be added (not yet saved). */
  addable: HistorySlot[];
}

type Db = {
  studentEnrollment: { findMany: (args: any) => Promise<any[]> };
  grade: { findMany: (args: any) => Promise<any[]> };
  academicYear: { findMany: (args: any) => Promise<any[]> };
  term: { findMany: (args: any) => Promise<any[]> };
  studentAcademicRecord: { findMany: (args: any) => Promise<any[]> };
};

const MINISTRY_TERM = 'Ministry Examination';
const EXTERNAL = new Set(['TransferHistorical', 'Transfer', 'DirectEntry', 'MinistryExam', 'ExcelImport']);

/** "2024/2025", "2024 - 2025", "2024-25" → "2024-2025"; other labels (e.g. "2017 E.C.") are kept, trimmed. */
export function canonicalYearLabel(label: string | null | undefined): string {
  const raw = String(label ?? '').trim().replace(/\s+/g, ' ');
  const full = raw.match(/^(\d{4})\s*[-/–]\s*(\d{4})$/);
  if (full) return `${full[1]}-${full[2]}`;
  const short = raw.match(/^(\d{4})\s*[-/–]\s*(\d{2})$/);
  if (short) return `${short[1]}-${short[1]!.slice(0, 2)}${short[2]}`;
  return raw;
}

/** "grade 9", "G9", "9" → "Grade 9". */
export function canonicalGradeLabel(label: string | null | undefined): string {
  const raw = String(label ?? '').trim();
  const n = raw.match(/(\d{1,2})/);
  return n ? `Grade ${Number(n[1])}` : raw;
}

const gradeNumberOf = (label: string | null | undefined) => {
  const m = String(label ?? '').match(/(\d{1,2})/);
  return m ? Number(m[1]) : null;
};

/** "2024/2025", "2024-2025" → start year 2024; null for anything else. */
export function academicYearStart(label: string | null | undefined): number | null {
  const m = String(label ?? '').trim().match(/^(\d{4})\s*[-/–]\s*(\d{2,4})$/);
  return m ? Number(m[1]) : null;
}

/**
 * Validates an academic year typed for a previous record: "YYYY/YYYY" or "YYYY-YYYY" of consecutive years,
 * not after the year the student joined MAFED.
 */
export function assertPreviousAcademicYear(label: string, entryYearLabel: string | null, opts: { mustEqualEntryYear?: boolean } = {}) {
  const raw = String(label ?? '').trim();
  const m = raw.match(/^(\d{4})\s*[-/–]\s*(\d{4})$/);
  if (!m || Number(m[2]) !== Number(m[1]) + 1) {
    throw Errors.validation(
      `"${raw || '(blank)'}" is not a valid academic year. Write it as two consecutive years, e.g. 2024/2025.`,
      undefined,
      'HISTORY_YEAR_INVALID',
    );
  }
  const start = Number(m[1]);
  const entryStart = academicYearStart(entryYearLabel);
  if (entryStart !== null) {
    if (opts.mustEqualEntryYear && start !== entryStart) {
      throw Errors.validation(
        `The first semester of a second-semester admission belongs to the admission year ${entryYearLabel}.`,
        undefined,
        'HISTORY_YEAR_MISMATCH',
      );
    }
    if (!opts.mustEqualEntryYear && start >= entryStart) {
      throw Errors.validation(
        `A previous record must be from before the student joined MAFED (${entryYearLabel}).`,
        undefined,
        'HISTORY_YEAR_NOT_PREVIOUS',
      );
    }
    if (start < entryStart - 12) {
      throw Errors.validation(`${raw} is too far before the admission year ${entryYearLabel}.`, undefined, 'HISTORY_YEAR_INVALID');
    }
  }
}

type PlanEnrollment = {
  id: string;
  academicYearId: string;
  gradeId: string;
  status: string;
  enrolledAt: Date;
  admissionSemester?: number | null;
};

/** `loadedEnrollments`: every enrollment of the student, newest first, when the caller has already read them. */
export async function computePreviousHistoryPlan(
  db: Db,
  studentId: string,
  loadedEnrollments?: PlanEnrollment[],
): Promise<PreviousHistoryPlan> {
  const recordsRead = db.studentAcademicRecord.findMany({
    where: { studentId },
    select: { id: true, sourceType: true, grade: true, semester: true, academicYear: true },
  });
  recordsRead.catch(() => undefined); // awaited below; never an unhandled rejection if an earlier read fails
  const enrollments: PlanEnrollment[] = loadedEnrollments
    ? [...loadedEnrollments].reverse().slice(0, 20)
    : await db.studentEnrollment.findMany({
        where: { studentId },
        orderBy: { enrolledAt: 'asc' },
        select: { id: true, academicYearId: true, gradeId: true, status: true, enrolledAt: true, admissionSemester: true },
        take: 20,
      });
  const empty: PreviousHistoryPlan = {
    currentGrade: null,
    entryGrade: null,
    entryAcademicYear: null,
    admissionSemester: null,
    admissionSemesterSource: null,
    slots: [],
    addable: [],
  };
  if (enrollments.length === 0) {
    await recordsRead;
    return empty;
  }

  const gradeIds = [...new Set(enrollments.map((e) => e.gradeId))];
  const yearIds = [...new Set(enrollments.map((e) => e.academicYearId))];
  const entry = enrollments[0]!;
  const recorded = entry.admissionSemester === 1 || entry.admissionSemester === 2;
  const [records, grades, years, terms] = await Promise.all([
    recordsRead,
    db.grade.findMany({ where: { id: { in: gradeIds } }, select: { id: true, gradeNumber: true } }),
    db.academicYear.findMany({ where: { id: { in: yearIds } }, select: { id: true, code: true, name: true, startDate: true } }),
    recorded
      ? Promise.resolve([] as any[])
      : db.term.findMany({
          where: { academicYearId: entry.academicYearId },
          select: { name: true, sequenceNo: true, startDate: true },
          take: 6,
        }),
  ]);
  const gradeNo = new Map(grades.map((g) => [g.id, Number(g.gradeNumber)]));
  const active = [...enrollments].reverse().find((e) => ['Active', 'Repeating', 'Pending'].includes(e.status)) ?? enrollments[enrollments.length - 1]!;
  const entryGrade = gradeNo.get(entry.gradeId) ?? null;
  const currentGrade = gradeNo.get(active.gradeId) ?? entryGrade;
  const entryYear = years.find((y) => y.id === entry.academicYearId);
  const entryYearLabel = entryYear ? String(entryYear.code || entryYear.name) : null;

  // Admission semester: as recorded by the Registrar, else derived from the enrollment date and the year's
  // Semester 2 start date.
  let admissionSemester: 1 | 2 = 1;
  let source: 'Recorded' | 'Derived' = 'Derived';
  if (entry.admissionSemester === 1 || entry.admissionSemester === 2) {
    admissionSemester = entry.admissionSemester;
    source = 'Recorded';
  } else {

    const s2 = terms.find((t) => /semester\s*2|second/i.test(String(t.name))) ?? terms.find((t) => t.sequenceNo === 2);
    if (s2?.startDate && new Date(entry.enrolledAt).getTime() >= new Date(s2.startDate).getTime()) admissionSemester = 2;
  }

  const external = records.filter((r) => EXTERNAL.has(r.sourceType));
  const slots: HistorySlot[] = [];
  const ministryRecords = records.filter((r) => r.sourceType === 'MinistryExam' || r.semester === MINISTRY_TERM).filter((r) => r.sourceType !== 'SupersededMinistryExam');
  slots.push({
    key: 'ministry',
    kind: 'MinistryExam',
    gradeNumber: 8,
    gradeName: 'Grade 8',
    semester: MINISTRY_TERM,
    reason: 'Grade 8 Ministry examination result (one score out of 100)',
    fixedAcademicYear: null,
    saved: ministryRecords.length > 0,
    recordIds: ministryRecords.map((r) => r.id),
  });
  const reportCard = (g: number, semester: HistorySemester, reason: string, fixedAcademicYear: string | null, leftInYear?: string | null) => {
    const saved = external.filter((r) => r.sourceType !== 'MinistryExam' && gradeNumberOf(r.grade) === g && r.semester === semester);
    slots.push({
      key: `grade${g}-${semester === 'Semester 1' ? 's1' : 's2'}`,
      kind: 'ReportCard',
      gradeNumber: g,
      gradeName: `Grade ${g}`,
      semester,
      reason,
      fixedAcademicYear,
      ...(leftInYear ? { leftInYear } : {}),
      saved: saved.length > 0,
      recordIds: saved.map((r) => r.id),
    });
  };
  if (entryGrade !== null) {
    // Grades completed at the previous school, never beyond the current grade.
    const lastPrevious = Math.min(entryGrade - 1, (currentGrade ?? entryGrade) - 1);
    for (let g = 9; g <= lastPrevious; g++) {
      for (const sem of HISTORY_SEMESTERS) reportCard(g, sem, `Grade ${g} completed before joining MAFED (previous school)`, null);
    }
    if (admissionSemester === 2 && entryGrade >= 9) {
      reportCard(entryGrade, 'Semester 1', `Joined MAFED in Grade ${entryGrade} Semester 2: Semester 1 was completed at the previous school`, entryYearLabel);
    }
  }
  for (const [i, left] of enrollments.entries()) {
    if (!['TransferredOut', 'Withdrawn'].includes(left.status)) continue;
    const from = gradeNo.get(left.gradeId);
    const next = enrollments[i + 1] && gradeNo.get(enrollments[i + 1]!.gradeId);
    const year = years.find((y) => y.id === left.academicYearId);
    if (!from || !year) continue;
    for (let g = Math.max(9, from); g <= (next ?? 12) - 1; g++) {
      for (const sem of HISTORY_SEMESTERS) {
        if (slots.some((s) => s.kind === 'ReportCard' && s.gradeNumber === g && s.semester === sem)) continue;
        reportCard(g, sem, `Grade ${g} at another school after leaving MAFED`, null, String(year.code || year.name));
      }
    }
  }
  return {
    currentGrade,
    entryGrade,
    entryAcademicYear: entryYearLabel,
    admissionSemester,
    admissionSemesterSource: source,
    slots,
    addable: slots.filter((s) => !s.saved),
  };
}

/**
 * Rejects a previous record that is not one of the student's applicable history slots (future grade, a grade
 * studied at MAFED, the second semester of the admission grade, …) and validates its academic year.
 * A slot that is already saved is accepted: saving it again corrects (updates) the existing record.
 */
export function assertRecordFitsPlan(
  plan: PreviousHistoryPlan,
  record: { sourceType?: string; gradeLevel?: string | null; termName?: string | null; academicYear?: string | null },
) {
  const isMinistry = record.sourceType === 'MinistryExam';
  if (isMinistry) {
    if (record.academicYear) assertPreviousAcademicYear(record.academicYear, plan.entryAcademicYear);
    return plan.slots.find((s) => s.kind === 'MinistryExam')!;
  }
  const g = gradeNumberOf(record.gradeLevel);
  const term = String(record.termName ?? '').trim();
  const semester = /2/.test(term) ? 'Semester 2' : /1/.test(term) ? 'Semester 1' : term;
  const slot = plan.slots.find((s) => s.kind === 'ReportCard' && s.gradeNumber === g && s.semester === semester);
  if (!slot) {
    const current = plan.currentGrade;
    const msg =
      g !== null && current !== null && g > current
        ? `Grade ${g} is after the student's current grade (Grade ${current}); it cannot be previous history.`
        : g !== null && plan.entryGrade !== null && g >= plan.entryGrade
          ? `Grade ${g} ${semester} was studied at MAFED: its results come from the approved marks, not previous history.`
          : `Grade ${g ?? '?'} ${semester} is not part of this student's previous academic history.`;
    throw Errors.validation(msg, undefined, 'HISTORY_GRADE_NOT_PREVIOUS');
  }
  if (record.academicYear && slot.leftInYear) {
    const start = academicYearStart(record.academicYear);
    const left = academicYearStart(slot.leftInYear);
    if (start === null || (left !== null && start < left) || start > new Date().getFullYear()) {
      throw Errors.validation(`"${record.academicYear}" must be ${slot.leftInYear}, when the student left MAFED, or a later year.`, undefined, 'HISTORY_YEAR_INVALID');
    }
  } else if (record.academicYear) {
    assertPreviousAcademicYear(record.academicYear, plan.entryAcademicYear, { mustEqualEntryYear: Boolean(slot.fixedAcademicYear) });
  }
  return slot;
}
