import { describe, expect, it, vi } from 'vitest';
import { retireApplicantFeeInvoicesOfStudents } from '../../src/finance/enrollment-billing.js';

type Inv = {
  id: string;
  invoiceNumber: string;
  status: string;
  categories: string[];
  allocated?: number;
  payments?: string[];
};

function harness(invoices: Inv[]) {
  const byId = new Map(invoices.map((i) => [i.id, i]));
  const updates: string[] = [];
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    invoice: {
      findUnique: vi.fn(async ({ where }: any) => {
        const i = byId.get(where.id);
        if (!i) return null;
        return {
          invoiceNumber: i.invoiceNumber,
          status: i.status,
          invoiceItems: i.categories.map((category) => ({ feeItem: { category } })),
          monthlyObligations: [{ amountAllocated: i.allocated ?? 0 }],
          payments: (i.payments ?? []).map((status) => ({ status })),
        };
      }),
      update: vi.fn(async ({ where, data }: any) => {
        byId.get(where.id)!.status = data.status;
        updates.push(where.id);
      }),
    },
  };
  const prisma = {
    invoice: { findMany: vi.fn(async () => invoices.map((i) => ({ id: i.id }))) },
    $transaction: vi.fn(async (fn: any) => fn(tx)),
  };
  const audit = { log: vi.fn().mockResolvedValue(undefined) };
  return { prisma, audit, updates, byId };
}

describe('registration fee is for new applicants only: retiring old student registration invoices', () => {
  it('cancels an unpaid registration-only invoice of an enrolled student, with an audit record', async () => {
    const h = harness([{ id: 'a', invoiceNumber: 'INV-1', status: 'Issued', categories: ['Registration'] }]);
    const out = await retireApplicantFeeInvoicesOfStudents(h.prisma as any, h.audit);
    expect(out).toEqual(['INV-1']);
    expect(h.byId.get('a')!.status).toBe('Cancelled');
    expect(h.audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'INVOICE_CANCELLED', entityId: 'a' }), expect.anything());
  });

  it('keeps invoices with money received, an open online payment, or other fees on them', async () => {
    const h = harness([
      { id: 'paid', invoiceNumber: 'INV-2', status: 'Issued', categories: ['Registration'], allocated: 100 },
      { id: 'verified', invoiceNumber: 'INV-3', status: 'Issued', categories: ['Registration'], payments: ['Verified'] },
      { id: 'open', invoiceNumber: 'INV-4', status: 'Issued', categories: ['Registration'], payments: ['Pending'] },
      { id: 'mixed', invoiceNumber: 'INV-5', status: 'Issued', categories: ['Registration', 'Tuition'] },
      { id: 'done', invoiceNumber: 'INV-6', status: 'Paid', categories: ['Registration'] },
    ]);
    const out = await retireApplicantFeeInvoicesOfStudents(h.prisma as any, h.audit);
    expect(out).toEqual([]);
    expect(h.updates).toEqual([]);
  });

  it('a failed earlier payment does not block the clean-up', async () => {
    const h = harness([{ id: 'f', invoiceNumber: 'INV-7', status: 'Overdue', categories: ['registration'], payments: ['Failed'] }]);
    expect(await retireApplicantFeeInvoicesOfStudents(h.prisma as any, h.audit)).toEqual(['INV-7']);
  });
});
