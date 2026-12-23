import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

// Finance tariff list: current tariffs and an Archive of replaced or deactivated ones; Delete on unused tariffs.
const api = vi.hoisted(() => ({
  tariffs: [] as any[],
  posts: [] as Array<{ path: string; body: unknown }>,
}));
vi.mock('@/hooks/use-realtime-sync', () => ({ useRealtimeSync: () => undefined }));
vi.mock('../src/components/finance/post-fee-card', () => ({ PostFeeCard: () => null }));
vi.mock('../src/components/finance/fee-integrity-card', () => ({ FeeIntegrityCard: () => null }));
vi.mock('../src/components/finance/billing-client', async (orig) => ({
  ...(await orig<typeof import('../src/components/finance/billing-client')>()),
  billingReference: vi.fn(async () => ({ academicYears: [{ id: 'ay-1', code: '2026', name: '2026/2027', isCurrent: true, startDate: '2026-09-01', endDate: '2027-07-31' }], grades: [], categories: [] })),
  billingGet: vi.fn(async (path: string) => {
    if (path === 'tariffs') return api.tariffs;
    return [];
  }),
  billingPost: vi.fn(async (path: string, body: unknown) => {
    api.posts.push({ path, body });
    return {};
  }),
}));

import { TariffBoard } from '../src/components/finance/tariff-board';

const tariff = (over: Record<string, unknown>) => ({
  id: 'fv',
  name: 'School Fee',
  versionNo: 1,
  status: 'Active',
  billable: false,
  published: false,
  editable: false,
  deactivatable: false,
  academicYearId: 'ay-1',
  academicYear: '2026/2027',
  periodCount: 10,
  effectiveFrom: '2026-09-01',
  createdAt: '2026-09-01T00:00:00Z',
  invoiceCount: 0,
  deletable: false,
  deleteBlockedReason: null,
  archived: false,
  money: { liveInvoices: 0, billedEtb: 0, paidEtb: 0, outstandingEtb: 0 },
  duplicateFeeItemIds: [],
  feeItems: [],
  ...over,
});

describe('Finance tariff list: Archive and permanent delete', () => {
  let container: HTMLDivElement;
  let root: Root;
  const flush = async (rounds = 8) => {
    for (let i = 0; i < rounds; i++) await act(async () => await Promise.resolve());
  };
  const cards = () => [...container.querySelectorAll('[data-testid^="tariff-"]')].map((c) => c.querySelector('h2')?.parentElement?.textContent ?? '');
  const button = (text: RegExp, scope: ParentNode = container) => [...scope.querySelectorAll('button')].find((b) => text.test(b.textContent || ''));

  const dialog = () => document.querySelector('[data-testid="app-dialog"]') as HTMLElement;

  beforeEach(async () => {
    api.posts = [];
    api.tariffs = [
      tariff({ id: 'fv-12', versionNo: 12, status: 'Active', billable: true, published: true, invoiceCount: 1, deleteBlockedReason: '1 invoice was issued from this tariff, so it is kept for the financial record.' }),
      tariff({ id: 'fv-11', versionNo: 11, status: 'Superseded', archived: true, deletable: true }),
      tariff({ id: 'fv-10', versionNo: 10, status: 'Superseded', archived: true, invoiceCount: 7, deleteBlockedReason: '7 invoices were issued from this tariff, so it is kept for the financial record. It stays in the archive and is never billed again.' }),
      tariff({ id: 'fv-13', versionNo: 13, status: 'Draft', editable: true, deletable: true }),
    ];
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root.render(React.createElement(TariffBoard, { mode: 'finance' })));
    await flush();
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  it('lists current tariffs first; replaced ones sit under Archive with a count', async () => {
    const shown = cards().join(' | ');
    expect(shown).toContain('v12');
    expect(shown).toContain('v13');
    expect(shown).not.toContain('v11');
    expect(shown).not.toContain('v10');
    expect(button(/^Archive \(2\)$/)).toBeTruthy();
    await act(async () => button(/^Archive/)!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await flush();
    const archived = cards().join(' | ');
    expect(archived).toContain('v11');
    expect(archived).toContain('v10');
    expect(archived).not.toContain('v12');
  });

  it('an unused archived tariff can be deleted permanently after confirming; a used one explains why it is kept', async () => {
    await act(async () => button(/^Archive/)!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await flush();
    const unused = container.querySelector('[data-testid="tariff-fv-11"]')!;
    const used = container.querySelector('[data-testid="tariff-fv-10"]')!;
    expect(button(/Delete/, used)).toBeFalsy();
    expect(used.textContent).toContain('7 invoices were issued from this tariff');
    await act(async () => button(/Delete/, unused)!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await flush();
    expect(dialog().textContent).toContain('This cannot be undone.');
    expect(api.posts).toEqual([]);
    await act(async () => button(/^Delete permanently$/, dialog())!.click());
    await flush();
    expect(api.posts).toEqual([{ path: 'tariffs/fv-11/delete', body: {} }]);
  });

  it('nothing is deleted when Finance cancels the confirmation', async () => {
    const draft = container.querySelector('[data-testid="tariff-fv-13"]')!;
    await act(async () => button(/Delete/, draft)!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await flush();
    await act(async () => button(/^Cancel$/, dialog())!.click());
    await flush();
    expect(api.posts).toEqual([]);
  });

  it('the tariff billing now offers no Delete', () => {
    const active = container.querySelector('[data-testid="tariff-fv-12"]')!;
    expect(button(/Delete/, active)).toBeFalsy();
  });
});
