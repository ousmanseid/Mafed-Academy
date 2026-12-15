import { describe, it, expect, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { dedupeFeeItems, feeKey } from '../../src/finance/invoice-builder';
import { FeeIntegrityService } from '../../src/finance/fee-integrity.service';

const line = (id: string, category: string, extra: Partial<{ description: string | null; gradeId: string | null; dueDate: Date | null; createdAt: Date }> = {}) => ({
  id,
  category,
  description: extra.description ?? null,
  gradeId: extra.gradeId ?? null,
  dueDate: extra.dueDate ?? null,
  createdAt: extra.createdAt ?? new Date('2026-12-01'),
  amountEtb: new Prisma.Decimal(500),
  isRecurringPeriodized: false,
});

describe('Fee identity: one fee per category and grade in a tariff', () => {
  it('a name or deadline does not make a second fee (the duplicated registration fee)', () => {
    expect(feeKey(line('a', 'Registration'))).toBe(feeKey(line('b', 'Registration', { description: 'Registration Fee For Applicant' })));
    expect(feeKey(line('a', 'Tuition', { gradeId: 'g9' }))).not.toBe(feeKey(line('b', 'Tuition', { gradeId: 'g10' })));
  });

  it('"Other" fees are told apart by their name', () => {
    expect(feeKey(line('a', 'Other', { description: 'Uniform' }))).not.toBe(feeKey(line('b', 'Other', { description: 'Sports kit' })));
    expect(feeKey(line('a', 'Other', { description: 'Uniform ' }))).toBe(feeKey(line('b', 'Other', { description: 'uniform' })));
  });

  it('keeps one line per fee: the named one with a deadline, and reports the other as a duplicate', () => {
    const plain = line('reg-1', 'Registration', { createdAt: new Date('2026-11-01') });
    const named = line('reg-2', 'Registration', { description: 'Registration Fee For Applicant', dueDate: new Date('2026-12-24'), createdAt: new Date('2026-10-01') });
    const tuition = line('tui', 'Tuition');
    const { items, duplicates } = dedupeFeeItems([plain, tuition, named]);
    expect(items.map((i) => i.id)).toEqual(['tui', 'reg-2']);
    expect(duplicates.map((i) => i.id)).toEqual(['reg-1']);
  });
});

describe('Fee record check (FeeIntegrityService)', () => {
  const reg = { id: 'fi-reg', category: 'Registration', description: null, gradeId: null, dueDate: null, createdAt: new Date(), isRecurringPeriodized: false };
  const regNamed = { ...reg, id: 'fi-reg2', description: 'Registration Fee For Applicant' };
  const tuition = { id: 'fi-tui', category: 'Tuition', description: null, gradeId: 'g9', dueDate: null, createdAt: new Date(), isRecurringPeriodized: true };
  const invoice = (over: any) => ({
    id: 'inv-1',
    invoiceNumber: 'INV-1',
    status: 'Issued',
    applicationId: null,
    studentEnrollmentId: null,
    returningCaseId: null,
    feeVersion: { periodCount: 10 },
    monthlyObligations: [],
    adjustments: [],
    payments: [],
    ...over,
  });
  const make = (invoices: any[]) => {
    const prisma: any = {
      feeVersion: { findMany: vi.fn().mockResolvedValue([]) },
      invoice: { findMany: vi.fn().mockResolvedValue(invoices) },
      application: { findMany: vi.fn().mockResolvedValue([]) },
      studentEnrollment: { findMany: vi.fn().mockResolvedValue([]) },
      payment: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: vi.fn(),
    };
    const chapa: any = { reconcile: vi.fn().mockResolvedValue(null) };
    return { svc: new FeeIntegrityService(prisma, { log: vi.fn() } as any, chapa), prisma, chapa };
  };

  it('an applicant invoice billing the registration fee twice: correct amount is one fee, cancel and reissue', async () => {
    const { svc } = make([
      invoice({
        applicationId: 'app-1',
        totalAmountEtb: new Prisma.Decimal(1000),
        invoiceItems: [
          { description: 'Registration', amountEtb: new Prisma.Decimal(500), feeItem: reg },
          { description: 'Registration Fee For Applicant', amountEtb: new Prisma.Decimal(500), feeItem: regNamed },
        ],
      }),
    ]);
    const out = await svc.report();
    expect(out.invoices[0]).toMatchObject({ kind: 'DuplicateFeeLine', totalEtb: 1000, correctEtb: 500, resolution: 'CancelAndReissue' });
    expect(out.totals.overchargedEtb).toBe(500);
  });

  it('a student invoice mixing the registration fee with per-period tuition: only the registration fee is not owed', async () => {
    // Tuition is stored as one period (3,000) and billed for 10 periods: the invoice total is 30,000 + 800.
    const { svc } = make([
      invoice({
        studentEnrollmentId: 'enr-1',
        totalAmountEtb: new Prisma.Decimal(30800),
        invoiceItems: [
          { description: 'Tuition (Monthly)', amountEtb: new Prisma.Decimal(3000), feeItem: tuition },
          { description: 'Registration (One-time)', amountEtb: new Prisma.Decimal(800), feeItem: reg },
        ],
      }),
    ]);
    const [issue] = (await svc.report()).invoices;
    expect(issue).toMatchObject({ kind: 'RegistrationFeeOnStudent', totalEtb: 30800, correctEtb: 30000, resolution: 'RefundOrAdjust' });
  });

  it('never cancels an invoice with money on it: Finance records a refund or adjustment instead', async () => {
    const paid = invoice({
      applicationId: 'app-1',
      totalAmountEtb: new Prisma.Decimal(1000),
      invoiceItems: [
        { description: 'Registration', amountEtb: new Prisma.Decimal(500), feeItem: reg },
        { description: 'Registration Fee For Applicant', amountEtb: new Prisma.Decimal(500), feeItem: regNamed },
      ],
      payments: [{ amount: new Prisma.Decimal(1000), status: 'Receipted' }],
    });
    const { svc, prisma } = make([paid]);
    const out = await svc.resolve(['inv-1'], 'Registration fee was billed twice.', 'finance-1');
    expect(out.results[0]).toMatchObject({ outcome: 'NeedsRefundOrAdjustment' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('asks Chapa about open online payments before deciding, and needs a reason', async () => {
    const { svc, prisma, chapa } = make([]);
    await expect(svc.resolve(['inv-1'], 'short', 'f')).rejects.toThrow(/reason/);
    prisma.payment.findMany.mockResolvedValue([{ providerReference: 'MF-1' }]);
    // Read after the Chapa check: the invoice (now paid), then no remaining issue on it.
    prisma.invoice.findMany.mockResolvedValueOnce([{ id: 'inv-1', invoiceNumber: 'INV-1', status: 'Paid' }]).mockResolvedValueOnce([]);
    const out = await svc.resolve(['inv-1'], 'Registration fee was billed twice.', 'f');
    expect(chapa.reconcile).toHaveBeenCalledWith('MF-1', 'integrity');
    expect(out.results[0]).toMatchObject({ outcome: 'NoIssue' });
  });
});
