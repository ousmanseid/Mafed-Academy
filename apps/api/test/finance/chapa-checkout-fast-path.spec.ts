import { describe, it, expect, vi, beforeEach } from 'vitest';

// The invoice snapshot is the one read the checkout makes before deciding; each test sets what it returns.
const snapshots = vi.hoisted(() => ({ queue: [] as unknown[][] }));
vi.mock('../../src/finance/chapa/invoice-snapshot.js', () => ({
  loadInvoiceSnapshots: vi.fn(async () => snapshots.queue.shift() ?? []),
}));

import { ChapaPaymentService } from '../../src/finance/chapa/chapa-payment.service.js';

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);

function invoice(payments: Array<{ amount: number; status: string; providerReference: string | null; createdAt: Date; checkoutUrl: string | null }>, over: Record<string, unknown> = {}) {
  return {
    id: 'inv-1',
    invoiceNumber: 'INV-2026-000001',
    totalAmountEtb: 950,
    status: 'Issued',
    issuedAt: new Date(),
    studentEnrollmentId: null,
    returningCaseId: null,
    applicationId: 'app-1',
    returningCase: null,
    feeVersion: { academicYearId: 'ay-1', name: 'School Fee' },
    invoiceItems: [{ description: 'Registration fee', amountEtb: 950, feeItem: { category: 'Registration', dueDate: null } }],
    monthlyObligations: [{ id: 'mo-1', amountDue: 950, amountAllocated: 0, status: 'Unpaid', dueDate: new Date(), periodNo: 1, periodLabel: null }],
    adjustments: [],
    payments,
    ...over,
  };
}

function service() {
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([{ id: 'inv-1' }]),
    payment: { create: vi.fn().mockResolvedValue({ id: 'pay-new' }) },
    paymentEvent: { create: vi.fn() },
  };
  const prisma = {
    $transaction: vi.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
    $executeRaw: vi.fn().mockResolvedValue(1),
    payment: { findFirst: vi.fn() },
  };
  const client = {
    initialize: vi.fn().mockResolvedValue({ checkoutUrl: 'https://checkout.chapa.global/test/new', chapaReference: 'APx' }),
    callbackUrl: () => null,
    returnUrl: () => null,
    status: () => ({ configured: true }),
  };
  const audit = { log: vi.fn() };
  const svc = new ChapaPaymentService(prisma as any, audit as any, client as any, {} as any, {} as any);
  return { svc, prisma, tx, client, audit };
}

const request = { invoiceId: 'inv-1', payerUserId: null, studentId: null, applicationId: 'app-1', method: null, payer: {}, title: 'MAFED Admission Fee', actorCode: 'ACT-13' };

describe('Chapa checkout: Pay pressed again returns the open checkout at once', () => {
  beforeEach(() => {
    snapshots.queue = [];
  });

  it('reuses an open checkout for the same amount without a transaction, a lock or a Chapa call', async () => {
    const { svc, prisma, client } = service();
    snapshots.queue.push([invoice([{ amount: 950, status: 'Pending', providerReference: 'MF-OPEN', createdAt: minutesAgo(5), checkoutUrl: 'https://checkout.chapa.global/test/open' }])]);
    const out = await (svc as any).openCheckout(request);
    expect(out).toEqual({ txRef: 'MF-OPEN', checkoutUrl: 'https://checkout.chapa.global/test/open', amountEtb: 950, reused: true });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(client.initialize).not.toHaveBeenCalled();
  });

  it('refuses a second checkout for a different amount while one is open (no double charge)', async () => {
    const { svc, prisma } = service();
    snapshots.queue.push([invoice([{ amount: 500, status: 'Pending', providerReference: 'MF-OPEN', createdAt: minutesAgo(5), checkoutUrl: 'https://checkout.chapa.global/test/open' }])]);
    await expect((svc as any).openCheckout(request)).rejects.toMatchObject({ subCode: 'CHECKOUT_IN_PROGRESS' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuses a paid or cancelled invoice before anything is written', async () => {
    const { svc, prisma } = service();
    snapshots.queue.push([invoice([], { monthlyObligations: [{ id: 'mo-1', amountDue: 950, amountAllocated: 950, status: 'Paid', dueDate: new Date(), periodNo: 1, periodLabel: null }] })]);
    await expect((svc as any).openCheckout(request)).rejects.toMatchObject({ subCode: 'INVOICE_ALREADY_PAID' });
    snapshots.queue.push([invoice([], { status: 'Cancelled' })]);
    await expect((svc as any).openCheckout(request)).rejects.toThrow(/not found/i);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('opens a new checkout under the invoice lock, re-checking the amount there, and saves the link in one statement', async () => {
    const { svc, prisma, tx, client } = service();
    const fresh = invoice([]);
    snapshots.queue.push([fresh], [fresh]);
    const out = await (svc as any).openCheckout(request);
    expect(out).toMatchObject({ checkoutUrl: 'https://checkout.chapa.global/test/new', amountEtb: 950, reused: false });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.payment.create.mock.calls[0][0].data).toMatchObject({ invoiceId: 'inv-1', amount: expect.anything(), status: 'Initiated' });
    expect(Number(tx.payment.create.mock.calls[0][0].data.amount)).toBe(950);
    expect(client.initialize).toHaveBeenCalledTimes(1);
    // Link and Pending event in one atomic statement, only for an attempt still Initiated.
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    const sql = (prisma.$executeRaw.mock.calls[0][0] as string[]).join('?');
    expect(sql).toContain("status = 'Initiated'");
    expect(sql).toContain('INSERT INTO payment_event');
  });

  it('a checkout older than 30 minutes is not reused: a fresh one is opened', async () => {
    const { svc, client } = service();
    const old = invoice([{ amount: 950, status: 'Failed', providerReference: 'MF-OLD', createdAt: minutesAgo(45), checkoutUrl: 'https://checkout.chapa.global/test/old' }]);
    snapshots.queue.push([old], [old]);
    const out = await (svc as any).openCheckout(request);
    expect(out.reused).toBe(false);
    expect(client.initialize).toHaveBeenCalledTimes(1);
  });
});
