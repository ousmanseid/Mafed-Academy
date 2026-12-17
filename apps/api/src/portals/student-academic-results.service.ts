import { Injectable } from '@nestjs/common';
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

type Semester = 'Semester 1' | 'Semester 2';
type RankingScope = 'Section' | 'Grade';

const STAFF_VIEWERS = new Set<string>([ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_04]);
const ACTIVE_ENROLLMENT = ['Active', 'Repeating'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function mean(values: number[]): number | null {
  return values.length > 0 ? round2(values.reduce((a, b) => a + b, 0) / values.length) : null;
}

/** Competition ranking ("1, 2, 2, 4"): equal values share a rank. */
export function competitionRanks(values: Map<string, number>): Map<string, number> {
  const sorted = [...values.entries()].sort((a, b) => b[1] - a[1]);
  const ranks = new Map<string, number>();
  sorted.forEach(([key, value], idx) => {
    const prev = idx > 0 ? sorted[idx - 1] : undefined;
    ranks.set(key, prev && Math.abs(prev[1] - value) < 1e-9 ? ranks.get(prev[0])! : idx + 1);
  });
  return ranks;
}

/**
 * The student's academic results as one connected view: each Registered Course (course_registration)
 * joined to the *current* published (Registrar-approved) results for the same enrollment, subject and
 * semester. Marks still in the Teacher → Department Head → Head of Grade → Registrar chain are never
 * shown. Yearly averages and ranks are derived from those approved results using configured rules.
 */
@Injectable()
export class StudentAcademicResultsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Resolves which student a session may read (students: self; parents: verified academic link). */
  async resolveStudentForSession(session: SmisSession, requestedStudentId?: string) {
    const requested = requestedStudentId?.trim() || undefined;
    if (session.actorCode === ActorCode.ACT_11) {
      const own = await this.prisma.student.findFirst({
        where: { person: { userAccount: { id: session.userId } } },
        select: { id: true, studentCode: true },
      });
      if (!own) throw Errors.notFound('No student record is linked to this account.');
      if (requested && requested !== own.id && requested !== own.studentCode) {
        throw Errors.forbidden('Students may only view their own academic records.');
      }
      return own.id;
    }
    if (session.actorCode === ActorCode.ACT_12) {
      const links = await this.prisma.parentStudentLink.findMany({
        where: {
          verificationStatus: 'Verified',
          isActive: true,
          academicAccess: true,
          guardian: { person: { userAccount: { id: session.userId } } },
        },
        select: { studentId: true, isPrimary: true, student: { select: { studentCode: true } } },
        orderBy: { isPrimary: 'desc' },
      });
      const match = requested
        ? links.find((l) => l.studentId === requested || l.student.studentCode === requested)
        : links[0];
      if (!match) {
        throw Errors.forbidden('Parents may only view academic records of verified linked children with academic access.');
      }
      return match.studentId;
    }
    if (STAFF_VIEWERS.has(session.actorCode)) {
      if (!requested) throw Errors.validation('studentId is required.');
      const student = await this.prisma.student.findFirst({
        where: UUID_RE.test(requested) ? { OR: [{ id: requested }, { studentCode: requested }] } : { studentCode: requested },
        select: { id: true },
      });
      if (!student) throw Errors.notFound(`Student '${requested}' not found.`);
      return student.id;
    }
    throw Errors.forbidden('Your role cannot view student academic records.');
  }

  private async loadPolicy(): Promise<{ rankingScope: RankingScope; passMark: number }> {
    const rows = await this.prisma.systemConfig.findMany({
      where: { key: { in: ['academics.ranking_scope', 'academics.pass_mark'] } },
    });
    const get = (k: string) => rows.find((r) => r.key === k)?.valueJson as unknown;
    const unwrap = (v: unknown) => (v && typeof v === 'object' && 'value' in (v as any) ? (v as any).value : v);
    const scope = String(unwrap(get('academics.ranking_scope')) ?? 'Section');
    const pass = Number(unwrap(get('academics.pass_mark')) ?? 50);
    return {
      rankingScope: scope.toLowerCase() === 'grade' ? 'Grade' : 'Section',
      passMark: Number.isFinite(pass) && pass > 0 && pass <= 100 ? pass : 50,
    };
  }

  /**
   * Approved marks per (enrollment, subject, semester) from current publications only. A semester with
   * several examinations uses their mean; a re-published (corrected) result supersedes the old one.
   */
  private async approvedMarks(enrollmentIds: string[]): Promise<ApprovedMark[]> {
    if (enrollmentIds.length === 0) return [];
    const rows = await this.prisma.publishedResult.findMany({
      where: { studentEnrollmentId: { in: enrollmentIds }, resultPublication: { isCurrent: true } },
      select: {
        studentEnrollmentId: true,
        subjectId: true,
        finalScore: true,
        publishedAt: true,
        resultPublication: { select: { examinationId: true } },
      },
    });
    if (rows.length === 0) return [];
    const examIds = [...new Set(rows.map((r) => r.resultPublication.examinationId))];
    const exams = await this.prisma.examination.findMany({
      where: { id: { in: examIds } },
      select: { id: true, termId: true },
    });
    const terms = await this.prisma.term.findMany({
      where: { id: { in: [...new Set(exams.map((e) => e.termId))] } },
      select: { id: true, name: true, sequenceNo: true },
    });
    const termSemester = new Map(terms.map((t) => [t.id, semesterForTerm(t)]));
    const examSemester = new Map(exams.map((e) => [e.id, termSemester.get(e.termId) ?? null]));

    // Latest current row per (enrollment, subject, exam).
    const latest = new Map<string, (typeof rows)[number]>();
    for (const r of rows) {
      const key = `${r.studentEnrollmentId}|${r.subjectId}|${r.resultPublication.examinationId}`;
      const prev = latest.get(key);
      if (!prev || prev.publishedAt < r.publishedAt) latest.set(key, r);
    }
    const perSemester = new Map<string, { m: Omit<ApprovedMark, 'score'>; scores: number[] }>();
    for (const r of latest.values()) {
      const semester = examSemester.get(r.resultPublication.examinationId);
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
    policy: { rankingScope: RankingScope; passMark: number },
  ) {
    const registrations = await this.prisma.studentCourseRegistration.findMany({
      where: { studentEnrollmentId: enrollment.id, status: { not: 'Dropped' } },
      include: { subject: { select: { id: true, code: true, name: true } } },
      orderBy: [{ subject: { name: 'asc' } }, { semester: 'asc' }],
    });

    // MAFED policy: one overall rank per semester among all students of the same grade and academic year
    // (never per section, never per subject).
    const cohortWhere: { academicYearId: string; gradeId: string; sectionId?: string } = {
      academicYearId: enrollment.academicYearId,
      gradeId: enrollment.gradeId,
    };
    const cohort = await this.prisma.studentEnrollment.findMany({
      where: { ...cohortWhere, status: { in: [...ACTIVE_ENROLLMENT, 'Completed'] } },
      select: { id: true },
    });
    const cohortIds = [...new Set([enrollment.id, ...cohort.map((c) => c.id)])];
    const marks = await this.approvedMarks(cohortIds);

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
    const cohortRegs = await this.prisma.studentCourseRegistration.findMany({
      where: { studentEnrollmentId: { in: cohortIds }, status: { not: 'Dropped' } },
      select: { studentEnrollmentId: true, subjectId: true, semester: true },
    });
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

    // Teachers per (section, subject).
    const sectionIds = [...new Set(registrations.map((r) => r.sectionId ?? enrollment.sectionId).filter(Boolean))] as string[];
    const assignments = sectionIds.length
      ? await this.prisma.teacherAssignment.findMany({
        where: {
          academicYearId: enrollment.academicYearId,
          sectionId: { in: sectionIds },
          subjectId: { in: registrations.map((r) => r.subjectId) },
          isActive: true,
        },
        select: {
          sectionId: true,
          subjectId: true,
          assignmentRole: true,
          employee: { select: { person: { select: { firstName: true, middleName: true, lastName: true } } } },
        },
      })
      : [];
    const teacherOf = (sectionId: string | null, subjectId: string) => {
      const list = assignments.filter((a) => a.sectionId === sectionId && a.subjectId === subjectId);
      const pick = list.find((a) => a.assignmentRole === 'Primary') ?? list[0];
      const p = pick?.employee.person;
      return p ? [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ') : null;
    };

    const curricula = await this.prisma.curriculum.findMany({
      where: { academicYearId: enrollment.academicYearId, gradeId: enrollment.gradeId },
      select: { subjectId: true, passingMark: true, sectionId: true },
    });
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
        rankingScope: cohortWhere.sectionId ? 'Section' : 'Grade',
        passMark: policy.passMark,
        semester1: rankAmong((id) => semesterAverage(id, 'Semester 1')),
        semester2: rankAmong((id) => semesterAverage(id, 'Semester 2')),
        yearly: rankAmong((id) => yearlyAverage(id)),
      },
    };
  }

  private async enrollmentContext(enrollmentIds: string[]) {
    const enrollments = await this.prisma.studentEnrollment.findMany({
      where: { id: { in: enrollmentIds } },
      select: { id: true, academicYearId: true, gradeId: true, sectionId: true, status: true, pathway: true },
    });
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
      enrollments,
      year: new Map(years.map((y) => [y.id, y])),
      grade: new Map(grades.map((g) => [g.id, g])),
      section: new Map(sections.map((s) => [s.id, s])),
    };
  }

  /** Registered Courses for the student's current (active) enrollment, with approved marks only. */
  async getRegisteredCourses(studentId: string) {
    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, studentCode: true, enrollments: { orderBy: { enrolledAt: 'desc' }, select: { id: true, status: true } } },
    });
    if (!student) throw Errors.notFound('Student not found.');
    const current = student.enrollments.find((e) => ACTIVE_ENROLLMENT.includes(e.status)) ?? null;
    if (!current) {
      return { studentId, enrollment: null, courses: [], summary: null };
    }
    const ctx = await this.enrollmentContext([current.id]);
    const enrollment = ctx.enrollments[0]!;
    const policy = await this.loadPolicy();
    const report = await this.buildEnrollmentReport(enrollment, policy);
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
  async getSemesterResults(studentId: string, opts: { academicYearId?: string; semester?: string } = {}) {
    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        enrollments: {
          orderBy: { enrolledAt: 'desc' },
          select: { id: true, status: true, academicYearId: true, gradeId: true, sectionId: true },
        },
      },
    });
    if (!student) throw Errors.notFound('Student not found.');

    const relevant = student.enrollments.filter((e) => [...ACTIVE_ENROLLMENT, 'Completed'].includes(e.status));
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
    const [years, grades, terms, publications, cohort, section] = await Promise.all([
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
            status: { in: [...ACTIVE_ENROLLMENT, 'Completed'] },
          },
          select: { id: true },
        })
        : Promise.resolve([]),
      enrollment?.sectionId
        ? this.prisma.section.findUnique({ where: { id: enrollment.sectionId }, select: { name: true } })
        : Promise.resolve(null),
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
    if (!requestedSemester && pubSemester.size > 0) {
      const ownPubs = await this.prisma.publishedResult.findMany({
        where: { studentEnrollmentId: enrollment.id, resultPublicationId: { in: [...pubSemester.keys()] } },
        select: { resultPublicationId: true },
        distinct: ['resultPublicationId'],
      });
      if (ownPubs.some((r) => pubSemester.get(r.resultPublicationId) === 'Semester 2')) semester = 'Semester 2';
    }
    const semesterPubIds = [...pubSemester.entries()].filter(([, s]) => s === semester).map(([id]) => id);
    // A section re-publication and an older grade-wide publication of the same examination can both be
    // current: per examination only the newest published row counts (never an average of the two).
    const examOfPub = new Map(publications.map((p) => [p.id, p.examinationId]));

    const [cohortResults, ownResults, cohortRegs] = await Promise.all([
      semesterPubIds.length
        ? this.prisma.publishedResult.findMany({
          where: { studentEnrollmentId: { in: cohortIds }, resultPublicationId: { in: semesterPubIds } },
          select: { studentEnrollmentId: true, subjectId: true, finalScore: true, resultPublicationId: true, publishedAt: true },
        })
        : Promise.resolve([]),
      semesterPubIds.length
        ? this.prisma.publishedResult.findMany({
          where: { studentEnrollmentId: enrollment.id, resultPublicationId: { in: semesterPubIds } },
          select: { subjectId: true, finalScore: true, componentSnapshotJson: true, resultPublicationId: true, publishedAt: true },
        })
        : Promise.resolve([]),
      this.prisma.studentCourseRegistration.findMany({
        where: { studentEnrollmentId: { in: cohortIds }, semester, status: { not: 'Dropped' } },
        select: { studentEnrollmentId: true, subjectId: true },
      }),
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

    const ownTotals = totals.get(enrollment.id) ?? new Map<string, number>();
    const subjectIds = [...new Set([...(registered.get(enrollment.id) ?? []), ...ownTotals.keys()])];
    const subjects = subjectIds.length
      ? await this.prisma.subject.findMany({ where: { id: { in: subjectIds } }, select: { id: true, code: true, name: true } })
      : [];
    const subjectById = new Map(subjects.map((s) => [s.id, s]));
    const courses = subjectIds
      .map((id) => {
        const subject = subjectById.get(id);
        const parts = own.get(id);
        const total = ownTotals.get(id);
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

    const publishedCourses = courses.filter((c) => c.published);
    const totalObtained = round2(publishedCourses.reduce((s, c) => s + (c.total ?? 0), 0));
    const maxPossible = round2(publishedCourses.reduce((s, c) => s + c.maxTotal, 0));
    const ownAverage = averages.get(enrollment.id) ?? null;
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
          hasPublishedResults: [...pubSemester.values()].includes(s),
        })),
      },
      summary: {
        academicYear: year?.name || year?.code || '',
        semester,
        totalSubjects: courses.length,
        publishedSubjects: publishedCourses.length,
        /** Published = every registered course published by the Registrar; Partly = some; NotPublished = none. */
        publicationStatus:
          courses.length > 0 && publishedCourses.length === courses.length
            ? ('Published' as const)
            : publishedCourses.length > 0
              ? ('PartlyPublished' as const)
              : ('NotPublished' as const),
        totalMarksObtained: publishedCourses.length ? totalObtained : null,
        maximumPossibleMarks: publishedCourses.length ? maxPossible : null,
        semesterAverage: ownAverage,
        isComplete: ownAverage !== null,
        overallRank: ranks.get(enrollment.id) ?? null,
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
  async getAcademicHistory(studentId: string) {
    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, enrollments: { orderBy: { enrolledAt: 'desc' }, select: { id: true, status: true } } },
    });
    if (!student) throw Errors.notFound('Student not found.');
    const current = student.enrollments.find((e) => ACTIVE_ENROLLMENT.includes(e.status)) ?? null;
    const pastEnrollmentIds = student.enrollments.filter((e) => e.id !== current?.id).map((e) => e.id);
    const ctx = await this.enrollmentContext(student.enrollments.map((e) => e.id));
    const policy = await this.loadPolicy();

    const entries: any[] = [];
    const coveredYearGrade = new Set<string>();
    const yearKeys = (y?: { code: string; name: string } | null) =>
      y ? [y.code, y.name].filter(Boolean).map((v) => v.trim().toLowerCase()) : [];

    // 1) Previous MAFED years from approved (published) results.
    for (const enrollment of ctx.enrollments.filter((e) => pastEnrollmentIds.includes(e.id))) {
      const report = await this.buildEnrollmentReport(enrollment, policy);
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
    const currentYear = current ? ctx.year.get(ctx.enrollments.find((e) => e.id === current.id)!.academicYearId) : null;
    const currentYearKeys = new Set(yearKeys(currentYear));
    const records = await this.prisma.studentAcademicRecord.findMany({
      where: { studentId },
      orderBy: [{ academicYear: 'desc' }, { grade: 'desc' }, { semester: 'asc' }],
    });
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
    const plan = await computePreviousHistoryPlan(this.prisma, studentId);
    const requirements = await this.historyRequirements(studentId, records);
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
   * Which previous academic records the student's admission needs, by entry grade and pathway:
   *  - entering Grade 9: the Grade 8 Ministry examination result (one score out of 100);
   *  - entering Grade 10–12 (transfer): the previous grade's Semester 1 and Semester 2 report cards from the
   *    previous school; the Grade 8 Ministry result is recorded when available.
   */
  private async historyRequirements(studentId: string, records: Array<{ sourceType: string; grade: string; semester: string }>) {
    const first = await this.prisma.studentEnrollment.findFirst({
      where: { studentId },
      orderBy: { enrolledAt: 'asc' },
      select: { pathway: true, gradeId: true },
    });
    if (!first) return { entryGrade: null, pathway: null as string | null, items: [] as Array<{ key: string; label: string; required: boolean; satisfied: boolean }> };
    const grade = await this.prisma.grade.findUnique({ where: { id: first.gradeId }, select: { gradeNumber: true, name: true } });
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
