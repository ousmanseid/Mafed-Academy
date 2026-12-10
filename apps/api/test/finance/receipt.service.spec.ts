import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ReceiptService } from '../../src/finance/receipt.service.js';
import { Prisma } from '@prisma/client';
import { OutboxEventType } from '@mafed/shared';

describe('ReceiptService (IC-13, EV-08, TC-045)', () => {
  let service: ReceiptService;
  let mockPrisma: any;
  let mockAudit: any;
  let mockOutbox: any;

  beforeEach(() => {
    mockPrisma = {
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
      payment: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      receipt: {
        findUnique: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
      },
      student: {
        findUnique: vi.fn(),
      },
      paymentEvent: {
        create: vi.fn(),
      },
    };

    mockAudit = {
      log: vi.fn().mockResolvedValue({ id: 'aud-1' }),
    };

    mockOutbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    };

    service = new ReceiptService(mockPrisma, mockAudit, mockOutbox);
  });

  it('rejects receipt issuance if payment is in unverified status (P-6, BR-007)', async () => {
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'pay-1',
      status: 'Initiated',
      receipt: null,
      paymentAllocations: [],
    });

    await expect(
      service.issueReceipt({ paymentId: 'pay-1' }),
    ).rejects.toThrow(/Cannot issue receipt for payment in status 'Initiated'/);
  });

  it('enforces IC-13: strictly one receipt per payment', async () => {
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'pay-1',
      status: 'Allocated',
      receipt: {
        id: 'rct-existing',
        receiptNumber: 'RCT-2026-000001',
      },
      paymentAllocations: [],
    });

    await expect(
      service.issueReceipt({ paymentId: 'pay-1' }),
    ).rejects.toThrow(/IC-13 Violation: Receipt already exists for payment/);
  });

  it('successfully issues official receipt with RCT sequence, EV-08 outbox event and QR payload (IC-13, EV-08, TC-045)', async () => {
    const currentYear = new Date().getFullYear();

    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'pay-1',
      studentId: 'student-1',
      status: 'Allocated',
      amount: new Prisma.Decimal(2500),
      receipt: null,
      paymentAllocations: [
        {
          obligationId: 'ob-1',
          amount: new Prisma.Decimal(1250),
          obligation: { periodNo: 1, periodLabel: 'Meskerem' },
        },
        {
          obligationId: 'ob-2',
          amount: new Prisma.Decimal(1250),
          obligation: { periodNo: 2, periodLabel: 'Tikimt' },
        },
      ],
    });

    mockPrisma.student.findUnique.mockResolvedValue({
      id: 'student-1',
      person: {
        firstName: 'Almaz',
        fatherName: 'Kebede',
      },
    });

    // Highest receipt number issued this year is 000004 (read under an advisory lock), so the next is 000005
    mockPrisma.$executeRaw = vi.fn().mockResolvedValue(1);
    mockPrisma.$queryRaw = vi.fn().mockResolvedValue([{ n: 4 }]);

    mockPrisma.receipt.create.mockImplementation(async ({ data }: any) => ({
      id: 'rct-new-uuid',
      ...data,
    }));

    const result = await service.issueReceipt({ paymentId: 'pay-1' }, 'cashier-user-1');

    expect(result.receiptNumber).toBe(`RCT-${currentYear}-000005`);
    expect(result.amountEtb).toBe(2500);
    expect(result.issuedToName).toBe('Almaz Kebede');
    expect(result.coveredPeriods).toHaveLength(2);
    expect(result.verification.qrPayload).toContain('MAFED Academy');
    expect(result.verification.qrPayload).toContain(`RCT-${currentYear}-000005`);

    // Verify payment updated to 'Receipted'
    expect(mockPrisma.payment.update).toHaveBeenCalledWith({
      where: { id: 'pay-1' },
      data: { status: 'Receipted' },
    });

    // Verify EV-08 outbox event emitted
    expect(mockOutbox.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: OutboxEventType.EV_08_PAYMENT_ALLOCATED_AND_RECEIPTED,
        aggregateType: 'Payment',
        aggregateId: 'pay-1',
        payload: expect.objectContaining({
          paymentId: 'pay-1',
          receiptId: 'rct-new-uuid',
          receiptNumber: `RCT-${currentYear}-000005`,
          amountEtb: 2500,
          coveredObligationIds: ['ob-1', 'ob-2'],
        }),
      }),
      expect.anything(),
    );

    // Verify audit log
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'RECEIPT_ISSUED',
        entityType: 'receipt',
        actorUserId: 'cashier-user-1',
      }),
      expect.anything(),
    );
  });

  it('verifies existing receipt: details only with the QR seal code', async () => {
    const row = {
      id: 'rct-1',
      receiptNumber: 'RCT-2026-000001',
      paymentId: 'pay-1',
      issuedToName: 'Dawit Abebe',
      amountEtb: new Prisma.Decimal(3000),
      issuedAt: new Date('2026-10-01T09:00:00Z'),
      payment: {
        status: 'Receipted',
      },
    };
    mockPrisma.receipt.findUnique.mockResolvedValue(row);
    const crypto = await import('crypto');
    const seal = crypto
      .createHash('sha256')
      .update(`RCT-2026-000001:pay-1:3000:${row.issuedAt.toISOString()}:MAFED_ACADEMY`)
      .digest('hex');

    // Sequential number alone: exists and status, but no payer name or amount.
    const bare: any = await service.verifyReceipt('RCT-2026-000001');
    expect(bare.valid).toBe(true);
    expect(bare.institution).toBe('MAFED Academy');
    expect(bare.detailsWithheld).toBe(true);
    expect(bare.issuedToName).toBeUndefined();
    expect(bare.amountEtb).toBeUndefined();

    const wrong: any = await service.verifyReceipt('RCT-2026-000001', 'ffffffffffffffff');
    expect(wrong.issuedToName).toBeUndefined();

    const sealed: any = await service.verifyReceipt('RCT-2026-000001', seal.slice(0, 16));
    expect(sealed.sealVerified).toBe(true);
    expect(sealed.amountEtb).toBe(3000);
    expect(sealed.issuedToName).toBe('Dawit Abebe');
  });
});
