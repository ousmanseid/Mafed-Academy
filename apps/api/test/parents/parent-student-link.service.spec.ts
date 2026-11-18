import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ParentStudentLinkService } from '../../src/parents/parent-student-link.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { OutboxEventType, SmisDomainError } from '@mafed/shared';

describe('ParentStudentLinkService (WF-08, BR-013, BR-014, IC-04, TC-018)', () => {
  let service: ParentStudentLinkService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;
  let mockOutbox: OutboxService;

  beforeEach(() => {
    mockPrisma = {
      guardian: { findUnique: vi.fn() },
      student: { findUnique: vi.fn() },
      parentStudentLink: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => {
        const fakeTx = {
          parentStudentLink: {
            update: vi.fn().mockImplementation((args) => ({
              id: args.where.id,
              ...args.data,
            })),
          },
        };
        return await cb(fakeTx);
      }),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    mockOutbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    } as unknown as OutboxService;

    service = new ParentStudentLinkService(mockPrisma, mockAudit, mockOutbox);
  });

  it('rejects link request if student not found', async () => {
    vi.spyOn(mockPrisma.guardian, 'findUnique').mockResolvedValue({ id: 'guard_1' } as never);
    vi.spyOn(mockPrisma.student, 'findUnique').mockResolvedValue(null);

    await expect(
      service.requestLink({
        guardianId: 'guard_1',
        studentCode: 'NONEXISTENT',
        relationshipType: 'Mother',
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('enforces IC-03: rejects duplicate link between same guardian and student', async () => {
    vi.spyOn(mockPrisma.guardian, 'findUnique').mockResolvedValue({ id: 'guard_1' } as never);
    vi.spyOn(mockPrisma.student, 'findUnique').mockResolvedValue({
      id: 'stud_1',
      studentCode: 'MAFED/2026/0001',
    } as never);
    vi.spyOn(mockPrisma.parentStudentLink, 'findUnique').mockResolvedValue({
      id: 'link_existing',
      verificationStatus: 'Pending',
    } as never);

    await expect(
      service.requestLink({
        guardianId: 'guard_1',
        studentCode: 'MAFED/2026/0001',
        relationshipType: 'Mother',
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('requires mandatory reason when rejecting parent link (UAT-01)', async () => {
    vi.spyOn(mockPrisma.parentStudentLink, 'findUnique').mockResolvedValue({
      id: 'link_1',
      verificationStatus: 'Pending',
    } as never);

    await expect(
      service.verifyLink({
        linkId: 'link_1',
        decision: 'Rejected',
        verifiedByUserId: 'reg_1',
        rejectionReason: 'short', // < 10 chars
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('verifies parent link, sets access scopes, and emits EV-04 (TC-018)', async () => {
    vi.spyOn(mockPrisma.parentStudentLink, 'findUnique').mockResolvedValue({
      id: 'link_1',
      guardianId: 'guard_1',
      studentId: 'stud_1',
      verificationStatus: 'Pending',
    } as never);

    const verified = await service.verifyLink({
      linkId: 'link_1',
      decision: 'Verified',
      verifiedByUserId: 'reg_1',
      academicAccess: true,
      financialAccess: true,
      notificationAccess: true,
    });

    expect(verified.verificationStatus).toBe('Verified');
    expect(verified.academicAccess).toBe(true);
    expect(mockOutbox.emit).toHaveBeenCalledWith(
      OutboxEventType.EV_04_PARENT_LINK_STATUS_CHANGED,
      expect.objectContaining({
        linkId: 'link_1',
        newStatus: 'Verified',
        academicAccess: true,
      }),
      expect.anything(),
    );
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'ParentStudentLink',
        action: 'APPROVE',
      }),
      expect.anything(),
    );
  });

  it('revoking parent link revokes all access scopes and emits EV-04', async () => {
    vi.spyOn(mockPrisma.parentStudentLink, 'findUnique').mockResolvedValue({
      id: 'link_1',
      guardianId: 'guard_1',
      studentId: 'stud_1',
      verificationStatus: 'Verified',
    } as never);

    const revoked = await service.revokeLink(
      'link_1',
      'reg_1',
      'Court custody modification order presented',
    );

    expect(revoked.verificationStatus).toBe('Revoked');
    expect(revoked.academicAccess).toBe(false);
    expect(revoked.financialAccess).toBe(false);
    expect(mockOutbox.emit).toHaveBeenCalledWith(
      OutboxEventType.EV_04_PARENT_LINK_STATUS_CHANGED,
      expect.objectContaining({
        newStatus: 'Revoked',
        academicAccess: false,
      }),
      expect.anything(),
    );
  });
});
