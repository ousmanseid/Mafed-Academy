import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { GradeScaleService } from './grade-scale.service.js';
import { AttendanceAbsenceThresholdService } from '../attendance/attendance-absence-threshold.service.js';
import { Errors } from '@mafed/shared';

export interface SubjectReportEntry {
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  finalScore: number;
  letterGrade: string;
  gpaPoint: number;
  isPassing: boolean;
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
    termGpa: number;
    averageScore: number;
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
 * - Computes term GPA, pass/fail totals, and section ranking
 * - Integrates term attendance totals (present, absent, late, attendance percentage)
 */
@Injectable()
export class StudentReportCardService {
  private readonly logger = new Logger(StudentReportCardService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gradeScale: GradeScaleService,
    private readonly thresholdService: AttendanceAbsenceThresholdService,
  ) {}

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
        section: {
          include: {
            grade: true,
            academicYear: true,
          },
        },
      },
    });

    if (!enrollment) {
      throw Errors.notFound(`Student enrollment ${studentEnrollmentId} not found.`);
    }

    const exam = await this.prisma.examination.findUnique({
      where: { id: examinationId },
    });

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
      include: {
        subject: true,
      },
      orderBy: { subject: { name: 'asc' } },
    });

    if (publishedResults.length === 0) {
      throw Errors.notFound('No published results found for this student and examination.');
    }

    // Map subject report entries
    const subjectEntries: SubjectReportEntry[] = [];
    const scoreInputs = [];

    for (const res of publishedResults) {
      const score = Number(res.finalScore);
      const evalResult = this.gradeScale.evaluateScore(score);

      subjectEntries.push({
        subjectId: res.subjectId,
        subjectName: res.subject.name,
        subjectCode: res.subject.code,
        finalScore: score,
        letterGrade: evalResult.letterGrade,
        gpaPoint: evalResult.gpaPoint,
        isPassing: evalResult.isPassing,
      });

      scoreInputs.push({
        subjectId: res.subjectId,
        score,
      });
    }

    // Calculate term GPA and promotion status
    const gpaResult = this.gradeScale.calculateTermGpa(scoreInputs);

    // Calculate Section Rank
    const sectionRank = await this.calculateSectionRank(
      enrollment.sectionId,
      examinationId,
      gpaResult.averageScore,
    );

    // Fetch Attendance Summary
    const attendanceMetrics = await this.thresholdService.evaluateStudentAbsences(
      studentEnrollmentId,
    );

    const person = enrollment.student.person;
    const fullName = `${person.firstName} ${person.fatherName}${person.grandfatherName ? ' ' + person.grandfatherName : ''}`;

    return {
      student: {
        id: enrollment.student.id,
        studentCode: enrollment.student.studentCode,
        fullName,
        gender: person.gender,
      },
      academic: {
        academicYearName: enrollment.section.academicYear.name,
        gradeName: enrollment.section.grade.name,
        sectionName: enrollment.section.name,
        termName: `Term for ${exam.name}`,
        examinationName: exam.name,
      },
      subjects: subjectEntries,
      summary: {
        totalSubjects: gpaResult.totalSubjects,
        passedSubjects: gpaResult.passedSubjects,
        failedSubjects: gpaResult.failedSubjects,
        termGpa: gpaResult.gpa,
        averageScore: gpaResult.averageScore,
        sectionRank: sectionRank.rank,
        totalStudentsInSection: sectionRank.totalStudents,
        isPromotedEligible: gpaResult.isPromotedEligible,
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
   * Helper to compute a student's rank within their section
   */
  private async calculateSectionRank(
    sectionId: string,
    examinationId: string,
    studentAvgScore: number,
  ) {
    const peers = await this.prisma.studentEnrollment.findMany({
      where: { sectionId, status: 'Active' },
      select: { id: true },
    });

    const totalStudents = peers.length;
    let rank = 1;

    for (const peer of peers) {
      const peerResults = await this.prisma.publishedResult.findMany({
        where: {
          studentEnrollmentId: peer.id,
          resultPublication: { examinationId, isCurrent: true },
        },
        select: { finalScore: true },
      });

      if (peerResults.length > 0) {
        const sum = peerResults.reduce((s, r) => s + Number(r.finalScore), 0);
        const peerAvg = sum / peerResults.length;
        if (peerAvg > studentAvgScore) {
          rank++;
        }
      }
    }

    return { rank, totalStudents };
  }
}
