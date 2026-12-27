import { Errors } from '@mafed/shared';

/** What the annual decision says about a student who registers for another year. */
export interface PriorYearDecision {
  outcome: 'Pass' | 'Fail' | 'Pending';
  gradeNumber: number;
  gradeName: string;
}

/** The annual decision of the student's latest year before the target year; null when that year has none. */
export async function priorYearDecision(prisma: any, studentId: string, targetYearStart: Date | null | undefined): Promise<PriorYearDecision | null> {
  if (!targetYearStart || typeof prisma?.studentEnrollment?.findMany !== 'function') return null;
  const enrollments = await prisma.studentEnrollment.findMany({
    where: { studentId },
    select: { academicYearId: true, gradeId: true, annualDecision: { select: { decisionOutcome: true } } },
    take: 50,
  });
  if (!Array.isArray(enrollments) || enrollments.length === 0) return null;
  const year = await prisma.academicYear.findFirst({
    where: { id: { in: enrollments.map((e: any) => e.academicYearId) }, startDate: { lt: targetYearStart } },
    orderBy: { startDate: 'desc' },
    select: { id: true },
  });
  const last = year && enrollments.find((e: any) => e.academicYearId === year.id);
  if (!last?.annualDecision) return null;
  const grade = await prisma.grade.findUnique({ where: { id: last.gradeId }, select: { name: true, gradeNumber: true } });
  return grade ? { outcome: last.annualDecision.decisionOutcome, gradeNumber: grade.gradeNumber, gradeName: grade.name } : null;
}

/**
 * A higher grade is entered only by a student whose annual decision is Promoted. Every registration path uses the same
 * stored decision, so the Registrar cannot register a student past a "Not promoted" or an undecided year.
 */
export function assertMayEnterGrade(prior: PriorYearDecision | null, targetGradeNumber: number | null | undefined): void {
  if (!prior || !targetGradeNumber || targetGradeNumber <= prior.gradeNumber || prior.outcome === 'Pass') return;
  throw Errors.conflict(
    prior.outcome === 'Fail'
      ? `This student was not promoted from ${prior.gradeName}: the Mathematics annual average and the overall annual average must both be above 50%.`
      : `The ${prior.gradeName} results of this student are not complete, so there is no promotion decision yet.`,
    'NOT_PROMOTED',
  );
}
