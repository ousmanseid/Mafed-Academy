import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BankDirectTransferAdapter } from '../../src/finance/bank-transfer.adapter.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';
import { Prisma } from '@prisma/client';

describe('BankDirectTransferAdapter (INT-06, SC-17, TC-048, BR-007, P-6, P-9)', () => {
  let adapter: BankDirectTransferAdapter;
  let mockPrisma: any;
  let mockAudit: any;

  const paymentId = 'pay-101';
  const accountantUserId = 'user-accountant-7';
  const fileId = 'file-slip-123';

  beforeEach(() => {
    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    };

    mockPrisma = {
      payment: {
        findUnique: vi.fn(),
        findFirst: vi.fn().mockResolvedValue(null),
        update: vi.fn().mockImplementation((args) => ({
          id: args.where.id,
          ...args.data,
        })),
      },
      paymentEvent: {
        create: vi.fn().mockResolvedValue({ id: 'evt-1' }),
      },
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
    };

    adapter = new BankDirectTransferAdapter(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditLogService,
    );
  });

  describe('submitBankSlip (SC-17, P-9)', () => {
    it('should attach deposit slip and transition status to Pending', async () => {
      mockPrisma.payment.findUnique.mockResolvedValue({
        id: paymentId,
        status: 'Initiated',
      });

      const result = await adapter.submitBankSlip(
        {
          paymentId,
          bankName: 'CBE',
          depositReference: 'CBE-DEP-8888',
          depositDate: '2026-10-15',
          evidenceFileId: fileId,
        },
        'user-parent-1',
      );

      expect(result.status).toBe('Pending');
      expect(result.evidenceFileId).toBe(fileId);
      expect(result.providerReference).toBe('CBE:CBE-DEP-8888');
      expect(mockPrisma.paymentEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ toStatus: 'Pending' }),
        }),
      );
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('should reject submission if evidenceFileId is missing (SC-17)', async () => {
      await expect(
        adapter.submitBankSlip(
          {
            paymentId,
            bankName: 'CBE',
            depositReference: 'CBE-DEP-8888',
            depositDate: '2026-10-15',
            evidenceFileId: '', // Missing!
          },
          'user-parent-1',
        ),
      ).rejects.toThrow(SmisDomainError);
    });

    it('should reject duplicate bank deposit reference (IC-07)', async () => {
      mockPrisma.payment.findUnique.mockResolvedValue({
        id: paymentId,
        status: 'Initiated',
      });

      mockPrisma.payment.findFirst.mockResolvedValue({
        id: 'other-payment',
        providerReference: 'CBE:CBE-DEP-8888',
      });

      await expect(
        adapter.submitBankSlip(
          {
            paymentId,
            bankName: 'CBE',
            depositReference: 'CBE-DEP-8888',
            depositDate: '2026-10-15',
            evidenceFileId: fileId,
          },
          'user-parent-1',
        ),
      ).rejects.toThrow(SmisDomainError);
    });
  });

  describe('verifyBankTransfer (BR-007, TC-048)', () => {
    it('should verify bank transfer and transition payment to Verified', async () => {
      mockPrisma.payment.findUnique.mockResolvedValue({
        id: paymentId,
        status: 'Pending',
        evidenceFileId: fileId,
        providerReference: 'CBE:CBE-DEP-8888',
      });

      const result = await adapter.verifyBankTransfer(
        {
          paymentId,
          verifiedAmountEtb: 3000,
        },
        accountantUserId,
      );

      expect(result.status).toBe('Verified');
      expect(result.verifiedByUserId).toBe(accountantUserId);
      expect(mockPrisma.paymentEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ fromStatus: 'Pending', toStatus: 'Verified' }),
        }),
      );
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('should reject verification if payment is not in Pending status', async () => {
      mockPrisma.payment.findUnique.mockResolvedValue({
        id: paymentId,
        status: 'Initiated', // Not pending slip review
      });

      await expect(
        adapter.verifyBankTransfer(
          { paymentId, verifiedAmountEtb: 3000 },
          accountantUserId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });
  });

  describe('rejectBankTransfer', () => {
    it('should reject bank transfer with mandatory reason and update status to Failed', async () => {
      mockPrisma.payment.findUnique.mockResolvedValue({
        id: paymentId,
        status: 'Pending',
      });

      const result = await adapter.rejectBankTransfer(
        {
          paymentId,
          rejectionReason: 'Deposit slip does not match bank account records',
        },
        accountantUserId,
      );

      expect(result.status).toBe('Failed');
      expect(mockPrisma.paymentEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ toStatus: 'Failed' }),
        }),
      );
    });

    it('should reject operation if rejectionReason is empty', async () => {
      mockPrisma.payment.findUnique.mockResolvedValue({
        id: paymentId,
        status: 'Pending',
      });

      await expect(
        adapter.rejectBankTransfer(
          { paymentId, rejectionReason: '   ' },
          accountantUserId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });
  });
});
