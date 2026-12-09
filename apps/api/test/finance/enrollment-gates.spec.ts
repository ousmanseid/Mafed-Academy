import { describe, expect, it, vi } from 'vitest';
import { assertAdmissionFeesCleared, assertReturningCleared } from '../../src/finance/enrollment-billing.js';

/**
 * Finance gates shared by every path that creates or re-enrolls a student (Registrar desk and the legacy
 * /students/enrollment endpoints): application fee verified (gate 1), registration fees paid (gate 2, C-21),
 * returning students cleared by Finance (WF-03). Real implementation over an in-memory database double.
 */

const obligation = (due: number, allocated: number, periodNo = 1) => ({ periodNo, amountDue: due, amountAllocated: allocated, status: allocated >= due ? 'Paid' : 'Due' });

function admissionDb(registrationInvoice: null | { due: number; paid: number }) {
  return {
    invoice: {
      findFirst: vi.fn(async () => (registrationInvoice ? { id: 'inv_reg', invoiceNumber: 'INV-REG', totalAmountEtb: registrationInvoice.due, status: 'Issued' } : null)),
      findUnique: vi.fn(async () =>
        registrationInvoice
          ? {
              status: 'Issued',
              totalAmountEtb: registrationInvoice.due,
              monthlyObligations: [obligation(registrationInvoice.due, registrationInvoice.paid)],
              adjustments: [],
              payments: [],
            }
          : null,
      ),
    },
    // No approved tariff in these doubles: with no registration invoice, nothing is charged.
    admissionCampaign: { findUnique: vi.fn(async () => null) },
    academicYear: { findFirst: vi.fn(async () => null), findUnique: vi.fn(async () => null) },
    feeVersion: { findFirst: vi.fn(async () => null), findMany: vi.fn(async () => []) },
  } as any;
}

const app = (financeStatus: string | null) => ({ id: 'app_1', campaignId: null, targetGradeId: null, financeStatus });

describe('assertAdmissionFeesCleared (finance gates 1 and 2)', () => {
  it('refuses while the application fee is not verified', async () => {
    await expect(assertAdmissionFeesCleared(admissionDb(null), app('Pending'))).rejects.toMatchObject({ subCode: 'APPLICATION_FEE_UNPAID' });
    await expect(assertAdmissionFeesCleared(admissionDb(null), app(null))).rejects.toMatchObject({ subCode: 'APPLICATION_FEE_UNPAID' });
  });

  it('refuses while registration fees are outstanding, even partly paid', async () => {
    await expect(assertAdmissionFeesCleared(admissionDb({ due: 800, paid: 0 }), app('Verified'))).rejects.toMatchObject({ subCode: 'REGISTRATION_FEES_UNPAID' });
    await expect(assertAdmissionFeesCleared(admissionDb({ due: 800, paid: 400 }), app('Verified'))).rejects.toThrow(/400\.00 ETB outstanding on INV-REG/);
  });

  it('passes once both are settled, and for a campaign that charges no application fee', async () => {
    await expect(assertAdmissionFeesCleared(admissionDb({ due: 800, paid: 800 }), app('Verified'))).resolves.toMatchObject({ cleared: true });
    await expect(assertAdmissionFeesCleared(admissionDb({ due: 800, paid: 800 }), app('NotRequired'))).resolves.toMatchObject({ cleared: true });
  });
});

function returningDb(opts: { retCase: null | { financeCleared: boolean }; first?: [number, number]; rest?: [number, number] }) {
  return {
    returningCase: {
      findFirst: vi.fn(async () => (opts.retCase ? { id: 'case_1', caseCode: 'RET-2026-0001', ...opts.retCase } : null)),
    },
    invoice: {
      findFirst: vi.fn(async () =>
        opts.first
          ? {
              id: 'inv_ret',
              invoiceNumber: 'INV-RET',
              status: 'Issued',
              totalAmountEtb: opts.first[0] + (opts.rest?.[0] ?? 0),
              monthlyObligations: [obligation(...opts.first, 1), ...(opts.rest ? [obligation(...opts.rest, 2)] : [])],
              adjustments: [],
            }
          : null,
      ),
    },
  } as any;
}

describe('assertReturningCleared (WF-03)', () => {
  it('refuses without a returning case for the academic year', async () => {
    await expect(assertReturningCleared(returningDb({ retCase: null }), 'stud_1', 'year_1')).rejects.toMatchObject({ subCode: 'RETURNING_CASE_REQUIRED' });
  });

  it('refuses while the first period of the re-enrollment invoice is unpaid', async () => {
    const db = returningDb({ retCase: { financeCleared: false }, first: [3500, 1000], rest: [3500, 0] });
    await expect(assertReturningCleared(db, 'stud_1', 'year_1')).rejects.toThrow(/2500\.00 ETB due now/);
  });

  it('passes once the first period is paid, or Finance has cleared the case', async () => {
    await expect(assertReturningCleared(returningDb({ retCase: { financeCleared: false }, first: [3500, 3500], rest: [3500, 0] }), 'stud_1', 'year_1')).resolves.toMatchObject({ id: 'case_1' });
    await expect(assertReturningCleared(returningDb({ retCase: { financeCleared: true }, first: [3500, 0] }), 'stud_1', 'year_1')).resolves.toMatchObject({ id: 'case_1' });
  });
});
