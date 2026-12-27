import { describe, expect, it, vi } from 'vitest';
import { ChapaPaymentService } from '../../src/finance/chapa/chapa-payment.service.js';
import { EnrollmentWorkflowService } from '../../src/portals/enrollment-workflow.service.js';

describe('Chapa Payment & Registration Workflow Recovery', () => {
  it('re-runs settle() when a Receipted payment has an unsynced application financeStatus and reports workflowSynced accurately', async () => {
    const unsyncedRow = {
      id: 'pay-1',
      status: 'Receipted',
      amount: '500',
      currency: 'ETB',
      payment_method: null,
      student_id: null,
      payer_user_id: null,
      application_id: 'app-1',
      invoice_application_id: 'app-1',
      invoice_returning_case_id: null,
      created_at: new Date('2026-12-20T15:53:12Z'),
      invoice_number: 'INV-2026-000025',
      application_number: 'APP-2026-0009',
      application_status: 'Draft',
      application_finance_status: 'Pending',
      rc_finance_cleared: null,
      receipt_id: 'rct-1',
      receipt_number: 'RCT-2026-000013',
      receipt_issued_at: new Date('2026-12-20T15:56:31Z'),
      issued_to_name: 'Gelila Abebaw',
    };
    const syncedRow = {
      ...unsyncedRow,
      application_finance_status: 'Verified',
    };

    const queryRaw = vi
      .fn()
      .mockResolvedValueOnce([syncedRow]);
    const prisma = {
      $queryRaw: queryRaw,
      invoice: { findFirst: vi.fn().mockResolvedValue({ id: 'inv-1' }) },
      application: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'app-1',
          applicationNumber: 'APP-2026-0009',
          status: 'Draft',
          financeStatus: 'Pending',
          applicantEmail: 'solomonseid2020@gmail.com',
          applicantUserId: null,
        }),
      },
    } as any;

    const svc = new ChapaPaymentService(
      prisma,
      { log: vi.fn() } as any,
      { status: () => ({ configured: true }), verify: vi.fn() } as any,
      {} as any,
      {} as any,
    );
    const settleSpy = vi.spyOn(svc, 'settle').mockResolvedValue(undefined);

    const view = await (svc as any).checkedView('MF2612202C20B13094', unsyncedRow);
    expect(settleSpy).toHaveBeenCalledWith('pay-1');
    // Second read returned syncedRow, so final view accurately confirms workflowSynced: true.
    expect(view.workflowSynced).toBe(true);
    expect(view.applicationFinanceStatus).toBe('Verified');
    expect(view.receiptNumber).toBe('RCT-2026-000013');
    // If settle() could not yet sync it, toView() must explicitly return workflowSynced: false.
    const pendingView = (svc as any).toView('MF2612202C20B13094', unsyncedRow);
    expect(pendingView.workflowSynced).toBe(false);
    expect(pendingView.message).toContain('Updating your application status');
  });

  it('self-heals lagging application.financeStatus inside finalizeApplicationSubmission when a settled payment and Paid invoice exist', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const historyCreate = vi.fn().mockResolvedValue({});
    const auditLog = vi.fn().mockResolvedValue(undefined);
    const prisma = {
      application: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({
            id: 'app-9',
            applicationNumber: 'APP-2026-0009',
            status: 'Draft',
            financeStatus: 'Pending',
            applicantEmail: 'solomonseid2020@gmail.com',
            applicantUserId: null,
            studentName: 'Gelila Abebaw',
            gradeLevel: 'Grade 11',
            admissionCycle: '2026/2027',
            parentContactJson: null,
            campaign: { applicationFeeRequired: true },
          })
          .mockResolvedValueOnce({ status: 'Submitted' }),
      },
      payment: { count: vi.fn().mockResolvedValue(1) },
      invoice: { findFirst: vi.fn().mockResolvedValue({ status: 'Paid' }) },
      $transaction: vi.fn(async (cb: any) =>
        cb({
          application: { updateMany },
          applicationStatusHistory: { create: historyCreate, findFirst: vi.fn().mockResolvedValue({ id: 'hist-1' }) },
          outboxEvent: { create: vi.fn() },
        }),
      ),
    } as any;

    const svc = Object.create(EnrollmentWorkflowService.prototype) as any;
    svc.prisma = prisma;
    svc.audit = { log: auditLog };
    svc.notifyAdmissionOfficers = vi.fn().mockResolvedValue(undefined);
    svc.inviteApplicationGuardian = vi.fn().mockResolvedValue(null);
    svc.announceSubmittedApplication = vi.fn();

    const res = await svc.finalizeApplicationSubmission('APP-2026-0009', {
      email: 'solomonseid2020@gmail.com',
    });

    expect(res.success).toBe(true);
    expect(res.status).toBe('Submitted');
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'app-9', status: 'Draft' },
        data: expect.objectContaining({
          status: 'Submitted',
          financeStatus: 'Verified',
        }),
      }),
    );
  });

  it('still blocks finalizeApplicationSubmission when no settled payment exists', async () => {
    const prisma = {
      application: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'app-10',
          applicationNumber: 'APP-2026-0010',
          status: 'Draft',
          financeStatus: 'Pending',
          applicantEmail: 'new@example.org',
          applicantUserId: null,
          studentName: 'Unpaid Student',
          gradeLevel: 'Grade 9',
          admissionCycle: '2026/2027',
          parentContactJson: null,
          campaign: { applicationFeeRequired: true },
        }),
      },
      payment: { count: vi.fn().mockResolvedValue(0) },
    } as any;

    const svc = Object.create(EnrollmentWorkflowService.prototype) as any;
    svc.prisma = prisma;

    await expect(
      svc.finalizeApplicationSubmission('APP-2026-0010', { email: 'new@example.org' }),
    ).rejects.toThrow(/registration fee has not been paid/i);
  });

  it('blocks finalizeApplicationSubmission when payment exists but invoice is still unpaid', async () => {
    const prisma = {
      application: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'app-11',
          applicationNumber: 'APP-2026-0011',
          status: 'Draft',
          financeStatus: 'Pending',
          applicantEmail: 'partial@example.org',
          applicantUserId: null,
          studentName: 'Partial Student',
          gradeLevel: 'Grade 9',
          admissionCycle: '2026/2027',
          parentContactJson: null,
          campaign: { applicationFeeRequired: true },
        }),
      },
      payment: { count: vi.fn().mockResolvedValue(1) },
      invoice: { findFirst: vi.fn().mockResolvedValue({ status: 'Issued' }) },
    } as any;

    const svc = Object.create(EnrollmentWorkflowService.prototype) as any;
    svc.prisma = prisma;

    await expect(
      svc.finalizeApplicationSubmission('APP-2026-0011', { email: 'partial@example.org' }),
    ).rejects.toThrow(/still being finalized/i);
  });

  it('reconcile() without known row uses $queryRaw (not invalid invoice.application filter) to detect unsynced receipted payments', async () => {
    const queryRaw = vi.fn().mockResolvedValueOnce([{ id: 'pay-unsynced' }]);
    const invoiceFindFirst = vi.fn();
    const prisma = {
      payment: {
        findFirst: vi.fn().mockResolvedValueOnce({
          id: 'pay-unsynced',
          status: 'Receipted',
          amount: '500',
          currency: 'ETB',
          createdAt: new Date('2026-12-20T15:53:12Z'),
          receipt: { id: 'rct-1' },
        }),
      },
      invoice: { findFirst: invoiceFindFirst },
      $queryRaw: queryRaw,
    } as any;

    const svc = new ChapaPaymentService(
      prisma,
      { log: vi.fn() } as any,
      { status: () => ({ configured: true }), verify: vi.fn() } as any,
      {} as any,
      {} as any,
    );
    const settleSpy = vi.spyOn(svc, 'settle').mockResolvedValue(undefined);

    const res = await svc.reconcile('MF2612202C20B13094', 'webhook');
    expect(res).toEqual({ status: 'Receipted' });
    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(invoiceFindFirst).not.toHaveBeenCalled();
    expect(settleSpy).toHaveBeenCalledWith('pay-unsynced');
  });

  it('reconcile() without known row skips settle() when $queryRaw confirms workflow is already synced', async () => {
    const queryRaw = vi.fn().mockResolvedValueOnce([]);
    const prisma = {
      payment: {
        findFirst: vi.fn().mockResolvedValueOnce({
          id: 'pay-synced',
          status: 'Receipted',
          amount: '500',
          currency: 'ETB',
          createdAt: new Date('2026-12-20T15:53:12Z'),
          receipt: { id: 'rct-2' },
        }),
      },
      $queryRaw: queryRaw,
    } as any;

    const svc = new ChapaPaymentService(
      prisma,
      { log: vi.fn() } as any,
      { status: () => ({ configured: true }), verify: vi.fn() } as any,
      {} as any,
      {} as any,
    );
    const settleSpy = vi.spyOn(svc, 'settle').mockResolvedValue(undefined);

    const res = await svc.reconcile('MF2612202C20B13095', 'sweep');
    expect(res).toEqual({ status: 'Receipted' });
    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(settleSpy).not.toHaveBeenCalled();
  });

  it('reconcileOpenAttempts() queries unsynced receipted payments via $queryRaw without invalid Prisma relations', async () => {
    const queryRaw = vi.fn().mockResolvedValueOnce([{ id: 'pay-sweep-1' }]);
    const paymentFindMany = vi
      .fn()
      .mockResolvedValueOnce([]) // open attempts
      .mockResolvedValueOnce([]); // unfinished without receipt
    const prisma = {
      payment: { findMany: paymentFindMany },
      $queryRaw: queryRaw,
    } as any;

    const svc = new ChapaPaymentService(
      prisma,
      { log: vi.fn() } as any,
      { status: () => ({ configured: true }), verify: vi.fn() } as any,
      {} as any,
      {} as any,
    );
    const completeSpy = vi
      .spyOn(svc as any, 'completeOutcomes')
      .mockResolvedValue([]);

    const out = await svc.reconcileOpenAttempts(25);
    expect(out).toEqual({ checked: 0, verified: 0, failed: 0, settled: 1 });
    expect(paymentFindMany).toHaveBeenCalledTimes(2);
    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(completeSpy).toHaveBeenCalledWith('pay-sweep-1');
  });
});
