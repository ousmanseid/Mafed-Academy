import { describe, it, expect, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { MonthlyObligationService } from '../../src/finance/monthly-obligation.service.js';
import { FeeDistributionService } from '../../src/finance/fee-distribution.service.js';
import { FeeBillingService } from '../../src/finance/fee-billing.service.js';

const fee = (id: string, category: string, gradeId: string | null, amount: number, description: string | null = null) => ({
  id,
  category,
  description,
  gradeId,
  amountEtb: new Prisma.Decimal(amount),
  isRecurringPeriodized: false,
  dueDate: null,
});

/** Published tariff: school-wide tuition, a Grade 9 lab fee, the yearly registration fee and the application fee. */
const TARIFF = {
  id: 'fv-3',
  name: 'School fees',
  versionNo: 3,
  periodCount: 10,
  effectiveFrom: new Date('2026-09-01'),
  feeItems: [
    fee('fi-tuition', 'Tuition', null, 3000),
    fee('fi-lab9', 'Lab', 'g9', 700, 'Science kit'),
    fee('fi-reg', 'Registration', null, 800),
    fee('fi-app', 'Application', null, 200),
  ],
};

function obligationService(opts: {
  enrollments: Array<{ id: string; gradeId: string }>;
  billed: Array<{ enrollmentId: string; feeItemId: string; category: string; description?: string | null; gradeId?: string | null }>;
}) {
  const audit = { log: vi.fn().mockResolvedValue(undefined) };
  const prisma: any = {
    studentEnrollment: {
      findMany: vi.fn(async (args: any) => {
        const sorted = [...opts.enrollments].sort((a, b) => a.id.localeCompare(b.id));
        const start = args.cursor ? sorted.findIndex((e) => e.id === args.cursor.id) + (args.skip ?? 0) : 0;
        return sorted.slice(start, start + args.take);
      }),
    },
    invoiceItem: {
      findMany: vi.fn(async (args: any) =>
        opts.billed
          .filter((b) => args.where.invoice.studentEnrollmentId.in.includes(b.enrollmentId))
          .map((b) => ({
            feeItemId: b.feeItemId,
            invoice: { studentEnrollmentId: b.enrollmentId },
            feeItem: { category: b.category, description: b.description ?? null, gradeId: b.gradeId ?? null },
          })),
      ),
    },
  };
  const feeVersions: any = { getActiveFeeVersion: vi.fn().mockResolvedValue(TARIFF) };
  const service = new MonthlyObligationService(prisma, audit as any, feeVersions, {} as any);
  const billEnrollment = vi
    .spyOn(service, 'billEnrollment')
    .mockImplementation(async () => ({ created: true, invoice: {}, billedFeeItemIds: [], skippedFeeItemIds: [] }) as any);
  return { service, prisma, audit, billEnrollment };
}

describe('Fee distribution: one approved tariff billed to every eligible enrollment', () => {
  it('bills only the fees each enrollment is missing, by grade, never the application fee', async () => {
    const { service, billEnrollment } = obligationService({
      enrollments: [
        { id: 'e1', gradeId: 'g9' },
        { id: 'e2', gradeId: 'g9' },
        { id: 'e3', gradeId: 'g10' },
        { id: 'e4', gradeId: 'g10' },
      ],
      billed: [
        { enrollmentId: 'e2', feeItemId: 'fi-tuition', category: 'Tuition' },
        { enrollmentId: 'e2', feeItemId: 'fi-lab9', category: 'Lab', description: 'Science kit', gradeId: 'g9' },
        // Registration paid at admission (invoice linked to the enrollment): not billed again.
        { enrollmentId: 'e2', feeItemId: 'fi-reg', category: 'Registration' },
        // An older tariff version's tuition (different id, same fee): already billed, not billed again.
        { enrollmentId: 'e4', feeItemId: 'fi-tuition-v2', category: 'Tuition' },
      ],
    });
    const out = await service.billAcademicYear({ academicYearId: 'ay' }, 'director-1');
    // The registration fee is an applicant fee: never billed to an enrolled student.
    expect(out).toMatchObject({ enrollments: 4, invoicesCreated: 2, alreadyInvoiced: 2, noApplicableFees: 0, failed: [] });
    const calls = billEnrollment.mock.calls.map(([dto]) => dto);
    expect(calls).toEqual([
      { studentEnrollmentId: 'e1', feeItemIds: ['fi-tuition', 'fi-lab9'] },
      { studentEnrollmentId: 'e3', feeItemIds: ['fi-tuition'] },
    ]);
  });

  it('reads enrollments page by page (cursor) so a large school is never loaded at once', async () => {
    const enrollments = Array.from({ length: 450 }, (_, i) => ({ id: `e${String(i).padStart(4, '0')}`, gradeId: 'g10' }));
    const { service, prisma, billEnrollment } = obligationService({ enrollments, billed: [] });
    const out = await service.billAcademicYear({ academicYearId: 'ay' }, null, { respectCancelled: true, auditWhenIdle: false });
    expect(out.enrollments).toBe(450);
    expect(billEnrollment).toHaveBeenCalledTimes(450);
    expect(prisma.studentEnrollment.findMany).toHaveBeenCalledTimes(3);
    expect(prisma.studentEnrollment.findMany.mock.calls.every(([a]: any) => a.take === 200)).toBe(true);
    // The automatic sweep counts fees on cancelled invoices as billed (Finance's cancellation is respected).
    expect(prisma.invoiceItem.findMany.mock.calls[0][0].where.invoice.status).toBeUndefined();
  });

  it('reports a failing enrollment and keeps billing the others', async () => {
    const { service, billEnrollment } = obligationService({ enrollments: [{ id: 'e1', gradeId: 'g9' }, { id: 'e2', gradeId: 'g9' }], billed: [] });
    billEnrollment.mockRejectedValueOnce(new Error('lock timeout'));
    const out = await service.billAcademicYear({ academicYearId: 'ay' }, 'u1');
    expect(out.invoicesCreated).toBe(1);
    expect(out.failed).toEqual([{ studentEnrollmentId: 'e1', reason: 'lock timeout' }]);
  });
});

describe('FeeDistributionService sweep', () => {
  const make = (tariff: any) => {
    const prisma: any = {
      feeVersion: { findMany: vi.fn().mockResolvedValue(tariff ? [{ ...tariff, status: 'Active', effectiveTo: null }] : []) },
      studentEnrollment: { aggregate: vi.fn().mockResolvedValue({ _count: { _all: 5 }, _max: { enrolledAt: new Date('2026-12-01') } }) },
      academicYear: { findMany: vi.fn().mockResolvedValue([{ id: 'ay' }]) },
    };
    const obligations: any = {
      billAcademicYear: vi.fn().mockResolvedValue({ feeVersionId: 'fv-3', enrollments: 5, invoicesCreated: 1, alreadyInvoiced: 4, noApplicableFees: 0, failed: [] }),
    };
    return { svc: new FeeDistributionService(prisma, obligations), obligations };
  };

  it('does nothing without a published tariff (no fee is invented)', async () => {
    const { svc, obligations } = make(null);
    expect(await svc.distributeYear('ay', null)).toMatchObject({ skipped: 'no-published-tariff', invoicesCreated: 0 });
    expect(obligations.billAcademicYear).not.toHaveBeenCalled();
  });

  it('skips a year whose tariff and enrollments did not change; approval forces a pass', async () => {
    const { svc, obligations } = make(TARIFF);
    await svc.sweep();
    await svc.sweep();
    expect(obligations.billAcademicYear).toHaveBeenCalledTimes(1);
    expect(obligations.billAcademicYear.mock.calls[0][2]).toMatchObject({ respectCancelled: true });
    await svc.distributeYear('ay', 'director-1', { force: true });
    expect(obligations.billAcademicYear).toHaveBeenCalledTimes(2);
    expect(obligations.billAcademicYear.mock.calls[1][2]).toMatchObject({ respectCancelled: false });
  });
});

describe('Finance posts one fee for Director approval', () => {
  const make = (over: { proposed?: any; createFails?: boolean } = {}) => {
    const prisma: any = {
      academicYear: {
        findFirst: vi.fn().mockResolvedValue({ id: 'ay' }),
        findUnique: vi.fn().mockResolvedValue({ name: '2026/2027' }),
      },
      feeVersion: {
        findFirst: vi.fn().mockResolvedValue(over.proposed ?? null),
        findMany: vi.fn().mockResolvedValue([{ ...TARIFF, status: 'Active', effectiveTo: null }]),
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      // The revision's copies of the published fees.
      feeItem: {
        findMany: vi.fn().mockResolvedValue(
          TARIFF.feeItems.map((f) => ({ id: `copy-${f.id}`, category: f.category, description: f.description, gradeId: f.gradeId })),
        ),
      },
    };
    const feeVersions: any = {
      proposeFeeVersion: vi.fn().mockResolvedValue({ id: 'fv-4' }),
      submitFeeVersion: vi.fn().mockResolvedValue({ id: 'fv-4', status: 'Proposed', name: 'School fees', versionNo: 4 }),
    };
    const feeItems: any = {
      createFeeItem: over.createFails
        ? vi.fn().mockRejectedValue(new Error('Amount must be positive'))
        : vi.fn().mockResolvedValue({ id: 'fi-new' }),
      updateFeeItem: vi.fn().mockResolvedValue({ id: 'copy-fi-reg' }),
    };
    const svc = new FeeBillingService(prisma, { log: vi.fn() } as any, feeVersions, feeItems, {} as any);
    return { svc, prisma, feeVersions, feeItems };
  };

  it('adds a new fee to a revision that keeps every published fee and submits it', async () => {
    const { svc, feeVersions, feeItems } = make();
    const out = await svc.postFee({ category: 'Other', description: 'Uniform', amountEtb: 400 }, 'finance-1');
    expect(feeVersions.proposeFeeVersion).toHaveBeenCalledWith(
      expect.objectContaining({ academicYearId: 'ay', copyFromFeeVersionId: 'fv-3', name: 'School fees', periodCount: 10 }),
      'finance-1',
    );
    expect(feeItems.createFeeItem).toHaveBeenCalledWith(expect.objectContaining({ feeVersionId: 'fv-4', category: 'Other', amountEtb: 400 }), 'finance-1');
    expect(feeItems.updateFeeItem).not.toHaveBeenCalled();
    expect(feeVersions.submitFeeVersion).toHaveBeenCalledWith('fv-4', 'finance-1');
    expect(out).toMatchObject({ action: 'added', basedOn: { id: 'fv-3', name: 'School fees', versionNo: 3 } });
  });

  it('revises the published fee of the same category and grade instead of adding a second one', async () => {
    const { svc, feeItems, feeVersions } = make();
    // The duplicate-registration bug: the same Registration fee posted again under a new name and deadline.
    const out = await svc.postFee({ category: 'Registration', description: 'Registration Fee For Applicant', amountEtb: 800, dueDate: '2026-12-24' }, 'finance-1');
    expect(feeItems.createFeeItem).not.toHaveBeenCalled();
    expect(feeItems.updateFeeItem).toHaveBeenCalledWith(
      'copy-fi-reg',
      expect.objectContaining({ amountEtb: 800, description: 'Registration Fee For Applicant', dueDate: '2026-12-24' }),
      'finance-1',
    );
    expect(feeVersions.submitFeeVersion).toHaveBeenCalledWith('fv-4', 'finance-1');
    expect(out.action).toBe('revised');
  });

  it('a new amount replaces the old one (600, never 500 + 600)', async () => {
    const { svc, feeItems } = make();
    const out = await svc.postFee({ category: 'Registration', amountEtb: 950 }, 'finance-1');
    expect(feeItems.createFeeItem).not.toHaveBeenCalled();
    expect(feeItems.updateFeeItem).toHaveBeenCalledWith('copy-fi-reg', expect.objectContaining({ amountEtb: 950 }), 'finance-1');
    expect(out).toMatchObject({ action: 'revised' });
  });

  it('refuses while another tariff waits for the Director, and refuses a fee that is already published as is', async () => {
    await expect(make({ proposed: { name: 'School fees', versionNo: 4 } }).svc.postFee({ category: 'Other', description: 'Uniform', amountEtb: 400 }, 'f')).rejects.toMatchObject({
      code: expect.anything(),
      message: expect.stringContaining("waiting for the School Director's decision"),
    });
    const { svc, prisma } = make();
    await expect(svc.postFee({ category: 'Lab', description: 'Science kit', gradeId: 'g9', amountEtb: 700 }, 'f')).rejects.toThrow(/already published/);
    expect(prisma.feeVersion.deleteMany).toHaveBeenCalledWith({ where: { id: 'fv-4', status: 'Draft' } });
  });

  it('removes the revision it created when the fee is refused', async () => {
    const { svc, prisma, feeVersions } = make({ createFails: true });
    await expect(svc.postFee({ category: 'Other', description: 'Uniform', amountEtb: -1 }, 'f')).rejects.toThrow('Amount must be positive');
    expect(prisma.feeVersion.deleteMany).toHaveBeenCalledWith({ where: { id: 'fv-4', status: 'Draft' } });
    expect(feeVersions.submitFeeVersion).not.toHaveBeenCalled();
  });
});
