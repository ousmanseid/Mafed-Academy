/**
 * Real-PostgreSQL test: money posted to one fee from several places at the same moment is all counted.
 *
 * Opt-in and isolated, like enrollment-integrity.db.spec.ts: runs ONLY when MAFED_TEST_DATABASE_URL points at a
 * localhost database with all migrations applied, never against the configured DATABASE_URL.
 *
 *   MAFED_TEST_DATABASE_URL=postgresql://user:pw@localhost:55432/mafed_test npx vitest run test/integration/payment-allocation
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../../src/database/prisma.service.js';
import { PaymentAllocationService } from '../../src/finance/payment-allocation.service.js';
import { RefundAdjustmentService } from '../../src/finance/refund-adjustment.service.js';
import { ChapaPaymentService } from '../../src/finance/chapa/chapa-payment.service.js';
import { recordManualInvoicePaymentTx } from '../../src/finance/manual-payment.js';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL || '';
const isIsolatedLocalDb = /^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\//.test(TEST_URL);
/** Enough attempts that the overlap happens at least once. */
const ROUNDS = 12;

describe.skipIf(!isIsolatedLocalDb)('concurrent money on one fee (isolated test DB)', () => {
  let prisma: PrismaService;
  let allocation: PaymentAllocationService;
  let refunds: RefundAdjustmentService;
  const audit = { log: vi.fn().mockResolvedValue(undefined) };
  const tag = randomUUID().slice(0, 8);
  const [finance, director] = [randomUUID(), randomUUID()];
  let feeVersionId: string;
  let studentId: string;
  let enrollmentId: string;

  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    allocation = new PaymentAllocationService(prisma, audit as any);
    refunds = new RefundAdjustmentService(prisma, audit as any);
    const year = await prisma.academicYear.create({
      data: { code: `R${tag}`, name: `Race ${tag}`, startDate: new Date('2030-09-01'), endDate: new Date('2031-07-01'), status: 'Planned' },
    });
    const version = await prisma.feeVersion.create({
      data: { academicYearId: year.id, versionNo: 1, name: `Race ${tag}`, effectiveFrom: new Date('2030-09-01'), proposedByUserId: finance },
    });
    feeVersionId = version.id;
    const grade =
      (await prisma.grade.findFirst()) ?? (await prisma.grade.create({ data: { gradeNumber: 9, name: `Grade ${tag}` } as any }));
    const person = await prisma.person.create({
      data: { firstName: 'Race', middleName: '', lastName: tag, gender: 'Female', primaryPhone: '0900000000' },
    });
    const student = await prisma.student.create({ data: { personId: person.id, studentCode: `R/${tag}`, enrolledByUserId: finance } });
    studentId = student.id;
    enrollmentId = (await prisma.studentEnrollment.create({ data: { studentId, academicYearId: year.id, gradeId: grade.id } })).id;
  });
  afterAll(() => prisma?.$disconnect());

  async function makeInvoice(dues: number[], studentEnrollmentId: string | null = null) {
    return prisma.invoice.create({
      data: {
        invoiceNumber: `R-${randomUUID().slice(0, 20)}`,
        feeVersionId,
        studentEnrollmentId,
        totalAmountEtb: dues.reduce((s, d) => s + d, 0),
        monthlyObligations: {
          create: dues.map((d, i) => ({ periodNo: i + 1, periodLabel: `Month ${i + 1}`, dueDate: new Date(Date.UTC(2030, 9 + i, 1)), amountDue: d })),
        },
      },
      include: { monthlyObligations: { orderBy: { periodNo: 'asc' } } },
    });
  }
  const makePayment = (amount: number, extra: object = {}) =>
    prisma.payment.create({ data: { provider: 'bank_transfer', providerReference: randomUUID(), amount, status: 'Verified', ...extra } });

  /** Every fee's stored balance equals its ledger, stays within what is due, and its status says the same. */
  async function expectBalanced(invoiceId: string, allocated: number[]) {
    const rows = await prisma.monthlyObligation.findMany({
      where: { invoiceId },
      orderBy: { periodNo: 'asc' },
      include: { paymentAllocation: true },
    });
    const figures = rows.map((o) => {
      const [paid, due] = [Number(o.amountAllocated), Number(o.amountDue)];
      return { paid, ledger: o.paymentAllocation.reduce((s, a) => s + Number(a.amount), 0), status: o.status, expected: paid <= 0 ? 'Unpaid' : paid >= due ? 'Paid' : 'PartiallyPaid' };
    });
    expect(figures).toEqual(figures.map((f, i) => ({ paid: allocated[i], ledger: allocated[i], status: f.expected, expected: f.expected })));
  }

  it('counts every part payment posted to one fee at the same moment', async () => {
    for (let r = 0; r < ROUNDS; r += 1) {
      const inv = await makeInvoice([1000]);
      const payments = await Promise.all([100, 200, 300, 400].map((a) => makePayment(a)));
      await Promise.all(payments.map((p) => allocation.allocatePayment(p.id, [{ obligationId: inv.monthlyObligations[0]!.id, amountEtb: Number(p.amount) }])));
      await expectBalanced(inv.id, [1000]);
    }
  });

  it('does not block two payments that cover the same fees in opposite order', async () => {
    for (let r = 0; r < ROUNDS; r += 1) {
      const [a, b] = [await makeInvoice([500]), await makeInvoice([500])];
      const ids = [a.monthlyObligations[0]!.id, b.monthlyObligations[0]!.id];
      const [p, q] = await Promise.all([makePayment(200), makePayment(200)]);
      await Promise.all([
        allocation.allocatePayment(p.id, ids.map((obligationId) => ({ obligationId, amountEtb: 100 }))),
        allocation.allocatePayment(q.id, [...ids].reverse().map((obligationId) => ({ obligationId, amountEtb: 100 }))),
      ]);
      await expectBalanced(a.id, [200]);
      await expectBalanced(b.id, [200]);
    }
  });

  it('keeps a payment that arrives while a refund of another one is approved', async () => {
    for (let r = 0; r < ROUNDS; r += 1) {
      const inv = await makeInvoice([1000]);
      const ob = inv.monthlyObligations[0]!.id;
      const [old, next] = await Promise.all([makePayment(300), makePayment(400)]);
      await allocation.allocatePayment(old.id, [{ obligationId: ob, amountEtb: 300 }]);
      const refund = await prisma.refund.create({ data: { paymentId: old.id, amountEtb: 300, reason: 'Race test refund', requestedByUserId: finance } });
      await Promise.all([
        refunds.reviewRefund({ refundId: refund.id, decision: 'Approve' } as any, director),
        allocation.allocatePayment(next.id, [{ obligationId: ob, amountEtb: 400 }]),
      ]);
      await expectBalanced(inv.id, [400]);
    }
  });

  it('keeps two refunds of different payments on one fee', async () => {
    for (let r = 0; r < ROUNDS; r += 1) {
      const inv = await makeInvoice([1000]);
      const payments = [await makePayment(300), await makePayment(400)];
      for (const p of payments) await allocation.allocatePayment(p.id, [{ obligationId: inv.monthlyObligations[0]!.id, amountEtb: Number(p.amount) }]);
      const asked = await Promise.all(
        payments.map((p) => prisma.refund.create({ data: { paymentId: p.id, amountEtb: 100, reason: 'Race test refund', requestedByUserId: finance } })),
      );
      await Promise.all(asked.map((x) => refunds.reviewRefund({ refundId: x.id, decision: 'Approve' } as any, director)));
      await expectBalanced(inv.id, [500]);
    }
  });

  it('reverses two refunds of the same payment one after the other', async () => {
    for (let r = 0; r < ROUNDS; r += 1) {
      const inv = await makeInvoice([500, 500]);
      const p = await makePayment(1000);
      await allocation.allocatePayment(p.id, inv.monthlyObligations.map((o) => ({ obligationId: o.id, amountEtb: 500 })));
      const asked = await Promise.all(
        [400, 300].map((amountEtb) => prisma.refund.create({ data: { paymentId: p.id, amountEtb, reason: 'Race test refund', requestedByUserId: finance } })),
      );
      await Promise.all(asked.map((x) => refunds.reviewRefund({ refundId: x.id, decision: 'Approve' } as any, director)));
      await expectBalanced(inv.id, [300, 0]);
    }
  });

  it('settles two online payments of one invoice across its months and marks it paid', async () => {
    const chapa = new ChapaPaymentService(prisma, audit as any, {} as any, allocation, { issueReceipt: vi.fn() } as any);
    for (let r = 0; r < ROUNDS; r += 1) {
      const inv = await makeInvoice([1000, 1000]);
      const payments = await Promise.all([600, 1400].map((a) => makePayment(a, { provider: 'chapa', invoiceId: inv.id })));
      await Promise.all(payments.map((p) => chapa.settle(p.id)));
      await expectBalanced(inv.id, [1000, 1000]);
      expect((await prisma.invoice.findUnique({ where: { id: inv.id } }))!.status).toBe('Paid');
    }
  });

  it('counts a payment recorded by hand and an allocation made at the same moment', async () => {
    for (let r = 0; r < ROUNDS; r += 1) {
      const inv = await makeInvoice([1000]);
      const p = await makePayment(300);
      await Promise.all([
        allocation.allocatePayment(p.id, [{ obligationId: inv.monthlyObligations[0]!.id, amountEtb: 300 }]),
        prisma.$transaction((tx) =>
          recordManualInvoicePaymentTx(tx, audit as any, {
            invoiceId: inv.id, provider: 'bank', providerReference: `M${randomUUID().slice(0, 12)}`, amountEtb: 400, actorUserId: finance, actorCode: 'ACT-07',
          }),
        ),
      ]);
      await expectBalanced(inv.id, [700]);
    }
  });

  it('saves one receipt event with a payment recorded by hand, and none when the recording fails', async () => {
    const inv = await makeInvoice([1000]);
    const providerReference = `M${randomUUID().slice(0, 12)}`;
    const record = (after?: () => void) =>
      prisma.$transaction(async (tx) => {
        const done = await recordManualInvoicePaymentTx(tx, audit as any, {
          invoiceId: inv.id, provider: 'bank', providerReference, amountEtb: 400, actorUserId: finance, actorCode: 'ACT-07',
        });
        after?.();
        return done;
      });
    const before = await prisma.outboxEvent.count();
    await expect(record(() => { throw new Error('rolled back'); })).rejects.toThrow('rolled back');
    expect(await prisma.outboxEvent.count()).toBe(before);
    const paid = await record();
    const events = await prisma.outboxEvent.findMany({ where: { aggregateId: paid.paymentId } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      eventType: 'payment.allocated_and_receipted', status: 'Pending',
      payload: { paymentId: paid.paymentId, receiptNumber: paid.receiptNumber, amountEtb: 400, coveredObligationIds: [inv.monthlyObligations[0]!.id] },
    });
    await expect(record()).rejects.toThrow(); // same reference again
    expect(await prisma.outboxEvent.count()).toBe(before + 1);
  });

  it('gives the right status when a discount and a payment meet', async () => {
    for (let r = 0; r < ROUNDS; r += 1) {
      const inv = await makeInvoice([1000]);
      const p = await makePayment(600);
      await Promise.all([
        allocation.allocatePayment(p.id, [{ obligationId: inv.monthlyObligations[0]!.id, amountEtb: 600 }]),
        refunds.createAdjustment({ invoiceId: inv.id, adjustmentType: 'Credit', amountEtb: 400, reason: 'Race test discount' } as any, director),
      ]);
      await expectBalanced(inv.id, [600]);
    }
  });

  it('auto-allocates two payments of one student across the open months', async () => {
    for (let r = 0; r < ROUNDS; r += 1) {
      const inv = await makeInvoice([1000, 1000], enrollmentId);
      const payments = await Promise.all([600, 600].map((a) => makePayment(a, { studentId })));
      await Promise.all(payments.map((p) => allocation.autoAllocatePayment(p.id, finance)));
      await expectBalanced(inv.id, [1000, 200]);
      await prisma.invoice.update({ where: { id: inv.id }, data: { status: 'Cancelled' } }); // not open for the next round
    }
  });
});
