import { describe, it, expect, vi } from 'vitest';
import { SmisDomainError } from '@mafed/shared';
import { pickEffectiveFeeVersion, resolveApplicationFee } from '../../src/finance/invoice-builder.js';
import {
  APPLICATION_PAYABLE_STATUSES,
  ensureApplicationInvoiceTx,
  markApplicationPaymentVerifiedTx,
} from '../../src/finance/admission-fee.js';
import { ChapaPaymentService } from '../../src/finance/chapa/chapa-payment.service.js';

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const version = (over: Record<string, unknown>) => ({
  id: 'fv-1',
  versionNo: 1,
  name: 'Fees',
  status: 'Active',
  periodCount: 10,
  effectiveFrom: new Date('2020-09-01'),
  effectiveTo: null,
  feeItems: [] as any[],
  ...over,
});
const item = (over: Record<string, unknown>) => ({ id: 'fi', category: 'Application', gradeId: null, amountEtb: 600, ...over });

describe('Application fee from the approved tariff (no hardcoded amount)', () => {
  const db = (versions: any[]) => ({
    feeVersion: { findMany: vi.fn().mockResolvedValue(versions) },
    academicYear: { findFirst: vi.fn().mockResolvedValue({ id: 'ay-current' }) },
  });

  it('uses the grade-specific Application fee before the school-wide one', async () => {
    const d = db([version({ feeItems: [item({ id: 'all', amountEtb: 600 }), item({ id: 'g9', gradeId: 'grade-9', amountEtb: 750 })] })]);
    const fee = await resolveApplicationFee(d as any, { academicYearId: 'ay-1', gradeId: 'grade-9' });
    expect(fee).toMatchObject({ amountEtb: 750, feeItemId: 'g9', gradeSpecific: true, feeVersionId: 'fv-1' });
    const other = await resolveApplicationFee(d as any, { academicYearId: 'ay-1', gradeId: 'grade-10' });
    expect(other).toMatchObject({ amountEtb: 600, feeItemId: 'all' });
  });

  it('reads the tariff of the given academic year, else the current year', async () => {
    const d = db([version({ feeItems: [item({})] })]);
    await resolveApplicationFee(d as any, { academicYearId: 'ay-2027' });
    expect(d.feeVersion.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ academicYearId: 'ay-2027' }) }));
    await resolveApplicationFee(d as any, {});
    expect(d.feeVersion.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({ academicYearId: 'ay-current' }) }));
  });

  it('returns null (never a default such as 500) when no approved tariff has an Application fee', async () => {
    expect(await resolveApplicationFee(db([]) as any, { academicYearId: 'ay-1' })).toBeNull();
    expect(await resolveApplicationFee(db([version({ feeItems: [item({ category: 'Tuition' })] })]) as any, { academicYearId: 'ay-1' })).toBeNull();
    // A rejected or unapproved tariff is never used.
    expect(await resolveApplicationFee(db([version({ status: 'Rejected', feeItems: [item({})] })]) as any, { academicYearId: 'ay-1' })).toBeNull();
    expect(await resolveApplicationFee(db([version({ status: 'Proposed', feeItems: [item({})] })]) as any, { academicYearId: 'ay-1' })).toBeNull();
  });

  it('an application keeps the fee in force on its submission date after a later tariff change', async () => {
    const changeOn = day(-10);
    const before = new Date(Date.now() - 20 * 86_400_000);
    const versions = [
      version({ id: 'fv-2', versionNo: 2, effectiveFrom: new Date(changeOn), feeItems: [item({ id: 'new', amountEtb: 900 })] }),
      version({ id: 'fv-1', versionNo: 1, effectiveTo: new Date(new Date(changeOn).getTime() - 86_400_000), feeItems: [item({ id: 'old', amountEtb: 600 })] }),
    ];
    expect((await resolveApplicationFee(db(versions) as any, { academicYearId: 'ay', asOf: before }))!.amountEtb).toBe(600);
    expect((await resolveApplicationFee(db(versions) as any, { academicYearId: 'ay' }))!.amountEtb).toBe(900);
  });

  it('pickEffectiveFeeVersion ignores non-approved versions', () => {
    expect(pickEffectiveFeeVersion([version({ status: 'Draft' }), version({ status: 'Superseded' })])).toBeNull();
  });
});

describe('Application invoice', () => {
  const app = {
    id: 'app-1',
    applicationNumber: 'APP-2026-0001',
    campaignId: 'camp-1',
    targetGradeId: 'grade-9',
    submittedAt: new Date(),
    createdAt: new Date(),
    studentName: 'Hana Bekele',
    paymentInfoJson: { method: 'chapa' },
  };

  const txWith = (existing: any, versions: any[]) => ({
    $executeRaw: vi.fn().mockResolvedValue(1),
    $queryRaw: vi.fn().mockResolvedValue([{ n: 0 }]),
    invoice: {
      findFirst: vi.fn().mockResolvedValue(existing),
      create: vi.fn(async ({ data }: any) => ({ id: 'inv-1', ...data })),
    },
    invoiceItem: { createMany: vi.fn() },
    monthlyObligation: { createMany: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
    admissionCampaign: { findUnique: vi.fn().mockResolvedValue({ academicYearId: 'ay-1' }) },
    academicYear: { findFirst: vi.fn() },
    feeVersion: { findMany: vi.fn().mockResolvedValue(versions) },
    application: { update: vi.fn(), findUnique: vi.fn().mockResolvedValue({ applicantPersonId: 'p-1', enrolledStudentId: null }) },
    // Is the applicant already a Mafed student (same name and date of birth, with an enrollment)? No, by default.
    person: { findUnique: vi.fn().mockResolvedValue({ firstName: 'Hana', lastName: 'Bekele', dateOfBirth: new Date('2012-03-04') }) },
    student: { findFirst: vi.fn().mockResolvedValue(null) },
  });

  it('reuses the existing application invoice instead of creating a second one', async () => {
    const tx = txWith({ id: 'inv-0', invoiceNumber: 'INV-2026-000001', totalAmountEtb: 600, status: 'Issued' }, []);
    const out = await ensureApplicationInvoiceTx(tx as any, app);
    expect(out).toMatchObject({ id: 'inv-0', created: false });
    expect(tx.$executeRaw).toHaveBeenCalled(); // invoicing lock taken before the duplicate check
    expect(tx.invoice.create).not.toHaveBeenCalled();
  });

  it('creates it from the approved tariff, billed to the application (not an enrollment)', async () => {
    const tx = txWith(null, [version({ feeItems: [item({ id: 'fi-app', amountEtb: 650 })] })]);
    const out = await ensureApplicationInvoiceTx(tx as any, app);
    expect(out.created).toBe(true);
    const data = tx.invoice.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ applicationId: 'app-1', studentEnrollmentId: null, feeVersionId: 'fv-1' });
    expect(Number(data.totalAmountEtb)).toBe(650);
    expect(tx.invoiceItem.createMany.mock.calls[0][0].data[0]).toMatchObject({ feeItemId: 'fi-app' });
    const ob = tx.monthlyObligation.createMany.mock.calls[0][0].data;
    expect(ob).toHaveLength(1);
    expect(ob[0]).toMatchObject({ periodLabel: 'Application fee' });
    expect(tx.application.update.mock.calls[0][0].data.paymentInfoJson).toMatchObject({ requiredAmountEtb: 650, method: 'chapa' });
  });

  it('the checkout passes the fee and the student check it already read: no second read inside the lock', async () => {
    const tx = txWith(null, []);
    const fee = {
      feeVersionId: 'fv-7',
      periodCount: 10,
      effectiveFrom: new Date('2026-09-01'),
      amountEtb: 950,
      dueDate: null,
      items: [{ feeItemId: 'fi-reg', category: 'Registration', description: null, amountEtb: 950, dueDate: null }],
    };
    const out = await ensureApplicationInvoiceTx(tx as any, app, { fee: fee as any, notExistingStudent: true });
    expect(out.created).toBe(true);
    expect(Number(tx.invoice.create.mock.calls[0][0].data.totalAmountEtb)).toBe(950);
    expect(tx.invoice.create.mock.calls[0][0].data).toMatchObject({ feeVersionId: 'fv-7', applicationId: 'app-1' });
    expect(tx.feeVersion.findMany).not.toHaveBeenCalled();
    expect(tx.admissionCampaign.findUnique).not.toHaveBeenCalled();
    const studentCheck = tx.$queryRaw.mock.calls.filter((c: any[]) => Array.isArray(c[0]) && c[0].join('').includes('student_enrollment'));
    expect(studentCheck).toHaveLength(0);
  });

  it('a fee passed as "none published" still refuses, as when it is read inside', async () => {
    const tx = txWith(null, []);
    await expect(ensureApplicationInvoiceTx(tx as any, app, { fee: null, notExistingStudent: true })).rejects.toThrow(/registration fee is not set/);
  });

  it('never bills the registration fee to someone already enrolled at Mafed (they re-enroll instead)', async () => {
    const tx = txWith(null, [version({ feeItems: [item({ id: 'fi-app', amountEtb: 650 })] })]);
    // One statement decides it: another person with the same name (case-insensitive) and date of birth who is a
    // student with an enrollment.
    const sqlOf = (call: unknown[]) => (Array.isArray(call[0]) ? (call[0] as string[]).join('?') : String(call[0]));
    tx.$queryRaw.mockImplementation(async (...call: unknown[]) => (sqlOf(call).includes('student_enrollment') ? [{ found: true }] : [{ n: 0 }]));
    await expect(ensureApplicationInvoiceTx(tx as any, app)).rejects.toThrow(/already registered at Mafed Academy/);
    expect(tx.invoice.create).not.toHaveBeenCalled();
    const check = tx.$queryRaw.mock.calls.find((c: unknown[]) => sqlOf(c).includes('student_enrollment'))!;
    const sql = sqlOf(check).replace(/\s+/g, ' ');
    expect(check).toContain(app.id);
    expect(sql).toContain('lower(sp.first_name) = lower(btrim(ap.first_name))');
    expect(sql).toContain('lower(sp.last_name) = lower(btrim(ap.last_name))');
    expect(sql).toContain('sp.date_of_birth = ap.date_of_birth');
    expect(sql).toContain('sp.id <> a.applicant_person_id');
  });

  it('refuses when no approved tariff sets the application fee', async () => {
    const tx = txWith(null, []);
    await expect(ensureApplicationInvoiceTx(tx as any, app)).rejects.toThrow(/registration fee is not set/);
  });
});

describe('Application moves to PaymentVerified once', () => {
  const audit = { log: vi.fn() };
  const input = {
    applicationId: 'app-1',
    paymentId: 'pay-1',
    receiptNumber: 'RCT-2026-000100',
    amountEtb: 650,
    provider: 'chapa',
    providerReference: 'MAFED-TX-1',
    actorUserId: null,
    actorCode: 'CHAPA_GATEWAY',
    verifiedBy: 'Chapa' as const,
  };

  it('moves an approved application on to the Registrar and records it', async () => {
    const tx = {
      application: {
        findUnique: vi.fn().mockResolvedValue({ id: 'app-1', applicationNumber: 'APP-1', status: 'ApprovedByAdmissions', paymentInfoJson: {} }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      applicationStatusHistory: { create: vi.fn() },
    };
    const out = await markApplicationPaymentVerifiedTx(tx as any, audit as any, input);
    expect(out).toMatchObject({ applicationNumber: 'APP-1' });
    const upd = tx.application.updateMany.mock.calls[0][0];
    expect(upd.where).toEqual({ id: 'app-1', status: 'ApprovedByAdmissions', OR: [{ financeStatus: null }, { financeStatus: { not: 'Verified' } }] });
    expect(APPLICATION_PAYABLE_STATUSES).toContain('ApprovedByAdmissions');
    expect(upd.data).toMatchObject({ status: 'PaymentVerified', financeStatus: 'Verified', registrarStatus: 'ReadyForEnrollment' });
    expect(upd.data.paymentInfoJson).toMatchObject({ receiptNumber: 'RCT-2026-000100', verifiedBy: 'Chapa' });
    expect(tx.applicationStatusHistory.create).toHaveBeenCalled();
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'ADMISSION_PAYMENT_VERIFIED' }), tx);
  });

  it('paid before the decision: records the fee as verified and leaves the application with Admissions', async () => {
    for (const status of ['Draft', 'Submitted', 'UnderReview', 'NeedsCorrection']) {
      const tx = {
        application: {
          findUnique: vi.fn().mockResolvedValue({ id: 'app-1', applicationNumber: 'APP-1', status, financeStatus: 'Pending', paymentInfoJson: {} }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        applicationStatusHistory: { create: vi.fn() },
      };
      const out = await markApplicationPaymentVerifiedTx(tx as any, audit as any, input);
      expect(out).toMatchObject({ applicationNumber: 'APP-1', preDecision: true });
      const upd = tx.application.updateMany.mock.calls[0][0];
      expect(upd.data.financeStatus).toBe('Verified');
      expect(upd.data.status).toBeUndefined();
      expect(upd.data.registrarStatus).toBeUndefined();
      expect(tx.applicationStatusHistory.create.mock.calls[0][0].data).toMatchObject({ fromStatus: status, toStatus: status });
    }
  });

  it('does nothing for an application that is already verified or no longer payable', async () => {
    for (const [status, financeStatus] of [['PaymentVerified', 'Verified'], ['Submitted', 'Verified'], ['Rejected', 'Pending'], ['Enrolled', 'Verified'], ['Withdrawn', 'Pending']]) {
      const tx = {
        application: { findUnique: vi.fn().mockResolvedValue({ id: 'app-1', status, financeStatus }), updateMany: vi.fn() },
        applicationStatusHistory: { create: vi.fn() },
      };
      expect(await markApplicationPaymentVerifiedTx(tx as any, audit as any, input)).toBeNull();
      expect(tx.application.updateMany).not.toHaveBeenCalled();
    }
  });

  it('a concurrent verification that lost the conditional update writes nothing', async () => {
    const tx = {
      application: {
        findUnique: vi.fn().mockResolvedValue({ id: 'app-1', status: 'FinancePending', paymentInfoJson: {} }),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      applicationStatusHistory: { create: vi.fn() },
    };
    expect(await markApplicationPaymentVerifiedTx(tx as any, audit as any, input)).toBeNull();
    expect(tx.applicationStatusHistory.create).not.toHaveBeenCalled();
  });
});

describe('Applicant payment ownership (Chapa admission fee)', () => {
  const app = {
    id: 'app-1',
    applicationNumber: 'APP-2026-0007',
    applicantEmail: 'Parent@Example.org',
    applicantUserId: 'user-applicant',
  };
  const service = (found: any = app) =>
    new ChapaPaymentService(
      { application: { findFirst: vi.fn().mockResolvedValue(found) } } as any,
      { log: vi.fn() } as any,
      { status: () => ({ configured: true }) } as any,
      {} as any,
      {} as any,
    );

  it('the applicant email on file proves ownership (case-insensitive)', async () => {
    await expect(service().resolveApplicantApplication('APP-2026-0007', undefined, ' parent@example.org ')).resolves.toMatchObject({ id: 'app-1' });
  });

  it('the signed-in applicant who owns it needs no email', async () => {
    const session = { actorCode: 'ACT-13', userId: 'user-applicant' } as any;
    await expect(service().resolveApplicantApplication('APP-2026-0007', session, undefined)).resolves.toMatchObject({ id: 'app-1' });
  });

  it('anyone else gets the same 404 as a missing application', async () => {
    const other = { actorCode: 'ACT-13', userId: 'someone-else' } as any;
    await expect(service().resolveApplicantApplication('APP-2026-0007', other, undefined)).rejects.toThrow(SmisDomainError);
    await expect(service().resolveApplicantApplication('APP-2026-0007', undefined, 'wrong@example.org')).rejects.toThrow(/not found/i);
    await expect(service().resolveApplicantApplication('APP-2026-0007', undefined, undefined)).rejects.toThrow(/not found/i);
    await expect(service(null).resolveApplicantApplication('APP-2026-9999', undefined, 'parent@example.org')).rejects.toThrow(/not found/i);
    // A student or guardian session cannot use the applicant route either.
    await expect(service().resolveApplicantApplication('APP-2026-0007', { actorCode: 'ACT-11', userId: 'user-applicant' } as any, undefined)).rejects.toThrow(/not found/i);
  });

  it('Finance staff may view (not pay) when allowed', async () => {
    const finance = { actorCode: 'ACT-07', userId: 'fin' } as any;
    await expect(service().resolveApplicantApplication('APP-2026-0007', finance, undefined, { allowStaff: true })).resolves.toMatchObject({ id: 'app-1' });
    await expect(service().resolveApplicantApplication('APP-2026-0007', finance, undefined)).rejects.toThrow(/not found/i);
  });
});
