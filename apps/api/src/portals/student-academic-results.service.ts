import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { semesterForTerm } from '../academics/course-enrollment.js';
import type { SmisSession } from '../auth/session.service.js';
import { computePreviousHistoryPlan } from './previous-history-slots.js';
import { EXTERNAL_RECORD_SOURCES, MINISTRY_EXAM_TERM, canonicalGradeLabel, canonicalYearLabel } from './academic-records.service.js';
import {
  COURSE_TOTAL_MAX,
  FINAL_EXAM_MAX,
  componentCategory,
  type AssessmentCategory,
} from '../examinations/assessment-structure.js';
import { competitionRanks, mean, resolveEffectivePassMark, round2 } from '../examinations/academic-calculation.js';

type Semester = 'Semester 1' | 'Semester 2';
type RankingScope = 'Section' | 'Grade';

const STAFF_VIEWERS = new Set<string>([ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_04]);
const ACTIVE_ENROLLMENT = ['Active', 'Repeating'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COHORT_ENROLLMENT = [...ACTIVE_ENROLLMENT, 'Completed'];
const ENROLLMENT_SELECT = {
  id: true, status: true, academicYearId: true, gradeId: true, sectionId: true, pathway: true, admissionSemester: true, enrolledAt: true,
} as const;

interface EnrollmentRow {
  id: string;
  status: string;
  academicYearId: string;
  gradeId: string;
  sectionId: string | null;
  pathway: string;
  admissionSemester: number | null;
  enrolledAt: Date;
}

/** A student with every enrollment (newest first), loaded in the query that authorizes the reader. */
export interface StudentEnrollments {
  id: string;
  enrollments: EnrollmentRow[];
}

interface ApprovedMark {
  enrollmentId: string;
  subjectId: string;
  semester: Semester;
  score: number;
}

export interface RankedValue {
  value: number | null;
  rank: number | null;
  cohortSize: number;
}

// Totals, averages and ranks come from the one academic calculation module (also used by every dashboard).
export { competitionRanks };

/**
 * The student's academic results as one connected view: each Registered Course (course_registration)
 * joined to the *current* published (Registrar-approved) results for the same enrollment, subject and
 * semester. Marks still in the Teacher → Department Head → Head of Grade → Registrar chain are never
 * shown. Yearly averages and ranks are derived from those approved results using configured rules.
 */
@Injectable()
export class StudentAcademicResultsService {
  constructor(private readonly prisma: PrismaService) { }

  /** Resolves which student a session may read (students: self; parents: verified academic link). */
  async resolveStudentForSession(session: SmisSession, requestedStudentId?: string) {
    return (await this.resolveStudentEnrollments(session, requestedStudentId)).id;
  }

  /** Same authorization as resolveStudentForSession, returning the enrollments read by the same query. */
  async resolveStudentEnrollments(session: SmisSession, requestedStudentId?: string): Promise<StudentEnrollments> {
    const enrollments = { orderBy: { enrolledAt: 'desc' }, select: ENROLLMENT_SELECT } as const;
    const requested = requestedStudentId?.trim() || undefined;
    if (session.actorCode === ActorCode.ACT_11) {
      const own = await this.prisma.student.findFirst({
        where: { person: { userAccount: { id: session.userId } } },
        select: { id: true, studentCode: true, enrollments },
      });
      if (!own) throw Errors.notFound('No student record is linked to this account.');
      if (requested && requested !== own.id && requested !== own.studentCode) {
        throw Errors.forbidden('Students may only view their own academic records.');
      }
      return { id: own.id, enrollments: own.enrollments };
    }
    if (session.actorCode === ActorCode.ACT_12) {
      const links = await this.prisma.parentStudentLink.findMany({
        where: {
          verificationStatus: 'Verified',
          isActive: true,
          academicAccess: true,
          guardian: { person: { userAccount: { id: session.userId } } },
        },
        select: { studentId: true, isPrimary: true, student: { select: { studentCode: true, enrollments } } },
        orderBy: { isPrimary: 'desc' },
      });
      const match = requested
        ? links.find((l) => l.studentId === requested || l.student.studentCode === requested)
        : links[0];
      if (!match) {
        throw Errors.forbidden('Parents may only view academic records of verified linked children with academic access.');
      }
      return { id: match.studentId, enrollments: match.student.enrollments };
    }
    if (STAFF_VIEWERS.has(session.actorCode)) {
      if (!requested) throw Errors.validation('studentId is required.');
      const student = await this.prisma.student.findFirst({
        where: UUID_RE.test(requested) ? { OR: [{ id: requested }, { studentCode: requested }] } : { studentCode: requested },
        select: { id: true, enrollments },
      });
      if (!student) throw Errors.notFound(`Student '${requested}' not found.`);
      return student;
    }
    throw Errors.forbidden('Your role cannot view student academic records.');
  }

  private async loadStudent(studentId: string): Promise<StudentEnrollments> {
    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, enrollments: { orderBy: { enrolledAt: 'desc' }, select: ENROLLMENT_SELECT } },
    });
    if (!student) throw Errors.notFound('Student not found.');
    return student;
  }

  private async loadPolicy(): Promise<{ rankingScope: RankingScope; passMark: number }> {
    const rows = await this.prisma.systemConfig.findMany({
      where: { key: { in: ['academics.ranking_scope', 'academics.pass_mark', 'PASSING_SCORE_PERCENTAGE'] } },
    });
    const get = (k: string) => rows.find((r) => r.key === k)?.valueJson as unknown;
    const unwrap = (v: unknown) => (v && typeof v === 'object' && 'value' in (v as any) ? (v as any).value : v);
    const scope = String(unwrap(get('academics.ranking_scope')) ?? 'Section');
    return {
      rankingScope: scope.toLowerCase() === 'grade' ? 'Grade' : 'Section',
      passMark: resolveEffectivePassMark(rows),
    };
  }

  /**
   * Approved marks per (enrollment, subject, semester) from current publications only. A semester with
   * several examinations uses their mean; a re-published (corrected) result supersedes the old one.
   */
  private async approvedMarks(cohort: Prisma.StudentEnrollmentWhereInput, academicYearId: string): Promise<ApprovedMark[]> {
    const pubSelect = { id: true, examinationId: true, examination: { select: { termId: true } } } as const;
    const termSelect = { id: true, name: true, sequenceNo: true } as const;
    const [rows, publications, terms] = await Promise.all([
      this.prisma.publishedResult.findMany({
        where: { studentEnrollment: cohort, resultPublication: { isCurrent: true } },
        select: { studentEnrollmentId: true, subjectId: true, finalScore: true, publishedAt: true, resultPublicationId: true },
      }),
      this.prisma.resultPublication.findMany({ where: { isCurrent: true, examination: { academicYearId } }, select: pubSelect }),
      this.prisma.term.findMany({ where: { academicYearId }, select: termSelect }),
    ]);
    if (rows.length === 0) return [];
    // Publications and terms of the enrollment's year cover every row; anything filed elsewhere is still resolved.
    const known = new Set(publications.map((p) => p.id));
    const otherPubs = [...new Set(rows.map((r) => r.resultPublicationId).filter((id) => !known.has(id)))];
    const pubs = otherPubs.length
      ? [...publications, ...(await this.prisma.resultPublication.findMany({ where: { id: { in: otherPubs } }, select: pubSelect }))]
      : publications;
    const knownTerms = new Set(terms.map((t) => t.id));
    const otherTerms = [...new Set(pubs.map((p) => p.examination.termId).filter((id) => !knownTerms.has(id)))];
    const allTerms = otherTerms.length
      ? [...terms, ...(await this.prisma.term.findMany({ where: { id: { in: otherTerms } }, select: termSelect }))]
      : terms;
    const pubById = new Map(pubs.map((p) => [p.id, p]));
    const termById = new Map(allTerms.map((t) => [t.id, t]));
    const examOf = (r: { resultPublicationId: string }) => pubById.get(r.resultPublicationId)?.examinationId ?? r.resultPublicationId;
    const examSemester = new Map(
      [...pubById.values()].map((p) => [p.examinationId, semesterForTerm(termById.get(p.examination.termId)) ?? null]),
    );
    // Latest current row per (enrollment, subject, exam).
    const latest = new Map<string, (typeof rows)[number]>();
    for (const r of rows) {
      const key = `${r.studentEnrollmentId}|${r.subjectId}|${examOf(r)}`;
      const prev = latest.get(key);
      if (!prev || prev.publishedAt < r.publishedAt) latest.set(key, r);
    }
    const perSemester = new Map<string, { m: Omit<ApprovedMark, 'score'>; scores: number[] }>();
    for (const r of latest.values()) {
      const semester = examSemester.get(examOf(r));
      if (!semester) continue;
      const key = `${r.studentEnrollmentId}|${r.subjectId}|${semester}`;
      const entry = perSemester.get(key) ?? {
        m: { enrollmentId: r.studentEnrollmentId, subjectId: r.subjectId, semester },
        scores: [],
      };
      entry.scores.push(Number(r.finalScore));
      perSemester.set(key, entry);
    }
    return [...perSemester.values()].map(({ m, scores }) => ({ ...m, score: mean(scores)! }));
  }

  /**
   * Builds report-card rows and summary ranks for one enrollment. Ranking cohort = the enrollment's
   * section (or grade, per academics.ranking_scope) in the same academic year.
   */
  private async buildEnrollmentReport(
    enrollment: { id: string; academicYearId: string; gradeId: string; sectionId: string | null },
    policyInput: Promise<{ rankingScope: RankingScope; passMark: number }>,
  ) {
    // MAFED policy: one overall rank per semester among all students of the same grade and academic year
    // (never per section, never per subject). The cohort is a filter, so every read runs in one round trip.
    const cohortWhere: Prisma.StudentEnrollmentWhereInput = {
      academicYearId: enrollment.academicYearId,
      gradeId: enrollment.gradeId,
      OR: [{ status: { in: COHORT_ENROLLMENT } }, { id: enrollment.id }],
    };
    const teachersOf = (sectionIds: string[]) =>
      this.prisma.teacherAssignment.findMany({
        where: { academicYearId: enrollment.academicYearId, sectionId: { in: sectionIds }, isActive: true },
        select: {
          sectionId: true,
          subjectId: true,
          assignmentRole: true,
          employee: { select: { person: { select: { firstName: true, middleName: true, lastName: true } } } },
        },
      });
    const [policy, registrations, cohort, curricula, marks, cohortRegs, sectionTeachers] = await Promise.all([
      policyInput,
      this.prisma.studentCourseRegistration.findMany({
        where: { studentEnrollmentId: enrollment.id, status: { not: 'Dropped' } },
        include: { subject: { select: { id: true, code: true, name: true } } },
        orderBy: [{ subject: { name: 'asc' } }, { semester: 'asc' }],
      }),
      this.prisma.studentEnrollment.findMany({ where: cohortWhere, select: { id: true } }),
      this.prisma.curriculum.findMany({
        where: { academicYearId: enrollment.academicYearId, gradeId: enrollment.gradeId },
        select: { subjectId: true, passingMark: true, sectionId: true },
      }),
      this.approvedMarks(cohortWhere, enrollment.academicYearId),
      this.prisma.studentCourseRegistration.findMany({
        where: { enrollment: cohortWhere, status: { not: 'Dropped' } },
        select: { studentEnrollmentId: true, subjectId: true, semester: true },
      }),
      enrollment.sectionId ? teachersOf([enrollment.sectionId]) : Promise.resolve([]),
    ]);
    const cohortIds = [...new Set([enrollment.id, ...cohort.map((c) => c.id)])];
    // Courses registered in another section than the enrollment's own (a section change).
    const otherSections = [
      ...new Set(registrations.map((r) => r.sectionId).filter((id): id is string => Boolean(id) && id !== enrollment.sectionId)),
    ];
    const assignments = otherSections.length ? [...sectionTeachers, ...(await teachersOf(otherSections))] : sectionTeachers;
    // Per-enrollment lookups.
    const byEnrollment = new Map<string, Map<string, Partial<Record<Semester, number>>>>();
    for (const m of marks) {
      const subjects = byEnrollment.get(m.enrollmentId) ?? new Map();
      const entry = subjects.get(m.subjectId) ?? {};
      entry[m.semester] = m.score;
      subjects.set(m.subjectId, entry);
      byEnrollment.set(m.enrollmentId, subjects);
    }

    // Registered semesters per subject for every cohort member decide when a yearly average exists.
    const registeredSemesters = new Map<string, Set<string>>();
    for (const r of cohortRegs) {
      const key = `${r.studentEnrollmentId}|${r.subjectId}`;
      const set = registeredSemesters.get(key) ?? new Set<string>();
      set.add(r.semester);
      registeredSemesters.set(key, set);
    }
    const yearlyFor = (enrollmentId: string, subjectId: string): number | null => {
      const sems = registeredSemesters.get(`${enrollmentId}|${subjectId}`) ?? new Set(['Semester 1', 'Semester 2']);
      const scores = byEnrollment.get(enrollmentId)?.get(subjectId) ?? {};
      const needed = (['Semester 1', 'Semester 2'] as Semester[]).filter((s) => sems.has(s));
      if (needed.length === 0 || needed.some((s) => scores[s] === undefined)) return null;
      return mean(needed.map((s) => scores[s]!));
    };

    // Subject ranks (per semester and yearly) and overall ranks across the cohort.
    const rankAmong = (pick: (enrollmentId: string) => number | null): RankedValue => {
      const values = new Map<string, number>();
      for (const id of cohortIds) {
        const v = pick(id);
        if (v !== null && v !== undefined) values.set(id, v);
      }
      const ranks = competitionRanks(values);
      return { value: values.get(enrollment.id) ?? null, rank: ranks.get(enrollment.id) ?? null, cohortSize: values.size };
    };

    const subjectIdsOf = (enrollmentId: string) => {
      const ids = new Set<string>();
      for (const key of registeredSemesters.keys()) {
        const [e, s] = key.split('|');
        if (e === enrollmentId) ids.add(s!);
      }
      return [...ids];
    };
    const semesterAverage = (enrollmentId: string, semester: Semester): number | null => {
      const subjects = subjectIdsOf(enrollmentId).filter((s) =>
        registeredSemesters.get(`${enrollmentId}|${s}`)?.has(semester),
      );
      const scores = subjects.map((s) => byEnrollment.get(enrollmentId)?.get(s)?.[semester]);
      // Only complete semesters are averaged and ranked: a missing approved mark leaves it pending.
      if (subjects.length === 0 || scores.some((v) => v === undefined)) return null;
      return mean(scores as number[]);
    };
    const yearlyAverage = (enrollmentId: string): number | null => {
      const subjects = subjectIdsOf(enrollmentId);
      const values = subjects.map((s) => yearlyFor(enrollmentId, s));
      if (subjects.length === 0 || values.some((v) => v === null)) return null;
      return mean(values as number[]);
    };

    const teacherOf = (sectionId: string | null, subjectId: string) => {
      const list = assignments.filter((a) => a.sectionId === sectionId && a.subjectId === subjectId);
      const pick = list.find((a) => a.assignmentRole === 'Primary') ?? list[0];
      const p = pick?.employee.person;
      return p ? [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ') : null;
    };

    const passMarkFor = (subjectId: string) => {
      const c =
        curricula.find((x) => x.subjectId === subjectId && x.sectionId === enrollment.sectionId) ??
        curricula.find((x) => x.subjectId === subjectId && !x.sectionId);
      return c?.passingMark !== null && c?.passingMark !== undefined ? Number(c.passingMark) : policy.passMark;
    };

    // One row per registered subject, S1/S2 side by side.
    const rowsBySubject = new Map<string, any>();
    for (const reg of registrations) {
      const row = rowsBySubject.get(reg.subjectId) ?? {
        registrationIds: [] as string[],
        subjectId: reg.subjectId,
        courseCode: reg.subject.code,
        subjectName: reg.subject.name,
        sectionId: reg.sectionId ?? enrollment.sectionId,
        teacherName: teacherOf(reg.sectionId ?? enrollment.sectionId, reg.subjectId),
        maxMarks: Number(reg.maxMarks),
        registeredSemesters: [] as string[],
        registrationStatus: reg.status,
      };
      row.registrationIds.push(reg.id);
      row.registeredSemesters.push(reg.semester);
      rowsBySubject.set(reg.subjectId, row);
    }
    const own = byEnrollment.get(enrollment.id);
    const courses = [...rowsBySubject.values()].map((row, idx) => {
      const scores = own?.get(row.subjectId) ?? {};
      const s1Registered = row.registeredSemesters.includes('Semester 1');
      const s2Registered = row.registeredSemesters.includes('Semester 2');
      const yearly = yearlyFor(enrollment.id, row.subjectId);
      const passMark = passMarkFor(row.subjectId);
      const status = yearly !== null
        ? yearly >= passMark ? 'Passed' : 'Failed'
        : (s1Registered && scores['Semester 1'] !== undefined) || (s2Registered && scores['Semester 2'] !== undefined)
          ? 'In progress'
          : 'Awaiting results';
      return {
        no: idx + 1,
        ...row,
        semester1: s1Registered ? scores['Semester 1'] ?? null : null,
        semester2: s2Registered ? scores['Semester 2'] ?? null : null,
        semester1Registered: s1Registered,
        semester2Registered: s2Registered,
        yearlyAverage: yearly,
        passMark,
        status,
      };
    });

    return {
      courses,
      summary: {
        rankingScope: 'Grade',
        passMark: policy.passMark,
        semester1: rankAmong((id) => semesterAverage(id, 'Semester 1')),
        semester2: rankAmong((id) => semesterAverage(id, 'Semester 2')),
        yearly: rankAmong((id) => yearlyAverage(id)),
      },
    };
  }

  /** Years, grades and sections named by a set of enrollments. */
  private async enrollmentContext(enrollments: EnrollmentRow[]) {
    const [years, grades, sections] = await Promise.all([
      this.prisma.academicYear.findMany({
        where: { id: { in: enrollments.map((e) => e.academicYearId) } },
        select: { id: true, code: true, name: true, status: true, startDate: true },
      }),
      this.prisma.grade.findMany({
        where: { id: { in: enrollments.map((e) => e.gradeId) } },
        select: { id: true, name: true, gradeNumber: true },
      }),
      this.prisma.section.findMany({
        where: { id: { in: enrollments.map((e) => e.sectionId).filter(Boolean) as string[] } },
        select: { id: true, name: true },
      }),
    ]);
    return {
      year: new Map(years.map((y) => [y.id, y])),
      grade: new Map(grades.map((g) => [g.id, g])),
      section: new Map(sections.map((s) => [s.id, s])),
    };
  }
  /** Registered Courses for the student's current (active) enrollment, with approved marks only. */
  async getRegisteredCourses(studentId: string, loaded?: StudentEnrollments) {
    const student = loaded ?? (await this.loadStudent(studentId));
    const enrollment = student.enrollments.find((e) => ACTIVE_ENROLLMENT.includes(e.status)) ?? null;
    if (!enrollment) {
      return { studentId, enrollment: null, courses: [], summary: null };
    }
    const [ctx, report] = await Promise.all([
      this.enrollmentContext([enrollment]),
      this.buildEnrollmentReport(enrollment, this.loadPolicy()),
    ]);
    const year = ctx.year.get(enrollment.academicYearId);
    const grade = ctx.grade.get(enrollment.gradeId);
    return {
      studentId,
      enrollment: {
        id: enrollment.id,
        academicYearId: enrollment.academicYearId,
        academicYear: year?.name || year?.code || null,
        gradeId: enrollment.gradeId,
        gradeName: grade?.name ?? null,
        sectionId: enrollment.sectionId,
        sectionName: enrollment.sectionId ? ctx.section.get(enrollment.sectionId)?.name ?? null : null,
        status: enrollment.status,
        pathway: enrollment.pathway,
      },
      courses: report.courses.map((c) => ({
        ...c,
        gradeName: grade?.name ?? null,
        academicYear: year?.name || year?.code || null,
      })),
      summary: report.summary,
    };
  }

  /**
   * One semester's published results for a student (the Results page):
   *   - each registered/published course with Test, Assignment, Final Examination (/60) and Total;
   *   - a summary (subjects, marks obtained, maximum, average) and ONE overall semester rank.
   *
   * Only current Registrar publications count (the Teacher → Department Head → Head of Grade → Registrar
   * chain ends there). Course total = the published final score, which under the marking policy is
   * exactly Test + Assignment + Final. The rank compares the semester average with every student of the
   * same grade and academic year whose results for that semester are complete; equal averages share a
   * rank (1, 2, 2, 4). No course ranks, no letter grades.
   */
  async getSemesterResults(
    studentId: string,
    opts: { academicYearId?: string; semester?: string } = {},
    loaded?: StudentEnrollments,
  ) {
    const student = loaded ?? (await this.loadStudent(studentId));
    const relevant = student.enrollments.filter((e) => COHORT_ENROLLMENT.includes(e.status));
    const enrollments = relevant.length > 0 ? relevant : student.enrollments;

    const requested = String(opts.semester ?? '').trim();
    const requestedSemester: Semester | null =
      requested === '1' || /semester\s*1$/i.test(requested) ? 'Semester 1'
        : requested === '2' || /semester\s*2$/i.test(requested) ? 'Semester 2'
          : null;
    if (requested && !requestedSemester) throw Errors.validation('semester must be 1 or 2.');

    const enrollment =
      (opts.academicYearId && enrollments.find((e) => e.academicYearId === opts.academicYearId)) ||
      enrollments.find((e) => ACTIVE_ENROLLMENT.includes(e.status)) ||
      enrollments[0];
    if (opts.academicYearId && enrollment && enrollment.academicYearId !== opts.academicYearId) {
      throw Errors.notFound('The student has no enrollment in that academic year.');
    }

    // Everything that depends only on the selected enrollment runs in one round trip.
    const [years, grades, terms, publications, cohort, section, externalRecords, ownPublished, ownRegs] = await Promise.all([
      this.prisma.academicYear.findMany({
        where: { id: { in: enrollments.map((e) => e.academicYearId) } },
        select: { id: true, code: true, name: true, startDate: true },
      }),
      this.prisma.grade.findMany({
        where: { id: { in: enrollments.map((e) => e.gradeId) } },
        select: { id: true, name: true },
      }),
      enrollment
        ? this.prisma.term.findMany({
          where: { academicYearId: enrollment.academicYearId },
          select: { id: true, name: true, sequenceNo: true },
        })
        : Promise.resolve([]),
      // Current (Registrar-published) publications for the enrollment's year and grade.
      enrollment
        ? this.prisma.resultPublication.findMany({
          where: {
            isCurrent: true,
            gradeId: enrollment.gradeId,
            examination: { academicYearId: enrollment.academicYearId },
          },
          select: { id: true, examinationId: true, examination: { select: { termId: true } } },
        })
        : Promise.resolve([]),
      enrollment
        ? this.prisma.studentEnrollment.findMany({
          where: {
            academicYearId: enrollment.academicYearId,
            gradeId: enrollment.gradeId,
            status: { in: COHORT_ENROLLMENT },
          },
          select: { id: true },
        })
        : Promise.resolve([]),
      enrollment?.sectionId
        ? this.prisma.section.findUnique({ where: { id: enrollment.sectionId }, select: { name: true } })
        : Promise.resolve(null),
      enrollment && typeof (this.prisma as any).studentAcademicRecord?.findMany === 'function'
        ? this.prisma.studentAcademicRecord.findMany({
          where: {
            studentId,
            sourceType: { in: [...EXTERNAL_RECORD_SOURCES] },
            semester: { in: ['Semester 1', 'Semester 2'] },
          },
          select: { academicYearId: true, academicYear: true, gradeId: true, grade: true, semester: true, schoolName: true, subjectsJson: true },
          take: 100,
        })
        : Promise.resolve([]),
      // The student's own published rows and registrations of the year (both semesters: the default one depends on them).
      enrollment
        ? this.prisma.publishedResult.findMany({
          where: {
            studentEnrollmentId: enrollment.id,
            resultPublication: {
              isCurrent: true,
              gradeId: enrollment.gradeId,
              examination: { academicYearId: enrollment.academicYearId },
            },
          },
          select: { subjectId: true, finalScore: true, componentSnapshotJson: true, resultPublicationId: true, publishedAt: true },
        })
        : Promise.resolve([]),
      enrollment
        ? this.prisma.studentCourseRegistration.findMany({
          where: { studentEnrollmentId: enrollment.id, status: { not: 'Dropped' } },
          select: { subjectId: true, semester: true },
          take: 500,
        })
        : Promise.resolve([]),
    ]);
    const yearById = new Map(years.map((y) => [y.id, y]));
    const gradeById = new Map(grades.map((g) => [g.id, g]));
    const options = enrollments
      .map((e) => ({
        academicYearId: e.academicYearId,
        academicYear: yearById.get(e.academicYearId)?.name || yearById.get(e.academicYearId)?.code || '',
        gradeName: gradeById.get(e.gradeId)?.name ?? null,
        isCurrent: ACTIVE_ENROLLMENT.includes(e.status),
        sortKey: yearById.get(e.academicYearId)?.startDate?.getTime() ?? 0,
      }))
      .sort((a, b) => b.sortKey - a.sortKey)
      .map(({ sortKey: _s, ...o }) => o);

    if (!enrollment) {
      return { studentId, options, selection: null, summary: null, courses: [] };
    }

    const pubSemester = new Map<string, Semester>();
    for (const p of publications) {
      const term = terms.find((t) => t.id === p.examination.termId);
      const s = semesterForTerm(term);
      if (s) pubSemester.set(p.id, s);
    }

    const cohortIds = [...new Set([enrollment.id, ...cohort.map((c) => c.id)])];

    // Without an explicit choice: the latest semester with published results for this student, else Semester 1.
    let semester: Semester = requestedSemester ?? 'Semester 1';
    if (!requestedSemester && ownPublished.some((r) => pubSemester.get(r.resultPublicationId) === 'Semester 2')) {
      semester = 'Semester 2';
    }
    const semesterPubIds = [...pubSemester.entries()].filter(([, s]) => s === semester).map(([id]) => id);
    // A section re-publication and an older grade-wide publication of the same examination can both be
    // current: per examination only the newest published row counts (never an average of the two).
    const examOfPub = new Map(publications.map((p) => [p.id, p.examinationId]));

    const ownResults = ownPublished.filter((r) => pubSemester.get(r.resultPublicationId) === semester);
    const semesterRecords = externalRecords.filter((r) => r.semester === semester);
    // Every subject the table can name: registered, published, or in a previous-school record of the semester.
    const nameableSubjectIds = [
      ...new Set([
        ...ownRegs.filter((r) => r.semester === semester).map((r) => r.subjectId),
        ...ownResults.map((r) => r.subjectId),
        ...semesterRecords.flatMap((r) => (Array.isArray(r.subjectsJson) ? (r.subjectsJson as Array<Record<string, unknown>>) : []))
          .map((s) => s?.subjectId)
          .filter((id): id is string => typeof id === 'string' && UUID_RE.test(id)),
      ]),
    ];

    const [cohortResults, cohortRegs, namedSubjects] = await Promise.all([
      semesterPubIds.length
        ? this.prisma.publishedResult.findMany({
          where: { studentEnrollmentId: { in: cohortIds }, resultPublicationId: { in: semesterPubIds } },
          select: { studentEnrollmentId: true, subjectId: true, finalScore: true, resultPublicationId: true, publishedAt: true },
        })
        : Promise.resolve([]),

      this.prisma.studentCourseRegistration.findMany({
        where: { studentEnrollmentId: { in: cohortIds }, semester, status: { not: 'Dropped' } },
        select: { studentEnrollmentId: true, subjectId: true },
      }),
      nameableSubjectIds.length
        ? this.prisma.subject.findMany({ where: { id: { in: nameableSubjectIds } }, select: { id: true, code: true, name: true } })
        : Promise.resolve([]),
    ]);

    // Course total per (enrollment, subject): latest row per publication, mean across the semester's examinations.
    const totals = new Map<string, Map<string, number>>();
    {
      const latest = new Map<string, (typeof cohortResults)[number]>();
      for (const r of cohortResults) {
        const k = `${r.studentEnrollmentId}|${r.subjectId}|${examOfPub.get(r.resultPublicationId) ?? r.resultPublicationId}`;
        const prev = latest.get(k);
        if (!prev || prev.publishedAt < r.publishedAt) latest.set(k, r);
      }
      const acc = new Map<string, number[]>();
      for (const r of latest.values()) {
        const k = `${r.studentEnrollmentId}|${r.subjectId}`;
        acc.set(k, [...(acc.get(k) ?? []), Number(r.finalScore)]);
      }
      for (const [k, scores] of acc) {
        const [e, s] = k.split('|') as [string, string];
        const m = totals.get(e) ?? new Map<string, number>();
        m.set(s, mean(scores)!);
        totals.set(e, m);
      }
    }
    const registered = new Map<string, Set<string>>();
    for (const r of cohortRegs) {
      const set = registered.get(r.studentEnrollmentId) ?? new Set<string>();
      set.add(r.subjectId);
      registered.set(r.studentEnrollmentId, set);
    }
    // A semester is complete when every registered course has a published total (or, without
    // registrations, when anything is published). Only complete semesters are averaged and ranked.
    const semesterAverage = (enrollmentId: string): number | null => {
      const subjectTotals = totals.get(enrollmentId);
      if (!subjectTotals || subjectTotals.size === 0) return null;
      const expected = registered.get(enrollmentId);
      if (expected && [...expected].some((s) => !subjectTotals.has(s))) return null;
      return mean([...subjectTotals.values()]);
    };
    const averages = new Map<string, number>();
    for (const id of cohortIds) {
      const avg = semesterAverage(id);
      if (avg !== null) averages.set(id, avg);
    }
    const ranks = competitionRanks(averages);
    // The rank is final only when every student of the grade with registered courses has complete results.
    const cohortWithCourses = cohortIds.filter((id) => (registered.get(id)?.size ?? 0) > 0);
    const rankIsFinal = cohortWithCourses.length > 0 && cohortWithCourses.every((id) => averages.has(id));

    // The student's own rows: components from the published snapshot.
    const own = new Map<string, { test: number[]; assignment: number[]; final: number[]; max: number[]; consistent: boolean }>();
    {
      const latest = new Map<string, (typeof ownResults)[number]>();
      for (const r of ownResults) {
        const k = `${r.subjectId}|${examOfPub.get(r.resultPublicationId) ?? r.resultPublicationId}`;
        const prev = latest.get(k);
        if (!prev || prev.publishedAt < r.publishedAt) latest.set(k, r);
      }
      for (const r of latest.values()) {
        const entry = own.get(r.subjectId) ?? { test: [], assignment: [], final: [], max: [], consistent: true };
        const parts = r.componentSnapshotJson && typeof r.componentSnapshotJson === 'object'
          ? Object.values(r.componentSnapshotJson as Record<string, any>)
          : [];
        let rawSum = 0;
        let maxSum = 0;
        const seen = { test: 0, assignment: 0, final: 0 } as Record<AssessmentCategory, number>;
        for (const p of parts) {
          const category = componentCategory(p?.name);
          const raw = Number(p?.rawScore);
          const max = Number(p?.maxScore);
          if (Number.isFinite(max)) maxSum += max;
          if (!category || !Number.isFinite(raw)) {
            entry.consistent = false;
            continue;
          }
          rawSum += raw;
          seen[category] += raw;
          if (Number.isFinite(Number(p?.weight)) && Math.abs(Number(p.weight) - max) > 0.001) entry.consistent = false;
        }
        entry.test.push(seen.test);
        entry.assignment.push(seen.assignment);
        entry.final.push(seen.final);
        entry.max.push(maxSum > 0 ? maxSum : COURSE_TOTAL_MAX);
        if (Math.abs(rawSum - Number(r.finalScore)) > 0.01) entry.consistent = false;
        own.set(r.subjectId, entry);
      }
    }

    const yearObj = yearById.get(enrollment.academicYearId);
    const gradeObj = gradeById.get(enrollment.gradeId);
    const yearKeysSet = new Set([yearObj?.name, yearObj?.code].filter(Boolean).map((y) => canonicalYearLabel(y!)));
    const gradeKey = gradeObj?.name ? canonicalGradeLabel(gradeObj.name) : '';
    const matchingExt = externalRecords.filter(
      (r) =>
        (r.academicYearId === enrollment.academicYearId || yearKeysSet.has(canonicalYearLabel(r.academicYear))) &&
        (r.gradeId === enrollment.gradeId || (gradeKey && canonicalGradeLabel(r.grade) === gradeKey)),
    );
    const extBySem = new Map<Semester, (typeof matchingExt)[number]>();
    for (const r of matchingExt) {
      if (r.semester === 'Semester 1' || r.semester === 'Semester 2') extBySem.set(r.semester, r);
    }

    const ownTotals = totals.get(enrollment.id) ?? new Map<string, number>();
    const activeExt = extBySem.get(semester) ?? null;
    const extBySubjectId = new Map<string, { score: number; maxMarks: number; subjectName: string; subjectCode: string }>();
    const extBySubjectName = new Map<string, { score: number; maxMarks: number; subjectName: string; subjectCode: string; subjectId: string | null }>();
    if (activeExt && Array.isArray(activeExt.subjectsJson)) {
      for (const s of activeExt.subjectsJson as Array<Record<string, unknown>>) {
        const sc = Number(s.score);
        if (!Number.isFinite(sc)) continue;
        const maxM = Number(s.maxMarks ?? COURSE_TOTAL_MAX);
        const item = {
          score: sc,
          maxMarks: Number.isFinite(maxM) && maxM > 0 ? maxM : COURSE_TOTAL_MAX,
          subjectName: String(s.subjectName ?? 'Subject'),
          subjectCode: String(s.subjectCode ?? ''),
        };
        if (typeof s.subjectId === 'string' && s.subjectId) extBySubjectId.set(s.subjectId, item);
        const nm = item.subjectName.trim().toLowerCase();
        if (nm) extBySubjectName.set(nm, { ...item, subjectId: typeof s.subjectId === 'string' ? s.subjectId : null });
      }
    }

    const subjectIds = [
      ...new Set([
        ...(registered.get(enrollment.id) ?? []),
        ...ownTotals.keys(),
        ...extBySubjectId.keys(),
      ]),
    ];
    const subjectById = new Map(namedSubjects.map((s) => [s.id, s]));
    const isS2AdmitExt = Number((enrollment as any).admissionSemester ?? 0) >= 2 && semester === 'Semester 1';

    const courses = subjectIds
      .map((id) => {
        const subject = subjectById.get(id);
        const parts = own.get(id);
        const total = ownTotals.get(id);
        const ext =
          extBySubjectId.get(id) ??
          (subject?.name ? extBySubjectName.get(subject.name.trim().toLowerCase()) : undefined);
        const useExt = Boolean(ext && (total === undefined || isS2AdmitExt));
        if (useExt && ext) {
          return {
            subjectId: id,
            courseCode: subject?.code ?? ext.subjectCode ?? '',
            subjectName: subject?.name ?? ext.subjectName ?? 'Unknown subject',
            published: true,
            previousSchool: true,
            schoolName: activeExt?.schoolName ?? null,
            test: null,
            assignment: null,
            finalExam: null,
            finalExamMax: FINAL_EXAM_MAX,
            total: ext.score,
            maxTotal: ext.maxMarks,
            componentsMatchTotal: true,
          };
        }
        const published = total !== undefined;
        return {
          subjectId: id,
          courseCode: subject?.code ?? '',
          subjectName: subject?.name ?? 'Unknown subject',
          published,
          test: published && parts ? mean(parts.test) : null,
          assignment: published && parts ? mean(parts.assignment) : null,
          finalExam: published && parts ? mean(parts.final) : null,
          finalExamMax: FINAL_EXAM_MAX,
          total: published ? total! : null,
          maxTotal: parts ? mean(parts.max)! : COURSE_TOTAL_MAX,
          componentsMatchTotal: parts ? parts.consistent : true,
        };
      })
      .sort((a, b) => a.subjectName.localeCompare(b.subjectName))
      .map((c, i) => ({ no: i + 1, ...c }));

    const includesPrevious = courses.some((c: any) => c.previousSchool);
    const publishedCourses = courses.filter((c) => c.published);
    const totalObtained = round2(publishedCourses.reduce((s, c) => s + (c.total ?? 0), 0));
    const maxPossible = round2(publishedCourses.reduce((s, c) => s + c.maxTotal, 0));
    const ownAverage = includesPrevious
      ? (maxPossible > 0 && publishedCourses.length === courses.length ? round2((totalObtained / maxPossible) * 100) : null)
      : (averages.get(enrollment.id) ?? null);
    const year = yearById.get(enrollment.academicYearId);

    return {
      studentId,
      options,
      selection: {
        academicYearId: enrollment.academicYearId,
        academicYear: year?.name || year?.code || '',
        gradeName: gradeById.get(enrollment.gradeId)?.name ?? null,
        sectionName: section?.name ?? null,
        semester,
        semesters: (['Semester 1', 'Semester 2'] as Semester[]).map((s) => ({
          semester: s,
          hasPublishedResults: [...pubSemester.values()].includes(s) || extBySem.has(s),
          hasPreviousSchool: extBySem.has(s),
        })),
      },
      summary: {
        academicYear: year?.name || year?.code || '',
        semester,
        totalSubjects: courses.length,
        publishedSubjects: publishedCourses.length,
        /** Published = every registered course published by the Registrar; PreviousSchool = transfer history; Partly = some; NotPublished = none. */
        publicationStatus:
          includesPrevious && courses.length > 0 && courses.every((c: any) => c.previousSchool)
            ? ('PreviousSchool' as const)
            : courses.length > 0 && publishedCourses.length === courses.length
              ? ('Published' as const)
              : publishedCourses.length > 0
                ? ('PartlyPublished' as const)
                : ('NotPublished' as const),
        schoolName: includesPrevious ? activeExt?.schoolName ?? null : null,
        totalMarksObtained: publishedCourses.length ? totalObtained : null,
        maximumPossibleMarks: publishedCourses.length ? maxPossible : null,
        semesterAverage: ownAverage,
        isComplete: ownAverage !== null,
        overallRank: includesPrevious ? null : (ranks.get(enrollment.id) ?? null),
        rankedStudents: averages.size,
        /** False while some students of the grade still have unpublished courses: the rank may still change. */
        rankIsFinal,
        rankingScope: 'Grade' as const,
      },
      courses,
    };
  }

  /**
   * Academic History: earlier MAFED years from approved results, Registrar-recorded report cards for
   * years without published results, and external records (transfer report cards, Grade 8 Ministry
   * examination) exactly as entered with their school and year. The current year is excluded: it is
   * shown in Registered Courses.
   */
  async getAcademicHistory(studentId: string, loaded?: StudentEnrollments) {
    const student = loaded ?? (await this.loadStudent(studentId));
    const current = student.enrollments.find((e) => ACTIVE_ENROLLMENT.includes(e.status)) ?? null;
    const pastEnrollments = student.enrollments.filter((e) => e.id !== current?.id);
    const policy = this.loadPolicy();
    // Independent reads run together (each is a round trip to the database).
    const [ctx, records, plan, pastReports] = await Promise.all([
      this.enrollmentContext(student.enrollments),
      this.prisma.studentAcademicRecord.findMany({
        where: { studentId },
        orderBy: [{ academicYear: 'desc' }, { grade: 'desc' }, { semester: 'asc' }],
      }),
      computePreviousHistoryPlan(this.prisma, studentId, student.enrollments),
      Promise.all(pastEnrollments.map((enrollment) => this.buildEnrollmentReport(enrollment, policy))),
      policy,
    ]);
    const entries: any[] = [];
    const coveredYearGrade = new Set<string>();
    const yearKeys = (y?: { code: string; name: string } | null) =>
      y ? [y.code, y.name].filter(Boolean).map((v) => v.trim().toLowerCase()) : [];

    // 1) Previous MAFED years from approved (published) results.

    for (const [i, enrollment] of pastEnrollments.entries()) {
      const report = pastReports[i]!;
      const hasApproved = report.courses.some((c) => c.semester1 !== null || c.semester2 !== null);
      if (!hasApproved) continue;
      const year = ctx.year.get(enrollment.academicYearId);
      const grade = ctx.grade.get(enrollment.gradeId);
      for (const k of yearKeys(year)) coveredYearGrade.add(`${k}|${(grade?.name || '').toLowerCase()}`);
      entries.push({
        key: `enrollment:${enrollment.id}`,
        origin: 'MAFED',
        sourceType: 'MAFED',
        sourceLabel: 'MAFED Academy — approved results',
        schoolName: 'MAFED Academy',
        academicYear: year?.name || year?.code || '',
        sortKey: year?.startDate ? new Date(year.startDate).getTime() : 0,
        gradeName: grade?.name ?? '',
        gradeNumber: grade?.gradeNumber ?? null,
        sectionName: enrollment.sectionId ? ctx.section.get(enrollment.sectionId)?.name ?? null : null,
        subjects: report.courses.map((c) => ({
          subjectName: c.subjectName,
          courseCode: c.courseCode,
          semester1: c.semester1,
          semester2: c.semester2,
          yearlyAverage: c.yearlyAverage,
          rank: null, // no subject ranks
          maxMarks: c.maxMarks,
        })),
        semester1: { average: report.summary.semester1.value, rank: report.summary.semester1.rank, cohortSize: report.summary.semester1.cohortSize },
        semester2: { average: report.summary.semester2.value, rank: report.summary.semester2.rank, cohortSize: report.summary.semester2.cohortSize },
        yearly: { average: report.summary.yearly.value, rank: report.summary.yearly.rank, cohortSize: report.summary.yearly.cohortSize },
        promotionStatus: null,
      });
    }

    // 2) Recorded report cards (student_academic_record).
    const currentYear = current ? ctx.year.get(current.academicYearId) : null;
    const currentYearKeys = new Set(yearKeys(currentYear));
    const grouped = new Map<string, typeof records>();
    for (const r of records) {
      // Older duplicate Ministry records kept only for audit are not part of the history.
      if (r.sourceType === 'SupersededMinistryExam') continue;
      const external = EXTERNAL_RECORD_SOURCES.has(r.sourceType);
      const yearKey = r.academicYear.trim().toLowerCase();
      // MAFED-sourced records never duplicate approved results, and the current year lives in Registered Courses.
      if (!external && (coveredYearGrade.has(`${yearKey}|${r.grade.toLowerCase()}`) || currentYearKeys.has(yearKey))) continue;
      // One card per year and grade (spellings such as "2024/2025" and "2024-2025" are the same year);
      // the Grade 8 Ministry examination is always one card of its own.
      const key =
        r.semester === MINISTRY_EXAM_TERM || r.sourceType === 'MinistryExam'
          ? 'ministry'
          : `${external ? 'external' : r.sourceType}|${canonicalYearLabel(r.academicYear)}|${canonicalGradeLabel(r.grade)}`;
      grouped.set(key, [...(grouped.get(key) ?? []), r]);
    }
    for (const [key, group] of grouped) {
      const first = group[0]!;
      const s1 = group.find((r) => r.semester === 'Semester 1');
      const s2 = group.find((r) => r.semester === 'Semester 2');
      const ministry = group.find((r) => r.semester === MINISTRY_EXAM_TERM);
      const subjectsOf = (r?: (typeof records)[number]) => (Array.isArray(r?.subjectsJson) ? (r!.subjectsJson as any[]) : []);
      const subjectMap = new Map<string, any>();
      const put = (s: any, field: 'semester1' | 'semester2' | 'score') => {
        // Linked by course id when the record has one (history chosen from course storage), else by name.
        const k = s.subjectId ? `id:${s.subjectId}` : String(s.subjectName || '').trim().toLowerCase();
        if (!k) return;
        const row = subjectMap.get(k) ?? {
          subjectId: s.subjectId ?? null,
          subjectName: s.subjectName,
          courseCode: s.subjectCode ?? null,
          semester1: null,
          semester2: null,
          score: null,
          yearlyAverage: null,
          rank: null,
          maxMarks: Number(s.maxMarks || 100),
        };
        row[field] = s.score !== undefined && s.score !== null ? Number(s.score) : null;
        if (s.yearlyAverage !== undefined && s.yearlyAverage !== null) row.yearlyAverage = Number(s.yearlyAverage);
        // Subject ranks are not shown (one overall semester rank only).
        subjectMap.set(k, row);
      };
      subjectsOf(s1).forEach((s) => put(s, 'semester1'));
      subjectsOf(s2).forEach((s) => put(s, 'semester2'));
      subjectsOf(ministry).forEach((s) => put(s, 'score'));
      for (const row of subjectMap.values()) {
        // Yearly average: as printed on the report card, else the mean of both entered semesters.
        if (row.yearlyAverage === null && row.semester1 !== null && row.semester2 !== null) {
          row.yearlyAverage = round2((row.semester1 + row.semester2) / 2);
        }
      }
      const yearRecord = s1 ?? s2 ?? first;
      const label: Record<string, string> = {
        MinistryExam: 'Grade 8 Ministry examination',
        TransferHistorical: 'Transfer — previous school report card',
        Transfer: 'Transfer — previous school report card',
        DirectEntry: 'Registrar entry — previous school report card',
        ExcelImport: 'Imported report card',
        MAFED: 'MAFED Academy — Registrar-recorded report card',
      };
      entries.push({
        key: `records:${key}`,
        origin: EXTERNAL_RECORD_SOURCES.has(first.sourceType) ? 'External' : 'MAFED',
        sourceType: first.sourceType,
        sourceLabel: label[first.sourceType] ?? first.sourceType,
        schoolName: first.schoolName || null,
        academicYear: canonicalYearLabel(first.academicYear),
        sortKey: Number((first.academicYear.match(/\d{4}/) ?? ['0'])[0]),
        gradeName: canonicalGradeLabel(first.grade),
        gradeNumber: Number((first.grade.match(/\d+/) ?? ['0'])[0]) || null,
        sectionName: first.sectionName,
        isMinistryExam: Boolean(ministry),
        // A Ministry record is one score; per-subject rows are shown only for report cards.
        subjects: ministry ? [] : [...subjectMap.values()],
        semester1: s1 ? { average: Number(s1.averageMarks ?? 0), rank: s1.semesterRank, cohortSize: null } : null,
        semester2: s2 ? { average: Number(s2.averageMarks ?? 0), rank: s2.semesterRank, cohortSize: null } : null,
        recordIds: group.map((r) => r.id),
        ministry: ministry
          ? {
            /** The one national score (null on older records entered per subject: the Registrar re-enters it). */
            score: ministry.ministryScore !== null && ministry.ministryScore !== undefined ? Number(ministry.ministryScore) : null,
            maxScore: Number(ministry.ministryMaxScore ?? 100),
            legacySubjectAverage:
              ministry.ministryScore === null && Array.isArray(ministry.subjectsJson) && (ministry.subjectsJson as any[]).length > 0
                ? Number(ministry.averageMarks ?? 0)
                : null,
            total: Number(ministry.totalMarks ?? 0),
            maxTotal: Number(ministry.maxTotalMarks ?? 0),
            average: Number(ministry.averageMarks ?? 0),
            rank: ministry.semesterRank,
          }
          : null,
        yearly: ministry && !s1 && !s2
          ? null
          : {
            average: yearRecord.annualAverage !== null && yearRecord.annualAverage !== undefined ? Number(yearRecord.annualAverage) : null,
            rank: yearRecord.overallRank ?? null,
            cohortSize: null,
          },
        promotionStatus: yearRecord.promotionStatus ?? null,
      });
    }

    entries.sort((a, b) => (b.gradeNumber ?? 0) - (a.gradeNumber ?? 0) || b.sortKey - a.sortKey);
    const firstEnrollment = student.enrollments.at(-1);
    const requirements = this.historyRequirements(firstEnrollment, firstEnrollment && ctx.grade.get(firstEnrollment.gradeId), records);
    // Second-semester admission: the admission grade's Semester 1 comes from the previous school.
    const s1Slot = plan.slots.find((x) => x.kind === 'ReportCard' && x.gradeNumber === plan.entryGrade && x.fixedAcademicYear);
    if (s1Slot) {
      requirements.items.push({
        key: s1Slot.key,
        label: `${s1Slot.gradeName} Semester 1 report card (joined MAFED in Semester 2)`,
        required: true,
        satisfied: s1Slot.saved,
      });
    }
    return { studentId, entries, requirements, plan };
  }

  /**
   * Everything an official transcript prints: who the student is, every MAFED year with published results (marks
   * out of 100, semester and annual averages, the annual decision) and the verified records of earlier schools,
   * kept apart. Marks that are not published never appear.
   */
  async getTranscript(studentIdOrCode: string) {
    const student = await this.prisma.student.findFirst({
      where: UUID_RE.test(studentIdOrCode) ? { id: studentIdOrCode } : { studentCode: studentIdOrCode },
      select: {
        id: true,
        studentCode: true,
        currentLifecycleStatus: true,
        person: { select: { firstName: true, middleName: true, lastName: true, gender: true, dateOfBirth: true } },
        enrollments: { orderBy: { enrolledAt: 'desc' }, select: ENROLLMENT_SELECT },
      },
    });
    if (!student) throw Errors.notFound('Student not found.');
    const enrollments = student.enrollments.filter((e) => e.status !== 'Pending');
    const policy = this.loadPolicy();
    const [ctx, reports, decisions, history] = await Promise.all([
      this.enrollmentContext(enrollments),
      Promise.all(enrollments.map((e) => this.buildEnrollmentReport(e, policy))),
      this.prisma.annualAcademicDecision.findMany({
        where: { studentEnrollmentId: { in: enrollments.map((e) => e.id) } },
        select: { studentEnrollmentId: true, decisionOutcome: true, progressionStatus: true, supplementaryApplied: true, overallAnnualAverage: true },
      }),
      this.getAcademicHistory(student.id, student),
    ]);
    const pct = (value: number | null, max: number) => (value === null ? null : round2(max > 0 ? (value / max) * 100 : value));
    const years = enrollments
      .map((e, i) => {
        const report = reports[i]!;
        const year = ctx.year.get(e.academicYearId);
        const decision = decisions.find((d) => d.studentEnrollmentId === e.id);
        const subjects = report.courses.map((c) => ({
          name: c.subjectName as string,
          code: c.courseCode as string,
          semester1: pct(c.semester1, c.maxMarks),
          semester2: pct(c.semester2, c.maxMarks),
          final: pct(c.yearlyAverage, c.maxMarks),
        }));
        const complete = report.summary.yearly.value !== null;
        return {
          enrollmentId: e.id,
          academicYear: year?.name || year?.code || '',
          startsAt: year?.startDate ? new Date(year.startDate).getTime() : 0,
          grade: ctx.grade.get(e.gradeId)?.name ?? '',
          section: e.sectionId ? ctx.section.get(e.sectionId)?.name ?? null : null,
          enrollmentStatus: e.status,
          subjects,
          published: subjects.some((x) => x.semester1 !== null || x.semester2 !== null),
          complete,
          semester1Average: report.summary.semester1.value,
          semester2Average: report.summary.semester2.value,
          annualAverage: complete ? report.summary.yearly.value : null,
          annualTotal: complete ? round2(subjects.reduce((sum, x) => sum + (x.final ?? 0), 0)) : null,
          annualMaximum: subjects.length * 100,
          rank: complete ? { position: report.summary.yearly.rank, of: report.summary.yearly.cohortSize } : null,
          outcome: decision?.decisionOutcome ?? 'Pending',
          promotion: decision?.progressionStatus ?? 'None',
          supplementaryApplied: decision?.supplementaryApplied ?? false,
        };
      })
      .sort((a, b) => a.startsAt - b.startsAt);
    const printed = years.filter((y) => y.published);
    const finished = printed.filter((y) => y.annualAverage !== null);
    return {
      student: {
        id: student.id,
        studentCode: student.studentCode,
        fullName: [student.person.firstName, student.person.middleName, student.person.lastName].filter(Boolean).join(' '),
        gender: student.person.gender,
        dateOfBirth: student.person.dateOfBirth ? new Date(student.person.dateOfBirth).toISOString().slice(0, 10) : null,
        status: student.currentLifecycleStatus,
      },
      years: printed,
      /** Years without any published result: named so that a gap on the transcript is explained, never filled. */
      yearsWithoutResults: years.filter((y) => !y.published).map((y) => ({ academicYear: y.academicYear, grade: y.grade })),
      previousSchools: history.entries.filter((e) => e.origin === 'External'),
      overall: { completedYears: finished.length, average: finished.length ? round2(mean(finished.map((y) => y.annualAverage!))!) : null },
      passMark: (await policy).passMark,
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Which previous academic records the student's admission needs, by entry grade and pathway:
   *  - entering Grade 9: the Grade 8 Ministry examination result (one score out of 100);
   *  - entering Grade 10–12 (transfer): the previous grade's Semester 1 and Semester 2 report cards from the
   *    previous school; the Grade 8 Ministry result is recorded when available.
   */
  private historyRequirements(
    first: { pathway: string } | undefined,
    grade: { gradeNumber: number } | undefined,
    records: Array<{ sourceType: string; grade: string; semester: string }>,
  ) {
    if (!first) return { entryGrade: null, pathway: null as string | null, items: [] as Array<{ key: string; label: string; required: boolean; satisfied: boolean }> };

    const entry = grade?.gradeNumber ?? null;
    const hasMinistry = records.some((r) => r.sourceType === 'MinistryExam');
    const reportFor = (g: number, sem: string) =>
      records.some(
        (r) => EXTERNAL_RECORD_SOURCES.has(r.sourceType) && r.sourceType !== 'MinistryExam' && canonicalGradeLabel(r.grade) === `Grade ${g}` && r.semester === sem,
      );
    const items: Array<{ key: string; label: string; required: boolean; satisfied: boolean }> = [];
    if (entry !== null) {
      items.push({
        key: 'ministry',
        label: 'Grade 8 Ministry examination result (one score out of 100)',
        required: entry === 9,
        satisfied: hasMinistry,
      });
      if (entry >= 10) {
        for (const sem of ['Semester 1', 'Semester 2']) {
          items.push({
            key: `grade${entry - 1}-${sem}`,
            label: `Grade ${entry - 1} ${sem} report card from the previous school`,
            required: true,
            satisfied: reportFor(entry - 1, sem),
          });
        }
      }
    }
    return { entryGrade: entry !== null ? `Grade ${entry}` : null, pathway: first.pathway, items };
  }
}
