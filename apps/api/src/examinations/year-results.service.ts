import { Injectable } from '@nestjs/common';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { EpochCache } from '../common/epoch-cache.js';
import { semesterForTerm } from '../academics/course-enrollment.js';
import { competitionRanks, mean, round2 } from './academic-calculation.js';

/**
 * One academic-year results table for a grade: subjects as rows of each student, First Semester, Second Semester
 * and Average side by side, with totals, averages and ranks. Every actor's view (Head of Grade, Registrar,
 * Department Head, Teacher, Student, Guardian) is cut from this one calculation so the numbers never disagree.
 *
 * Sources per (student, subject, semester), in order:
 *  1. MAFED results the Registrar published (current publications; several examinations in a semester → mean).
 *  2. Staff views only: marks the Head of Grade has received (sheets approved by the Department Head) that are
 *     not yet published, flagged pending approval.
 *  3. Previous-school marks the Registrar entered for a transfer student for this same year and grade, kept on
 *     their original 100-point scale and flagged with their origin. They never overwrite a MAFED result.
 *
 * Totals and averages appear only for complete semesters (incomplete results are never treated as final).
 * Ranks: grade rank (the MAFED policy: one overall rank among all students of the grade) and the position
 * within the section. A semester that includes previous-school marks is not ranked against MAFED students.
 */

export type Semester = 'Semester 1' | 'Semester 2';
export type CellOrigin = 'mafed' | 'previous_school';
export type CellState = 'published' | 'pending_approval' | 'previous_school' | 'missing' | 'not_registered';

export interface YearCell {
  value: number | null;
  state: CellState;
  origin: CellOrigin | null;
  /** Previous-school mark as printed on the source document (score out of max) and the school. */
  source?: { score: number; maxMarks: number; schoolName: string | null } | null;
}

export interface SemesterSummary {
  total: number | null;
  average: number | null;
  subjects: number;
  entered: number;
  complete: boolean;
  gradeRank: number | null;
  sectionRank: number | null;
  includesPreviousSchool: boolean;
}

export interface YearStudentRow {
  enrollmentId: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  sectionId: string | null;
  sectionName: string | null;
  subjects: Array<{ subjectId: string; s1: YearCell; s2: YearCell; average: number | null }>;
  semester1: SemesterSummary;
  semester2: SemesterSummary;
  yearly: { total: number | null; average: number | null; complete: boolean; gradeRank: number | null; sectionRank: number | null };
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
  generatedAt: string;
}

const COUNTED_ENROLLMENT = ['Active', 'Repeating', 'Completed'];
const RECEIVED_BY_HEAD_OF_GRADE = new Set(['SubjectApproved', 'GradeApproved']);
const PREVIOUS_SOURCES = ['TransferHistorical', 'Transfer', 'DirectEntry', 'ExcelImport'];

@Injectable()
export class YearResultsService {
  // Recomputed after any results/academics/registrar write (epochs) and at most every 30 s otherwise.
  private readonly cache = new EpochCache<YearResultsTable>(['results', 'academics', 'registrar'], 30_000, 48);

  constructor(private readonly prisma: PrismaService) {}

  /** The whole grade for one academic year. */
  build(academicYearId: string, gradeId: string, includePending: boolean): Promise<YearResultsTable> {
    return this.cache.get(`${academicYearId}|${gradeId}|${includePending ? 1 : 0}`, () => this.compute(academicYearId, gradeId, includePending));
  }

  async currentYearId(): Promise<string> {
    const y = await this.prisma.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } });
    if (!y) throw Errors.notFound('No current academic year.');
    return y.id;
  }

  private async compute(academicYearId: string, gradeId: string, includePending: boolean): Promise<YearResultsTable> {
    const [meta] = await this.prisma.$queryRaw<Array<{ year_name: string | null; year_code: string | null; grade_name: string | null }>>`
      SELECT y.name AS year_name, y.code AS year_code, g.name AS grade_name
      FROM academic_year y, grade g WHERE y.id = ${academicYearId}::uuid AND g.id = ${gradeId}::uuid`;
    if (!meta) throw Errors.notFound('Academic year or grade not found.');

    const cohort = await this.prisma.$queryRaw<
      Array<{ id: string; student_id: string; section_id: string | null; section_name: string | null; student_code: string; first_name: string; middle_name: string | null; last_name: string }>
    >`
      SELECT se.id::text, se.student_id::text, se.section_id::text, sec.name AS section_name, st.student_code,
             p.first_name, p.middle_name, p.last_name
      FROM student_enrollment se
      JOIN student st ON st.id = se.student_id
      JOIN person p ON p.id = st.person_id
      LEFT JOIN section sec ON sec.id = se.section_id
      WHERE se.academic_year_id = ${academicYearId}::uuid AND se.grade_id = ${gradeId}::uuid
        AND se.status = ANY(${COUNTED_ENROLLMENT}::text[])
      ORDER BY p.first_name, p.last_name`;
    const ids = cohort.map((c) => c.id);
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
    if (ids.length === 0) return empty;

    const [regs, published, pendingSheets, previous] = await Promise.all([
      this.prisma.$queryRaw<Array<{ enrollment_id: string; subject_id: string; semester: string; code: string; name: string }>>`
        SELECT r.student_enrollment_id::text AS enrollment_id, r.subject_id::text, r.semester, s.code, s.name
        FROM course_registration r JOIN subject s ON s.id = r.subject_id
        WHERE r.student_enrollment_id = ANY(${ids}::uuid[]) AND r.status <> 'Dropped'`,
      this.prisma.$queryRaw<Array<{ enrollment_id: string; subject_id: string; examination_id: string; term_name: string | null; sequence_no: number | null; score: string; published_at: Date }>>`
        SELECT pr.student_enrollment_id::text AS enrollment_id, pr.subject_id::text, rp.examination_id::text,
               t.name AS term_name, t.sequence_no, pr.final_score::text AS score, pr.published_at
        FROM published_result pr
        JOIN result_publication rp ON rp.id = pr.result_publication_id AND rp.is_current
        JOIN examination e ON e.id = rp.examination_id
        JOIN term t ON t.id = e.term_id
        WHERE pr.student_enrollment_id = ANY(${ids}::uuid[])`,
      includePending
        ? this.prisma.$queryRaw<Array<{ enrollment_id: string; subject_id: string; examination_id: string; term_name: string | null; sequence_no: number | null; score: string; status: string }>>`
            WITH latest AS (
              SELECT DISTINCT ON (ms.examination_id, ms.section_id, ms.subject_id)
                     ms.id, ms.examination_id, ms.subject_id, ms.status, t.name AS term_name, t.sequence_no
              FROM mark_submission ms
              JOIN examination e ON e.id = ms.examination_id AND e.academic_year_id = ${academicYearId}::uuid AND e.grade_id = ${gradeId}::uuid
              JOIN term t ON t.id = e.term_id
              ORDER BY ms.examination_id, ms.section_id, ms.subject_id, ms.created_at DESC)
            SELECT l.student_enrollment_id::text AS enrollment_id, x.subject_id::text, x.examination_id::text,
                   x.term_name, x.sequence_no, l.total_weighted_score::text AS score, x.status
            FROM latest x JOIN mark_submission_line l ON l.mark_submission_id = x.id
            WHERE x.status = ANY(${[...RECEIVED_BY_HEAD_OF_GRADE]}::text[])`
        : Promise.resolve([]),
      this.prisma.$queryRaw<Array<{ student_id: string; semester: string; subjects_json: unknown; school_name: string | null }>>`
        SELECT r.student_id::text, r.semester, r.subjects_json, r.school_name
        FROM student_academic_record r
        WHERE r.student_id = ANY(${cohort.map((c) => c.student_id)}::uuid[])
          AND r.source_type = ANY(${PREVIOUS_SOURCES}::text[])
          AND (r.academic_year_id = ${academicYearId}::uuid OR REPLACE(r.academic_year, '-', '/') = ANY(${[meta.year_name, meta.year_code].filter(Boolean).map((y) => y!.replace(/-/g, '/'))}::text[]))
          AND (r.grade_id = ${gradeId}::uuid OR r.grade = ${meta.grade_name ?? ''})
          AND r.semester IN ('Semester 1', 'Semester 2')`,
    ]);

    // Subjects and registered semesters.
    const subjectInfo = new Map<string, { code: string; name: string }>();
    const registered = new Map<string, Set<string>>(); // enrollment|subject -> semesters
    const subjectsOf = new Map<string, Set<string>>(); // enrollment -> subjects
    for (const r of regs) {
      subjectInfo.set(r.subject_id, { code: r.code, name: r.name });
      const key = `${r.enrollment_id}|${r.subject_id}`;
      if (!registered.has(key)) registered.set(key, new Set());
      registered.get(key)!.add(r.semester);
      if (!subjectsOf.has(r.enrollment_id)) subjectsOf.set(r.enrollment_id, new Set());
      subjectsOf.get(r.enrollment_id)!.add(r.subject_id);
    }

    // Published MAFED results: latest per (enrollment, subject, examination), mean per semester.
    const sem = (name: string | null, seq: number | null) => semesterForTerm({ name: name ?? '', sequenceNo: seq ?? 0 } as any) as Semester | null;
    const latestPublished = new Map<string, { score: number; at: number; semester: Semester }>();
    for (const r of published) {
      const s = sem(r.term_name, r.sequence_no);
      if (!s) continue;
      const k = `${r.enrollment_id}|${r.subject_id}|${r.examination_id}`;
      const at = new Date(r.published_at).getTime();
      const prev = latestPublished.get(k);
      if (!prev || prev.at < at) latestPublished.set(k, { score: Number(r.score), at, semester: s });
    }
    const groupMean = (entries: Iterable<[string, { score: number; semester: Semester }]>) => {
      const acc = new Map<string, number[]>();
      for (const [k, v] of entries) {
        const [e, s] = k.split('|');
        const key = `${e}|${s}|${v.semester}`;
        if (!acc.has(key)) acc.set(key, []);
        acc.get(key)!.push(v.score);
      }
      return new Map([...acc].map(([k, v]) => [k, round2(mean(v)!)]));
    };
    const publishedValue = groupMean(latestPublished);
    const pendingValue = groupMean(
      (pendingSheets as Array<{ enrollment_id: string; subject_id: string; examination_id: string; term_name: string | null; sequence_no: number | null; score: string }>)
        .map((r) => [`${r.enrollment_id}|${r.subject_id}|${r.examination_id}`, { score: Number(r.score), semester: sem(r.term_name, r.sequence_no) as Semester }] as [string, { score: number; semester: Semester }])
        .filter(([, v]) => !!v.semester),
    );

    // Previous-school marks (original scale kept; value as a percentage of the 100-point scale). A previous
    // subject joins the student's rows even when MAFED has not registered it: matched to a MAFED subject by
    // id or name where one exists, otherwise kept under the previous school's own subject name.
    const studentToEnrollment = new Map(cohort.map((c) => [c.student_id, c.id]));
    const previousValue = new Map<string, { value: number; score: number; maxMarks: number; schoolName: string | null }>();
    const previousEntries = previous.flatMap((rec) =>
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
      const maxMarks = Number(s.maxMarks ?? 100) || 100;
      previousValue.set(`${enrollmentId}|${subjectId}|${rec.semester}`, {
        value: round2((score / maxMarks) * 100),
        score,
        maxMarks,
        schoolName: rec.school_name,
      });
      if (!subjectsOf.has(enrollmentId)) subjectsOf.set(enrollmentId, new Set());
      subjectsOf.get(enrollmentId)!.add(subjectId);
    }

    const cellFor = (enrollmentId: string, subjectId: string, semester: Semester): YearCell => {
      const isRegistered = registered.get(`${enrollmentId}|${subjectId}`)?.has(semester) ?? false;
      const key = `${enrollmentId}|${subjectId}|${semester}`;
      const pub = publishedValue.get(key);
      if (pub !== undefined) return { value: pub, state: 'published', origin: 'mafed' };
      const prev = previousValue.get(key);
      if (prev) return { value: prev.value, state: 'previous_school', origin: 'previous_school', source: { score: prev.score, maxMarks: prev.maxMarks, schoolName: prev.schoolName } };
      if (!isRegistered) return { value: null, state: 'not_registered', origin: null };
      const pend = pendingValue.get(key);
      if (pend !== undefined) return { value: pend, state: 'pending_approval', origin: 'mafed' };
      return { value: null, state: 'missing', origin: null };
    };

    const rows: YearStudentRow[] = cohort.map((c) => {
      const subjectIds = [...(subjectsOf.get(c.id) ?? new Set<string>())];
      // A previous-school semester counts as registered even when MAFED registered only the other one.
      const subjects = subjectIds
        .sort((a, b) => (subjectInfo.get(a)?.name ?? '').localeCompare(subjectInfo.get(b)?.name ?? ''))
        .map((subjectId) => {
          const s1 = cellFor(c.id, subjectId, 'Semester 1');
          const s2 = cellFor(c.id, subjectId, 'Semester 2');
          const needed = [s1, s2].filter((x) => x.state !== 'not_registered');
          const average = needed.length > 0 && needed.every((x) => x.value !== null) ? round2(mean(needed.map((x) => x.value!))!) : null;
          return { subjectId, s1, s2, average };
        });
      const summary = (pick: 's1' | 's2'): SemesterSummary => {
        const cells = subjects.map((s) => s[pick]).filter((x) => x.state !== 'not_registered');
        const entered = cells.filter((x) => x.value !== null);
        const complete = cells.length > 0 && entered.length === cells.length;
        const total = complete ? round2(entered.reduce((a, x) => a + x.value!, 0)) : null;
        return {
          total,
          average: complete ? round2(total! / cells.length) : null,
          subjects: cells.length,
          entered: entered.length,
          complete,
          gradeRank: null,
          sectionRank: null,
          includesPreviousSchool: cells.some((x) => x.origin === 'previous_school'),
        };
      };
      const semester1 = summary('s1');
      const semester2 = summary('s2');
      const averages = subjects.map((s) => s.average);
      const yearlyComplete = subjects.length > 0 && averages.every((a) => a !== null);
      const yearlyTotal = yearlyComplete ? round2(averages.reduce((a, v) => a! + v!, 0)!) : null;
      return {
        enrollmentId: c.id,
        studentId: c.student_id,
        studentCode: c.student_code,
        studentName: [c.first_name, c.middle_name, c.last_name].filter(Boolean).join(' '),
        sectionId: c.section_id,
        sectionName: c.section_name,
        subjects,
        semester1,
        semester2,
        yearly: { total: yearlyTotal, average: yearlyComplete ? round2(yearlyTotal! / subjects.length) : null, complete: yearlyComplete, gradeRank: null, sectionRank: null },
      };
    });

    // Ranks: grade (MAFED policy) and position within the section, on complete averages only.
    const assignRanks = (
      pick: (r: YearStudentRow) => number | null,
      set: (r: YearStudentRow, grade: number | null, section: number | null) => void,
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
      for (const m of bySection.values()) for (const [id, rank] of competitionRanks(m)) sectionRanks.set(id, rank);
      for (const r of rows) set(r, gradeRanks.get(r.enrollmentId) ?? null, sectionRanks.get(r.enrollmentId) ?? null);
    };
    assignRanks((r) => (r.semester1.includesPreviousSchool ? null : r.semester1.average), (r, g, s) => { r.semester1.gradeRank = g; r.semester1.sectionRank = s; });
    assignRanks((r) => (r.semester2.includesPreviousSchool ? null : r.semester2.average), (r, g, s) => { r.semester2.gradeRank = g; r.semester2.sectionRank = s; });
    assignRanks((r) => (r.semester1.includesPreviousSchool || r.semester2.includesPreviousSchool ? null : r.yearly.average), (r, g, s) => { r.yearly.gradeRank = g; r.yearly.sectionRank = s; });

    const usedSubjects = new Set(rows.flatMap((r) => r.subjects.map((s) => s.subjectId)));
    return {
      ...empty,
      subjects: [...usedSubjects]
        .map((id) => ({ subjectId: id, code: subjectInfo.get(id)!.code, name: subjectInfo.get(id)!.name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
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
    return {
      ...table,
      subjects: opts.subjectIds ? table.subjects.filter((s) => opts.subjectIds!.has(s.subjectId)) : table.subjects,
      students,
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
  async forStudent(studentId: string, academicYearId?: string) {
    const enrollments = await this.prisma.$queryRaw<Array<{ id: string; academic_year_id: string; grade_id: string; year_name: string | null; is_current: boolean; status: string }>>`
      SELECT se.id::text, se.academic_year_id::text, se.grade_id::text, COALESCE(y.name, y.code) AS year_name, y.is_current, se.status
      FROM student_enrollment se JOIN academic_year y ON y.id = se.academic_year_id
      WHERE se.student_id = ${studentId}::uuid AND se.status = ANY(${COUNTED_ENROLLMENT}::text[])
      ORDER BY y.start_date DESC, se.enrolled_at DESC`;
    const years = enrollments
      .filter((e, i, all) => all.findIndex((x) => x.academic_year_id === e.academic_year_id) === i)
      .map((e) => ({ id: e.academic_year_id, name: e.year_name, isCurrent: e.is_current }));
    const chosen = academicYearId ? enrollments.find((e) => e.academic_year_id === academicYearId) : enrollments[0];
    if (!chosen) {
      if (academicYearId) throw Errors.notFound('No enrollment in that academic year.');
      return { years, table: null };
    }
    const table = await this.build(chosen.academic_year_id, chosen.grade_id, false);
    const row = table.students.find((r) => r.enrollmentId === chosen.id) ?? null;
    const sectionSize = row ? table.students.filter((r) => r.sectionId === row.sectionId).length : 0;
    const subjectIds = new Set(row?.subjects.map((s) => s.subjectId) ?? []);
    return {
      years,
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
    };
  }
}
