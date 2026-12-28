import type { PrismaService } from '../database/prisma.service.js';

/** The annual decision as the portals show it: plain numbers, with the names of the next year, grade and section. */
export async function annualDecisionView(prisma: PrismaService, dec: any): Promise<Record<string, any>> {
  const [targetAcademicYear, targetGrade, targetSection] = await Promise.all([
    dec.targetAcademicYearId && typeof (prisma as any).academicYear?.findUnique === 'function'
      ? prisma.academicYear.findUnique({
          where: { id: dec.targetAcademicYearId },
          select: { id: true, name: true, code: true },
        })
      : null,
    dec.targetGradeId && typeof (prisma as any).grade?.findUnique === 'function'
      ? prisma.grade.findUnique({
          where: { id: dec.targetGradeId },
          select: { id: true, name: true, gradeNumber: true },
        })
      : null,
    dec.targetSectionId && typeof (prisma as any).section?.findUnique === 'function'
      ? prisma.section.findUnique({
          where: { id: dec.targetSectionId },
          select: { id: true, name: true },
        })
      : null,
  ]);
  return {
    id: dec.id,
    studentId: dec.studentId,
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
