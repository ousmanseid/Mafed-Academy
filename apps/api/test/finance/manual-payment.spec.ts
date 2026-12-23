import { describe, expect, it, vi } from 'vitest';
import { recordManualInvoicePaymentTx, validateManualPayment } from '../../src/finance/manual-payment.js';
import { admissionStageOf, REGISTRATION_FEE_PAYABLE_STATUSES } from '../../src/finance/admission-fee.js';
import { ADMISSION_ONLY_CATEGORIES } from '../../src/finance/invoice-builder.js';

/**
 * Finance-verified (manual) payments: rules that keep hand-recorded money honest. Chapa can never be recorded
 * by hand; amounts above the balance, duplicate references and payments during an open online checkout are
 * refused before anything is written.
 */

const INVOICE_ID = '11111111-1111-4111-8111-111111111111';

function txMock(opts: {
  invoice?: Record<string, unknown> | null;
  openChapa?: boolean;
  outstanding?: number;
  duplicate?: boolean;
}) {
  const outstanding = opts.outstanding ?? 1000;
  const invoice =
    opts.invoice === undefined
      ? { id: INVOICE_ID, invoiceNumber: 'INV-1', status: 'Issued', applicationId: null, returningCaseId: null, studentEnrollmentId: 'e1' }
      : opts.invoice;
  const writes: string[] = [];
  const tx: any = {
    // The row lock returns the locked invoice.
    $queryRaw: vi.fn(async () => (invoice ? [invoice] : [])),
    invoice: {
      findUnique: vi.fn(async (args: any) => {
        if (args.select?.monthlyObligations) {
          return {
            status: 'Issued',
            totalAmountEtb: outstanding,
            monthlyObligations: [{ amountDue: outstanding, amountAllocated: 0, status: 'Due' }],
            adjustments: [],
            payments: [],
          };
        }
        return invoice;
      }),
    },
    payment: {
      findMany: vi.fn(async (args: any) => {
        const [openChapa, sameReference] = args.where.OR;
        expect(openChapa).toEqual({ invoiceId: INVOICE_ID, provider: 'chapa', status: { in: ['Initiated', 'Pending'] } });
        return [
          ...(opts.openChapa ? [{ provider: 'chapa', providerReference: 'MAFED-TX-1' }] : []),
          ...(opts.duplicate ? [{ ...sameReference }] : []),
        ];
      }),
      create: vi.fn(async () => {
        writes.push('payment.create');
        return { id: 'p1' };
      }),
    },
  };
  return { tx, writes };
}

const audit: any = { log: vi.fn() };
const base = { invoiceId: INVOICE_ID, actorUserId: 'u1', actorCode: 'ACT-07' };

describe('validateManualPayment', () => {
  it('refuses Chapa outright (403): only server verification may settle a Chapa payment', () => {
    expect(() => validateManualPayment({ provider: 'Chapa', providerReference: 'MAFED-1', amountEtb: 100 })).toThrow(/cannot be recorded by hand/);
  });

  it('accepts the bank and mobile-money channels and normalises the provider', () => {
    expect(validateManualPayment({ provider: ' BANK ', providerReference: ' FT123 ', amountEtb: '250.005' })).toEqual({
      provider: 'bank',
      providerReference: 'FT123',
      amountEtb: 250.01,
    });
  });

  it.each([
    [{ provider: 'paypal', providerReference: 'X123', amountEtb: 1 }, 'INVALID_PROVIDER'],
    [{ provider: 'bank', providerReference: 'x', amountEtb: 1 }, 'REFERENCE_REQUIRED'],
    [{ provider: 'bank', providerReference: 'FT123', amountEtb: 0 }, 'INVALID_AMOUNT'],
    [{ provider: 'bank', providerReference: 'FT123', amountEtb: 'abc' }, 'INVALID_AMOUNT'],
  ])('rejects %o with %s', (body, subCode) => {
    try {
      validateManualPayment(body);
      throw new Error('expected a validation error');
    } catch (e: any) {
      expect(e.subCode ?? e.response?.subCode).toBe(subCode);
    }
  });
});

describe('recordManualInvoicePaymentTx guards', () => {
  it('refuses while an online Chapa checkout is open for the invoice', async () => {
    const { tx, writes } = txMock({ openChapa: true });
    await expect(recordManualInvoicePaymentTx(tx, audit, { ...base, provider: 'bank', providerReference: 'FT1', amountEtb: 100 })).rejects.toMatchObject({
      subCode: 'CHECKOUT_IN_PROGRESS',
    });
    expect(writes).toEqual([]);
  });

  it('refuses an amount above the outstanding balance', async () => {
    const { tx, writes } = txMock({ outstanding: 500 });
    await expect(recordManualInvoicePaymentTx(tx, audit, { ...base, provider: 'bank', providerReference: 'FT1', amountEtb: 500.5 })).rejects.toMatchObject({
      subCode: 'AMOUNT_EXCEEDS_BALANCE',
    });
    expect(writes).toEqual([]);
  });

  it('refuses a fully paid invoice', async () => {
    const { tx } = txMock({ outstanding: 0 });
    await expect(recordManualInvoicePaymentTx(tx, audit, { ...base, provider: 'bank', providerReference: 'FT1', amountEtb: 1 })).rejects.toMatchObject({
      subCode: 'INVOICE_ALREADY_PAID',
    });
  });

  it('refuses a transaction reference that is already recorded', async () => {
    const { tx, writes } = txMock({ duplicate: true });
    await expect(recordManualInvoicePaymentTx(tx, audit, { ...base, provider: 'bank', providerReference: 'FT1', amountEtb: 100 })).rejects.toMatchObject({
      subCode: 'DUPLICATE_REFERENCE',
    });
    expect(writes).toEqual([]);
  });

  it('refuses a cancelled or missing invoice', async () => {
    const { tx } = txMock({ invoice: null });
    await expect(recordManualInvoicePaymentTx(tx, audit, { ...base, provider: 'bank', providerReference: 'FT1', amountEtb: 1 })).rejects.toThrow(/not found/i);
  });
});

describe('admission fee stages', () => {
  it('an invoice with a Registration or Application item is the pre-submission stage; otherwise the enrollment fees', () => {
    expect(admissionStageOf([{ feeItem: { category: 'Application' } }])).toBe('Application');
    expect(admissionStageOf([{ feeItem: { category: 'Registration' } }])).toBe('Application');
    expect(admissionStageOf([{ feeItem: { category: 'Enrollment' } }])).toBe('Registration');
    expect(REGISTRATION_FEE_PAYABLE_STATUSES).toEqual(['PaymentVerified']);
  });

  it('the registration (and application) fee is paid only by applicants, never billed to enrolled students', () => {
    expect([...ADMISSION_ONLY_CATEGORIES].sort()).toEqual(['application', 'registration']);
  });
});
