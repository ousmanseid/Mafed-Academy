import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AdmissionDecisionService } from '../../src/admissions/admission-decision.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { TransferVerificationService } from '../../src/admissions/transfer-verification.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('AdmissionDecisionService (UC-08, WF-01, UAT-01, BR-010, TC-009)', () => {
  let service: AdmissionDecisionService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;
  let mockTransfer: TransferVerificationService;

  beforeEach(() => {
    mockPrisma = {
      application: {
        findUnique: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => {
        const fakeTx = {
          admissionDecision: {
            create: vi.fn().mockImplementation(({ data }) =>
              Promise.resolve({ id: 'dec_101', ...data }),
            ),
          },
          application: {
            update: vi.fn().mockResolvedValue({}),
          },
        };
        return await cb(fakeTx);
      }),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    mockTransfer = {
      isTransferCleared: vi.fn().mockResolvedValue(true),
    } as unknown as TransferVerificationService;

    service = new AdmissionDecisionService(mockPrisma, mockAudit, mockTransfer);
  });

  it('strictly rejects Rejected outcome without a mandatory reason (UAT-01)', async () => {
    try {
      await service.recordDecision(
        {
          applicationId: 'app_1',
          outcome: 'Rejected',
          reason: '  ', // empty
        },
        'user_director',
      );
      expect.fail('Expected mandatory reason validation failure');
    } catch (err) {
      expect(err).toBeInstanceOf(SmisDomainError);
      expect((err as SmisDomainError).httpStatus).toBe(400);
      expect((err as SmisDomainError).message).toContain('Rejection reason is mandatory');
    }
  });

  it('rejects acceptance of transfer applicant without verified prior school clearance (BR-010)', async () => {
    vi.spyOn(mockPrisma.application, 'findUnique').mockResolvedValue({
      id: 'app_transfer_fail',
      status: 'UnderReview',
      pathway: 'Transfer',
    } as never);

    vi.spyOn(mockTransfer, 'isTransferCleared').mockResolvedValue(false); // Not cleared

    try {
      await service.recordDecision(
        {
          applicationId: 'app_transfer_fail',
          outcome: 'Accepted',
        },
        'user_director',
      );
      expect.fail('Expected transfer clearance error');
    } catch (err) {
      expect(err).toBeInstanceOf(SmisDomainError);
      expect((err as SmisDomainError).subCode).toBe('TRANSFER_CLEARANCE_REQUIRED');
    }
  });

  it('records Accepted outcome and transitions application status (WF-01, TC-009)', async () => {
    vi.spyOn(mockPrisma.application, 'findUnique').mockResolvedValue({
      id: 'app_accepted_1',
      status: 'UnderReview',
      pathway: 'New',
    } as never);

    const result = await service.recordDecision(
      {
        applicationId: 'app_accepted_1',
        outcome: 'Accepted',
      },
      'user_director',
    );

    expect(result.outcome).toBe('Accepted');
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: 'AdmissionDecision', action: 'APPROVE' }),
      expect.anything(),
    );
  });
});
