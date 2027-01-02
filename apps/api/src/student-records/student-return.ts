import type { Prisma } from '@prisma/client';
import { Errors } from '@mafed/shared';
import type { PrismaService } from '../database/prisma.service.js';
import { returningClearance } from '../finance/enrollment-billing.js';
import { loadEffectiveFeeVersion } from '../finance/invoice-builder.js';
import { feesOpenMessage, hasLeftSchool, readClearance } from './student-record-policy.js';

type Db = PrismaService | Prisma.TransactionClient;
export interface ReturnTarget {
  studentId: string;
  academicYearId: string;
  gradeId: string;
}

const gradeNumberOf = (label: string) => Number(/\d{1,2}/.exec(label)?.[0] ?? 0);

/**
 * Whether the student finished the grade before the one they come back to: promoted at Mafed, or Semester 2 marks of
 * another school above the pass mark. null: nothing stands in the way.
 */
async function gradeProblem(db: Db, studentId: string, targetGradeNumber: number, lastGradeNumber: number | null): Promise<string | null> {
  if (!lastGradeNumber || targetGradeNumber <= lastGradeNumber) return null;
  const before = targetGradeNumber - 1;
  const [decisions, records] = await Promise.all([
    db.annualAcademicDecision.findMany({ where: { studentId, gradeId: { in: (await db.grade.findMany({ where: { gradeNumber: before }, select: { id: true }, take: 10 })).map((g) => g.id) } }, select: { decisionOutcome: true, academicYearId: true }, take: 20 }),
    db.studentAcademicRecord.findMany({
      where: { studentId, sourceType: { in: ['TransferHistorical', 'Transfer', 'DirectEntry', 'ExcelImport'] } },
      select: { grade: true, semester: true, averageMarks: true, academicYear: true, academicYearId: true },
      take: 50,
    }),
  ]);
  if (decisions.some((d) => d.decisionOutcome === 'Pass')) return null;
  const elsewhere = records.filter((r) => gradeNumberOf(r.grade) === before);
  if (!elsewhere.some((r) => r.semester === 'Semester 2')) {
    return `Grade ${before} is not finished in our records. Enter the Grade ${before} marks from the other school first, or choose Grade ${lastGradeNumber}.`;
  }
  // The latest year of that grade counts. Where Mafed has its other semester, the annual decision already joins both.
  const latest = elsewhere.map((r) => r.academicYear).sort().at(-1);
  const year = elsewhere.filter((r) => r.academicYear === latest);
  if (year.some((r) => decisions.some((d) => d.academicYearId === r.academicYearId && d.decisionOutcome === 'Fail'))) {
    return `The student was not promoted from Grade ${before}: the Mathematics average and the overall average of the year must both be above 50.`;
  }
  const marks = year.map((r) => r.averageMarks).filter((m) => m !== null).map(Number);
  const average = marks.reduce((a, b) => a + b, 0) / (marks.length || 1);
  return average > 50 ? null : `The Grade ${before} average from the other school is ${average.toFixed(2)}. It must be above 50 to enter Grade ${targetGradeNumber}.`;
}

/** Everything that decides whether a former student may be registered again, and the invoice of the return. */
export async function readReturn(db: Db, target: ReturnTarget) {
  const [student, grade, year] = await Promise.all([
    db.student.findUnique({
      where: { id: target.studentId },
      select: { id: true, studentCode: true, currentLifecycleStatus: true, enrollments: { orderBy: { enrolledAt: 'desc' }, take: 1, select: { gradeId: true } } },
    }),
    db.grade.findUnique({ where: { id: target.gradeId }, select: { id: true, name: true, gradeNumber: true } }),
    db.academicYear.findUnique({ where: { id: target.academicYearId }, select: { id: true, status: true, endDate: true } }),
  ]);
  if (!student) throw Errors.notFound('Student not found.');
  if (!grade) throw Errors.notFound('Grade not found.');
  if (!year) throw Errors.notFound('Academic year not found.');
  const last = student.enrollments[0] ? await db.grade.findUnique({ where: { id: student.enrollments[0].gradeId }, select: { name: true, gradeNumber: true } }) : null;
  const [clearance, problem, sameYear, retCase] = await Promise.all([
    readClearance(db, student.id, { purpose: 'Returning' }),
    gradeProblem(db, student.id, grade.gradeNumber, last?.gradeNumber ?? null),
    db.studentEnrollment.findFirst({ where: { studentId: student.id, academicYearId: year.id }, select: { gradeId: true } }),
    db.returningCase.findUnique({ where: { studentId_academicYearId: { studentId: student.id, academicYearId: year.id } }, select: { id: true, caseCode: true, status: true, targetGrade: true, financeCleared: true } }),
  ]);
  const open = retCase && retCase.status !== 'Enrolled' && retCase.targetGrade === grade.name ? retCase : null;
  const bill = open ? await returningClearance(db, open.id) : null;
  const problems: string[] = [];
  if (student.currentLifecycleStatus === 'Graduated') problems.push('This student has graduated and cannot be registered again.');
  else if (!hasLeftSchool(student.currentLifecycleStatus)) problems.push('This student has not left the school.');
  if (year.endDate < new Date()) problems.push('This academic year is over. Choose the current or the next year.');
  if (sameYear && sameYear.gradeId !== grade.id) problems.push('This student was in another grade in that academic year. Choose that grade or another year.');
  if (problem) problems.push(problem);
  if (clearance.blocks) problems.push(feesOpenMessage(clearance));

  // Nothing to bill: no approved tariff yet, or the year was billed before the student left.
  const nothingToPay = Boolean(open && !bill?.invoiceId);
  const noTariff = nothingToPay && !(await loadEffectiveFeeVersion(db as Prisma.TransactionClient, year.id));
  return {
    student: { id: student.id, studentCode: student.studentCode, lastGrade: last?.name ?? null },
    grade: { id: grade.id, name: grade.name },
    oldDebtEtb: clearance.outstandingEtb,
    exception: clearance.exception,
    problems,
    return: open && { id: open.id, caseCode: open.caseCode, invoiceNumber: bill?.invoiceNumber ?? null, requiredNowEtb: bill?.requiredNowEtb ?? 0, noTariff },
    /** Everything is checked and the first payment is made: the student can be registered. */
    ready: problems.length === 0 && Boolean(open && (open.financeCleared || nothingToPay || bill?.cleared)),
  };
}
