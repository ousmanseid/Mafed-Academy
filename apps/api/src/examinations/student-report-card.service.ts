import { Injectable, Logger } from '@nestjs/common';
import { mean, rankCohort } from './academic-calculation.js';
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
    sectionRank: number;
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

    const [exam, academicYear, grade, section] = await Promise.all([
      this.prisma.examination.findUnique({ where: { id: examinationId } }),
      legacySection?.academicYear ??
      this.prisma.academicYear?.findUnique({ where: { id: enrollment.academicYearId } }),
      legacySection?.grade ??
      this.prisma.grade?.findUnique({ where: { id: enrollment.gradeId } }),
      legacySection ??
      (enrollment.sectionId
        ? this.prisma.section?.findUnique({ where: { id: enrollment.sectionId } })
        : Promise.resolve(null)),
    ]);

    if (!exam) {
      throw Errors.notFound(`Examination ${examinationId} not found.`);
    }

    // Fetch published results for this student strictly from current publications (P-8, TC-036)
    const publishedResults = await this.prisma.publishedResult.findMany({
      where: {
        studentEnrollmentId,
        resultPublication: {
          examinationId,
          isCurrent: true,
        },
      },
    });

    const subjectRepository = this.prisma.subject;
    const subjects =
      subjectRepository && typeof subjectRepository.findMany === 'function'
        ? await subjectRepository.findMany({
            select: { id: true, name: true, code: true },
            take: 500,
          })
        : [];
    const subjectById = new Map(subjects.map((subject) => [subject.id, subject]));

    const regRepo = (this.prisma as any).studentCourseRegistration;
    const courseRegs: Array<{ subjectId: string; maxMarks: any }> =
      regRepo && typeof regRepo.findMany === 'function'
        ? await regRepo.findMany({
            where: { studentEnrollmentId, status: { not: 'Dropped' } },
            select: { subjectId: true, maxMarks: true },
            take: 100,
          })
        : [];
    const maxMarksBySubject = new Map(courseRegs.map((r) => [r.subjectId, Number(r.maxMarks || 100)]));

    if (publishedResults.length === 0) {
      throw Errors.notFound('No published results found for this student and examination.');
    }

    // Map subject report entries
    const subjectEntries: SubjectReportEntry[] = [];
    const scoreInputs = [];

    for (const res of publishedResults) {
      const score = Number(res.finalScore);
      const customMax = maxMarksBySubject.get(res.subjectId) ?? 100;
      const defaultPassing = Math.round((customMax * 0.5) * 100) / 100;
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
        score,
        maxScore: customMax,
      });
    }

    // Calculate numerical totals, percentage average, and promotion status
    const summaryResult = this.gradeScale.calculateNumericalSummary(scoreInputs);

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
        sectionRank: sectionRank.rank,
        totalStudentsInSection: sectionRank.totalStudents,
        isPromotedEligible: summaryResult.isPromotedEligible,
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
    const peers = await this.prisma.studentEnrollment.findMany({
      where: peerFilter,
      select: { id: true },
      take: 2000,
    });

    // One query for the whole cohort instead of one sequential query per classmate (N+1).
    const peerResults =
      peers.length > 0
        ? await this.prisma.publishedResult.findMany({
            where: {
              studentEnrollmentId: { in: peers.map((peer) => peer.id) },
              resultPublication: { examinationId, isCurrent: true },
            },
            select: { studentEnrollmentId: true, finalScore: true },
            take: 15000,
          })
        : [];
    const scoresByPeer = new Map<string, number[]>();
    for (const result of peerResults) {
      const scores = scoresByPeer.get(result.studentEnrollmentId) ?? [];
      scores.push(Number(result.finalScore));
      scoresByPeer.set(result.studentEnrollmentId, scores);
    }

    // Same rule as every other dashboard: competition ranking of averages, equal averages share a rank,
    // and only students with published results are ranked.
    const averages = new Map<string, number | null>();
    for (const [id, scores] of scoresByPeer) averages.set(id, mean(scores));
    if (!averages.has(studentEnrollmentId)) averages.set(studentEnrollmentId, studentAvgScore);
    const { ranks, rankedCount } = rankCohort(averages);
    const rank = ranks.get(studentEnrollmentId) ?? rankedCount;
    const totalStudents = rankedCount;

    return { rank, totalStudents };
  }
}
