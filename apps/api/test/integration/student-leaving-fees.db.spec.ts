/**
 * Real-PostgreSQL test of school fees when a student leaves and comes back: owed up to the leaving month, later months
 * cancelled, the Director's exception, and the checks of a return. Opt-in like student-exit.db.spec.ts.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { StudentCaseService } from '../../src/examinations/student-case.service.js';
import { YearResultsService } from '../../src/examinations/year-results.service.js';
import { billEnrollmentFeesTx } from '../../src/finance/enrollment-billing.js';
import { FeeBillingService } from '../../src/finance/fee-billing.service.js';
import { FeeIntegrityService } from '../../src/finance/fee-integrity.service.js';
import { invoiceFigures } from '../../src/finance/invoice-builder.js';
import { AcademicRecordsService } from '../../src/portals/academic-records.service.js';
import { StudentAcademicResultsService } from '../../src/portals/student-academic-results.service.js';
import { OfficialDocumentsService } from '../../src/student-records/official-documents.service.js';
import { StudentExitService } from '../../src/student-records/student-exit.service.js';
import { StudentReturnService } from '../../src/student-records/student-return.service.js';
import { StudentTransferService } from '../../src/student-records/student-transfer.service.js';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL || '';
const isIsolatedLocalDb = /^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\//.test(TEST_URL);
const MONTH = 1000;

describe.skipIf(!isIsolatedLocalDb)('school fees when a student leaves and comes back (isolated test DB)', () => {
  let prisma: PrismaService;
  let transfers: StudentTransferService;
  let exit: StudentExitService;
  let returns: StudentReturnService;
  let docs: OfficialDocumentsService;
  let billing: FeeBillingService;
  let records: AcademicRecordsService;
  let integrity: any;
  let registrar: any;
  let director: any;
  const tag = randomUUID().slice(0, 5);
  const grade: Record<number, string> = {};
  const now = new Date();
  /** The school year began three months ago: four months are due now, six come later. */
  const monthStart = (shift: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + shift, 1));
  const today = now.toISOString().slice(0, 10);
  let year: string;
  let nextYear: string;

  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    const audit = new AuditLogService(prisma);
    const years = new YearResultsService(prisma);
    const results = new StudentAcademicResultsService(prisma, years);
    transfers = new StudentTransferService(prisma, audit, new StudentCaseService(prisma, audit, years), results);
    exit = new StudentExitService(prisma, audit, results);
    returns = new StudentReturnService(prisma, audit);
    docs = new OfficialDocumentsService(prisma, audit, results);
    billing = new FeeBillingService(prisma, audit, null as any, null as any, null as any);
    integrity = new FeeIntegrityService(prisma, audit, null as any);
    records = new AcademicRecordsService(prisma, audit, { sendReturningStudentConfirmationEmail: async () => undefined } as any);
    const holder = async (code: string) => {
      const r = await prisma.userRole.findFirstOrThrow({ where: { revokedAt: null, role: { code } }, include: { user: true } });
      return { userId: r.userId, personId: r.user.personId, actorCode: code };
    };
    registrar = await holder('ACT-04');
    director = await holder('ACT-03');
    for (const key of ['students.director_approval', 'students.clearance_policy']) await prisma.systemConfig.deleteMany({ where: { key } });
    for (const g of await prisma.grade.findMany()) if (g.name === `Grade ${g.gradeNumber}`) grade[g.gradeNumber] = g.id;
    const makeYear = async (code: string, from: Date, to: Date) => {
      const row = await prisma.academicYear.create({ data: { code, name: code, startDate: from, endDate: to, status: 'Planned' } });
      const version = await prisma.feeVersion.create({ data: { academicYearId: row.id, versionNo: 1, name: code, status: 'Approved', periodCount: 10, effectiveFrom: from, proposedByUserId: director.userId } as any });
      await prisma.feeItem.create({ data: { feeVersionId: version.id, category: 'Tuition', description: 'Tuition', amountEtb: MONTH, isRecurringPeriodized: true } as any });
      const subject = await prisma.subject.findFirstOrThrow({ where: { isActive: true } });
      await prisma.curriculum.createMany({ data: [9, 10].map((g) => ({ academicYearId: row.id, gradeId: grade[g]!, subjectId: subject.id, weeklyPeriods: 4 })) });
      return row.id;
    };
    year = await makeYear(`${tag}-A`, monthStart(-3), monthStart(7));
    nextYear = await makeYear(`${tag}-B`, monthStart(9), monthStart(19));
  }, 60_000);
  afterAll(() => prisma?.$disconnect());

  const newStudent = async (g: number) => {
    const p = await prisma.person.create({ data: { firstName: 'Fees', middleName: 'Test', lastName: `L${randomUUID().slice(0, 6)}`, gender: 'Female', primaryPhone: '0900000000' } });
    const s = await prisma.student.create({ data: { personId: p.id, studentCode: `F/${randomUUID().slice(0, 10)}`, enrolledByUserId: registrar.userId, currentLifecycleStatus: 'Active' } });
    const e = await prisma.studentEnrollment.create({ data: { studentId: s.id, academicYearId: year, gradeId: grade[g]!, status: 'Active', admissionSemester: 1 } });
    const u = await prisma.userAccount.create({ data: { personId: p.id, username: `x${randomUUID().slice(0, 12)}`, passwordHash: 'x', status: 'Active' } });
    const bill = await prisma.$transaction((tx) => billEnrollmentFeesTx(tx, e.id));
    return { id: s.id, code: s.studentCode, enrollmentId: e.id, invoiceId: bill!.invoice.id, session: { userId: u.id, personId: p.id, actorCode: 'ACT-11' } as any };
  };
  const pay = (invoiceId: string, amountEtb: number) =>
    billing.recordManualPayment(invoiceId, { provider: 'bank', providerReference: `T${randomUUID().slice(0, 12)}`, amountEtb }, { userId: director.userId, actorCode: 'ACT-07' });
  const open = async (invoiceId: string) => invoiceFigures((await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { monthlyObligations: true, adjustments: true, payments: { include: { refunds: true } } as any } })) as any).outstanding;
  const askTransfer = async (s: Awaited<ReturnType<typeof newStudent>>) => {
    const t = await transfers.create({ destinationSchool: 'Hawassa School', reason: 'The family moves to Hawassa' }, s.session);
    await pay((await prisma.invoice.findFirstOrThrow({ where: { transferRequestId: t.id } })).id, 100);
    return t;
  };
  const leave = async (s: Awaited<ReturnType<typeof newStudent>>) => {
    const t = await askTransfer(s);
    await transfers.approve(t.id, { effectiveDate: today }, registrar);
    await transfers.complete(t.id, {}, registrar);
    return t;
  };

  it('asks for the fees up to the leaving month, cancels the later ones, and owes them again after a return in the same year', async () => {
    const s = await newStudent(9);
    expect(await exit.clearance(s.session, { date: today })).toMatchObject({ policy: 'Block', outstandingEtb: 4 * MONTH, laterEtb: 6 * MONTH, blocks: true, exception: null });
    const t = await askTransfer(s);
    await expect(transfers.approve(t.id, { effectiveDate: today }, registrar)).rejects.toThrow(/4000\.00 are not paid/);
    await pay(s.invoiceId, 4 * MONTH);
    await transfers.approve(t.id, { effectiveDate: today }, registrar);

    // The letter says that the fees are paid, also without any published result.
    const issued: any = await docs.verify((await docs.start({ docType: 'TransferTranscript', transferRequestId: t.id }, registrar)).requestId, { reviewed: true, issue: true }, registrar);
    const letter = await docs.getIssued(issued.documentId, s.session);
    expect(letter.content).toMatchObject({ years: [], transfer: { feesPaid: true, lastGrade: 'Grade 9', destinationSchool: 'Hawassa School' } });

    // An online payment that is still open is never cut off.
    const online = await prisma.payment.create({ data: { payerUserId: s.session.userId, studentId: s.id, invoiceId: s.invoiceId, provider: 'chapa', providerReference: `MF${randomUUID().slice(0, 12)}`, amount: MONTH, currency: 'ETB', status: 'Pending' } });
    await expect(transfers.complete(t.id, {}, registrar)).rejects.toMatchObject({ subCode: 'CHECKOUT_IN_PROGRESS' });
    await prisma.payment.update({ where: { id: online.id }, data: { status: 'Failed' } });

    await transfers.complete(t.id, {}, registrar);
    expect(await open(s.invoiceId)).toBe(0);
    expect(await integrity.findInvoiceIssues([s.invoiceId])).toEqual([]);
    expect((await exit.record(s.session)).outstandingEtb).toBe(0);

    // Back in the same month: this month was paid, the six later ones are owed again.
    const target = { studentId: s.id, academicYearId: year, gradeId: grade[9]! };
    expect(await returns.check(target)).toMatchObject({ problems: [], return: null, ready: false });
    await expect(records.reactivateWithdrawnStudent({ studentId: s.id, targetAcademicYearId: year, targetGradeId: grade[9]! }, registrar)).rejects.toMatchObject({ subCode: 'RETURNING_CASE_REQUIRED' });
    expect(await returns.start(target, registrar)).toMatchObject({ problems: [], ready: true });
    await records.reactivateWithdrawnStudent({ studentId: s.id, targetAcademicYearId: year, targetGradeId: grade[9]! }, registrar);
    expect(await open(s.invoiceId)).toBe(6 * MONTH);
    expect(await integrity.findInvoiceIssues([s.invoiceId])).toEqual([]);
    expect(await prisma.studentEnrollment.findMany({ where: { studentId: s.id }, select: { id: true, status: true } })).toEqual([{ id: s.enrollmentId, status: 'Active' }]);

    // Leaving and returning a second time works on the same year.
    await leave(s);
    expect(await open(s.invoiceId)).toBe(0);
    expect(await returns.start(target, registrar)).toMatchObject({ ready: true });
  }, 90_000);

  it('lets only the Director make an exception, which covers that amount, keeps the debt and stays out of the letter', async () => {
    const s = await newStudent(10);
    const t = await askTransfer(s);
    await expect(exit.allowOpenFees({ studentId: s.code, date: today, reason: 'The family lost its income' }, registrar)).rejects.toThrow(/Only the Director/);
    await expect(exit.allowOpenFees({ studentId: s.code, date: today, reason: 'Poor' }, director)).rejects.toThrow(/reason/);
    expect(await exit.allowOpenFees({ studentId: s.code, date: today, reason: 'The family lost its income' }, director)).toMatchObject({ blocks: false, outstandingEtb: 4 * MONTH, exception: { amountEtb: 4 * MONTH } });
    // It does not stretch to a later month with more owed.
    expect((await exit.clearance(registrar, { studentId: s.id, date: monthStart(2).toISOString().slice(0, 10) })).blocks).toBe(true);
    await transfers.approve(t.id, { effectiveDate: today }, registrar);
    const issued: any = await docs.verify((await docs.start({ docType: 'TransferTranscript', transferRequestId: t.id }, registrar)).requestId, { reviewed: true, issue: true, clearanceReviewed: true } as any, registrar);
    expect((await docs.getIssued(issued.documentId, s.session)).content.transfer!.feesPaid).toBe(false);
    await transfers.complete(t.id, {}, registrar);
    expect(await open(s.invoiceId)).toBe(4 * MONTH);

    // Coming back: the old debt first.
    const target = { studentId: s.id, academicYearId: nextYear, gradeId: grade[10]! };
    expect((await returns.check(target)).problems.join()).toMatch(/4000\.00 are not paid/);
    await expect(returns.start(target, registrar)).rejects.toMatchObject({ subCode: 'RETURN_NOT_ALLOWED' });
    await pay(s.invoiceId, 4 * MONTH);
    expect((await returns.check(target)).problems).toEqual([]);
  }, 60_000);

  it('lets a student enter the next grade with the marks of the other school and the first payment', async () => {
    const s = await newStudent(9);
    await pay(s.invoiceId, 4 * MONTH);
    await leave(s);
    const target = { studentId: s.id, academicYearId: nextYear, gradeId: grade[10]! };
    expect((await returns.check(target)).problems.join()).toMatch(/Grade 9 is not finished/);

    const marks = (average: number) => Promise.all([1, 2].map((n) => {
      const data = { academicYear: '2026-2027', grade: 'Grade 9', semester: `Semester ${n}`, sourceType: 'TransferHistorical', schoolName: 'Hawassa School', subjectsJson: [], averageMarks: average };
      return prisma.studentAcademicRecord.upsert({ where: { studentId_academicYear_grade_semester: { studentId: s.id, academicYear: data.academicYear, grade: data.grade, semester: data.semester } }, create: { studentId: s.id, ...data }, update: data });
    }));
    await marks(45);
    expect((await returns.check(target)).problems.join()).toMatch(/average from the other school is 45\.00/);
    await marks(72);

    const started = await Promise.allSettled([returns.start(target, registrar), returns.start(target, registrar)]);
    expect(started.every((r) => r.status === 'fulfilled')).toBe(true);
    const r = await returns.check(target);
    expect(r).toMatchObject({ problems: [], ready: false, return: { requiredNowEtb: MONTH, noTariff: false } });
    const invoices = await prisma.invoice.findMany({ where: { returningCaseId: r.return!.id } });
    expect(invoices).toHaveLength(1);
    await expect(records.reactivateWithdrawnStudent({ studentId: s.id, targetAcademicYearId: nextYear, targetGradeId: grade[10]! }, registrar)).rejects.toMatchObject({ subCode: 'FINANCE_CLEARANCE_REQUIRED' });
    await pay(invoices[0]!.id, MONTH);
    expect((await returns.check(target)).ready).toBe(true);
    await records.reactivateWithdrawnStudent({ studentId: s.id, targetAcademicYearId: nextYear, targetGradeId: grade[10]! }, registrar);

    const after = await prisma.student.findUniqueOrThrow({ where: { id: s.id }, include: { enrollments: { orderBy: { enrolledAt: 'asc' } } } });
    expect(after).toMatchObject({ studentCode: s.code, currentLifecycleStatus: 'Active' });
    expect(after.enrollments.map((e) => e.status)).toEqual(['TransferredOut', 'Active']);
    // One bill for the new year, and the old one stays closed.
    expect(await prisma.invoice.count({ where: { studentEnrollmentId: after.enrollments[1]!.id } })).toBe(1);
    expect(await open(s.invoiceId)).toBe(0);
    await expect(returns.start(target, registrar)).rejects.toThrow(/has not left/);
  }, 60_000);

  it('offers the grades studied at the other school as previous history', async () => {
    const s = await newStudent(9);
    await pay(s.invoiceId, 4 * MONTH);
    await leave(s);
    const plan = (await records.getStudentAcademicHistory(s.id, registrar) as any)?.plan ?? (await import('../../src/portals/previous-history-slots.js').then((m) => m.computePreviousHistoryPlan(prisma as any, s.id)));
    expect(plan.addable.map((x: any) => x.key)).toEqual(expect.arrayContaining(['grade9-s1', 'grade9-s2', 'grade10-s1', 'grade11-s2']));
    expect(plan.addable.some((x: any) => x.gradeNumber === 12)).toBe(false);
  }, 60_000);
});
