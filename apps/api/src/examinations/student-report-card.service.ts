import { Injectable, Logger } from '@nestjs/common';
import { DEFAULT_PASSING_THRESHOLD, mean, rankCohort, resolveEffectivePassMark } from './academic-calculation.js';
import { semesterForTerm } from '../academics/course-enrollment.js';
import { PrismaService } from '../database/prisma.service.js';
import { GradeScaleService } from './grade-scale.service.js';
import { AttendanceAbsenceThresholdService } from '../attendance/attendance-absence-threshold.service.js';
import { Errors } from '@mafed/shared';

export interface SubjectReportEntry {
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  finalScore: number;
  maxScore: number;
  percentage: number;
  performanceLabel: string;
  isPassing: boolean;
}

/** Legacy payload shapes retained by domain callers and test doubles. */
interface LegacyEnrollmentContext {
  sectionId?: string | null;
  gradeId?: string;
  academicYearId?: string;
  section?: {
    name?: string;
    grade?: { name?: string } | null;
    academicYear?: { name?: string } | null;
  } | null;
  student: {
    id: string;
    studentCode?: string | null;
    studentIdNumber?: string | null;
    person: {
      firstName?: string | null;
      middleName?: string | null;
      lastName?: string | null;
      fatherName?: string | null;
      grandfatherName?: string | null;
      gender?: string | null;
    };
  };
}

interface LegacyPublishedResult {
  subject?: { name?: string; code?: string } | null;
}

export interface StudentReportCard {
  student: {
    id: string;
    studentCode: string;
    fullName: string;
    gender: string;
  };
  academic: {
    academicYearName: string;
    gradeName: string;
    sectionName: string;
    termName: string;
    examinationName: string;
  };
  subjects: SubjectReportEntry[];
  summary: {
    totalSubjects: number;
    passedSubjects: number;
    failedSubjects: number;
    totalScore: number;
    maxTotalScore: number;
    averageScore: number;
    averagePercentage: number;
    /** False when published results do not yet cover every registered course for the semester. */
    isComplete?: boolean;
    /** Null while the student's semester is incomplete (not every registered course has a published total). */
    sectionRank: number | null;
    totalStudentsInSection: number;
    isPromotedEligible: boolean;
  };
  attendance: {
    totalSessions: number;
    presentCount: number;
    absentCount: number;
    lateCount: number;
    attendanceRatePercentage: number;
  };
}

/**
 * Enterprise Student Academic Report Card Generation Service
 * Source Authority: MOD-08, UC-33, TC-036, FR-014, FR-017
 *
 * Rules:
 * - Only includes published_result records from isCurrent publications (P-8, TC-035, TC-036)
 * - Computes numerical totals, percentage average, and overall cohort ranking (no letter grades or per-subject ranks)
 * - Integrates term attendance totals (present, absent, late, attendance percentage)
 */
@Injectable()
export class StudentReportCardService {
  private readonly logger = new Logger(StudentReportCardService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gradeScale: GradeScaleService,
    private readonly thresholdService: AttendanceAbsenceThresholdService,
  ) { }

  /**
   * Generate official academic report card for a student enrollment and examination (UC-33, TC-036)
   */
  async generateReportCard(
    studentEnrollmentId: string,
    examinationId: string,
  ): Promise<StudentReportCard> {
    const enrollment = await this.prisma.studentEnrollment.findUnique({
      where: { id: studentEnrollmentId },
      include: {
        student: {
          include: {
            person: true,
          },
        },
      },
    });

    if (!enrollment) {
      throw Errors.notFound(`Student enrollment ${studentEnrollmentId} not found.`);
    }

    const legacyEnrollment = enrollment as unknown as LegacyEnrollmentContext;
    const legacySection = legacyEnrollment.section;

    const subjectRepository = this.prisma.subject;
    const regRepo = (this.prisma as any).studentCourseRegistration;
    const configRepo = (this.prisma as any).systemConfig;
    const [exam, academicYear, grade, section, publishedResults, subjects, courseRegs, configRows] = await Promise.all([
      this.prisma.examination.findUnique({ where: { id: examinationId } }),
      legacySection?.academicYear ??
      this.prisma.academicYear?.findUnique({ where: { id: enrollment.academicYearId } }),
      legacySection?.grade ??
      this.prisma.grade?.findUnique({ where: { id: enrollment.gradeId } }),
      legacySection ??
      (enrollment.sectionId
        ? this.prisma.section?.findUnique({ where: { id: enrollment.sectionId } })
        : Promise.resolve(null)),
      // Fetch published results for this student strictly from current publications (P-8, TC-036)
      this.prisma.publishedResult.findMany({
        where: {
          studentEnrollmentId,
          resultPublication: {
            examinationId,
            isCurrent: true,
          },
        },
      }),
      subjectRepository && typeof subjectRepository.findMany === 'function'
        ? subjectRepository.findMany({
          select: { id: true, name: true, code: true },
          take: 500,
        })
        : [],
      (regRepo && typeof regRepo.findMany === 'function'
        ? regRepo.findMany({
          where: { studentEnrollmentId, status: { not: 'Dropped' } },
          select: { subjectId: true, maxMarks: true },
          take: 100,
        })
        : []) as Promise<Array<{ subjectId: string; maxMarks: any }>>,
      (configRepo && typeof configRepo.findMany === 'function'
        ? configRepo.findMany({
          where: { key: { in: ['PASSING_SCORE_PERCENTAGE', 'academics.pass_mark'] } },
          select: { key: true, valueJson: true },
        })
        : []) as Promise<any[]>,
    ]);

    if (!exam) {
      throw Errors.notFound(`Examination ${examinationId} not found.`);
    }

    const subjectById = new Map(subjects.map((subject) => [subject.id, subject]));


    const maxMarksBySubject = new Map(courseRegs.map((r) => [r.subjectId, Number(r.maxMarks || 100)]));

    if (publishedResults.length === 0) {
      throw Errors.notFound('No published results found for this student and examination.');
    }


    const defaultPassThreshold = resolveEffectivePassMark(configRows) || DEFAULT_PASSING_THRESHOLD;

    // Map subject report entries
    const subjectEntries: SubjectReportEntry[] = [];
    const scoreInputs = [];

    for (const res of publishedResults) {
      const score = Number(res.finalScore);
      const customMax = maxMarksBySubject.get(res.subjectId) ?? 100;
      const defaultPassing = Math.round((customMax * (defaultPassThreshold / 100)) * 100) / 100;
      const evalResult = this.gradeScale.evaluateScore(score, defaultPassing, customMax);
      const legacyResult = res as unknown as LegacyPublishedResult;
      const subject = legacyResult.subject ?? subjectById.get(res.subjectId);

      subjectEntries.push({
        subjectId: res.subjectId,
        subjectName: subject?.name ?? 'Unknown Subject',
        subjectCode: subject?.code ?? '',
        finalScore: score,
        maxScore: evalResult.maxScore,
        percentage: evalResult.percentage,
        performanceLabel: evalResult.performanceLabel,
        isPassing: evalResult.isPassing,
      });

      scoreInputs.push({
        subjectId: res.subjectId,
        subjectCode: subject?.code ?? undefined,
        subjectName: subject?.name ?? undefined,
        score,
        maxScore: customMax,
        passingMark: defaultPassing,
      });
    }

    // Calculate numerical totals, percentage average, and unified pass/fail eligibility
    const summaryResult = this.gradeScale.calculateNumericalSummary(scoreInputs, defaultPassThreshold);
    const examTermName = (exam as any).term?.name ?? '';
    const examSemester = examTermName ? semesterForTerm(examTermName) : null;
    const expectedCourseRegs =
      examSemester && regRepo && typeof regRepo.findMany === 'function'
        ? await regRepo.findMany({
          where: {
            studentEnrollmentId,
            status: { not: 'Dropped' },
            OR: [{ semester: examSemester }, { semester: 'Both' }],
          },
          select: { subjectId: true },
          take: 100,
        })
        : courseRegs;
    const publishedSubjectIds = new Set(publishedResults.map((r) => r.subjectId));
    const requiredSubjectIds = expectedCourseRegs
      .map((r: { subjectId?: string }) => r.subjectId)
      .filter((id: string | undefined): id is string => Boolean(id));
    const isComplete =
      requiredSubjectIds.length === 0 ||
      requiredSubjectIds.every((id: string) => publishedSubjectIds.has(id));

    // Calculate Grade/Section Cohort Rank (including Active & Repeating enrollments) & Attendance Summary concurrently
    const [sectionRank, attendanceMetrics] = await Promise.all([
      this.calculateSectionRank(
        studentEnrollmentId,
        enrollment.sectionId ?? undefined,
        enrollment.academicYearId,
        enrollment.gradeId,
        examinationId,
        summaryResult.averageScore,
      ),
      this.thresholdService.evaluateStudentAbsences(studentEnrollmentId),
    ]);

    const person = enrollment.student.person as LegacyEnrollmentContext['student']['person'];
    const fullName = [
      person.firstName,
      person.fatherName ?? person.middleName,
      person.grandfatherName ?? person.lastName,
    ]
      .filter(Boolean)
      .join(' ');

    return {
      student: {
        id: enrollment.student.id,
        studentCode:
          legacyEnrollment.student.studentCode ??
          legacyEnrollment.student.studentIdNumber ??
          'N/A',
        fullName,
        gender: person.gender ?? '',
      },
      academic: {
        academicYearName: academicYear?.name ?? '',
        gradeName: grade?.name ?? '',
        sectionName: section?.name ?? '',
        termName: `Term for ${exam.name}`,
        examinationName: exam.name,
      },
      subjects: subjectEntries,
      summary: {
        totalSubjects: summaryResult.totalSubjects,
        passedSubjects: summaryResult.passedSubjects,
        failedSubjects: summaryResult.failedSubjects,
        totalScore: summaryResult.totalScore,
        maxTotalScore: summaryResult.maxTotalScore,
        averageScore: summaryResult.averageScore,
        averagePercentage: summaryResult.averagePercentage,
        isComplete,
        sectionRank: isComplete ? sectionRank.rank : null,
        totalStudentsInSection: sectionRank.totalStudents,
        isPromotedEligible: isComplete ? summaryResult.isPromotedEligible : false,
      },
      attendance: {
        totalSessions: attendanceMetrics.totalSessions,
        presentCount: attendanceMetrics.presentCount,
        absentCount: attendanceMetrics.absentUnexcusedCount + attendanceMetrics.absentExcusedCount,
        lateCount: attendanceMetrics.lateCount,
        attendanceRatePercentage:
          attendanceMetrics.totalSessions > 0
            ? Math.round((attendanceMetrics.presentCount / attendanceMetrics.totalSessions) * 10000) / 100
            : 100,
      },
    };
  }

  /**
   * Helper to compute a student's rank within their grade cohort (or section fallback), including Active & Repeating students
   */
  private async calculateSectionRank(
    studentEnrollmentId: string,
    sectionId: string | undefined,
    academicYearId: string | undefined,
    gradeId: string | undefined,
    examinationId: string,
    studentAvgScore: number,
  ) {
    const peerFilter =
      academicYearId && gradeId
        ? { academicYearId, gradeId, status: { in: ['Active', 'Repeating', 'Completed'] } }
        : { sectionId, status: { in: ['Active', 'Repeating'] } };
    const [peers, exam] = await Promise.all([
      this.prisma.studentEnrollment.findMany({
        where: peerFilter,
        select: { id: true },
        take: 2000,
      }),
      this.prisma.examination.findUnique({ where: { id: examinationId }, select: { termId: true } }),
    ]);

    // One query for the whole cohort instead of one sequential query per classmate (N+1).
    const peerIds = peers.map((peer) => peer.id);
    if (!peerIds.includes(studentEnrollmentId)) peerIds.push(studentEnrollmentId);
    const term = exam?.termId ? await this.prisma.term.findUnique({ where: { id: exam.termId } }) : null;
    const semester = term ? semesterForTerm(term as any) : null;
    const [peerResults, registrations] = await Promise.all([
      this.prisma.publishedResult.findMany({
        where: {
          studentEnrollmentId: { in: peerIds },
          resultPublication: { examinationId, isCurrent: true },
        },
        select: { studentEnrollmentId: true, subjectId: true, finalScore: true, publishedAt: true },
        take: 15000,
      }),
      semester
        ? this.prisma.studentCourseRegistration.findMany({
          where: { studentEnrollmentId: { in: peerIds }, semester, status: { not: 'Dropped' } },
          select: { studentEnrollmentId: true, subjectId: true },
        })
        : Promise.resolve([] as Array<{ studentEnrollmentId: string; subjectId: string }>),
    ]);

    // Same rule as the student portal, the Registrar, Grade Head and Department Head views: one total per course
    // (the newest published row when a course was re-published), a semester average only when every registered
    // course has a published total, competition ranking (equal averages share a rank), and students with an
    // incomplete semester are not ranked.
    const latest = new Map<string, { enrollmentId: string; subjectId: string; score: number; at: number }>();
    for (const r of peerResults) {
      const key = `${r.studentEnrollmentId}|${r.subjectId}`;
      const at = r.publishedAt ? new Date(r.publishedAt).getTime() : 0;
      const prev = latest.get(key);
      if (!prev || prev.at < at) latest.set(key, { enrollmentId: r.studentEnrollmentId, subjectId: r.subjectId, score: Number(r.finalScore), at });
    }
    const totals = new Map<string, Map<string, number>>();
    for (const r of latest.values()) {
      const m = totals.get(r.enrollmentId) ?? new Map<string, number>();
      m.set(r.subjectId, r.score);
      totals.set(r.enrollmentId, m);
    }
    const registered = new Map<string, Set<string>>();
    for (const r of registrations) {
      const set = registered.get(r.studentEnrollmentId) ?? new Set<string>();
      set.add(r.subjectId);
      registered.set(r.studentEnrollmentId, set);
    }
    const averages = new Map<string, number | null>();
    for (const id of peerIds) {
      const subjectTotals = totals.get(id);
      if (!subjectTotals || subjectTotals.size === 0) continue;
      const expected = registered.get(id);
      const complete = !expected || [...expected].every((sid) => subjectTotals.has(sid));
      averages.set(id, complete ? mean([...subjectTotals.values()]) : null);
    }
    void studentAvgScore; // the student's own average comes from the same published rows as everyone else's
    const { ranks, rankedCount } = rankCohort(averages);
    const rank = ranks.get(studentEnrollmentId) ?? null;
    const totalStudents = rankedCount;

    return { rank, totalStudents };
  }
}
