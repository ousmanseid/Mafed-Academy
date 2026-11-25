import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PaymentInitiationService } from '../../src/finance/payment-initiation.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';
import { Prisma } from '@prisma/client';

describe('PaymentInitiationService (MOD-10, BR-007, P-6, PR-02, TC-043)', () => {
  let service: PaymentInitiationService;
  let mockPrisma: any;
  let mockAudit: any;

  beforeEach(() => {
    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    };

    mockPrisma = {
      payment: {
        create: vi.fn().mockImplementation((args) => ({
          id: 'pay-1',
          ...args.data,
        })),
        findUnique: vi.fn(),
      },
      paymentEvent: {
        create: vi.fn().mockResolvedValue({ id: 'evt-1' }),
      },
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
    };

    service = new PaymentInitiationService(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditLogService,
    );
  });

  describe('initiatePayment (P-6, BR-007, TC-043)', () => {
    it('should create payment in Initiated status with zero balance impact and append PaymentEvent', async () => {
      const result = await service.initiatePayment(
        {
          studentId: 'stu-1',
          provider: 'telebirr',
          amountEtb: 2500,
        },
        'user-parent-1',
      );

      expect(result.paymentId).toBe('pay-1');
      expect(result.status).toBe('Initiated');
      expect(result.amountEtb).toBe(2500);
      expect(result.currency).toBe('ETB');
      // ZERO-MOCK: no fabricated checkout URL. A real gateway order must be
      // created by the configured provider before a redirect URL exists.
      expect(result.checkoutUrl).toBeUndefined();
      expect(result.fulfillment).toContain('Manual confirmation required');

      // Verify PR-02 append-only event
      expect(mockPrisma.paymentEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            paymentId: 'pay-1',
            toStatus: 'Initiated',
          }),
        }),
      );
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('should reject payment initiation with amount <= 0', async () => {
      await expect(
        service.initiatePayment(
          {
            studentId: 'stu-1',
            provider: 'telebirr',
            amountEtb: 0,
          },
          'user-1',
        ),
      ).rejects.toThrow(SmisDomainError);
    });

    it('should reject payment initiation without target student or application', async () => {
      await expect(
        service.initiatePayment(
          {
            provider: 'cbe_birr',
            amountEtb: 500,
          },
          'user-1',
        ),
      ).rejects.toThrow(SmisDomainError);
    });
  });

  describe('getPaymentById', () => {
    it('should retrieve payment with event history and allocations', async () => {
      mockPrisma.payment.findUnique.mockResolvedValue({
        id: 'pay-1',
        status: 'Initiated',
        paymentEvents: [{ id: 'evt-1', toStatus: 'Initiated' }],
        paymentAllocations: [],
      });

      const payment = await service.getPaymentById('pay-1');
      expect(payment.id).toBe('pay-1');
      expect(payment.paymentEvents).toHaveLength(1);
    });

    it('should throw notFound if payment does not exist', async () => {
      mockPrisma.payment.findUnique.mockResolvedValue(null);

      await expect(service.getPaymentById('unknown')).rejects.toThrow(SmisDomainError);
    });
  });
});
