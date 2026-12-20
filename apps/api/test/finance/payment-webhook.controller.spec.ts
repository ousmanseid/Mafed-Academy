import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PaymentWebhookController } from '../../src/finance/payment-webhook.controller.js';
import { TelebirrAdapter } from '../../src/finance/telebirr.adapter.js';
import { CbeBirrAdapter } from '../../src/finance/cbe-birr.adapter.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';
import { Prisma } from '@prisma/client';

describe('PaymentWebhookController (SC-14..SC-18, TC-044, TC-047, TC-084)', () => {
  let controller: PaymentWebhookController;
  let mockPrisma: any;
  let mockAudit: any;
  let telebirrAdapter: TelebirrAdapter;
  let cbeBirrAdapter: CbeBirrAdapter;

  const paymentId = 'pay-900';
  const testSecret = 'telebirr_unit_test_signing_key_2026';
  const cbeSecret = 'cbe_birr_unit_test_signing_key_2026';
  const originalTeleBirrKey = process.env.TELEBIRR_API_KEY;
  const originalCbeKey = process.env.CBE_BIRR_SECRET_KEY;

  beforeEach(() => {
    // Adapters read real gateway secrets from the environment at construction.
    // Unit tests supply their own test-only keys explicitly; production never
    // falls back to a mock or empty secret.
    process.env.TELEBIRR_API_KEY = testSecret;
    process.env.CBE_BIRR_SECRET_KEY = cbeSecret;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    };

    telebirrAdapter = new TelebirrAdapter();
    cbeBirrAdapter = new CbeBirrAdapter();

    mockPrisma = {
      providerCallback: {
        create: vi.fn().mockResolvedValue({ id: 'cb-1' }),
      },
      reconciliationRecord: {
        create: vi.fn().mockResolvedValue({ id: 'rec-1' }),
        findMany: vi.fn().mockResolvedValue([]),
      },
      payment: {
        findUnique: vi.fn().mockResolvedValue({
          id: paymentId,
          amount: new Prisma.Decimal(2500),
          status: 'Initiated',
        }),
        findFirst: vi.fn().mockResolvedValue(null),
        update: vi.fn().mockImplementation((args) => ({
          id: args.where.id,
          ...args.data,
        })),
      },
      paymentEvent: {
        create: vi.fn().mockResolvedValue({ id: 'pe-1' }),
      },
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
    };

    controller = new PaymentWebhookController(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditLogService,
      telebirrAdapter,
      cbeBirrAdapter,
    );
  });

  afterEach(() => {
    if (originalTeleBirrKey === undefined) delete process.env.TELEBIRR_API_KEY;
    else process.env.TELEBIRR_API_KEY = originalTeleBirrKey;
    if (originalCbeKey === undefined) delete process.env.CBE_BIRR_SECRET_KEY;
    else process.env.CBE_BIRR_SECRET_KEY = originalCbeKey;
  });

  describe('handleTelebirrWebhook (INT-04, SC-14, TC-044)', () => {
    it('should verify valid Telebirr callback and transition payment to Verified', async () => {
      const timestamp = new Date().toISOString();
      const data = {
        outTradeNo: paymentId,
        tradeNo: 'TBR-TXN-12345',
        totalAmount: 2500,
        tradeDate: timestamp,
        tradeStatus: 'Completed',
      };
      const sign = telebirrAdapter.generateSignature(data, testSecret);

      const result = await controller.handleTelebirrWebhook({ ...data, sign });

      expect(result.code).toBe(0);
      expect(result.message).toBe('success');
      expect(mockPrisma.payment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'Verified',
            providerReference: 'TBR-TXN-12345',
          }),
        }),
      );
      expect(mockPrisma.paymentEvent.create).toHaveBeenCalled();
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('should quarantine invalid signature and throw validation error (SC-18, TC-084)', async () => {
      const data = {
        outTradeNo: paymentId,
        tradeNo: 'TBR-TXN-12345',
        totalAmount: 2500,
        tradeDate: new Date().toISOString(),
        tradeStatus: 'Completed',
        sign: 'bad_signature_000000000000000000000000000000000000000000000000000000000000',
      };

      await expect(controller.handleTelebirrWebhook(data)).rejects.toThrow(SmisDomainError);
      expect(mockPrisma.reconciliationRecord.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'Quarantined',
          }),
        }),
      );
    });
  });

  describe('handleCbeBirrWebhook (INT-05, SC-16, TC-047)', () => {
    it('should verify valid CBE Birr callback and transition payment to Verified', async () => {
      const timestamp = new Date().toISOString();
      const checksum = cbeBirrAdapter.generateChecksum(paymentId, 'CBE-REF-777', 2500, timestamp, cbeSecret);

      const result = await controller.handleCbeBirrWebhook({
        merchantTransactionId: paymentId,
        cbeTransactionId: 'CBE-REF-777',
        amount: 2500,
        timestamp,
        checksum,
      });

      expect(result.status).toBe('SUCCESS');
      expect(mockPrisma.payment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'Verified',
            providerReference: 'CBE-REF-777',
          }),
        }),
      );
    });

    it('should quarantine invalid callback with null paymentId when ID is not a UUID', async () => {
      await expect(
        controller.handleCbeBirrWebhook({
          merchantTransactionId: 'not-a-uuid',
          cbeTransactionId: 'CBE-BAD-1',
          amount: 2500,
          timestamp: new Date().toISOString(),
          checksum: 'bad',
        }),
      ).rejects.toThrow(SmisDomainError);

      expect(mockPrisma.reconciliationRecord.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ paymentId: null, status: 'Quarantined' }),
        }),
      );
    });

    it('should never downgrade a settled payment when a delayed Telebirr Failed callback arrives', async () => {
      mockPrisma.payment.findUnique.mockResolvedValueOnce({
        id: paymentId,
        provider: 'telebirr',
        currency: 'ETB',
        amount: new Prisma.Decimal(2500),
        status: 'Receipted',
      });
      const data = {
        outTradeNo: paymentId,
        tradeNo: 'TBR-LATE-FAIL',
        totalAmount: 2500,
        tradeDate: new Date().toISOString(),
        tradeStatus: 'Failed',
      };
      const sign = telebirrAdapter.generateSignature(data, testSecret);
      const result = await controller.handleTelebirrWebhook({ ...data, sign });

      expect(result.code).toBe(0);
      expect(result.message).toBe('already_settled');
      expect(mockPrisma.payment.update).not.toHaveBeenCalled();
    });

    it('should reject webhook callbacks targeting a payment owned by another provider', async () => {
      mockPrisma.payment.findUnique.mockResolvedValueOnce({
        id: paymentId,
        provider: 'chapa',
        currency: 'ETB',
        amount: new Prisma.Decimal(2500),
        status: 'Initiated',
      });
      const timestamp = new Date().toISOString();
      const checksum = cbeBirrAdapter.generateChecksum(paymentId, 'CBE-WRONG-PROV', 2500, timestamp, cbeSecret);
      await expect(
        controller.handleCbeBirrWebhook({
          merchantTransactionId: paymentId,
          cbeTransactionId: 'CBE-WRONG-PROV',
          amount: 2500,
          timestamp,
          checksum,
        }),
      ).rejects.toThrow(SmisDomainError);
      expect(mockPrisma.payment.update).not.toHaveBeenCalled();
    });
  });
});
