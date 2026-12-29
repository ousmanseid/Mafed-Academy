import { describe, it, expect, beforeEach, vi } from 'vitest';
import { RefundAdjustmentService } from '../../src/finance/refund-adjustment.service.js';
import { Prisma } from '@prisma/client';
import { invoiceFigures } from '../../src/finance/invoice-builder.js';
import { executeRawMock, savedPeriods } from './saved-periods.js';

const PAY = '00000000-0000-4000-8000-0000000000a1';
const REF = '00000000-0000-4000-8000-0000000000b1';
const INV = '00000000-0000-4000-8000-0000000000c1';

describe('RefundAdjustmentService (BR-024, BR-025, SC-06, SC-29, TC-046)', () => {
  let service: RefundAdjustmentService;
  let mockPrisma: any;
  let mockAudit: any;
  let mockRealtime: any;

  beforeEach(() => {
    mockPrisma = {
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
      $queryRaw: vi.fn().mockResolvedValue([]),
      $executeRaw: executeRawMock(),
      notification: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
      payment: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      refund: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        aggregate: vi.fn().mockResolvedValue({ _sum: { amountEtb: null } }),
      },
      paymentEvent: {
        create: vi.fn(),
      },
      invoice: {
        findUnique: vi.fn(),
        findFirst: vi.fn().mockResolvedValue(null), // not a document fee
        update: vi.fn(),
      },
      monthlyObligation: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      paymentAllocation: {
        findMany: vi.fn().mockResolvedValue([]),
        createMany: vi.fn(),
      },
      adjustment: {
        create: vi.fn(),
      },
    };

    mockAudit = {
      log: vi.fn().mockResolvedValue({ id: 'aud-1' }),
    };
    mockRealtime = { publish: vi.fn(), pushNotifications: vi.fn() };

    service = new RefundAdjustmentService(mockPrisma, mockAudit, undefined, mockRealtime);
  });

  describe('Refund Workflow (BR-024, SC-06, TC-046)', () => {
    it('rejects refund request when reason is under 10 characters', async () => {
      await expect(
        service.requestRefund(
          { paymentId: '00000000-0000-4000-8000-0000000000a1', amountEtb: 500, reason: 'Short' },
          'accountant-1',
        ),
      ).rejects.toThrow(/justification reason must be at least 10 characters/);
    });

    it('rejects refund request when refund exceeds available balance', async () => {
      mockPrisma.payment.findUnique.mockResolvedValue({
        id: '00000000-0000-4000-8000-0000000000a1',
        amount: new Prisma.Decimal(1000),
        status: 'Receipted',
        refunds: [
          { status: 'Approved', amountEtb: new Prisma.Decimal(700) },
        ],
      });

      await expect(
        service.requestRefund(
          {
            paymentId: '00000000-0000-4000-8000-0000000000a1',
            amountEtb: 400,
            reason: 'Excess payment withdrawal request',
          },
          'accountant-1',
        ),
      ).rejects.toThrow(/exceeds available refundable balance/);
    });

    it('successfully creates refund request in Pending status', async () => {
      mockPrisma.payment.findUnique.mockResolvedValue({
        id: '00000000-0000-4000-8000-0000000000a1',
        amount: new Prisma.Decimal(1000),
        status: 'Receipted',
        refunds: [],
      });

      mockPrisma.refund.create.mockImplementation(async ({ data }: any) => ({
        id: '00000000-0000-4000-8000-0000000000b1',
        ...data,
        createdAt: new Date(),
      }));

      const result = await service.requestRefund(
        {
          paymentId: '00000000-0000-4000-8000-0000000000a1',
          amountEtb: 1000,
          reason: 'Student transferred to another school',
        },
        'accountant-1',
      );

      expect(result.status).toBe('Pending');
      expect(result.amountEtb).toBe(1000);
      expect(result.requestedByUserId).toBe('accountant-1');
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('strictly prohibits self-approval by the requester (SC-06, SC-29, BR-024)', async () => {
      mockPrisma.refund.findUnique.mockResolvedValue({
        id: '00000000-0000-4000-8000-0000000000b1',
        status: 'Pending',
        requestedByUserId: 'director-accountant-same-user',
        amountEtb: new Prisma.Decimal(1000),
        payment: { id: '00000000-0000-4000-8000-0000000000a1', amount: new Prisma.Decimal(1000) },
      });

      await expect(
        service.reviewRefund(
          { refundId: '00000000-0000-4000-8000-0000000000b1', decision: 'Approve' },
          'director-accountant-same-user', // Same user attempting self-approval
        ),
      ).rejects.toThrow(/Requester cannot approve their own refund/);
    });

    it('allows distinct authorized director to approve refund and transitions payment to Refunded (BR-024, TC-046)', async () => {
      mockPrisma.refund.findUnique.mockResolvedValue({
        id: '00000000-0000-4000-8000-0000000000b1',
        status: 'Pending',
        requestedByUserId: 'accountant-1',
        amountEtb: new Prisma.Decimal(1000),
        payment: { id: '00000000-0000-4000-8000-0000000000a1', status: 'Receipted', amount: new Prisma.Decimal(1000) },
      });

      mockPrisma.refund.update.mockResolvedValue({
        id: '00000000-0000-4000-8000-0000000000b1',
        paymentId: '00000000-0000-4000-8000-0000000000a1',
        status: 'Approved',
        amountEtb: new Prisma.Decimal(1000),
        reason: 'Student transferred',
        requestedByUserId: 'accountant-1',
        approvedByUserId: 'director-2',
        createdAt: new Date(),
      });

      const result = await service.reviewRefund(
        { refundId: '00000000-0000-4000-8000-0000000000b1', decision: 'Approve', reviewerComment: 'Verified school transfer documents' },
        'director-2',
      );

      expect(result.status).toBe('Approved');
      expect(result.approvedByUserId).toBe('director-2');

      // Payment updated to Refunded
      expect(mockPrisma.payment.update).toHaveBeenCalledWith({
        where: { id: '00000000-0000-4000-8000-0000000000a1' },
        data: { status: 'Refunded' },
      });

      expect(mockPrisma.paymentEvent.create).toHaveBeenCalled();
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('reverses the refunded amount out of the ledger, latest period first, without deleting history', async () => {
      mockPrisma.refund.findUnique.mockResolvedValue({
        id: '00000000-0000-4000-8000-0000000000b2',
        status: 'Pending',
        requestedByUserId: 'accountant-1',
        amountEtb: new Prisma.Decimal(500),
        payment: { id: '00000000-0000-4000-8000-0000000000a2', status: 'Receipted', amount: new Prisma.Decimal(1000) },
      });
      mockPrisma.refund.update.mockResolvedValue({
        id: '00000000-0000-4000-8000-0000000000b2', paymentId: '00000000-0000-4000-8000-0000000000a2', status: 'Approved', amountEtb: new Prisma.Decimal(500), reason: 'Overpaid by mistake',
        requestedByUserId: 'accountant-1', approvedByUserId: 'director-2', createdAt: new Date(),
      });
      mockPrisma.paymentAllocation.findMany.mockResolvedValue([
        { obligationId: '00000000-0000-4000-8000-0000000000d1', amount: new Prisma.Decimal(600), obligation: { periodNo: 1, amountDue: new Prisma.Decimal(600), amountAllocated: new Prisma.Decimal(600), invoiceId: '00000000-0000-4000-8000-0000000000c1' } },
        { obligationId: '00000000-0000-4000-8000-0000000000d2', amount: new Prisma.Decimal(400), obligation: { periodNo: 2, amountDue: new Prisma.Decimal(400), amountAllocated: new Prisma.Decimal(400), invoiceId: '00000000-0000-4000-8000-0000000000c1' } },
      ]);
      mockPrisma.invoice.findUnique.mockResolvedValue({
        status: 'Paid',
        totalAmountEtb: new Prisma.Decimal(1000),
        monthlyObligations: [
          { amountDue: new Prisma.Decimal(600), amountAllocated: new Prisma.Decimal(500), status: 'PartiallyPaid' },
          { amountDue: new Prisma.Decimal(400), amountAllocated: new Prisma.Decimal(0), status: 'Unpaid' },
        ],
        adjustments: [],
      });

      await service.reviewRefund({ refundId: '00000000-0000-4000-8000-0000000000b2', decision: 'Approve', reviewerComment: 'Confirmed overpayment' }, 'director-2');

      // Compensating (negative) allocations: period 2 fully, then 100 of period 1.
      expect(mockPrisma.paymentAllocation.createMany).toHaveBeenCalledWith({
        data: [
          { paymentId: '00000000-0000-4000-8000-0000000000a2', obligationId: '00000000-0000-4000-8000-0000000000d2', amount: new Prisma.Decimal('-400.00'), allocatedByUserId: 'director-2' },
          { paymentId: '00000000-0000-4000-8000-0000000000a2', obligationId: '00000000-0000-4000-8000-0000000000d1', amount: new Prisma.Decimal('-100.00'), allocatedByUserId: 'director-2' },
        ],
      });
      expect(savedPeriods(mockPrisma.$executeRaw)).toEqual([
        { id: '00000000-0000-4000-8000-0000000000d2', amountAllocated: '0.00', status: 'Unpaid' },
        { id: '00000000-0000-4000-8000-0000000000d1', amountAllocated: '500.00', status: 'PartiallyPaid' },
      ]);
      // A partial refund keeps the payment's status; the invoice is no longer Paid.
      expect(mockPrisma.payment.update).not.toHaveBeenCalled();
      expect(mockPrisma.invoice.update).toHaveBeenCalledWith({ where: { id: '00000000-0000-4000-8000-0000000000c1' }, data: { status: 'PartiallyPaid' } });
    });
  });

  describe('Ledger Adjustment (BR-025, SC-29)', () => {
    it('creates append-only ledger adjustment and updates obligation on Waiver', async () => {
      mockPrisma.$queryRaw = vi.fn().mockResolvedValue([]);
      mockPrisma.invoice.update = vi.fn().mockResolvedValue({});
      mockPrisma.monthlyObligation.update = mockPrisma.monthlyObligation.update ?? vi.fn();
      mockPrisma.invoice.findUnique.mockResolvedValue({
        id: '00000000-0000-4000-8000-0000000000c1',
        status: 'Issued',
        totalAmountEtb: new Prisma.Decimal(1000),
        adjustments: [],
        monthlyObligations: [
          { id: '00000000-0000-4000-8000-0000000000d1', periodNo: 1, amountDue: new Prisma.Decimal(1000), amountAllocated: new Prisma.Decimal(0), status: 'Unpaid' },
        ],
      });

      mockPrisma.adjustment.create.mockImplementation(async ({ data }: any) => ({
        id: 'adj-1',
        ...data,
        createdAt: new Date(),
      }));

      const result = await service.createAdjustment(
        {
          invoiceId: '00000000-0000-4000-8000-0000000000c1',
          obligationId: '00000000-0000-4000-8000-0000000000d1',
          adjustmentType: 'Waiver',
          amountEtb: 1000,
          reason: 'Hardship scholarship grant approved by board',
        },
        'director-2',
      );

      expect(result.adjustmentType).toBe('Waiver');
      expect(result.amountEtb).toBe(1000);
      // The waived period no longer has anything due.
      expect(mockPrisma.monthlyObligation.update).toHaveBeenCalledWith({
        where: { id: '00000000-0000-4000-8000-0000000000d1' },
        data: { amountDue: new Prisma.Decimal('0.00'), status: 'Adjusted' },
      });
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('refuses a discount larger than what is still outstanding', async () => {
      mockPrisma.$queryRaw = vi.fn().mockResolvedValue([]);
      mockPrisma.invoice.findUnique.mockResolvedValue({
        id: '00000000-0000-4000-8000-0000000000c1',
        status: 'PartiallyPaid',
        monthlyObligations: [
          { id: '00000000-0000-4000-8000-0000000000d1', periodNo: 1, amountDue: new Prisma.Decimal(1000), amountAllocated: new Prisma.Decimal(600), status: 'PartiallyPaid' },
        ],
      });
      await expect(
        service.createAdjustment(
          { invoiceId: '00000000-0000-4000-8000-0000000000c1', adjustmentType: 'Credit', amountEtb: 500, reason: 'Discount larger than the balance' },
          'director-2',
        ),
      ).rejects.toMatchObject({ subCode: 'REDUCTION_EXCEEDS_BALANCE' });
      expect(mockPrisma.adjustment.create).not.toHaveBeenCalled();
    });

    it('refuses a free-typed extra charge on one invoice: charges come only from the published tariff', async () => {
      await expect(
        service.createAdjustment(
          { invoiceId: '00000000-0000-4000-8000-0000000000c1', adjustmentType: 'Debit', amountEtb: 300, reason: 'Extra lab fee for this student only' },
          'accountant-1',
        ),
      ).rejects.toMatchObject({ subCode: 'CHARGE_NOT_FROM_TARIFF' });
      expect(mockPrisma.adjustment.create).not.toHaveBeenCalled();
      expect(mockPrisma.monthlyObligation.update).not.toHaveBeenCalled();
    });
  });

  describe('Server-side review rules, pay-out and live updates', () => {
    const pendingRefund = (over: any = {}) => ({
      id: REF,
      status: 'Pending',
      requestedByUserId: 'accountant-1',
      amountEtb: new Prisma.Decimal(300),
      reason: 'Overpaid by mistake at the bank',
      payment: { id: PAY, status: 'Receipted', amount: new Prisma.Decimal(1000), studentId: 'stu-1', invoiceId: INV },
      ...over,
    });

    it('refuses a rejection without a comment of at least 5 characters (server-side)', async () => {
      await expect(service.reviewRefund({ refundId: REF, decision: 'Reject' }, 'director-2')).rejects.toMatchObject({
        httpStatus: 400,
        subCode: 'REJECT_COMMENT_REQUIRED',
      });
      await expect(service.reviewRefund({ refundId: REF, decision: 'Reject', reviewerComment: '  no  ' }, 'director-2')).rejects.toMatchObject({
        subCode: 'REJECT_COMMENT_REQUIRED',
      });
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuses an unknown decision and a malformed refund id', async () => {
      await expect(service.reviewRefund({ refundId: REF, decision: 'Maybe' as any }, 'director-2')).rejects.toMatchObject({ httpStatus: 400 });
      await expect(service.reviewRefund({ refundId: 'not-a-uuid', decision: 'Approve' }, 'director-2')).rejects.toMatchObject({ httpStatus: 400 });
    });

    it('locks the refund row and refuses a second review (409)', async () => {
      mockPrisma.refund.findUnique.mockResolvedValue(pendingRefund({ status: 'Approved' }));
      await expect(service.reviewRefund({ refundId: REF, decision: 'Approve' }, 'director-2')).rejects.toMatchObject({
        httpStatus: 409,
        subCode: 'REFUND_NOT_PENDING',
      });
      const lockSql = mockPrisma.$queryRaw.mock.calls[0][0].join('?');
      expect(lockSql).toMatch(/FROM refund r JOIN payment p .* WHERE r\.id = \? ?::uuid FOR UPDATE OF r, p/);
      expect(mockPrisma.refund.update).not.toHaveBeenCalled();
      expect(mockPrisma.paymentAllocation.createMany).not.toHaveBeenCalled();
    });

    it('stores the review comment and time, notifies the requester and publishes finance + director events', async () => {
      mockPrisma.refund.findUnique.mockResolvedValue(pendingRefund());
      mockPrisma.refund.update.mockResolvedValue({
        id: REF, paymentId: PAY, status: 'Rejected', amountEtb: new Prisma.Decimal(300), reason: 'Overpaid by mistake at the bank',
        requestedByUserId: 'accountant-1', approvedByUserId: 'director-2', createdAt: new Date(),
      });
      const r = await service.reviewRefund({ refundId: REF, decision: 'Reject', reviewerComment: 'No bank evidence attached' }, 'director-2');
      expect(r.status).toBe('Rejected');
      expect(r.reviewComment).toBe('No bank evidence attached');
      expect(r.reviewedAt).toBeInstanceOf(Date);
      const update = mockPrisma.$executeRaw.mock.calls[0];
      expect(update[0].join('?')).toMatch(/UPDATE refund SET review_comment = \?, reviewed_at = \?/);
      expect(update[1]).toBe('No bank evidence attached');
      // A rejection reverses nothing.
      expect(mockPrisma.paymentAllocation.createMany).not.toHaveBeenCalled();
      // Sent after the response (best effort).
      await vi.waitFor(() => expect(mockRealtime.pushNotifications).toHaveBeenCalled());
      expect(mockPrisma.notification.createMany).toHaveBeenCalledWith({
        data: [expect.objectContaining({ recipientUserId: 'accountant-1', category: 'Finance', title: 'Refund rejected' })],
      });
      expect(mockRealtime.pushNotifications).toHaveBeenCalledWith(['accountant-1']);
      expect(mockRealtime.publish).toHaveBeenCalledWith({ domain: 'finance', action: 'REFUND_REJECTED', targetStudentId: 'stu-1' });
      expect(mockRealtime.publish).toHaveBeenCalledWith({ domain: 'director', action: 'REFUND_REJECTED', broad: true });
    });

    it('notifies active Directors when Finance requests a refund, and locks the payment row', async () => {
      mockPrisma.payment.findUnique.mockResolvedValue({ id: PAY, amount: new Prisma.Decimal(1000), status: 'Receipted', studentId: 'stu-1', refunds: [] });
      mockPrisma.refund.create.mockImplementation(async ({ data }: any) => ({ id: REF, ...data, createdAt: new Date() }));
      mockPrisma.$queryRaw
        .mockResolvedValueOnce([]) // payment row lock
        .mockResolvedValueOnce([{ id: 'director-a' }, { id: 'director-b' }]) // active ACT-03 users
        .mockResolvedValueOnce([{ invoice_number: 'INV-1', payer: 'Abebe Kebede' }]);
      await service.requestRefund({ paymentId: PAY, amountEtb: 250.5, reason: 'Paid twice for the same month' }, 'accountant-1');
      expect(mockPrisma.$queryRaw.mock.calls[0][0].join('?')).toMatch(/FROM payment WHERE id = \?::uuid FOR UPDATE/);
      expect(mockPrisma.$queryRaw.mock.calls[1][0].join('?')).toMatch(/ro\.code = 'ACT-03'/);
      await vi.waitFor(() => expect(mockPrisma.notification.createMany).toHaveBeenCalled());
      const sent = mockPrisma.notification.createMany.mock.calls[0][0].data;
      expect(sent.map((n: any) => n.recipientUserId)).toEqual(['director-a', 'director-b']);
      expect(sent[0].body).toContain('250.50 ETB');
      expect(sent[0].body).toContain('Abebe Kebede, invoice INV-1');
      expect(mockRealtime.publish).toHaveBeenCalledWith({ domain: 'director', action: 'REFUND_REQUESTED', broad: true });
    });

    it('a failed notification never undoes the committed refund request', async () => {
      mockPrisma.payment.findUnique.mockResolvedValue({ id: PAY, amount: new Prisma.Decimal(1000), status: 'Receipted', refunds: [] });
      mockPrisma.refund.create.mockImplementation(async ({ data }: any) => ({ id: REF, ...data, createdAt: new Date() }));
      mockPrisma.$queryRaw.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('db hiccup'));
      const r = await service.requestRefund({ paymentId: PAY, amountEtb: 100, reason: 'Paid twice for the same month' }, 'accountant-1');
      expect(r.status).toBe('Pending');
    });

    it('rejects a refund amount with more than two decimals or that is not a number', async () => {
      await expect(service.requestRefund({ paymentId: PAY, amountEtb: 10.555, reason: 'Paid twice for the same month' }, 'a')).rejects.toMatchObject({ httpStatus: 400 });
      await expect(service.requestRefund({ paymentId: PAY, amountEtb: 'x' as any, reason: 'Paid twice for the same month' }, 'a')).rejects.toMatchObject({ httpStatus: 400 });
    });

    it('approving a refund on an invoice without period obligations re-derives the invoice status', async () => {
      mockPrisma.refund.findUnique.mockResolvedValue(pendingRefund());
      mockPrisma.refund.update.mockResolvedValue({
        id: REF, paymentId: PAY, status: 'Approved', amountEtb: new Prisma.Decimal(300), reason: 'x'.repeat(12),
        requestedByUserId: 'accountant-1', approvedByUserId: 'director-2', createdAt: new Date(),
      });
      mockPrisma.paymentAllocation.findMany.mockResolvedValue([]); // nothing allocated: obligation-less invoice
      mockPrisma.invoice.findUnique.mockResolvedValue({
        status: 'Paid',
        totalAmountEtb: new Prisma.Decimal(1000),
        monthlyObligations: [],
        adjustments: [],
        payments: [{ amount: new Prisma.Decimal(1000), status: 'Receipted', refunds: [{ amountEtb: new Prisma.Decimal(300), status: 'Approved' }] }],
      });
      await service.reviewRefund({ refundId: REF, decision: 'Approve' }, 'director-2');
      expect(mockPrisma.invoice.update).toHaveBeenCalledWith({ where: { id: INV }, data: { status: 'PartiallyPaid' } });
    });

    it('marks an approved refund as paid out (Processed) and refuses any other status', async () => {
      mockPrisma.refund.findUnique.mockResolvedValue({ ...pendingRefund(), status: 'Approved' });
      mockPrisma.refund.update.mockImplementation(async ({ data }: any) => ({
        id: REF, paymentId: PAY, amountEtb: new Prisma.Decimal(300), reason: 'r', requestedByUserId: 'accountant-1',
        approvedByUserId: 'director-2', createdAt: new Date(), ...data,
      }));
      const r = await service.processRefund({ refundId: REF, note: 'Cash voucher 1182' }, 'accountant-1');
      expect(r.status).toBe('Processed');
      expect(mockPrisma.$executeRaw.mock.calls[0][0].join('?')).toMatch(/processed_by_user_id = \?::uuid, processed_at = \?/);
      expect(mockPrisma.paymentEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ metadataJson: expect.objectContaining({ step: 'refund_paid_out', note: 'Cash voucher 1182' }) }),
      });
      expect(mockAudit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'REFUND_PROCESSED' }), mockPrisma);

      mockPrisma.refund.findUnique.mockResolvedValue(pendingRefund());
      await expect(service.processRefund({ refundId: REF }, 'accountant-1')).rejects.toMatchObject({ httpStatus: 409, subCode: 'REFUND_NOT_APPROVED' });
    });
  });

  describe('Refund and adjustment registers', () => {
    it('lists refunds in one query with payer, invoice and reviewer, server status filter and paging', async () => {
      mockPrisma.$queryRaw
        .mockResolvedValueOnce([
          {
            id: REF, payment_id: PAY, amount_etb: 300, reason: 'r', status: 'Approved', requested_by_user_id: 'u1', approved_by_user_id: 'u2',
            created_at: new Date('2026-12-01'), review_comment: 'ok', reviewed_at: new Date('2026-12-02'), processed_at: null,
            provider: 'cash', provider_reference: 'R-1', payment_amount: 1000, payment_status: 'Receipted', invoice_id: INV,
            invoice_number: 'INV-9', receipt_number: 'RCT-9', student_id: 'stu-1', student_code: 'MA-001', payer_name: 'Abebe Kebede',
            application_number: null, requested_by_name: 'Finance Officer', reviewed_by_name: 'School Director', processed_by_name: null, total: 41,
          },
        ])
        .mockResolvedValueOnce([{ status: 'Approved', n: 30 }, { status: 'Pending', n: 11 }]);
      const out = await service.listRefunds({ status: 'Approved', limit: '10', offset: '20', q: '50%_off' });
      expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(2);
      const [strings, ...values] = mockPrisma.$queryRaw.mock.calls[0];
      expect(strings.join('?')).toMatch(/LIMIT \? OFFSET \?/);
      expect(values).toContain('Approved');
      expect(values).toContain('%50\\%\\_off%');
      expect(values.slice(-2)).toEqual([10, 20]);
      expect(out.total).toBe(41);
      expect(out.counts).toEqual({ Pending: 11, Approved: 30, Processed: 0, Rejected: 0 });
      expect(out.items[0]).toMatchObject({
        studentName: 'Abebe Kebede', studentCode: 'MA-001', requestedByName: 'Finance Officer', reviewedByName: 'School Director',
        reviewComment: 'ok', payment: { invoice: { invoiceNumber: 'INV-9' }, receipt: { receiptNumber: 'RCT-9' }, amount: 1000 },
      });
    });

    it('refuses an unknown refund status filter and clamps the page size', async () => {
      await expect(service.listRefunds({ status: 'Paid' })).rejects.toMatchObject({ httpStatus: 400 });
      mockPrisma.$queryRaw.mockResolvedValue([]);
      const out = await service.listRefunds({ limit: 5000 });
      expect(out.limit).toBe(100);
      expect(out.total).toBe(0);
    });

    it('lists adjustments with type and date filters in one query', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([
        {
          id: 'adj-1', invoice_id: INV, obligation_id: null, adjustment_type: 'Waiver', amount_etb: 500, reason: 'Board scholarship',
          approved_by_user_id: 'u1', created_at: new Date(), invoice_number: 'INV-9', invoice_status: 'PartiallyPaid', period_label: null,
          period_no: null, student_id: 'stu-1', student_code: 'MA-001', payer_name: 'Abebe Kebede', application_number: null,
          approved_by_name: 'Finance Officer', total: 3, total_etb: 1250,
        },
      ]);
      const out = await service.listAdjustments({ type: 'Waiver', from: '2026-12-01', to: '2026-12-31' });
      expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(1);
      const values = mockPrisma.$queryRaw.mock.calls[0].slice(1);
      expect(values).toContain('Waiver');
      expect(values.some((v: any) => v instanceof Date && v.toISOString() === '2027-01-01T00:00:00.000Z')).toBe(true);
      expect(out).toMatchObject({ total: 3, totalEtb: 1250 });
      expect(out.items[0]).toMatchObject({ invoiceNumber: 'INV-9', studentName: 'Abebe Kebede', adjustmentType: 'Waiver', amountEtb: 500 });
      await expect(service.listAdjustments({ from: '01/12/2026' })).rejects.toMatchObject({ httpStatus: 400 });
      await expect(service.listAdjustments({ type: 'Bonus' })).rejects.toMatchObject({ httpStatus: 400 });
    });
  });

  describe('invoiceFigures with refunds on invoices without period obligations', () => {
    const base = { status: 'PartiallyPaid', totalAmountEtb: 1000, monthlyObligations: [], adjustments: [] };
    it('subtracts approved partial refunds of a settled payment', () => {
      const f = invoiceFigures({
        ...base,
        payments: [{ amount: 1000, status: 'Receipted', refunds: [{ amountEtb: 300, status: 'Approved' }, { amountEtb: 50, status: 'Rejected' }] }],
      });
      expect(f).toMatchObject({ paid: 700, outstanding: 300 });
    });
    it('does not subtract the refunds of a fully refunded payment twice', () => {
      const f = invoiceFigures({ ...base, payments: [{ amount: 1000, status: 'Refunded', refunds: [{ amountEtb: 1000, status: 'Approved' }] }] });
      expect(f).toMatchObject({ paid: 0, outstanding: 1000 });
    });
    it('accepts a pre-summed refundedEtb (raw snapshots)', () => {
      const f = invoiceFigures({ ...base, payments: [{ amount: 1000, status: 'Receipted', refundedEtb: 250 }] });
      expect(f).toMatchObject({ paid: 750, outstanding: 250 });
    });
  });
});
