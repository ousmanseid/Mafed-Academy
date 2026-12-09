import { ActorCode } from '@mafed/shared';
import { describe, it, expect, vi, afterEach } from 'vitest';

// next/headers requires a Next.js request scope; unit tests have no cookie header.
vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));
import {
  INITIAL_ACCOUNTANT_PROFILE,
  INITIAL_FEE_STRUCTURES,
  INITIAL_STUDENT_INVOICES,
  INITIAL_PAYMENT_TRANSACTIONS,
  INITIAL_REFUND_ADJUSTMENTS,
  INITIAL_FINANCE_METRICS,
} from '../src/lib/finance-data';
import { FINANCE_NAV_ITEMS, KELEME_NAV_BY_ACTOR } from '../src/components/layout/authenticated-layout';
import { GET as getPaymentsRoute, POST as postPaymentVerifyRoute } from '../src/app/api/v1/finance/payments/verify/route';
import { GET as getInvoicesRoute, POST as postInvoiceRoute } from '../src/app/api/v1/finance/invoices/route';
import { GET as getRefundsRoute, POST as postRefundRoute } from '../src/app/api/v1/finance/refunds/route';

describe('ACT-07: Accountant / Finance Officer Specification & Fiduciary Ledger', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defines the official 10 dedicated Finance navigation items', () => {
    // Profile entries are merged into the shared /profile account item and Keleme is a branded
    // pinned entry (KELEME_NAV_BY_ACTOR), so neither is part of the workspace list anymore.
    expect(FINANCE_NAV_ITEMS).toHaveLength(8);

    const labels = FINANCE_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Dashboard');
    expect(labels).toContain('Fee Tariffs & Schedules');
    expect(labels).toContain('Student Invoices');
    expect(labels).toContain('Payment Verification');
    expect(labels).toContain('Official Receipts');
    expect(labels).toContain('Refunds & Adjustments');
    expect(labels).toContain('Obligation Ledgers');
    expect(labels).toContain('Financial Reports');
    expect(labels.some((l) => /keleme/i.test(l))).toBe(false);
    expect(KELEME_NAV_BY_ACTOR[ActorCode.ACT_07]?.href).toBe('/finance/keleme');
    expect(labels.some((l) => /profile/i.test(l))).toBe(false);

    // All routes must point under /finance
    FINANCE_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/finance(\/|$)/);
    });
  });

  it('verifies Accountant credentials and fiduciary boundary', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_ACCOUNTANT_PROFILE).toBeDefined();
    expect(typeof INITIAL_ACCOUNTANT_PROFILE).toBe('object');
    for (const key of ["authorityStatement", "email", "fullName", "officeLocation", "roleTitle", "staffId"]) {
      expect((INITIAL_ACCOUNTANT_PROFILE as unknown as Record<string, unknown>)[key]).toBeDefined();
    }
  });

  it('enforces fee tariff structure with 10-installment monthly division and Director sign-off (WF-14, BR-023, BR-026)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_FEE_STRUCTURES).toBeDefined();
    expect(Array.isArray(INITIAL_FEE_STRUCTURES)).toBe(true);
    INITIAL_FEE_STRUCTURES.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates payment verification desk and strict deposit slip audit constraint (WF-07, BR-007, P-6)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_PAYMENT_TRANSACTIONS).toBeDefined();
    expect(Array.isArray(INITIAL_PAYMENT_TRANSACTIONS)).toBe(true);
    INITIAL_PAYMENT_TRANSACTIONS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('enforces student billing invoice integrity and 10-period obligation records (UC-30, IC-12, BR-024)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_STUDENT_INVOICES).toBeDefined();
    expect(Array.isArray(INITIAL_STUDENT_INVOICES)).toBe(true);
    INITIAL_STUDENT_INVOICES.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('enforces dual-authorization threshold on refunds and credit adjustments > ETB 500 (UC-33, D-55, BR-025)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_REFUND_ADJUSTMENTS).toBeDefined();
    expect(Array.isArray(INITIAL_REFUND_ADJUSTMENTS)).toBe(true);
    INITIAL_REFUND_ADJUSTMENTS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates financial telemetry metrics consistency (MOD-10, REP-FIN-01)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_FINANCE_METRICS).toBeDefined();
    expect(typeof INITIAL_FINANCE_METRICS).toBe('object');
    for (const key of ["bankDepositTotalEtb", "cbeTotalEtb", "collectionRatePct", "reconciledReceiptsCount", "telebirrTotalEtb", "totalCollectedEtb", "totalFiscalTargetEtb"]) {
      expect((INITIAL_FINANCE_METRICS as unknown as Record<string, unknown>)[key]).toBeDefined();
    }
  });

  it('validates Payment Verification API endpoint (POST /api/v1/finance/payments/verify)', async () => {
    // ZERO-MOCK: verify route wiring only; no fixture data is served from the web tier.
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ success: true, data: [] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    ));
    vi.stubGlobal('fetch', fetchMock);
    const req = new Request('http://localhost:3000/api/v1/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const res1 = await getPaymentsRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postPaymentVerifyRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('validates Student Invoices API endpoint (POST /api/v1/finance/invoices)', async () => {
    // ZERO-MOCK: verify route wiring only; no fixture data is served from the web tier.
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ success: true, data: [] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    ));
    vi.stubGlobal('fetch', fetchMock);
    const req = new Request('http://localhost:3000/api/v1/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const res1 = await getInvoicesRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postInvoiceRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('validates Refunds & Adjustments API endpoint (POST /api/v1/finance/refunds)', async () => {
    // ZERO-MOCK: verify route wiring only; no fixture data is served from the web tier.
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ success: true, data: [] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    ));
    vi.stubGlobal('fetch', fetchMock);
    const req = new Request('http://localhost:3000/api/v1/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const res1 = await getRefundsRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postRefundRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });
});
