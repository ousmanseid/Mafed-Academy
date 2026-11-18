import { describe, expect, it, vi, beforeEach } from 'vitest';
import { DocumentVerificationService } from '../../src/admissions/document-verification.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('DocumentVerificationService (UC-06, BR-008, UAT-01, WF-01)', () => {
  let service: DocumentVerificationService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  beforeEach(() => {
    mockPrisma = {
      applicationDocument: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        update: vi.fn(),
      },
      application: {
        update: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => {
        const fakeTx = {
          documentVerification: { create: vi.fn().mockResolvedValue({}) },
          applicationDocument: { update: vi.fn().mockResolvedValue({}) },
        };
        return await cb(fakeTx);
      }),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    service = new DocumentVerificationService(mockPrisma, mockAudit);
  });

  it('strictly rejects document rejection without a mandatory reason (UAT-01)', async () => {
    try {
      await service.rejectDocument({
        documentId: 'doc_1',
        reviewerUserId: 'user_officer_1',
        reason: '   ', // empty string
      });
      expect.fail('Expected mandatory reason validation failure');
    } catch (err) {
      expect(err).toBeInstanceOf(SmisDomainError);
      expect((err as SmisDomainError).httpStatus).toBe(400);
      expect((err as SmisDomainError).message).toContain('Rejection reason is mandatory');
    }
  });

  it('rejects document with valid reason and transitions application to DocumentsRejected (WF-01)', async () => {
    vi.spyOn(mockPrisma.applicationDocument, 'findUnique').mockResolvedValue({
      id: 'doc_1',
      applicationId: 'app_100',
      verificationStatus: 'Pending',
    } as never);

    vi.spyOn(mockPrisma.applicationDocument, 'findMany').mockResolvedValue([
      { id: 'doc_1', verificationStatus: 'Rejected' },
      { id: 'doc_2', verificationStatus: 'Verified' },
    ] as never);

    await service.rejectDocument({
      documentId: 'doc_1',
      reviewerUserId: 'user_officer_1',
      reason: 'Official stamp is missing from the Grade 8 transcript.',
    });

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mockPrisma.application.update).toHaveBeenCalledWith({
      where: { id: 'app_100' },
      data: { status: 'DocumentsRejected' },
    });
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: 'ApplicationDocument', action: 'REJECT' }),
      expect.anything(),
    );
  });

  it('verifies document and transitions application to UnderReview when all documents are verified (WF-01)', async () => {
    vi.spyOn(mockPrisma.applicationDocument, 'findUnique').mockResolvedValue({
      id: 'doc_2',
      applicationId: 'app_101',
      verificationStatus: 'Pending',
    } as never);

    vi.spyOn(mockPrisma.applicationDocument, 'findMany').mockResolvedValue([
      { id: 'doc_1', verificationStatus: 'Verified' },
      { id: 'doc_2', verificationStatus: 'Verified' },
    ] as never);

    await service.verifyDocument({
      documentId: 'doc_2',
      reviewerUserId: 'user_officer_1',
      notes: 'Authenticity confirmed against regional database.',
    });

    expect(mockPrisma.application.update).toHaveBeenCalledWith({
      where: { id: 'app_101' },
      data: { status: 'UnderReview' },
    });
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: 'ApplicationDocument', action: 'APPROVE' }),
      expect.anything(),
    );
  });
});
