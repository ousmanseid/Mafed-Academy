import { describe, expect, it, vi } from 'vitest';
import { schoolDayRange } from '../../src/common/day-range.js';
import { FinanceController } from '../../src/finance/finance.controller.js';
import { FeeBillingService } from '../../src/finance/fee-billing.service.js';

function controller(prisma: any): any {
  const c = Object.create(FinanceController.prototype);
  c.prisma = prisma;
  return c;
}

describe('finance list filters', () => {
  it('reads a day range as whole Addis Ababa days, both ends included', () => {
    expect(schoolDayRange('2026-12-01', '2026-12-02')).toEqual({
      gte: new Date('2026-11-30T21:00:00Z'),
      lt: new Date('2026-12-02T21:00:00Z'),
    });
    expect(schoolDayRange()).toBeUndefined();
    expect(() => schoolDayRange('2026-12-03', '2026-12-02')).toThrow();
    expect(() => schoolDayRange('yesterday')).toThrow();
  });

  it('receipts: search, channel, dates and paging all reach the database; without them nothing is restricted', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const c = controller({ receipt: { findMany } });
    await c.listReceipts();
    expect(findMany.mock.calls[0]![0]).toMatchObject({ where: {}, take: 50, skip: 0 });
    await c.listReceipts('50', '50', 'abebe', 'office', '2026-12-01', undefined);
    const args = findMany.mock.calls[1]![0];
    expect(args.skip).toBe(50);
    expect(args.where.payment).toEqual({ is: { provider: { not: 'chapa' } } });
    expect(args.where.issuedAt).toEqual({ gte: new Date('2026-11-30T21:00:00Z') });
    expect(args.where.OR).toHaveLength(3);
    await expect(c.listReceipts(undefined, undefined, undefined, 'crypto')).rejects.toThrow();
  });

  it('invoices: the total counts every match, not only the loaded page', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const service: any = Object.create(FeeBillingService.prototype);
    service.prisma = { invoice: { findMany, count: vi.fn().mockResolvedValue(431) } };
    service.mapInvoices = vi.fn().mockResolvedValue([]);
    const out = await service.listInvoices({ take: 25, skip: 50 });
    expect(out.total).toBe(431);
    expect(findMany.mock.calls[0]![0]).toMatchObject({ take: 25, skip: 50 });
  });

  it('invoices: a status is looked for in every invoice, not only the newest 2,000', async () => {
    const row = (n: number, due: number, paid: number) => ({
      id: `i${n}`, status: 'Issued', total: String(due), obligations: 1, allocated: String(paid),
      outstanding: String(due - paid), reductions: null, charges: null, items: 1,
    });
    const all = [...Array.from({ length: 2000 }, (_, n) => row(n, 100, 0)), row(2000, 100, 100)];
    const findMany = vi.fn(async (a: any) =>
      a.where.id ? all.filter((r) => a.where.id.in.includes(r.id)) : all);
    // The sums of one block of invoices: the block's ids are the array among the query's values.
    const $queryRaw = vi.fn(async (_sql: any, ...values: any[]) => {
      const ids = values.flatMap((v) => v?.values ?? []).find(Array.isArray);
      return all.filter((r) => ids.includes(r.id));
    });
    const service: any = Object.create(FeeBillingService.prototype);
    service.prisma = { invoice: { findMany }, $queryRaw };
    service.mapInvoices = async (rows: any[]) => rows;
    const paid = await service.listInvoices({ status: 'Paid', take: 25 });
    expect([paid.total, paid.rows.map((r: any) => r.id)]).toEqual([1, ['i2000']]);
    expect((await service.listInvoices({ status: 'Unpaid', take: 25, skip: 1990 })).rows).toHaveLength(10);
  });
});
