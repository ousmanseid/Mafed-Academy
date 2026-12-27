/**
 * Fee reminders on real PostgreSQL. Opt-in and isolated: runs ONLY when MAFED_TEST_DATABASE_URL points at a localhost
 * database with all migrations applied, never against the configured DATABASE_URL.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../../src/database/prisma.service.js';
import { FEE_REMINDER_EVENT, FeeReminderService } from '../../src/finance/fee-reminder.service.js';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL || '';
const isIsolatedLocalDb = /^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\//.test(TEST_URL);
/** 10:00 in Addis Ababa on this day of October 2030. */
const oct = (day: number, utcHour = 7) => new Date(Date.UTC(2030, 9, day, utcHour));

describe.skipIf(!isIsolatedLocalDb)('fee reminders (isolated test DB)', () => {
  let prisma: PrismaService;
  let service: FeeReminderService;
  const audit = { log: vi.fn().mockResolvedValue(undefined) };
  const tag = randomUUID().slice(0, 8);
  const finance = randomUUID();
  let yearId: string;
  let feeVersionId: string;
  let gradeId: string;

  const student = async (o: { email?: boolean; status?: string } = {}) => {
    const code = `F/${randomUUID().slice(0, 12)}`;
    const person = await prisma.person.create({
      data: { firstName: 'Fee', middleName: '', lastName: code, gender: 'Female', primaryPhone: '0900000000', primaryEmail: o.email === false ? null : `${randomUUID()}@example.test` },
    });
    const s = await prisma.student.create({ data: { personId: person.id, studentCode: code, enrolledByUserId: finance } });
    const e = await prisma.studentEnrollment.create({ data: { studentId: s.id, academicYearId: yearId, gradeId, status: o.status ?? 'Active' } });
    return { code, studentId: s.id, enrollmentId: e.id };
  };
  const invoice = (studentEnrollmentId: string, days: number[], status = 'Issued') =>
    prisma.invoice.create({
      data: {
        invoiceNumber: `F-${randomUUID().slice(0, 20)}`, feeVersionId, studentEnrollmentId, status, totalAmountEtb: days.length * 1000,
        monthlyObligations: { create: days.map((d, i) => ({ periodNo: i + 1, periodLabel: `Fee ${i + 1}`, dueDate: new Date(Date.UTC(2030, 9, d)), amountDue: 1000 })) },
      },
      include: { monthlyObligations: { orderBy: { periodNo: 'asc' } } },
    });
  const sent = (enrollmentId: string) => prisma.outboxEvent.count({ where: { eventType: FEE_REMINDER_EVENT, aggregateId: enrollmentId } });

  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    service = new FeeReminderService(prisma, audit as any);
    yearId = (await prisma.academicYear.create({ data: { code: `F${tag}`, name: `Fees ${tag}`, startDate: new Date('2030-09-01'), endDate: new Date('2031-07-01'), status: 'Planned' } })).id;
    feeVersionId = (await prisma.feeVersion.create({ data: { academicYearId: yearId, versionNo: 1, name: `Fees ${tag}`, effectiveFrom: new Date('2030-09-01'), proposedByUserId: finance } })).id;
    gradeId = ((await prisma.grade.findFirst()) ?? (await prisma.grade.create({ data: { gradeNumber: 9, name: 'Grade 9' } as any }))).id;
  });
  beforeEach(async () => {
    // Fees of earlier tests are settled, so each test counts only its own.
    await prisma.invoice.updateMany({ where: { feeVersionId }, data: { status: 'Cancelled' } });
    await service.setEnabled(true, finance);
  });
  afterAll(async () => {
    await prisma?.systemConfig.deleteMany({ where: { key: 'finance.fee_reminders' } });
    await prisma?.$disconnect();
  });

  it('reminds 3 days before, then weekly, and stops after 3', async () => {
    const s = await student();
    await invoice(s.enrollmentId, [20]);
    const remindedOn: number[] = [];
    for (let day = 10; day <= 31; day += 1) if ((await service.sweep(oct(day))) > 0) remindedOn.push(day);
    for (let day = 32; day <= 45; day += 1) expect(await service.sweep(oct(day))).toBe(0);
    expect(remindedOn).toEqual([17, 24, 31]);
  });

  it('sends one message for all fees of a student, and a later fee starts again', async () => {
    const s = await student();
    const inv = await invoice(s.enrollmentId, [1, 2, 40]);
    await invoice(s.enrollmentId, [3]);
    for (const day of [10, 17, 24]) expect(await service.sweep(oct(day))).toBe(1);
    expect(await service.sweep(oct(31))).toBe(0);
    expect(await service.sweep(oct(37))).toBe(1); // 3 days before the fee of day 40
    const last = await prisma.outboxEvent.findFirstOrThrow({ where: { aggregateId: s.enrollmentId }, orderBy: { createdAt: 'desc' } });
    expect((last.payload as any).obligationIds).toHaveLength(4);
    expect((last.payload as any).obligationIds).toContain(inv.monthlyObligations[2]!.id);
  });

  it('leaves out paid and cancelled fees, students who left, and students nobody can be reached for', async () => {
    const [paid, cancelled, left, unreachable, partly] = await Promise.all([student(), student(), student({ status: 'Withdrawn' }), student({ email: false }), student()]);
    const inv = await invoice(paid.enrollmentId, [1]);
    await prisma.monthlyObligation.updateMany({ where: { invoiceId: inv.id }, data: { status: 'Paid', amountAllocated: 1000 } });
    await invoice(cancelled.enrollmentId, [1], 'Cancelled');
    await invoice(left.enrollmentId, [1]);
    await invoice(unreachable.enrollmentId, [1]);
    const half = await invoice(partly.enrollmentId, [1], 'PartiallyPaid');
    await prisma.monthlyObligation.updateMany({ where: { invoiceId: half.id }, data: { status: 'PartiallyPaid', amountAllocated: 400 } });

    const status = await service.getStatus(oct(10));
    expect(status.due.map((d) => [d.studentCode, d.unpaidEtb, d.firstDueDate, d.overdue, d.guardianInformed])).toEqual([[partly.code, 600, '2030-10-01', true, false]]);
    expect(await service.sweep(oct(10))).toBe(1);
    expect(await sent(partly.enrollmentId)).toBe(1);
  });

  it('sees a guardian only when the link is verified, active and may see the fees', async () => {
    const s = await student({ email: false });
    await invoice(s.enrollmentId, [1]);
    const gp = await prisma.person.create({ data: { firstName: 'G', middleName: '', lastName: tag, gender: 'Female', primaryPhone: '0900000000', primaryEmail: `${randomUUID()}@example.test` } });
    const guardian = await prisma.guardian.create({ data: { personId: gp.id } });
    const link = await prisma.parentStudentLink.create({
      data: { guardianId: guardian.id, studentId: s.studentId, relationshipType: 'Mother', verificationStatus: 'Verified', isActive: true, notificationAccess: true, financialAccess: false },
    });
    expect((await service.getStatus(oct(10))).dueCount).toBe(0);
    await prisma.parentStudentLink.update({ where: { id: link.id }, data: { financialAccess: true } });
    expect((await service.getStatus(oct(10))).due[0]?.guardianInformed).toBe(true);
    await prisma.parentStudentLink.update({ where: { id: link.id }, data: { isActive: false } });
    expect((await service.getStatus(oct(10))).dueCount).toBe(0);
  });

  it('sends nothing while it is off or at night, and once when several servers check together', async () => {
    const s = await student();
    await invoice(s.enrollmentId, [1]);
    await service.setEnabled(false, finance);
    expect(await service.sweep(oct(10))).toBe(0);
    await service.setEnabled(true, finance);
    expect(audit.log).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'FEE_REMINDERS_SWITCHED_ON', actorUserId: finance }), expect.anything());
    expect(await service.sweep(oct(10, 5))).toBe(0); // 8:00
    expect(await service.sweep(oct(10, 14))).toBe(0); // 17:00
    await Promise.all([1, 2, 3, 4].map(() => service.sweep(oct(10))));
    expect(await sent(s.enrollmentId)).toBe(1);
    await expect(service.setEnabled('yes', finance)).rejects.toThrow();
  });
});
