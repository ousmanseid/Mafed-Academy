import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { EpochCache } from '../common/epoch-cache.js';
import { semesterForTerm } from '../academics/course-enrollment.js';
import { annualCourseResults, competitionRanks, isMathSubject, mean, round2 } from './academic-calculation.js';
import { FINAL_EXAM_MAX, componentCategory } from './assessment-structure.js';

/**
 * One academic-year results table for a grade: subjects as rows of each student, First Semester, Second Semester
 * and Average side by side, with totals, averages, ranks and live workflow readiness. Every actor's view
 * (Head of Grade, Registrar, Department Head, Teacher, Student, Guardian) is cut from this one calculation so
 * numbers never disagree.
 *
 * Sources per (student, subject, semester), in order:
 *  1. MAFED results the Registrar published (current publications; several examinations in a semester → mean).
 *  2. Previous-school marks the Registrar entered for a transfer student for this same year and grade, preserving
 *     their original mark & grading scale (`score` and `maxMarks`) and read-only source metadata.
 *  3. Staff views only (`includePending = true`): Department-Head-approved (`SubjectApproved`) and Head-of-Grade-
 *     approved (`GradeApproved`) marks auto-populate the numeric cell so Head of Grade & Registrar see completed
 *     marks immediately; earlier stages (`Submitted`, `Returned*`, `Draft`, `NotSubmitted`) never enter totals or
 *     averages, while exposing clear workflow stage metadata so missing/pending courses can be tracked and returned.
 *
 * Totals and averages appear only for complete semesters (incomplete results are never treated as final).
 * Ranks: grade rank (the MAFED policy: one overall rank among all students of the grade) and the position
 * within the section. A semester that includes previous-school marks is excluded from MAFED ranks: it keeps the total
 * and rank the previous school gave. Yearly averages use MAFED semesters only, so a student who joined for
 * Semester 2 is averaged and ranked on Semester 2.
 */

export type Semester = 'Semester 1' | 'Semester 2';
export type CellOrigin = 'mafed' | 'previous_school';
export type CellState =
  | 'published'
  | 'grade_approved'
  | 'pending_approval'
  | 'awaiting_department'
  | 'with_teacher'
  | 'not_submitted'
  | 'previous_school'
  | 'missing'
  | 'not_registered';

export interface YearCellComponents {
  test: number | null;
  assignment: number | null;
  finalExam: number | null;
  finalExamMax: number | null;
}

export interface YearCell {
  value: number | null;
  state: CellState;
  origin: CellOrigin | null;
  workflowStage?: string | null;
  examinationId?: string | null;
  markSubmissionId?: string | null;
  teacherName?: string | null;
  components?: YearCellComponents | null;
  /** Previous-school mark as printed on the source document (original score + scale + school, read-only). */
  source?: {
    score: number;
    maxMarks: number;
    schoolName: string | null;
    sourceType?: string | null;
    readOnly?: boolean;
  } | null;
}

export interface SemesterSummary {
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
  /** Totals and rank exactly as the previous school reported them (transfer students; never recalculated). */
  previousSchool?: {
    schoolName: string | null;
    total: number | null;
    maxTotal: number | null;
    average: number | null;
    rank: string | null;
  } | null;
  publicationStatus?: 'Published' | 'GradeApproved' | 'DepartmentApproved' | 'InProgress' | 'NotStarted' | 'PreviousSchool';
}

export interface CourseSheetWorkflowItem {
  sectionId: string;
  sectionName: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  teacherName: string | null;
  examinationId: string | null;
  examinationName: string | null;
  markSubmissionId: string | null;
  status:
    | 'Published'
    | 'GradeApproved'
    | 'SubjectApproved'
    | 'ReturnedToDeptHead'
    | 'Submitted'
    | 'ReturnedToTeacher'
    | 'Draft'
    | 'NotSubmitted';
  expectedStudents: number;
  submittedLines: number;
  averageScore: number | null;
  lastReturnComment: string | null;
}

export interface SemesterWorkflowBlock {
  semester: Semester;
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
  publicationStatus: 'Published' | 'GradeApproved' | 'DepartmentApproved' | 'InProgress' | 'NotStarted';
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
    /**
     * 'with_previous_school': the previous school's semester is part of the annual average.
     * 'awaiting_previous_school': joined in Semester 2 and the earlier marks are not entered, so there is no average yet.
     */
    averageBasis?: 'both' | 'with_previous_school' | 'awaiting_previous_school';
  };
}

export interface YearResultsTable {
  academicYearId: string;
  academicYearName: string | null;
  gradeId: string;
  gradeName: string | null;
  includesPending: boolean;
  subjects: Array<{ subjectId: string; code: string; name: string }>;
  students: YearStudentRow[];
  gradeCohortSize: number;
  semesters?: {
    semester1: SemesterWorkflowBlock;
    semester2: SemesterWorkflowBlock;
  };
  generatedAt: string;
}

const COUNTED_ENROLLMENT = ['Active', 'Repeating', 'Completed'];
/** Years a student attended: a student who left keeps the register of every grade, also of the one they left in. */
const ATTENDED_ENROLLMENT = [...COUNTED_ENROLLMENT, 'Withdrawn', 'TransferredOut'];
const RECEIVED_BY_HEAD_OF_GRADE = new Set(['SubjectApproved', 'GradeApproved']);
const PREVIOUS_SOURCES = ['TransferHistorical', 'Transfer', 'DirectEntry', 'ExcelImport'];

function canonYear(label: string | null | undefined): string {
  const raw = String(label ?? '').trim().replace(/\s+/g, ' ');
  const full = raw.match(/^(\d{4})\s*[-/–]\s*(\d{4})$/);
  if (full) return `${full[1]}-${full[2]}`;
  const short = raw.match(/^(\d{4})\s*[-/–]\s*(\d{2})$/);
  if (short) return `${short[1]}-${short[1]!.slice(0, 2)}${short[2]}`;
  return raw.toLowerCase();
}

function canonGrade(label: string | null | undefined): string {
  const raw = String(label ?? '').trim();
  const n = raw.match(/(\d{1,2})/);
  return n ? `grade ${Number(n[1])}` : raw.toLowerCase();
}

function parseComponents(rawJson: unknown): YearCellComponents | null {
  if (!rawJson || typeof rawJson !== 'object') return null;
  const parts = Object.values(rawJson as Record<string, any>);
  if (parts.length === 0) return null;
  let test: number | null = null;
  let assignment: number | null = null;
  let finalExam: number | null = null;
  let finalExamMax: number | null = null;
  let found = false;
  for (const p of parts) {
    const cat = componentCategory(p?.name);
    const val = p?.rawScore !== null && p?.rawScore !== undefined ? Number(p.rawScore) : null;
    if (!cat || val === null || !Number.isFinite(val)) continue;
    found = true;
    if (cat === 'test') test = round2((test ?? 0) + val);
    else if (cat === 'assignment') assignment = round2((assignment ?? 0) + val);
    else if (cat === 'final') {
      finalExam = round2((finalExam ?? 0) + val);
      const m = Number(p?.maxScore);
      if (Number.isFinite(m) && m > 0) finalExamMax = m;
    }
  }
  if (!found) return null;
  return { test, assignment, finalExam, finalExamMax: finalExamMax ?? FINAL_EXAM_MAX };
}

function buildWorkflowBlock(
  semester: Semester,
  exams: Array<{ id: string; name: string; status: string }>,
  sheets: CourseSheetWorkflowItem[],
  students: YearStudentRow[],
  registeredMafed: Map<string, Set<string>>,
): SemesterWorkflowBlock {
  const publishedCount = sheets.filter((s) => s.status === 'Published').length;
  const gradeApprovedCount = sheets.filter((s) => s.status === 'GradeApproved').length;
  const deptApprovedCount = sheets.filter((s) => s.status === 'SubjectApproved').length;
  const awaitingDeptCount = sheets.filter((s) => s.status === 'Submitted' || s.status === 'ReturnedToDeptHead').length;
  const returnedCount = sheets.filter((s) => s.status === 'ReturnedToTeacher' || s.status === 'ReturnedToDeptHead').length;
  const withTeacherCount = sheets.filter((s) => s.status === 'Draft' || s.status === 'ReturnedToTeacher').length;
  const notSubmittedCount = sheets.filter((s) => s.status === 'NotSubmitted').length;

  const key = semester === 'Semester 1' ? 's1' : 's2';
  // Count students who actually have MAFED registered courses in this semester (excludes Semester-2 transfer students for S1).
  const mafedStudents = students.filter((st) =>
    st.subjects.some((sub) => registeredMafed.get(`${st.enrollmentId}|${sub.subjectId}`)?.has(semester)),
  );
  const mafedStudentComplete = (st: YearStudentRow) => {
    const regCells = st.subjects
      .filter((sub) => registeredMafed.get(`${st.enrollmentId}|${sub.subjectId}`)?.has(semester))
      .map((sub) => sub[key]);
    return (
      regCells.length > 0 &&
      regCells.every(
        (c) =>
          c.origin === 'mafed' &&
          c.value !== null &&
          ['published', 'grade_approved', 'pending_approval'].includes(c.state),
      )
    );
  };
  const completeStudents = mafedStudents.filter(mafedStudentComplete).length;
  const totalStudents = mafedStudents.length;

  const blockingReasons: string[] = [];
  if (sheets.length === 0) {
    blockingReasons.push(`No courses are registered for ${semester}.`);
  } else {
    for (const sh of sheets) {
      if (sh.status === 'NotSubmitted') {
        blockingReasons.push(`${sh.subjectName} (${sh.sectionName}) — marks not submitted${sh.teacherName ? ` (${sh.teacherName})` : ''}`);
      } else if (sh.status === 'Draft') {
        blockingReasons.push(`${sh.subjectName} (${sh.sectionName}) — draft saved, waiting for teacher submission${sh.teacherName ? ` (${sh.teacherName})` : ''}`);
      } else if (sh.status === 'ReturnedToTeacher') {
        blockingReasons.push(`${sh.subjectName} (${sh.sectionName}) — returned to teacher for correction${sh.teacherName ? ` (${sh.teacherName})` : ''}`);
      } else if (sh.status === 'Submitted' || sh.status === 'ReturnedToDeptHead') {
        blockingReasons.push(`${sh.subjectName} (${sh.sectionName}) — awaiting Department Head approval`);
      } else if (sh.submittedLines < sh.expectedStudents) {
        blockingReasons.push(`${sh.subjectName} (${sh.sectionName}) — missing marks for ${sh.expectedStudents - sh.submittedLines} student(s)`);
      }
    }
  }

  const allDeptApprovedOrLater =
    sheets.length > 0 &&
    sheets.every(
      (s) =>
        ['SubjectApproved', 'GradeApproved', 'Published'].includes(s.status) &&
        s.submittedLines >= s.expectedStudents,
    );
  const allGradeApprovedOrPublished =
    sheets.length > 0 &&
    sheets.every(
      (s) =>
        ['GradeApproved', 'Published'].includes(s.status) &&
        s.submittedLines >= s.expectedStudents,
    );

  const primaryExam =
    exams.find((e) => e.status === 'Active') ??
    exams.find((e) => e.status === 'Completed') ??
    exams.find((e) => e.status !== 'Draft') ??
    exams[0] ??
    null;

  const readyToForward =
    Boolean(primaryExam) &&
    totalStudents > 0 &&
    completeStudents === totalStudents &&
    allDeptApprovedOrLater &&
    deptApprovedCount > 0;
  const readyToPublish =
    Boolean(primaryExam) &&
    totalStudents > 0 &&
    completeStudents === totalStudents &&
    allGradeApprovedOrPublished &&
    gradeApprovedCount > 0;

  const publicationStatus: SemesterWorkflowBlock['publicationStatus'] =
    sheets.length > 0 && publishedCount === sheets.length
      ? 'Published'
      : gradeApprovedCount > 0 && allGradeApprovedOrPublished
        ? 'GradeApproved'
        : deptApprovedCount > 0 && allDeptApprovedOrLater
          ? 'DepartmentApproved'
          : publishedCount > 0 || gradeApprovedCount > 0 || deptApprovedCount > 0 || awaitingDeptCount > 0 || withTeacherCount > 0
            ? 'InProgress'
            : 'NotStarted';

  return {
    semester,
    examinations: exams,
    primaryExaminationId: primaryExam?.id ?? null,
    totalCourses: sheets.length,
    publishedCount,
    gradeApprovedCount,
    deptApprovedCount,
    awaitingDeptCount,
    withTeacherCount,
    notSubmittedCount,
    returnedCount,
    completeStudents,
    totalStudents,
    readyToForward,
    readyToPublish,
    publicationStatus,
    blockingReasons: blockingReasons.slice(0, 12),
    sheets,
  };
}

const REG_MAPS = new WeakMap<YearResultsTable, Map<string, Set<string>>>();

/** The service is provided by two modules; both read and fill one cache, so a table is computed once, not twice. */
const SHARED_TABLES = new WeakMap<object, EpochCache<YearResultsTable>>();

@Injectable()
export class YearResultsService {
  // Recomputed after any results/academics/registrar write (epochs) and at most every 30 s otherwise.
  private readonly cache: EpochCache<YearResultsTable>;

  constructor(private readonly prisma: PrismaService) {
    this.cache = SHARED_TABLES.get(prisma) ?? new EpochCache<YearResultsTable>(['results', 'academics', 'registrar'], 30_000, 48);
    SHARED_TABLES.set(prisma, this.cache);
  }

  /** The whole grade for one academic year. */
  build(academicYearId: string, gradeId: string, includePending: boolean): Promise<YearResultsTable> {
    return this.cache.get(`${academicYearId}|${gradeId}|${includePending ? 1 : 0}`, () => this.compute(academicYearId, gradeId, includePending));
  }

  /** One enrollment's published results, also when it has since ended (withdrawn, transferred out). */
  async forEnrollment(enrollment: { id: string; academicYearId: string; gradeId: string; status: string }) {
    const counted = COUNTED_ENROLLMENT.includes(enrollment.status);
    const table = counted
      ? await this.build(enrollment.academicYearId, enrollment.gradeId, false)
      : await this.cache.get(`${enrollment.academicYearId}|${enrollment.gradeId}|0|${enrollment.id}`, () =>
          this.compute(enrollment.academicYearId, enrollment.gradeId, false, enrollment.id),
        );
    return { table, row: table.students.find((r) => r.enrollmentId === enrollment.id) ?? null };
  }

  async currentYearId(): Promise<string> {
    const y = await this.prisma.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } });
    if (!y) throw Errors.notFound('No current academic year.');
    return y.id;
  }

  private async compute(academicYearId: string, gradeId: string, includePending: boolean, alsoEnrollmentId: string | null = null): Promise<YearResultsTable> {
    // The cohort is a sub-select in every query below, so the whole table is read in one round trip.
    const cohortOf = (column: Prisma.Sql) => Prisma.sql`(SELECT ${column} FROM student_enrollment ce
          WHERE ce.academic_year_id = ${academicYearId}::uuid AND ce.grade_id = ${gradeId}::uuid
            AND (ce.status = ANY(${COUNTED_ENROLLMENT}::text[]) OR ce.id = ${alsoEnrollmentId}::uuid))`;
    const cohortEnrollments = cohortOf(Prisma.sql`ce.id`);
    const metaRead = this.prisma.$queryRaw<Array<{ year_name: string | null; year_code: string | null; grade_name: string | null }>>`
      SELECT y.name AS year_name, y.code AS year_code, g.name AS grade_name
      FROM academic_year y, grade g WHERE y.id = ${academicYearId}::uuid AND g.id = ${gradeId}::uuid`;

    const cohortRead = this.prisma.$queryRaw<
      Array<{
        id: string;
        student_id: string;
        section_id: string | null;
        section_name: string | null;
        admission_semester: number | null;
        student_code: string;
        first_name: string;
        middle_name: string | null;
        last_name: string;
      }>
    >`
      SELECT se.id::text, se.student_id::text, se.section_id::text, sec.name AS section_name, se.admission_semester,
             st.student_code, p.first_name, p.middle_name, p.last_name
      FROM student_enrollment se
      JOIN student st ON st.id = se.student_id
      JOIN person p ON p.id = st.person_id
      LEFT JOIN section sec ON sec.id = se.section_id
      WHERE se.academic_year_id = ${academicYearId}::uuid AND se.grade_id = ${gradeId}::uuid
        AND (se.status = ANY(${COUNTED_ENROLLMENT}::text[]) OR se.id = ${alsoEnrollmentId}::uuid)
      ORDER BY p.first_name, p.last_name`;

    const [[meta], cohort, courseSets, subjectNames, publishedSheets, pendingLines, allSubmissions, draftMarks, previous, exams, assignments, returnComments] = await Promise.all([
      metaRead,
      cohortRead,
      // One row per set of courses with the students who take exactly that set, usually one row per class: a row per
      // student and course was 10 MB for a full grade, most of it the same names over and over.
      this.prisma.$queryRaw<Array<{ enrollments: string[]; section_id: string | null; subjects: string[]; semesters: string[] }>>`
        SELECT array_agg(x.enrollment_id) AS enrollments, x.section_id, x.subjects, x.semesters
        FROM (
          SELECT r.student_enrollment_id::text AS enrollment_id, COALESCE(r.section_id, se.section_id)::text AS section_id,
                 array_agg(r.subject_id::text ORDER BY r.subject_id, r.semester) AS subjects,
                 array_agg(r.semester::text ORDER BY r.subject_id, r.semester) AS semesters
          FROM course_registration r
          JOIN student_enrollment se ON se.id = r.student_enrollment_id
          WHERE r.student_enrollment_id IN ${cohortEnrollments} AND r.status <> 'Dropped'
          GROUP BY 1, 2
        ) x
        GROUP BY x.section_id, x.subjects, x.semesters`,
      this.prisma.$queryRaw<Array<{ id: string; code: string; name: string }>>`SELECT s.id::text, s.code, s.name FROM subject s`,
      this.prisma.$queryRaw<
        Array<{
          enrollments: string[];
          scores: string[];
          snapshots: unknown[];
          subject_id: string;
          examination_id: string;
          term_name: string | null;
          sequence_no: number | null;
          published_at: Date;
        }>
      >`
        SELECT array_agg(pr.student_enrollment_id::text ORDER BY pr.id) AS enrollments, array_agg(pr.final_score::text ORDER BY pr.id) AS scores,
               json_agg(pr.component_snapshot_json ORDER BY pr.id) AS snapshots, pr.subject_id::text, rp.examination_id::text,
               t.name AS term_name, t.sequence_no, pr.published_at
        FROM published_result pr
        JOIN result_publication rp ON rp.id = pr.result_publication_id AND rp.is_current
        JOIN examination e ON e.id = rp.examination_id
        JOIN term t ON t.id = e.term_id
        WHERE pr.student_enrollment_id IN ${cohortEnrollments}
        GROUP BY pr.subject_id, rp.examination_id, t.name, t.sequence_no, pr.published_at`,
      includePending
        ? this.prisma.$queryRaw<
            Array<{
              submission_id: string;
              enrollment_id: string;
              subject_id: string;
              examination_id: string;
              term_name: string | null;
              sequence_no: number | null;
              score: string;
              status: string;
              component_breakdown_json: unknown;
            }>
          >`
            WITH latest AS (
              SELECT DISTINCT ON (ms.examination_id, ms.section_id, ms.subject_id)
                     ms.id, ms.examination_id, ms.subject_id, ms.status, t.name AS term_name, t.sequence_no
              FROM mark_submission ms
              JOIN examination e ON e.id = ms.examination_id AND e.academic_year_id = ${academicYearId}::uuid AND e.grade_id = ${gradeId}::uuid
              JOIN term t ON t.id = e.term_id
              ORDER BY ms.examination_id, ms.section_id, ms.subject_id, ms.created_at DESC)
            SELECT x.id::text AS submission_id, l.student_enrollment_id::text AS enrollment_id, x.subject_id::text, x.examination_id::text,
                   x.term_name, x.sequence_no, l.total_weighted_score::text AS score, x.status, l.component_breakdown_json
            FROM latest x JOIN mark_submission_line l ON l.mark_submission_id = x.id
            WHERE x.status = ANY(${[...RECEIVED_BY_HEAD_OF_GRADE]}::text[])`
        : Promise.resolve([]),
      includePending
        ? this.prisma.$queryRaw<
            Array<{
              id: string;
              examination_id: string;
              section_id: string;
              subject_id: string;
              status: string;
              term_name: string | null;
              sequence_no: number | null;
              submitted_by_name: string | null;
              line_count: number;
              avg_score: number | null;
            }>
          >`
            SELECT DISTINCT ON (ms.examination_id, ms.section_id, ms.subject_id)
                   ms.id::text AS id, ms.examination_id::text, ms.section_id::text, ms.subject_id::text, ms.status,
                   t.name AS term_name, t.sequence_no,
                   NULLIF(TRIM(CONCAT_WS(' ', p.first_name, p.last_name)), '') AS submitted_by_name,
                   (SELECT count(*)::int FROM mark_submission_line ml WHERE ml.mark_submission_id = ms.id) AS line_count,
                   (SELECT avg(ml.total_weighted_score)::float8 FROM mark_submission_line ml WHERE ml.mark_submission_id = ms.id) AS avg_score
            FROM mark_submission ms
            JOIN examination e ON e.id = ms.examination_id AND e.academic_year_id = ${academicYearId}::uuid AND e.grade_id = ${gradeId}::uuid
            JOIN term t ON t.id = e.term_id
            LEFT JOIN user_account u ON u.id = ms.submitted_by_user_id
            LEFT JOIN person p ON p.id = u.person_id
            ORDER BY ms.examination_id, ms.section_id, ms.subject_id, ms.created_at DESC`
        : Promise.resolve([]),
      includePending
        ? this.prisma.$queryRaw<Array<{ examination_id: string; section_id: string; subject_id: string; count: number }>>`
            SELECT ac.examination_id::text, se.section_id::text, ac.subject_id::text, count(*)::int AS count
            FROM student_mark sm
            JOIN assessment_component ac ON ac.id = sm.assessment_component_id
            JOIN examination e ON e.id = ac.examination_id AND e.academic_year_id = ${academicYearId}::uuid AND e.grade_id = ${gradeId}::uuid
            JOIN student_enrollment se ON se.id = sm.student_enrollment_id
            WHERE se.section_id IS NOT NULL AND sm.status = 'Draft'
            GROUP BY ac.examination_id, se.section_id, ac.subject_id`
        : Promise.resolve([]),
      this.prisma.$queryRaw<
        Array<{ student_id: string; academic_year_id: string | null; academic_year: string; grade_id: string | null; grade: string; semester: string; subjects_json: unknown; school_name: string | null; source_type: string; total_marks: string | null; max_total_marks: string | null; average_marks: string | null; semester_rank: string | null }>
      >`
        SELECT r.student_id::text, r.academic_year_id::text, r.academic_year, r.grade_id::text, r.grade, r.semester, r.subjects_json, r.school_name, r.source_type,
               r.total_marks::text, r.max_total_marks::text, r.average_marks::text, r.semester_rank::text
        FROM student_academic_record r
        WHERE r.student_id IN ${cohortOf(Prisma.sql`ce.student_id`)}
          AND r.source_type = ANY(${PREVIOUS_SOURCES}::text[])
          AND r.semester IN ('Semester 1', 'Semester 2')`,
      this.prisma.$queryRaw<Array<{ id: string; name: string; status: string; term_name: string | null; sequence_no: number | null }>>`
        SELECT e.id::text, e.name, e.status, t.name AS term_name, t.sequence_no
        FROM examination e
        JOIN term t ON t.id = e.term_id
        WHERE e.academic_year_id = ${academicYearId}::uuid AND e.grade_id = ${gradeId}::uuid
        ORDER BY CASE e.status WHEN 'Active' THEN 0 WHEN 'Completed' THEN 1 WHEN 'Closed' THEN 2 ELSE 3 END, e.exam_window_start DESC`,
      includePending
        ? this.prisma.$queryRaw<Array<{ section_id: string; subject_id: string; teacher_name: string }>>`
            SELECT DISTINCT ON (ta.section_id, ta.subject_id)
                   ta.section_id::text, ta.subject_id::text,
                   TRIM(CONCAT_WS(' ', p.first_name, p.last_name)) AS teacher_name
            FROM teacher_assignment ta
            JOIN employee emp ON emp.id = ta.employee_id
            JOIN person p ON p.id = emp.person_id
            WHERE ta.academic_year_id = ${academicYearId}::uuid
              AND ta.section_id IN ${cohortOf(Prisma.sql`ce.section_id`)}
              AND ta.is_active = TRUE
            ORDER BY ta.section_id, ta.subject_id, CASE WHEN ta.assignment_role = 'Primary' THEN 0 ELSE 1 END, ta.created_at DESC`
        : Promise.resolve([]),
      includePending
        ? this.prisma.$queryRaw<Array<{ mark_submission_id: string; comments: string | null }>>`
            SELECT DISTINCT ON (ma.mark_submission_id) ma.mark_submission_id::text, ma.comments
            FROM mark_approval ma
            JOIN mark_submission ms ON ms.id = ma.mark_submission_id
            JOIN examination e ON e.id = ms.examination_id AND e.academic_year_id = ${academicYearId}::uuid AND e.grade_id = ${gradeId}::uuid
            WHERE ma.decision = 'Returned'
            ORDER BY ma.mark_submission_id, ma.created_at DESC`
        : Promise.resolve([]),
    ]);

    if (!meta) throw Errors.notFound('Academic year or grade not found.');
    const empty: YearResultsTable = {
      academicYearId,
      academicYearName: meta.year_name ?? meta.year_code,
      gradeId,
      gradeName: meta.grade_name,
      includesPending: includePending,
      subjects: [],
      students: [],
      gradeCohortSize: 0,
      generatedAt: new Date().toISOString(),
    };
    if (cohort.length === 0) return empty;

    const subjectById = new Map(subjectNames.map((s) => [s.id, s]));
    const regs = courseSets.flatMap((set) =>
      set.enrollments.flatMap((enrollment_id) =>
        set.subjects.map((subject_id, i) => ({
          enrollment_id,
          subject_id,
          section_id: set.section_id,
          semester: set.semesters[i]!,
          code: subjectById.get(subject_id)!.code,
          name: subjectById.get(subject_id)!.name,
        })),
      ),
    );
    const published = publishedSheets.flatMap((sheet) =>
      sheet.enrollments.map((enrollment_id, i) => ({
        enrollment_id,
        subject_id: sheet.subject_id,
        examination_id: sheet.examination_id,
        term_name: sheet.term_name,
        sequence_no: sheet.sequence_no,
        score: sheet.scores[i]!,
        component_snapshot_json: sheet.snapshots[i],
        published_at: sheet.published_at,
      })),
    );

    const sem = (name: string | null, seq: number | null) =>
      semesterForTerm({ name: name ?? '', sequenceNo: seq ?? 0 } as any) as Semester | null;
    const sem2AdmitIds = new Set(cohort.filter((c) => Number(c.admission_semester) >= 2).map((c) => c.id));

    // Subjects and registered semesters (expectedByPkg is finalized after previousValue so transfer S1 slots are excluded).
    const subjectInfo = new Map<string, { code: string; name: string }>();
    const registered = new Map<string, Set<string>>(); // enrollment|subject -> semesters
    const subjectsOf = new Map<string, Set<string>>(); // enrollment -> subjects
    const expectedByPkg = new Map<string, number>(); // section|subject|semester -> count
    const regSectionFor = new Map<string, string>(); // enrollment|subject -> sectionId
    for (const r of regs) {
      subjectInfo.set(r.subject_id, { code: r.code, name: r.name });
      const key = `${r.enrollment_id}|${r.subject_id}`;
      if (!subjectsOf.has(r.enrollment_id)) subjectsOf.set(r.enrollment_id, new Set());
      subjectsOf.get(r.enrollment_id)!.add(r.subject_id);
      if (r.section_id) regSectionFor.set(key, r.section_id);
      // Semester-2 admissions completed Semester 1 prior to joining MAFED.
      if (r.semester === 'Semester 1' && sem2AdmitIds.has(r.enrollment_id)) continue;
      if (!registered.has(key)) registered.set(key, new Set());
      registered.get(key)!.add(r.semester);
    }

    const teacherByPkg = new Map(assignments.map((a) => [`${a.section_id}|${a.subject_id}`, a.teacher_name]));
    const draftPkgSet = new Set(
      (draftMarks as Array<{ examination_id: string; section_id: string; subject_id: string; count: number }>)
        .filter((d) => d.count > 0)
        .map((d) => `${d.examination_id}|${d.section_id}|${d.subject_id}`),
    );
    const returnCommentBySub = new Map(returnComments.map((r) => [r.mark_submission_id, r.comments]));

    // Published MAFED results: latest per (enrollment, subject, examination), mean per semester.
    const latestPublished = new Map<string, { score: number; at: number; semester: Semester; examId: string; components: YearCellComponents | null }>();
    for (const r of published) {
      const s = sem(r.term_name, r.sequence_no);
      if (!s) continue;
      const k = `${r.enrollment_id}|${r.subject_id}|${r.examination_id}`;
      const at = new Date(r.published_at).getTime();
      const prev = latestPublished.get(k);
      if (!prev || prev.at < at) {
        latestPublished.set(k, { score: Number(r.score), at, semester: s, examId: r.examination_id, components: parseComponents(r.component_snapshot_json) });
      }
    }

    type AggVal = {
      value: number;
      components: YearCellComponents | null;
      status?: string;
      examinationId?: string;
      markSubmissionId?: string;
    };
    const groupPublished = () => {
      const acc = new Map<string, { scores: number[]; components: YearCellComponents | null; examId: string }>();
      for (const [k, v] of latestPublished) {
        const [e, s] = k.split('|');
        const key = `${e}|${s}|${v.semester}`;
        const cur = acc.get(key) ?? { scores: [], components: v.components, examId: v.examId };
        cur.scores.push(v.score);
        if (v.components) cur.components = v.components;
        acc.set(key, cur);
      }
      const out = new Map<string, AggVal>();
      for (const [k, cur] of acc) {
        out.set(k, { value: round2(mean(cur.scores)!), components: cur.components, examinationId: cur.examId });
      }
      return out;
    };
    const publishedValue = groupPublished();

    const pendingValue = new Map<string, AggVal>();
    {
      const acc = new Map<string, { scores: number[]; components: YearCellComponents | null; statuses: Set<string>; examId: string; submissionId: string }>();
      for (const r of pendingLines as Array<{
        submission_id: string;
        enrollment_id: string;
        subject_id: string;
        examination_id: string;
        term_name: string | null;
        sequence_no: number | null;
        score: string;
        status: string;
        component_breakdown_json: unknown;
      }>) {
        const s = sem(r.term_name, r.sequence_no);
        if (!s) continue;
        const key = `${r.enrollment_id}|${r.subject_id}|${s}`;
        const comps = parseComponents(r.component_breakdown_json);
        const cur = acc.get(key) ?? {
          scores: [],
          components: comps,
          statuses: new Set<string>(),
          examId: r.examination_id,
          submissionId: r.submission_id,
        };
        cur.scores.push(Number(r.score));
        cur.statuses.add(r.status);
        if (comps) cur.components = comps;
        acc.set(key, cur);
      }
      for (const [k, cur] of acc) {
        // When any approved sheet for that course+semester is still SubjectApproved, keep pending_approval; if all are GradeApproved, mark grade_approved.
        const st = cur.statuses.has('SubjectApproved') ? 'SubjectApproved' : 'GradeApproved';
        pendingValue.set(k, {
          value: round2(mean(cur.scores)!),
          components: cur.components,
          status: st,
          examinationId: cur.examId,
          markSubmissionId: cur.submissionId,
        });
      }
    }

    // Index non-approved submissions & exam-in-progress status by (section|subject|semester) for empty cells in staff views.
    const latestSubByPkgSem = new Map<
      string,
      { id: string; examinationId: string; status: string; teacherName: string | null }
    >();
    const examsBySem = new Map<Semester, Array<{ id: string; name: string; status: string }>>([
      ['Semester 1', []],
      ['Semester 2', []],
    ]);
    for (const e of exams) {
      const s = sem(e.term_name, e.sequence_no);
      if (s) examsBySem.get(s)!.push({ id: e.id, name: e.name, status: e.status });
    }
    const subRank = (status: string) => {
      switch (status) {
        case 'Published': return 6;
        case 'GradeApproved': return 5;
        case 'SubjectApproved': return 4;
        case 'Submitted': return 3;
        case 'ReturnedToDeptHead': return 2;
        case 'ReturnedToTeacher': return 1;
        default: return 0;
      }
    };
    const subRecordByExamPkg = new Map<string, (typeof allSubmissions)[number]>();
    for (const sub of allSubmissions) {
      subRecordByExamPkg.set(`${sub.examination_id}|${sub.section_id}|${sub.subject_id}`, sub);
      const s = sem(sub.term_name, sub.sequence_no);
      if (!s) continue;
      const pk = `${sub.section_id}|${sub.subject_id}|${s}`;
      const existing = latestSubByPkgSem.get(pk);
      if (!existing || subRank(sub.status) >= subRank(existing.status)) {
        latestSubByPkgSem.set(pk, {
          id: sub.id,
          examinationId: sub.examination_id,
          status: sub.status,
          teacherName: sub.submitted_by_name ?? teacherByPkg.get(`${sub.section_id}|${sub.subject_id}`) ?? null,
        });
      }
    }

    // Match previous-school records strictly to this academic year & grade (handles both hyphen and slash year labels).
    const yearKeys = new Set([meta.year_name, meta.year_code].filter(Boolean).map((y) => canonYear(y)));
    const gradeKey = canonGrade(meta.grade_name);
    const matchingPrevious = previous.filter(
      (r) =>
        (r.academic_year_id === academicYearId || yearKeys.has(canonYear(r.academic_year))) &&
        (r.grade_id === gradeId || canonGrade(r.grade) === gradeKey),
    );

    // Previous-school marks (original mark & grading scale preserved; value as percentage for average computation).
    const studentToEnrollment = new Map(cohort.map((c) => [c.student_id, c.id]));
    const previousValue = new Map<string, { value: number; score: number; maxMarks: number; schoolName: string | null; sourceType: string }>();
    const numberOrNull = (v: string | null) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
    const previousSummary = new Map<string, NonNullable<SemesterSummary['previousSchool']>>();
    for (const rec of matchingPrevious) {
      const enrollmentId = studentToEnrollment.get(rec.student_id);
      if (!enrollmentId) continue;
      previousSummary.set(`${enrollmentId}|${rec.semester}`, {
        schoolName: rec.school_name,
        total: numberOrNull(rec.total_marks),
        maxTotal: numberOrNull(rec.max_total_marks),
        average: numberOrNull(rec.average_marks),
        rank: rec.semester_rank ? String(rec.semester_rank) : null,
      });
    }
    const previousEntries = matchingPrevious.flatMap((rec) =>
      (Array.isArray(rec.subjects_json) ? (rec.subjects_json as Array<Record<string, unknown>>) : []).map((s) => ({ rec, s })),
    );
    const unknownNames = [
      ...new Set(
        previousEntries
          .filter(({ s }) => !(typeof s.subjectId === 'string' && subjectInfo.has(s.subjectId)))
          .map(({ s }) => String(s.subjectName ?? '').trim().toLowerCase())
          .filter(Boolean),
      ),
    ];
    const catalog = unknownNames.length
      ? await this.prisma.$queryRaw<Array<{ id: string; code: string; name: string }>>`
          SELECT id::text, code, name FROM subject WHERE lower(trim(name)) = ANY(${unknownNames}::text[])`
      : [];
    const nameToSubject = new Map<string, string>();
    for (const c of catalog) nameToSubject.set(c.name.trim().toLowerCase(), c.id);
    for (const [id, info] of subjectInfo) nameToSubject.set(info.name.trim().toLowerCase(), id);
    for (const c of catalog) if (!subjectInfo.has(c.id)) subjectInfo.set(c.id, { code: c.code, name: c.name });
    for (const { rec, s } of previousEntries) {
      const enrollmentId = studentToEnrollment.get(rec.student_id);
      const score = Number(s.score);
      const name = String(s.subjectName ?? '').trim();
      if (!enrollmentId || !Number.isFinite(score) || (!name && typeof s.subjectId !== 'string')) continue;
      let subjectId = (typeof s.subjectId === 'string' && subjectInfo.has(s.subjectId) ? s.subjectId : null) ?? nameToSubject.get(name.toLowerCase()) ?? null;
      if (!subjectId) {
        subjectId = `prev:${name.toLowerCase()}`;
        if (!subjectInfo.has(subjectId)) subjectInfo.set(subjectId, { code: '', name });
      }
      const rawMax = Number(s.maxMarks ?? 100);
      const maxMarks = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : 100;
      previousValue.set(`${enrollmentId}|${subjectId}|${rec.semester}`, {
        value: round2((score / maxMarks) * 100),
        score,
        maxMarks,
        schoolName: rec.school_name,
        sourceType: rec.source_type,
      });
      if (!subjectsOf.has(enrollmentId)) subjectsOf.set(enrollmentId, new Set());
      subjectsOf.get(enrollmentId)!.add(subjectId);
    }

    for (const r of regs) {
      if (!r.section_id) continue;
      if (r.semester === 'Semester 1' && sem2AdmitIds.has(r.enrollment_id)) continue;
      if (previousValue.has(`${r.enrollment_id}|${r.subject_id}|${r.semester}`)) continue;
      const pk = `${r.section_id}|${r.subject_id}|${r.semester}`;
      expectedByPkg.set(pk, (expectedByPkg.get(pk) ?? 0) + 1);
    }

    const sectionOfEnrollment = new Map(cohort.map((c) => [c.id, c.section_id]));

    const cellFor = (enrollmentId: string, subjectId: string, semester: Semester): YearCell => {
      const isRegistered = registered.get(`${enrollmentId}|${subjectId}`)?.has(semester) ?? false;
      const key = `${enrollmentId}|${subjectId}|${semester}`;
      const sectionId = regSectionFor.get(`${enrollmentId}|${subjectId}`) ?? sectionOfEnrollment.get(enrollmentId) ?? null;
      const assignedTeacher = sectionId ? teacherByPkg.get(`${sectionId}|${subjectId}`) ?? null : null;
      const prev = previousValue.get(key);

      // For Semester-2 admissions, an official previous-school Semester 1 record is always authoritative.
      if (prev && semester === 'Semester 1' && sem2AdmitIds.has(enrollmentId)) {
        return {
          value: prev.value,
          state: 'previous_school',
          origin: 'previous_school',
          workflowStage: 'PreviousSchool',
          source: {
            score: prev.score,
            maxMarks: prev.maxMarks,
            schoolName: prev.schoolName,
            sourceType: prev.sourceType,
            readOnly: true,
          },
        };
      }

      // Preserve Transfer / Previous-School historical marks ahead of missing MAFED slots, never overwriting published MAFED marks.
      const pub = publishedValue.get(key);
      if (pub !== undefined) {
        return {
          value: pub.value,
          state: 'published',
          origin: 'mafed',
          workflowStage: 'Published',
          examinationId: pub.examinationId ?? null,
          teacherName: assignedTeacher,
          components: pub.components,
        };
      }
      if (prev) {
        return {
          value: prev.value,
          state: 'previous_school',
          origin: 'previous_school',
          workflowStage: 'PreviousSchool',
          source: {
            score: prev.score,
            maxMarks: prev.maxMarks,
            schoolName: prev.schoolName,
            sourceType: prev.sourceType,
            readOnly: true,
          },
        };
      }
      if (!isRegistered) return { value: null, state: 'not_registered', origin: null };
      const pend = pendingValue.get(key);
      if (pend !== undefined) {
        return {
          value: pend.value,
          state: pend.status === 'GradeApproved' ? 'grade_approved' : 'pending_approval',
          origin: 'mafed',
          workflowStage: pend.status ?? 'SubjectApproved',
          examinationId: pend.examinationId ?? null,
          markSubmissionId: pend.markSubmissionId ?? null,
          teacherName: assignedTeacher,
          components: pend.components,
        };
      }
      if (includePending && sectionId) {
        const subMeta = latestSubByPkgSem.get(`${sectionId}|${subjectId}|${semester}`);
        if (subMeta) {
          const mappedState: CellState =
            subMeta.status === 'GradeApproved'
              ? 'grade_approved'
              : subMeta.status === 'SubjectApproved'
                ? 'pending_approval'
                : subMeta.status === 'Submitted' || subMeta.status === 'ReturnedToDeptHead'
                  ? 'awaiting_department'
                  : 'with_teacher';
          return {
            value: null,
            state: mappedState,
            origin: 'mafed',
            workflowStage: subMeta.status,
            examinationId: subMeta.examinationId,
            markSubmissionId: subMeta.id,
            teacherName: subMeta.teacherName ?? assignedTeacher,
          };
        }
        const primarySemExam =
          examsBySem.get(semester)?.find((e) => e.status === 'Active') ?? examsBySem.get(semester)?.[0] ?? null;
        const hasDraft = primarySemExam ? draftPkgSet.has(`${primarySemExam.id}|${sectionId}|${subjectId}`) : false;
        return {
          value: null,
          state: hasDraft ? 'with_teacher' : 'not_submitted',
          origin: 'mafed',
          workflowStage: hasDraft ? 'Draft' : 'NotSubmitted',
          examinationId: primarySemExam?.id ?? null,
          teacherName: assignedTeacher,
        };
      }
      return { value: null, state: 'missing', origin: null };
    };

    const rows: YearStudentRow[] = cohort.map((c) => {
      const subjectIds = [...(subjectsOf.get(c.id) ?? new Set<string>())];
      const cells = subjectIds
        .sort((a, b) => (subjectInfo.get(a)?.name ?? '').localeCompare(subjectInfo.get(b)?.name ?? ''))
        .map((subjectId) => ({ subjectId, s1: cellFor(c.id, subjectId, 'Semester 1'), s2: cellFor(c.id, subjectId, 'Semester 2') }));
      const semesterOf = (x: YearCell) => ({ registered: x.state !== 'not_registered', value: x.value, origin: x.origin });
      const annual = annualCourseResults(
        cells.map((x) => ({ semester1: semesterOf(x.s1), semester2: semesterOf(x.s2), isMath: isMathSubject({ subjectId: x.subjectId, ...subjectInfo.get(x.subjectId) }) })),
        sem2AdmitIds.has(c.id),
      );
      const subjects = cells.map((x, i) => ({ ...x, average: annual.courses[i]!.average }));
      const summary = (pick: 's1' | 's2'): SemesterSummary => {
        const cells = subjects.map((s) => s[pick]).filter((x) => x.state !== 'not_registered');
        const entered = cells.filter((x) => x.value !== null);
        const complete = cells.length > 0 && entered.length === cells.length;
        const includesPrev = cells.some((x) => x.origin === 'previous_school');
        const total = complete ? round2(entered.reduce((a, x) => a + x.value!, 0)) : null;
        const rawTotal = complete
          ? round2(entered.reduce((a, x) => a + (x.source ? x.source.score : x.value!), 0))
          : null;
        const rawMaxTotal = complete
          ? round2(entered.reduce((a, x) => a + (x.source ? x.source.maxMarks : 100), 0))
          : null;
        const average =
          complete && rawMaxTotal && rawMaxTotal > 0 && includesPrev
            ? round2((rawTotal! / rawMaxTotal) * 100)
            : complete
              ? round2(total! / cells.length)
              : null;
        const publicationStatus: SemesterSummary['publicationStatus'] =
          cells.length === 0
            ? 'NotStarted'
            : includesPrev && cells.every((x) => x.origin === 'previous_school')
              ? 'PreviousSchool'
              : cells.every((x) => x.state === 'published' || x.origin === 'previous_school')
                ? 'Published'
                : cells.every((x) => x.state === 'grade_approved' || x.state === 'published' || x.origin === 'previous_school')
                  ? 'GradeApproved'
                  : cells.every((x) => x.value !== null)
                    ? 'DepartmentApproved'
                    : cells.some((x) => x.value !== null || ['awaiting_department', 'with_teacher'].includes(x.state))
                      ? 'InProgress'
                      : 'NotStarted';
        return {
          total,
          rawTotal,
          rawMaxTotal,
          average,
          subjects: cells.length,
          entered: entered.length,
          complete,
          gradeRank: null,
          sectionRank: null,
          includesPreviousSchool: includesPrev,
          previousSchool: includesPrev ? previousSummary.get(`${c.id}|${pick === 's1' ? 'Semester 1' : 'Semester 2'}`) ?? null : null,
          publicationStatus,
        };
      };
      const semester1 = summary('s1');
      const semester2 = summary('s2');
      // A subject taken only at the previous school is history and does not hold the annual result back.
      const averages = annual.courses.filter((x) => x.counts).map((x) => x.average);
      const yearlyComplete = averages.length > 0 && averages.every((a) => a !== null);
      const averageBasis = annual.awaitingPreviousSchool
        ? 'awaiting_previous_school' as const
        : semester1.includesPreviousSchool || semester2.includesPreviousSchool
          ? 'with_previous_school' as const
          : 'both' as const;
      const yearlyTotal = yearlyComplete ? round2(averages.reduce((a, v) => a! + v!, 0)!) : null;
      return {
        enrollmentId: c.id,
        studentId: c.student_id,
        studentCode: c.student_code,
        studentName: [c.first_name, c.middle_name, c.last_name].filter(Boolean).join(' '),
        sectionId: c.section_id,
        sectionName: c.section_name,
        admissionSemester: c.admission_semester,
        subjects,
        semester1,
        semester2,
        yearly: { total: yearlyTotal, average: yearlyComplete ? round2(yearlyTotal! / averages.length) : null, complete: yearlyComplete, gradeRank: null, sectionRank: null, averageBasis },
      };
    });

    // Ranks: grade (MAFED policy) and position within the section, on complete eligible averages only.
    const assignRanks = (
      pick: (r: YearStudentRow) => number | null,
      set: (
        r: YearStudentRow,
        grade: number | null,
        section: number | null,
        rankedGradeCount: number,
        rankedSectionCount: number,
      ) => void,
    ) => {
      const gradeValues = new Map<string, number>();
      for (const r of rows) {
        const v = pick(r);
        if (v !== null) gradeValues.set(r.enrollmentId, v);
      }
      const gradeRanks = competitionRanks(gradeValues);
      const bySection = new Map<string, Map<string, number>>();
      for (const r of rows) {
        const v = gradeValues.get(r.enrollmentId);
        if (v === undefined) continue;
        const k = r.sectionId ?? 'none';
        if (!bySection.has(k)) bySection.set(k, new Map());
        bySection.get(k)!.set(r.enrollmentId, v);
      }
      const sectionRanks = new Map<string, number>();
      const sectionCounts = new Map<string, number>();
      for (const [secKey, m] of bySection) {
        sectionCounts.set(secKey, m.size);
        for (const [id, rank] of competitionRanks(m)) sectionRanks.set(id, rank);
      }
      for (const r of rows) {
        const k = r.sectionId ?? 'none';
        set(
          r,
          gradeRanks.get(r.enrollmentId) ?? null,
          sectionRanks.get(r.enrollmentId) ?? null,
          gradeValues.size,
          sectionCounts.get(k) ?? 0,
        );
      }
    };
    assignRanks(
      (r) => (r.semester1.includesPreviousSchool ? null : r.semester1.average),
      (r, g, s, rg, rs) => {
        r.semester1.gradeRank = g;
        r.semester1.sectionRank = s;
        r.semester1.rankedGradeCount = rg;
        r.semester1.rankedSectionCount = rs;
      },
    );
    assignRanks(
      (r) => (r.semester2.includesPreviousSchool ? null : r.semester2.average),
      (r, g, s, rg, rs) => {
        r.semester2.gradeRank = g;
        r.semester2.sectionRank = s;
        r.semester2.rankedGradeCount = rg;
        r.semester2.rankedSectionCount = rs;
      },
    );
    assignRanks(
      (r) => r.yearly.average,
      (r, g, s, rg, rs) => {
        r.yearly.gradeRank = g;
        r.yearly.sectionRank = s;
        r.yearly.rankedGradeCount = rg;
        r.yearly.rankedSectionCount = rs;
      },
    );

    const usedSubjects = new Set(rows.flatMap((r) => r.subjects.map((s) => s.subjectId)));
    const subjectList = [...usedSubjects]
      .map((id) => ({ subjectId: id, code: subjectInfo.get(id)!.code, name: subjectInfo.get(id)!.name }))
      .sort((a, b) => a.name.localeCompare(b.name));

    let semesters: YearResultsTable['semesters'] | undefined;
    if (includePending) {
      const sectionNameById = new Map(cohort.filter((c) => c.section_id).map((c) => [c.section_id!, c.section_name ?? 'Section']));
      const buildSheetsForSem = (semester: Semester): CourseSheetWorkflowItem[] => {
        const semExams = examsBySem.get(semester) ?? [];
        const primaryExam =
          semExams.find((e) => e.status === 'Active') ??
          semExams.find((e) => e.status === 'Completed') ??
          semExams.find((e) => e.status !== 'Draft') ??
          semExams[0] ??
          null;
        const items: CourseSheetWorkflowItem[] = [];
        for (const [pk, expectedStudents] of expectedByPkg) {
          const [secId, subId, s] = pk.split('|') as [string, string, Semester];
          if (s !== semester || expectedStudents <= 0) continue;
          const info = subjectInfo.get(subId);
          if (!info) continue;
          const sub = primaryExam ? subRecordByExamPkg.get(`${primaryExam.id}|${secId}|${subId}`) : undefined;
          const fallbackMeta = !sub ? latestSubByPkgSem.get(pk) : undefined;
          const effectiveExamId = sub?.examination_id ?? fallbackMeta?.examinationId ?? primaryExam?.id ?? null;
          const examObj = exams.find((e) => e.id === effectiveExamId);
          const hasDraft = effectiveExamId ? draftPkgSet.has(`${effectiveExamId}|${secId}|${subId}`) : false;
          const status = ((sub?.status ?? fallbackMeta?.status) ?? (hasDraft ? 'Draft' : 'NotSubmitted')) as CourseSheetWorkflowItem['status'];
          const subIdResolved = sub?.id ?? fallbackMeta?.id ?? null;
          items.push({
            sectionId: secId,
            sectionName: sectionNameById.get(secId) ?? 'Section',
            subjectId: subId,
            subjectCode: info.code,
            subjectName: info.name,
            teacherName: sub?.submitted_by_name ?? fallbackMeta?.teacherName ?? teacherByPkg.get(`${secId}|${subId}`) ?? null,
            examinationId: effectiveExamId,
            examinationName: examObj?.name ?? null,
            markSubmissionId: subIdResolved,
            status,
            expectedStudents,
            submittedLines: sub?.line_count ?? 0,
            averageScore: sub?.avg_score !== null && sub?.avg_score !== undefined ? round2(Number(sub.avg_score)) : null,
            lastReturnComment: subIdResolved ? returnCommentBySub.get(subIdResolved) ?? null : null,
          });
        }
        return items.sort((a, b) => a.sectionName.localeCompare(b.sectionName) || a.subjectName.localeCompare(b.subjectName));
      };
      const regMap = new Map<string, Set<string>>();
      for (const [key, sems] of registered) {
        const [enrollmentId, subjectId] = key.split('|');
        const filtered = new Set(
          [...sems].filter((s) => !previousValue.has(`${enrollmentId}|${subjectId}|${s}`)),
        );
        if (filtered.size > 0) regMap.set(key, filtered);
      }
      semesters = {
        semester1: buildWorkflowBlock('Semester 1', examsBySem.get('Semester 1') ?? [], buildSheetsForSem('Semester 1'), rows, regMap),
        semester2: buildWorkflowBlock('Semester 2', examsBySem.get('Semester 2') ?? [], buildSheetsForSem('Semester 2'), rows, regMap),
      };
      const outTable: YearResultsTable = {
        ...empty,
        subjects: subjectList,
        students: rows,
        gradeCohortSize: rows.length,
        semesters,
      };
      REG_MAPS.set(outTable, regMap);
      return outTable;
    }

    return {
      ...empty,
      subjects: subjectList,
      students: rows,
      gradeCohortSize: rows.length,
    };
  }

  /** One section (or the whole grade) of a table, optionally limited to some subjects. */
  slice(table: YearResultsTable, opts: { sectionId?: string | null; subjectIds?: Set<string> | null }) {
    const students = table.students
      .filter((r) => !opts.sectionId || r.sectionId === opts.sectionId)
      .map((r) => (opts.subjectIds ? { ...r, subjects: r.subjects.filter((s) => opts.subjectIds!.has(s.subjectId)) } : r));
    const sections = new Map<string, { id: string; name: string; students: number }>();
    for (const r of table.students) {
      if (!r.sectionId) continue;
      const e = sections.get(r.sectionId) ?? { id: r.sectionId, name: r.sectionName ?? 'Section', students: 0 };
      e.students += 1;
      sections.set(r.sectionId, e);
    }
    let semesters = table.semesters;
    if (semesters) {
      const regMap = REG_MAPS.get(table) ?? new Map<string, Set<string>>();
      const sliceBlock = (b: SemesterWorkflowBlock): SemesterWorkflowBlock => {
        const sheets = b.sheets.filter(
          (sh) =>
            (!opts.sectionId || sh.sectionId === opts.sectionId) &&
            (!opts.subjectIds || opts.subjectIds.has(sh.subjectId)),
        );
        return buildWorkflowBlock(b.semester, b.examinations, sheets, students, regMap);
      };
      semesters = {
        semester1: sliceBlock(semesters.semester1),
        semester2: sliceBlock(semesters.semester2),
      };
    }
    return {
      ...table,
      subjects: opts.subjectIds ? table.subjects.filter((s) => opts.subjectIds!.has(s.subjectId)) : table.subjects,
      students,
      ...(semesters ? { semesters } : {}),
      sectionId: opts.sectionId ?? null,
      sections: [...sections.values()].sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  /** Academic years that have enrollments of a grade, newest first (for the year picker). */
  async yearsForGrade(gradeId: string) {
    return this.prisma.$queryRaw<Array<{ id: string; name: string | null; is_current: boolean }>>`
      SELECT DISTINCT y.id::text, COALESCE(y.name, y.code) AS name, y.is_current, y.start_date
      FROM student_enrollment se JOIN academic_year y ON y.id = se.academic_year_id
      WHERE se.grade_id = ${gradeId}::uuid
      ORDER BY y.start_date DESC`.then((rows) => rows.map((r) => ({ id: r.id, name: r.name, isCurrent: r.is_current })));
  }

  /**
   * A student's own table: published MAFED results and previous-school marks only (nothing pending), with
   * their own ranks and the size of the comparison groups. Other students are never included.
   */
  /** The enrollments with counted results of one student, named by id or by the account that is signed in. */
  studentYears(of: { studentId: string } | { userId: string }) {
    const whose =
      'studentId' in of
        ? Prisma.sql`se.student_id = ${of.studentId}::uuid`
        : Prisma.sql`se.student_id = (SELECT s.id FROM student s JOIN user_account u ON u.person_id = s.person_id WHERE u.id = ${of.userId}::uuid)`;
    return this.prisma.$queryRaw<Array<{ id: string; student_id: string; academic_year_id: string; grade_id: string; year_name: string | null; is_current: boolean; status: string }>>`
      SELECT se.id::text, se.student_id::text, se.academic_year_id::text, se.grade_id::text, COALESCE(y.name, y.code) AS year_name, y.is_current, se.status
      FROM student_enrollment se JOIN academic_year y ON y.id = se.academic_year_id
      WHERE ${whose} AND se.status = ANY(${ATTENDED_ENROLLMENT}::text[])
      ORDER BY y.start_date DESC, se.enrolled_at DESC`;
  }

  /** `early`: the enrollments, when they were read together with the check of who is asking. */
  async forStudent(studentId: string, academicYearId?: string, early?: Awaited<ReturnType<YearResultsService['studentYears']>>) {
    const enrollments = early && early.length > 0 && early.every((e) => e.student_id === studentId) ? early : await this.studentYears({ studentId });
    const years = enrollments
      .filter((e, i, all) => all.findIndex((x) => x.academic_year_id === e.academic_year_id) === i)
      .map((e) => ({ id: e.academic_year_id, name: e.year_name, isCurrent: e.is_current, enrollmentId: e.id }));
    const chosen = academicYearId ? enrollments.find((e) => e.academic_year_id === academicYearId) : enrollments[0];
    if (!chosen) {
      if (academicYearId) throw Errors.notFound('No enrollment in that academic year.');
      return { years, table: null };
    }
    return { years, ...(await this.registerOf(chosen)) };
  }

  /**
   * One results register per grade and academic year the student attended, oldest first. A grade the student has not
   * been enrolled in has no register. `table` and `annualDecision` are those of the latest year.
   */
  async forStudentAll(studentId: string, early?: Awaited<ReturnType<YearResultsService['studentYears']>>) {
    const enrollments = early && early.length > 0 && early.every((e) => e.student_id === studentId) ? early : await this.studentYears({ studentId });
    const read = await Promise.all(enrollments.map(async (e) => ({ enrollmentId: e.id, enrollmentStatus: e.status, isCurrent: e.is_current, ...(await this.registerOf(e)) })));
    return {
      years: enrollments.map((e) => ({ id: e.academic_year_id, name: e.year_name, isCurrent: e.is_current, enrollmentId: e.id })),
      table: read[0]?.table ?? null,
      annualDecision: read[0]?.annualDecision ?? null,
      registers: read.reverse(),
    };
  }

  private async registerOf(chosen: { id: string; academic_year_id: string; grade_id: string; status: string }) {
    const decisionRead =
      typeof (this.prisma as any).annualAcademicDecision?.findUnique === 'function'
        ? (this.prisma as any).annualAcademicDecision.findUnique({
            where: { studentEnrollmentId: chosen.id },
            include: {
              supplementaryExams: {
                where: { status: { not: 'Cancelled' } },
                include: { subject: { select: { id: true, code: true, name: true } } },
                orderBy: [{ attemptNo: 'asc' }],
                take: 50,
              },
            },
          })
        : null;
    const [{ table, row }, dec] = await Promise.all([
      this.forEnrollment({ id: chosen.id, academicYearId: chosen.academic_year_id, gradeId: chosen.grade_id, status: chosen.status }),
      decisionRead,
    ]);
    const sectionSize = row ? table.students.filter((r) => r.sectionId === row.sectionId).length : 0;
    const subjectIds = new Set(row?.subjects.map((s) => s.subjectId) ?? []);

    let annualDecision: Record<string, any> | null = null;
    if (dec) {
      const [targetAcademicYear, targetGrade, targetSection] = await Promise.all([
        dec.targetAcademicYearId && typeof (this.prisma as any).academicYear?.findUnique === 'function'
          ? this.prisma.academicYear.findUnique({
              where: { id: dec.targetAcademicYearId },
              select: { id: true, name: true, code: true },
            })
          : null,
        dec.targetGradeId && typeof (this.prisma as any).grade?.findUnique === 'function'
          ? this.prisma.grade.findUnique({
              where: { id: dec.targetGradeId },
              select: { id: true, name: true, gradeNumber: true },
            })
          : null,
        dec.targetSectionId && typeof (this.prisma as any).section?.findUnique === 'function'
          ? this.prisma.section.findUnique({
              where: { id: dec.targetSectionId },
              select: { id: true, name: true },
            })
          : null,
      ]);
      annualDecision = {
        id: dec.id,
        status: dec.status,
        decisionOutcome: dec.decisionOutcome,
        progressionStatus: dec.progressionStatus,
        mathAnnualAverage: dec.mathAnnualAverage !== null && dec.mathAnnualAverage !== undefined ? Number(dec.mathAnnualAverage) : null,
        mathPassed: dec.mathPassed ?? null,
        overallAnnualAverage: dec.overallAnnualAverage !== null && dec.overallAnnualAverage !== undefined ? Number(dec.overallAnnualAverage) : null,
        overallPassed: dec.overallPassed ?? null,
        passingThresholdUsed: Number(dec.passingThresholdUsed ?? 50),
        supplementaryApplied: Boolean(dec.supplementaryApplied),
        failedSubjects: Array.isArray(dec.failedSubjectIdsJson) ? dec.failedSubjectIdsJson : [],
        blockingReasons: Array.isArray(dec.blockingReasonsJson) ? dec.blockingReasonsJson : [],
        evaluatedAt: dec.evaluatedAt ?? null,
        progressedAt: dec.progressedAt ?? null,
        progressionEnrollmentId: dec.progressionEnrollmentId ?? null,
        targetAcademicYear: targetAcademicYear ?? null,
        targetGrade: targetGrade ?? null,
        targetSection: targetSection ?? null,
        supplementaryExams: (dec.supplementaryExams || []).map((s: any) => ({
          id: s.id,
          subjectId: s.subjectId,
          subjectCode: s.subject?.code ?? '',
          subjectName: s.subject?.name ?? '',
          attemptNo: s.attemptNo,
          originalAnnualAverage: s.originalAnnualAverage !== null && s.originalAnnualAverage !== undefined ? Number(s.originalAnnualAverage) : null,
          supplementaryScore: s.supplementaryScore !== null && s.supplementaryScore !== undefined ? Number(s.supplementaryScore) : null,
          maxMarks: Number(s.maxMarks ?? 100),
          effectiveAnnualAverage: s.effectiveAnnualAverage !== null && s.effectiveAnnualAverage !== undefined ? Number(s.effectiveAnnualAverage) : null,
          passed: s.passed ?? null,
          status: s.status,
          examDate: s.examDate ?? null,
          remarks: s.remarks ?? null,
        })),
      };
    }

    return {
      table: {
        academicYearId: table.academicYearId,
        academicYearName: table.academicYearName,
        gradeId: table.gradeId,
        gradeName: table.gradeName,
        subjects: table.subjects.filter((s) => subjectIds.has(s.subjectId)),
        student: row,
        sectionSize,
        gradeCohortSize: table.gradeCohortSize,
        generatedAt: table.generatedAt,
      },
      annualDecision,
    };
  }
}
