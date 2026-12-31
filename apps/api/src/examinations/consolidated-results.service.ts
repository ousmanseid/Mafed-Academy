import { Injectable } from '@nestjs/common';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { semesterForTerm } from '../academics/course-enrollment.js';
import { canonicalGradeLabel, canonicalYearLabel } from '../portals/previous-history-slots.js';
import { componentCategory } from './assessment-structure.js';
import { competitionRanks, round2 } from './academic-calculation.js';
import { directorReviewStages } from './director-review.js';

const PREVIOUS_SOURCES = ['TransferHistorical', 'Transfer', 'DirectEntry', 'ExcelImport'];

/**
 * Where one student's course stands for one examination:
 *  NotSubmitted         the teacher has not submitted the mark sheet yet (drafting)
 *  WithTeacher          returned to the teacher for correction
 *  AwaitingDepartment   submitted, waiting for (or sent back to) the Department Head
 *  DepartmentApproved   approved by the Department Head, waiting for the Head of Grade
 *  GradeApproved        approved by the Head of Grade, waiting for the Registrar
 *  Published            published by the Registrar
 *  MissingFromSheet     the sheet is approved but this student has no line on it
 */
export type CellStatus =
  | 'NotSubmitted'
  | 'WithTeacher'
  | 'AwaitingDepartment'
  | 'DepartmentApproved'
  | 'GradeApproved'
  | 'Published'
  | 'MissingFromSheet';

const APPROVED_SHEET = new Set(['SubjectApproved', 'GradeApproved', 'Published']);

function cellStatusFor(sheetStatus: string | undefined): CellStatus {
  switch (sheetStatus) {
    case undefined:
    case 'Draft':
      return 'NotSubmitted';
    case 'ReturnedToTeacher':
      return 'WithTeacher';
    case 'Submitted':
    case 'ReturnedToDeptHead':
      return 'AwaitingDepartment';
    case 'SubjectApproved':
      return 'DepartmentApproved';
    case 'GradeApproved':
      return 'GradeApproved';
    case 'Published':
      return 'Published';
    default:
      return 'NotSubmitted';
  }
}


const STAGE_PROBLEM: Record<CellStatus, string> = {
  NotSubmitted: 'Marks not submitted by the teacher',
  WithTeacher: 'Returned to the teacher for correction',
  AwaitingDepartment: 'Waiting for Department Head approval',
  DepartmentApproved: 'Approved',
  GradeApproved: 'Approved',
  Published: 'Published',
  MissingFromSheet: 'Student missing from the sheet',
};

/**
 * The consolidated class view of one examination (one grade, one semester): every enrolled student × every
 * course they are registered in for the semester, with each course's approval status, the student's total,
 * semester average and ONE overall rank. Used by the Head of Grade (review, forward) and the Registrar
 * (verify, publish).
 *
 * Rules:
 *  - Only marks the Department Head has approved (or later) are counted; drafts never appear.
 *  - Missing or unapproved courses are never counted as zero: such a student has no total/average/rank.
 *  - Rank = competition rank (1, 2, 2, 4) of the semester average among the grade's students whose every
 *    registered course is approved; there are no subject ranks and no letter grades.
 *  - The ranking is final only when every student of the grade is complete.
 */
@Injectable()
export class ConsolidatedResultsService {
  constructor(private readonly prisma: PrismaService) { }

  /** Examinations of a grade and year (newest first) with their semester, for the selectors. */
  async listExaminations(gradeId: string, academicYearId?: string) {
    const exams = await this.prisma.examination.findMany({
      where: { gradeId, status: { not: 'Draft' }, ...(academicYearId ? { academicYearId } : {}) },
      select: { id: true, name: true, status: true, academicYearId: true, termId: true, examWindowStart: true },
      orderBy: { examWindowStart: 'desc' },
      take: 100,
    });
    const [terms, years] = await Promise.all([
      this.prisma.term.findMany({
        where: { id: { in: [...new Set(exams.map((e) => e.termId))] } },
        select: { id: true, name: true, sequenceNo: true },
        take: 100,
      }),
      this.prisma.academicYear.findMany({
        where: { id: { in: [...new Set(exams.map((e) => e.academicYearId))] } },
        select: { id: true, name: true, code: true, status: true },
        take: 100,
      }),
    ]);
    const termById = new Map(terms.map((t) => [t.id, t]));
    const yearById = new Map(years.map((y) => [y.id, y]));
    return exams.map((e) => ({
      id: e.id,
      name: e.name,
      status: e.status,
      academicYearId: e.academicYearId,
      academicYearName: yearById.get(e.academicYearId)?.name ?? yearById.get(e.academicYearId)?.code ?? '',
      semester: semesterForTerm(termById.get(e.termId)),
    }));
  }

  async build(examinationId: string, opts: { sectionId?: string | null; gradeId?: string | null } = {}) {
    if (!/^[0-9a-f-]{36}$/i.test(examinationId || '')) throw Errors.validation('Choose an examination.');
    // Round trip 1: the examination with its term (the term decides which semester's registrations count).
    const [exam] = await this.prisma.$queryRaw<
      Array<{ id: string; name: string; status: string; academicYearId: string; gradeId: string; termId: string; termName: string | null; termSeq: number | null }>
    >`
      SELECT e.id::text, e.name, e.status::text AS status, e.academic_year_id::text AS "academicYearId", e.grade_id::text AS "gradeId",
             e.term_id::text AS "termId", t.name AS "termName", t.sequence_no AS "termSeq"
      FROM examination e LEFT JOIN term t ON t.id = e.term_id
      WHERE e.id = ${examinationId}::uuid`;
    if (!exam) throw Errors.notFound('Examination not found.');
    if (opts.gradeId && exam.gradeId !== opts.gradeId) throw Errors.notFound('Examination not found for your grade.');
    const sectionFilter = opts.sectionId || null;
    const term = exam.termName === null ? null : { name: exam.termName, sequenceNo: exam.termSeq };
    const semester = semesterForTerm(term);

    // Round trip 2: everything else at once (was three dependent rounds).
    const [grade, year, sections, students, registrations, sheets, lines, assignments, componentRows, previousRecords] = await Promise.all([
      this.prisma.grade.findUnique({ where: { id: exam.gradeId }, select: { id: true, name: true } }),
      this.prisma.academicYear.findUnique({ where: { id: exam.academicYearId }, select: { id: true, name: true, code: true } }),
      this.prisma.section.findMany({
        where: { academicYearId: exam.academicYearId, gradeId: exam.gradeId },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
        take: 200,
      }),
      this.prisma.$queryRaw<
        Array<{ enrollment_id: string; section_id: string | null; student_id: string; student_code: string; first_name: string | null; middle_name: string | null; last_name: string | null }>
      >`
        SELECT se.id::text AS enrollment_id, se.section_id::text AS section_id, st.id::text AS student_id, st.student_code,
               p.first_name, p.middle_name, p.last_name
        FROM student_enrollment se
        JOIN student st ON st.id = se.student_id
        JOIN person p ON p.id = st.person_id
        WHERE se.academic_year_id = ${exam.academicYearId}::uuid AND se.grade_id = ${exam.gradeId}::uuid
          AND se.status IN ('Active', 'Repeating')`,
      this.prisma.$queryRaw<Array<{ enrollment_id: string; subject_id: string; code: string | null; name: string }>>`
        SELECT DISTINCT cr.student_enrollment_id::text AS enrollment_id, cr.subject_id::text AS subject_id, sub.code, sub.name
        FROM course_registration cr
        JOIN student_enrollment se ON se.id = cr.student_enrollment_id
        JOIN subject sub ON sub.id = cr.subject_id
        WHERE se.academic_year_id = ${exam.academicYearId}::uuid AND se.grade_id = ${exam.gradeId}::uuid
          AND se.status IN ('Active', 'Repeating')
          AND cr.status = 'Registered'
          AND (${semester}::text IS NULL OR cr.semester = ${semester}::text)
          AND (${semester}::text IS DISTINCT FROM 'Semester 1' OR se.admission_semester IS NULL OR se.admission_semester < 2)`,
      this.prisma.$queryRaw<
        Array<{ id: string; section_id: string; subject_id: string; status: string; submitted_at: Date | null; teacher: string | null; versions: number }>
      >`
        SELECT DISTINCT ON (ms.section_id, ms.subject_id)
               ms.id::text, ms.section_id::text AS section_id, ms.subject_id::text AS subject_id, ms.status, ms.submitted_at,
               NULLIF(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), '') AS teacher,
               (count(*) OVER (PARTITION BY ms.section_id, ms.subject_id))::int AS versions
        FROM mark_submission ms
        LEFT JOIN user_account ua ON ua.id = ms.submitted_by_user_id
        LEFT JOIN person p ON p.id = ua.person_id
        WHERE ms.examination_id = ${exam.id}::uuid
        ORDER BY ms.section_id, ms.subject_id, ms.created_at DESC`,
      this.prisma.$queryRaw<Array<{ sheet_id: string; enrollment_id: string; total: number; breakdown: any }>>`
        WITH latest AS (
          SELECT DISTINCT ON (ms.section_id, ms.subject_id) ms.id
          FROM mark_submission ms WHERE ms.examination_id = ${exam.id}::uuid
          ORDER BY ms.section_id, ms.subject_id, ms.created_at DESC
        )
        SELECT l.mark_submission_id::text AS sheet_id, l.student_enrollment_id::text AS enrollment_id,
               l.total_weighted_score::float8 AS total, l.component_breakdown_json AS breakdown
        FROM mark_submission_line l JOIN latest ON latest.id = l.mark_submission_id`,
      this.prisma.$queryRaw<Array<{ section_id: string; subject_id: string; teacher: string | null }>>`
        SELECT DISTINCT ON (ta.section_id, ta.subject_id) ta.section_id::text AS section_id, ta.subject_id::text AS subject_id,
               NULLIF(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), '') AS teacher
        FROM teacher_assignment ta
        JOIN section sec ON sec.id = ta.section_id
        JOIN employee e ON e.id = ta.employee_id
        JOIN person p ON p.id = e.person_id
        WHERE ta.academic_year_id = ${exam.academicYearId}::uuid AND ta.is_active = true
          AND sec.grade_id = ${exam.gradeId}::uuid
        ORDER BY ta.section_id, ta.subject_id`,
      this.prisma.assessmentComponent.findMany({
        where: { examinationId: exam.id },
        select: { subjectId: true, name: true },
        take: 2000,
      }),
      semester && typeof (this.prisma as any).studentAcademicRecord?.findMany === 'function'
        ? this.prisma.studentAcademicRecord.findMany({
          where: {
            semester,
            sourceType: { in: PREVIOUS_SOURCES },
            student: { enrollments: { some: { academicYearId: exam.academicYearId, gradeId: exam.gradeId, status: { in: ['Active', 'Repeating'] } } } },
          },
          select: { studentId: true, academicYearId: true, academicYear: true, gradeId: true, grade: true, subjectsJson: true },
          take: 5000,
        })
        : Promise.resolve([]),
    ]);
    if (sectionFilter && !sections.some((s) => s.id === sectionFilter)) {
      throw Errors.notFound('Section not found in this grade and academic year.');
    }
    const yearKeys = new Set([year?.name, year?.code].filter(Boolean).map((y) => canonicalYearLabel(y!)));
    const gradeKey = grade?.name ? canonicalGradeLabel(grade.name) : '';
    const enrollmentOfStudent = new Map(students.map((st) => [st.student_id, st.enrollment_id]));
    const previousCovered = new Set<string>();
    for (const rec of previousRecords) {
      if (
        (rec.academicYearId !== exam.academicYearId && !yearKeys.has(canonicalYearLabel(rec.academicYear))) ||
        (rec.gradeId !== exam.gradeId && (!gradeKey || canonicalGradeLabel(rec.grade) !== gradeKey))
      ) {
        continue;
      }
      const enrId = enrollmentOfStudent.get(rec.studentId);
      if (!enrId) continue;
      for (const s of Array.isArray(rec.subjectsJson) ? (rec.subjectsJson as Array<Record<string, unknown>>) : []) {
        if (typeof s.subjectId === 'string') previousCovered.add(`${enrId}|${s.subjectId}`);
        const nm = String(s.subjectName ?? '').trim().toLowerCase();
        if (nm) previousCovered.add(`${enrId}|name:${nm}`);
      }
    }
    const activeRegistrations = registrations.filter(
      (r) =>
        !previousCovered.has(`${r.enrollment_id}|${r.subject_id}`) &&
        !previousCovered.has(`${r.enrollment_id}|name:${r.name.trim().toLowerCase()}`),
    );
    const subjects = [...new Map(activeRegistrations.map((r) => [r.subject_id, { id: r.subject_id, code: r.code ?? '', name: r.name }])).values()];
    // Which of Test / Assignment / Final Examination each course of this examination is marked on.
    const expectedBySubject = new Map<string, Set<'test' | 'assignment' | 'final'>>();
    for (const c of componentRows) {
      const cat = componentCategory(c.name);
      if (!cat) continue;
      const set = expectedBySubject.get(c.subjectId) ?? new Set();
      set.add(cat);
      expectedBySubject.set(c.subjectId, set);
    }
    const CATEGORY_LABEL = { test: 'Test', assignment: 'Assignment', final: 'Final Examination' } as const;
    const subjectById = new Map(subjects.map((s) => [s.id, s]));
    const sectionById = new Map(sections.map((s) => [s.id, s]));
    const sheetByKey = new Map(sheets.map((s) => [`${s.section_id}|${s.subject_id}`, s]));
    const lineByKey = new Map(lines.map((l) => [`${l.sheet_id}|${l.enrollment_id}`, l]));
    const teacherByKey = new Map(assignments.map((a) => [`${a.section_id}|${a.subject_id}`, a.teacher]));
    const regsByEnrollment = new Map<string, Set<string>>();
    for (const r of activeRegistrations) {
      const set = regsByEnrollment.get(r.enrollment_id) ?? new Set<string>();
      set.add(r.subject_id);
      regsByEnrollment.set(r.enrollment_id, set);
    }

    const componentsOf = (breakdown: any) => {
      const out = { test: null as number | null, assignment: null as number | null, finalExam: null as number | null };
      for (const p of Object.values((breakdown ?? {}) as Record<string, any>)) {
        const cat = componentCategory(p?.name);
        const raw = Number(p?.rawScore);
        if (!cat || !Number.isFinite(raw)) continue;
        if (cat === 'test') out.test = raw;
        else if (cat === 'assignment') out.assignment = raw;
        else out.finalExam = raw;
      }
      return out;
    };

    // Every student of the grade (ranking covers the whole grade); rows are then filtered to the section.
    const rows = students.map((st) => {
      const registered = [...(regsByEnrollment.get(st.enrollment_id) ?? [])];
      const cells: Record<
        string,
        { status: CellStatus; total: number | null; test: number | null; assignment: number | null; finalExam: number | null; issues: string[] }
      > = {};
      let total = 0;
      let approved = 0;
      const issues: string[] = [];
      for (const subjectId of registered) {
        const sheet = st.section_id ? sheetByKey.get(`${st.section_id}|${subjectId}`) : undefined;
        let status = cellStatusFor(sheet?.status);
        const line = sheet ? lineByKey.get(`${sheet.id}|${st.enrollment_id}`) : undefined;
        if (sheet && APPROVED_SHEET.has(sheet.status) && !line) status = 'MissingFromSheet';
        const counted = Boolean(sheet && line && APPROVED_SHEET.has(sheet.status));
        if (counted) {
          total += Number(line!.total);
          approved += 1;
        }
        const parts = counted ? componentsOf(line!.breakdown) : { test: null, assignment: null, finalExam: null };
        // Approved marks are still checked: every component the course is marked on must be present, and the
        // course total must equal Test + Assignment + Final. A blank component is never read as zero.
        const cellIssues: string[] = [];
        if (counted) {
          const subjectName = subjectById.get(subjectId)?.name ?? 'Course';
          const expected = expectedBySubject.get(subjectId);
          if (!expected || expected.size === 0) cellIssues.push(`${subjectName}: no assessment components set up`);
          const valueOf = { test: parts.test, assignment: parts.assignment, final: parts.finalExam };
          for (const cat of expected ?? []) {
            if (valueOf[cat] === null) cellIssues.push(`${subjectName}: ${CATEGORY_LABEL[cat]} missing`);
          }
          const sum = [parts.test, parts.assignment, parts.finalExam].reduce<number>((a, v) => a + (v ?? 0), 0);
          if (cellIssues.length === 0 && Math.abs(sum - Number(line!.total)) > 0.01) {
            cellIssues.push(`${subjectName}: total ${round2(Number(line!.total))} does not match components (${round2(sum)})`);
          }
          issues.push(...cellIssues);
        }
        cells[subjectId] = {
          status,
          // Marks still with the teacher or the Department Head are not shown to reviewers further up.
          total: counted ? round2(Number(line!.total)) : null,
          ...parts,
          issues: cellIssues,
        };
      }
      const complete = registered.length > 0 && approved === registered.length && issues.length === 0;
      const status: 'Complete' | 'Incomplete' | 'NeedsReview' | 'NoCourses' =
        registered.length === 0 ? 'NoCourses' : complete ? 'Complete' : approved === registered.length ? 'NeedsReview' : 'Incomplete';
      return {
        studentEnrollmentId: st.enrollment_id,
        studentId: st.student_id,
        studentCode: st.student_code,
        studentName: [st.first_name, st.middle_name, st.last_name].filter(Boolean).join(' ') || 'Student',
        sectionId: st.section_id,
        sectionName: st.section_id ? sectionById.get(st.section_id)?.name ?? null : null,
        coursesRegistered: registered.length,
        coursesApproved: approved,
        complete,
        status,
        issues,
        cells,
        totalMarks: complete ? round2(total) : null,
        maxMarks: registered.length * 100,
        average: complete ? round2(total / registered.length) : null,
        missingCourses: registered
          .filter((s) => cells[s]!.total === null)
          .map((s) => ({ subjectId: s, subjectName: subjectById.get(s)?.name ?? 'Course', status: cells[s]!.status })),
      };
    });

    const averages = new Map<string, number>();
    for (const r of rows) if (r.average !== null) averages.set(r.studentEnrollmentId, r.average);
    const ranks = competitionRanks(averages);
    const studentsWithCourses = rows.filter((r) => r.coursesRegistered > 0);
    const rankingFinal = studentsWithCourses.length > 0 && studentsWithCourses.every((r) => r.complete);

    const visible = rows
      .filter((r) => !sectionFilter || r.sectionId === sectionFilter)
      .map((r) => ({ ...r, rank: ranks.get(r.studentEnrollmentId) ?? null }))
      .sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || a.studentName.localeCompare(b.studentName));

    const visibleSubjectIds = [...new Set(visible.flatMap((r) => Object.keys(r.cells)))];
    const columns = visibleSubjectIds
      .map((id) => ({ subjectId: id, code: subjectById.get(id)?.code ?? '', name: subjectById.get(id)?.name ?? 'Course' }))
      .sort((a, b) => a.name.localeCompare(b.name));

    // One entry per (section, course) mark sheet in view: who teaches it and where it is.
    const courseSheets: Array<{
      sectionId: string;
      sectionName: string;
      subjectId: string;
      subjectName: string;
      teacherName: string | null;
      markSubmissionId: string | null;
      sheetStatus: string | null;
      /** The Director decides the next step, because the head it belongs to may not (their own marks). */
      withDirector: boolean;
      stage: CellStatus;
      students: number;
      submittedAt: Date | null;
      studentsWithIssues: number;
      studentsMissingFromSheet: number;
    }> = [];
    const directorSheets = await directorReviewStages(
      this.prisma,
      [...sheetByKey.values()].filter((s) => ['Submitted', 'ReturnedToDeptHead', 'SubjectApproved'].includes(s.status)).map((s) => s.id),
    );
    const sectionIdsInView = sectionFilter ? [sectionFilter] : sections.map((s) => s.id);
    for (const secId of sectionIdsInView) {
      const inSection = rows.filter((r) => r.sectionId === secId);
      const subjectsHere = new Set(inSection.flatMap((r) => Object.keys(r.cells)));
      for (const subjectId of subjectsHere) {
        const sheet = sheetByKey.get(`${secId}|${subjectId}`);
        courseSheets.push({
          sectionId: secId,
          sectionName: sectionById.get(secId)?.name ?? '',
          subjectId,
          subjectName: subjectById.get(subjectId)?.name ?? 'Course',
          teacherName: teacherByKey.get(`${secId}|${subjectId}`) ?? sheet?.teacher ?? null,
          markSubmissionId: sheet?.id ?? null,
          sheetStatus: sheet?.status ?? null,
          withDirector: Boolean(sheet && directorSheets.has(sheet.id)),
          stage: cellStatusFor(sheet?.status),
          students: inSection.filter((r) => r.cells[subjectId]).length,
          submittedAt: sheet?.submitted_at ?? null,
          studentsWithIssues: inSection.filter((r) => (r.cells[subjectId]?.issues.length ?? 0) > 0).length,
          studentsMissingFromSheet: inSection.filter((r) => r.cells[subjectId]?.status === 'MissingFromSheet').length,
        });
      }
    }
    courseSheets.sort((a, b) => a.sectionName.localeCompare(b.sectionName) || a.subjectName.localeCompare(b.subjectName));

    const sectionReadiness = sectionIdsInView.map((secId) => {
      const own = courseSheets.filter((c) => c.sectionId === secId);
      const inSection = rows.filter((r) => r.sectionId === secId && r.coursesRegistered > 0);
      const allApproved = inSection.length > 0 && inSection.every((r) => r.complete);
      return {
        sectionId: secId,
        sectionName: sectionById.get(secId)?.name ?? '',
        students: inSection.length,
        completeStudents: inSection.filter((r) => r.complete).length,
        sheetsAwaitingHeadOfGrade: own.filter((c) => c.sheetStatus === 'SubjectApproved' && !c.withDirector).length,
        sheetsWithDirector: own.filter((c) => c.withDirector).length,
        sheetsWithRegistrar: own.filter((c) => c.sheetStatus === 'GradeApproved').length,
        sheetsPublished: own.filter((c) => c.sheetStatus === 'Published').length,
        sheetsNotReady: own.filter((c) => !c.sheetStatus || !APPROVED_SHEET.has(c.sheetStatus)).length,
        /** Head of Grade can forward: every student complete and at least one sheet still waiting for them. */
        readyToForward: allApproved && own.some((c) => c.sheetStatus === 'SubjectApproved' && !c.withDirector),
        /** Registrar can publish: every sheet of the section is Head-of-Grade-approved (or already published). */
        readyToPublish:
          allApproved &&
          own.length > 0 &&
          own.every((c) => c.sheetStatus === 'GradeApproved' || c.sheetStatus === 'Published') &&
          own.some((c) => c.sheetStatus === 'GradeApproved'),
      };
    });

    // Courses holding the class back, grouped by teacher: not submitted, with the teacher or the Department
    // Head, or approved with students missing or incomplete.
    const pending = courseSheets.filter(
      (c) => !c.sheetStatus || !APPROVED_SHEET.has(c.sheetStatus) || c.studentsWithIssues > 0 || c.studentsMissingFromSheet > 0,
    );
    const byTeacher = new Map<string, { teacherName: string; courses: Array<{ sectionName: string; subjectName: string; stage: CellStatus; problem: string }> }>();
    for (const c of pending) {
      const key = c.teacherName ?? 'No teacher assigned';
      const entry = byTeacher.get(key) ?? { teacherName: key, courses: [] };
      const problem = !c.sheetStatus || !APPROVED_SHEET.has(c.sheetStatus)
        ? STAGE_PROBLEM[c.stage]
        : c.studentsMissingFromSheet > 0
          ? `${c.studentsMissingFromSheet} student(s) missing from the approved sheet`
          : `${c.studentsWithIssues} student(s) with missing components or a wrong total`;
      entry.courses.push({ sectionName: c.sectionName, subjectName: c.subjectName, stage: c.stage, problem });
      byTeacher.set(key, entry);
    }
    const outstanding = [...byTeacher.values()].sort((a, b) => a.teacherName.localeCompare(b.teacherName));

    return {
      outstanding,
      examination: { id: exam.id, name: exam.name, status: exam.status },
      academicYear: { id: exam.academicYearId, name: year?.name ?? year?.code ?? '' },
      grade: { id: exam.gradeId, name: grade?.name ?? '' },
      semester,
      sections,
      sectionId: sectionFilter,
      columns,
      students: visible,
      courseSheets,
      sectionReadiness,
      ranking: {
        scope: 'Grade' as const,
        basis: 'Semester average of all registered courses' as const,
        final: rankingFinal,
        rankedStudents: averages.size,
        studentsInGrade: studentsWithCourses.length,
      },
    };
  }
}
