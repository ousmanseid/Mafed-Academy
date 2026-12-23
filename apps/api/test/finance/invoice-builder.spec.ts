import { describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import {
  applyReduction,
  derivedInvoiceStatus,
  feeItemLabel,
  invoiceFigures,
  nextInvoiceNumber,
  nextReceiptNumber,
  planDueDates,
} from '../../src/finance/invoice-builder.js';
import { executeRawMock, savedPeriods } from './saved-periods.js';

const D = (n: number) => new Prisma.Decimal(n);

describe('invoice-builder (MOD-10 billing rules)', () => {
  it('figures come from obligations and adjustments, not from the invoice header alone', () => {
    const f = invoiceFigures({
      totalAmountEtb: D(30000),
      monthlyObligations: [
        { amountDue: D(3000), amountAllocated: D(3000), status: 'Paid' },
        { amountDue: D(3000), amountAllocated: D(1000), status: 'PartiallyPaid' },
        { amountDue: D(0), amountAllocated: D(0), status: 'Adjusted' },
      ],
      adjustments: [
        { adjustmentType: 'Credit', amountEtb: D(3000) },
        { adjustmentType: 'Debit', amountEtb: D(200) },
      ],
    });
    expect(f).toEqual({ original: 30000, reductions: 3000, charges: 200, paid: 4000, outstanding: 2000 });
  });

  it('invoices without obligations count only verified payments; a paid or cancelled one owes nothing', () => {
    const legacy = {
      status: 'Issued',
      totalAmountEtb: new Prisma.Decimal(1000),
      monthlyObligations: [],
      adjustments: [{ adjustmentType: 'Credit', amountEtb: new Prisma.Decimal(100) }],
      payments: [
        { amount: new Prisma.Decimal(400), status: 'Receipted' },
        { amount: new Prisma.Decimal(500), status: 'Pending' },
        { amount: new Prisma.Decimal(900), status: 'Failed' },
      ],
    };
    expect(invoiceFigures(legacy)).toEqual({ original: 1000, reductions: 100, charges: 0, paid: 400, outstanding: 500 });
    expect(invoiceFigures({ ...legacy, payments: [] }).outstanding).toBe(900);
    expect(invoiceFigures({ ...legacy, status: 'Paid', payments: [] }).outstanding).toBe(0);
    expect(invoiceFigures({ ...legacy, status: 'Cancelled' }).outstanding).toBe(0);
  });

  it('derives statuses; pending money never makes an invoice paid', () => {
    expect(derivedInvoiceStatus('Issued', { paid: 0, outstanding: 800, reductions: 0 })).toBe('Issued');
    expect(derivedInvoiceStatus('Issued', { paid: 300, outstanding: 500, reductions: 0 })).toBe('PartiallyPaid');
    expect(derivedInvoiceStatus('PartiallyPaid', { paid: 800, outstanding: 0, reductions: 0 })).toBe('Paid');
    expect(derivedInvoiceStatus('Issued', { paid: 0, outstanding: 0, reductions: 800 })).toBe('Waived');
    expect(derivedInvoiceStatus('Cancelled', { paid: 0, outstanding: 800, reductions: 0 })).toBe('Cancelled');
  });

  it('labels fee items for invoices and receipts', () => {
    expect(feeItemLabel({ category: 'Lab', description: 'Science lab', isRecurringPeriodized: false })).toBe('Lab: Science lab (One-time)');
    expect(feeItemLabel({ category: 'Tuition', description: null, isRecurringPeriodized: true })).toBe('Tuition (Monthly)');
  });

  it('numbers invoices sequentially per year from the database', async () => {
    const tx: any = { $queryRaw: vi.fn().mockResolvedValue([{ n: 41 }]) };
    expect(await nextInvoiceNumber(tx, new Date('2026-12-08'))).toBe('INV-2026-000042');
    tx.$queryRaw.mockResolvedValue([{ n: null }]);
    expect(await nextInvoiceNumber(tx, new Date('2027-01-02'))).toBe('INV-2027-000001');
  });

  it('numbers receipts from the highest issued number under a lock, so gaps or races never repeat a number', async () => {
    const calls: string[] = [];
    const tx: any = {
      $executeRaw: vi.fn(async () => { calls.push('lock'); return 1; }),
      $queryRaw: vi.fn(async () => { calls.push('max'); return [{ n: 26 }]; }),
    };
    expect(await nextReceiptNumber(tx, new Date('2026-12-08'))).toBe('RCT-2026-000027');
    expect(calls).toEqual(['lock', 'max']);
    tx.$queryRaw = vi.fn().mockResolvedValue([{ n: null }]);
    expect(await nextReceiptNumber(tx, new Date('2027-01-02'))).toBe('RCT-2027-000001');
  });

  it('a discount cuts the unpaid part from the last period backwards and never touches money received', async () => {
    const tx: any = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      $executeRaw: executeRawMock(),
      invoice: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'inv-1',
          status: 'PartiallyPaid',
          totalAmountEtb: D(3000),
          adjustments: [],
          monthlyObligations: [
            { id: 'p3', periodNo: 3, amountDue: D(1000), amountAllocated: D(0), status: 'Unpaid' },
            { id: 'p2', periodNo: 2, amountDue: D(1000), amountAllocated: D(400), status: 'PartiallyPaid' },
            { id: 'p1', periodNo: 1, amountDue: D(1000), amountAllocated: D(1000), status: 'Paid' },
          ],
        }),
        update: vi.fn(),
      },
      monthlyObligation: { update: vi.fn() },
      adjustment: { create: vi.fn(async ({ data }: any) => ({ id: 'adj-1', ...data })) },
    };
    await applyReduction(tx, { invoiceId: 'inv-1', kind: 'Credit', amountEtb: 1300, reason: 'Sibling discount', approvedByUserId: 'u1' });
    expect(savedPeriods(tx.$executeRaw)).toEqual([
      { id: 'p3', amountDue: '0.00', status: 'Adjusted' },
      { id: 'p2', amountDue: '700.00', status: 'PartiallyPaid' },
    ]);
    expect(tx.monthlyObligation.update).not.toHaveBeenCalled();
    await expect(
      applyReduction(tx, { invoiceId: 'inv-1', kind: 'Credit', amountEtb: 1601, reason: 'Too much', approvedByUserId: 'u1' }),
    ).rejects.toMatchObject({ subCode: 'REDUCTION_EXCEEDS_BALANCE' });
  });

  describe('planDueDates (tariff payment deadlines)', () => {
    const d = (x: Date) => x.toISOString().slice(0, 10);
    const effectiveFrom = new Date('2026-09-01T00:00:00Z');
    const issuedAt = new Date('2026-09-10T00:00:00Z');

    it('a one-time fee with a deadline is due on that deadline', () => {
      const out = planDueDates({
        periods: 1,
        hasRecurring: false,
        effectiveFrom,
        issuedAt,
        oneTimeDeadline: new Date('2026-09-20T00:00:00Z'),
      });
      expect(out.map(d)).toEqual(['2026-09-20']);
    });

    it('a recurring deadline sets period 1 and the same day of the following months', () => {
      const out = planDueDates({
        periods: 3,
        hasRecurring: true,
        effectiveFrom,
        issuedAt,
        recurringDeadline: new Date('2026-10-15T00:00:00Z'),
      });
      expect(out.map(d)).toEqual(['2026-10-15', '2026-11-15', '2026-12-15']);
    });

    it('an earlier one-time deadline replaces the first period date only', () => {
      const out = planDueDates({
        periods: 2,
        hasRecurring: true,
        effectiveFrom,
        issuedAt,
        recurringDeadline: new Date('2026-10-15T00:00:00Z'),
        oneTimeDeadline: new Date('2026-09-25T00:00:00Z'),
      });
      expect(out.map(d)).toEqual(['2026-09-25', '2026-11-15']);
    });

    it('without deadlines keeps one due date per period', () => {
      const out = planDueDates({ periods: 4, hasRecurring: true, effectiveFrom, issuedAt });
      expect(out).toHaveLength(4);
      for (let i = 1; i < out.length; i++) expect(out[i].getTime()).toBeGreaterThan(out[i - 1].getTime());
    });
  });
});
