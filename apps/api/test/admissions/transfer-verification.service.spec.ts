import { describe, expect, it, vi, beforeEach } from 'vitest';
import { TransferVerificationService } from '../../src/admissions/transfer-verification.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('TransferVerificationService (BR-010, WF-02, TC-008)', () => {
  let service: TransferVerificationService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  beforeEach(() => {
    mockPrisma = {
      application: { findUnique: vi.fn() },
      transferRecord: {
        create: vi.fn(),
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
      },
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    service = new TransferVerificationService(mockPrisma, mockAudit);
  });

  it('rejects recording transfer background if application is not on Transfer pathway', async () => {
    vi.spyOn(mockPrisma.application, 'findUnique').mockResolvedValue({
      id: 'app_new_student',
      pathway: 'New', // Not transfer
    } as never);

    await expect(
      service.recordTransferDetails({
        applicationId: 'app_new_student',
        previousSchoolName: 'St. Joseph School',
        lastGradeCompleted: 9,
        transcriptFileId: 'file_doc_1',
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('registers transfer record in Pending status', async () => {
    vi.spyOn(mockPrisma.application, 'findUnique').mockResolvedValue({
      id: 'app_transfer_1',
      pathway: 'Transfer',
    } as never);

    vi.spyOn(mockPrisma.transferRecord, 'create').mockResolvedValue({
      id: 'trans_rec_101',
    } as never);

    const result = await service.recordTransferDetails({
      applicationId: 'app_transfer_1',
      previousSchoolName: 'Bole Community High School',
      lastGradeCompleted: 10,
      transcriptFileId: 'file_doc_101',
    });

    expect(result.id).toBe('trans_rec_101');
    expect(mockPrisma.transferRecord.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        applicationId: 'app_transfer_1',
        previousSchoolName: 'Bole Community High School',
        lastGradeCompleted: 10,
        verificationStatus: 'Pending',
      }),
    });
  });

  it('verifies prior school clearance updating status to Verified (BR-010, TC-008)', async () => {
    vi.spyOn(mockPrisma.transferRecord, 'findUnique').mockResolvedValue({
      id: 'trans_rec_101',
      verificationStatus: 'Pending',
    } as never);

    await service.verifyClearance({
      transferRecordId: 'trans_rec_101',
      officerUserId: 'user_officer_1',
      isApproved: true,
    });

    expect(mockPrisma.transferRecord.update).toHaveBeenCalledWith({
      where: { id: 'trans_rec_101' },
      data: expect.objectContaining({ verificationStatus: 'Verified' }),
    });
  });

  it('rejects clearance without mandatory reason (BR-010, UAT-01)', async () => {
    vi.spyOn(mockPrisma.transferRecord, 'findUnique').mockResolvedValue({
      id: 'trans_rec_102',
      verificationStatus: 'Pending',
    } as never);

    await expect(
      service.verifyClearance({
        transferRecordId: 'trans_rec_102',
        officerUserId: 'user_officer_1',
        isApproved: false,
        rejectionReason: '', // missing
      }),
    ).rejects.toThrow(SmisDomainError);
  });
});
