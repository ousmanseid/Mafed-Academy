import { describe, expect, it, vi, beforeEach } from 'vitest';
import { StudentLifecycleService } from '../../src/students/student-lifecycle.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { ActorCode, SmisDomainError } from '@mafed/shared';

describe('StudentLifecycleService (WF-18, BR-012, TC-015)', () => {
  let service: StudentLifecycleService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  beforeEach(() => {
    mockPrisma = {
      student: { findUnique: vi.fn() },
      $transaction: vi.fn(async (cb) => {
        const fakeTx = {
          student: {
            update: vi.fn().mockImplementation((args) => ({
              id: args.where.id,
              currentLifecycleStatus: args.data.currentLifecycleStatus,
            })),
          },
          studentEnrollment: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          },
        };
        return await cb(fakeTx);
      }),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    service = new StudentLifecycleService(mockPrisma, mockAudit);
  });

  it('rejects transition if student not found', async () => {
    vi.spyOn(mockPrisma.student, 'findUnique').mockResolvedValue(null);

    await expect(
      service.transitionStatus({
        studentId: 'stud_nonexistent',
        targetStatus: 'Suspended',
        actorUserId: 'dir_1',
        actorCode: ActorCode.ACT_02,
        reason: 'Severe violation of school conduct code',
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects illegal transition from Deceased or Graduated to Active (WF-18)', async () => {
    vi.spyOn(mockPrisma.student, 'findUnique').mockResolvedValue({
      id: 'stud_deceased',
      currentLifecycleStatus: 'Deceased',
      studentCode: 'MAFED/2023/0010',
    } as never);

    await expect(
      service.transitionStatus({
        studentId: 'stud_deceased',
        targetStatus: 'Active',
        actorUserId: 'dir_1',
        actorCode: ActorCode.ACT_02,
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('requires mandatory reason (min 10 chars) for negative or exit transitions (BR-012)', async () => {
    vi.spyOn(mockPrisma.student, 'findUnique').mockResolvedValue({
      id: 'stud_active',
      currentLifecycleStatus: 'Active',
      studentCode: 'MAFED/2025/0020',
    } as never);

    // Missing reason
    await expect(
      service.transitionStatus({
        studentId: 'stud_active',
        targetStatus: 'Suspended',
        actorUserId: 'dir_1',
        actorCode: ActorCode.ACT_02,
        reason: 'Too short', // < 10 characters
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('successfully transitions Active -> Suspended with valid reason and records audit log (TC-015)', async () => {
    vi.spyOn(mockPrisma.student, 'findUnique').mockResolvedValue({
      id: 'stud_active',
      currentLifecycleStatus: 'Active',
      studentCode: 'MAFED/2025/0020',
    } as never);

    const updated = await service.transitionStatus({
      studentId: 'stud_active',
      targetStatus: 'Suspended',
      actorUserId: 'dir_1',
      actorCode: ActorCode.ACT_02,
      reason: 'Disciplinary suspension for examination policy breach',
      suspensionEndDate: new Date(Date.now() + 7 * 86400000),
    });

    expect(updated.currentLifecycleStatus).toBe('Suspended');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'Student',
        entityId: 'stud_active',
        action: 'UPDATE',
        actorCode: ActorCode.ACT_02,
      }),
      expect.anything(),
    );
  });

  it('successfully transitions Suspended -> Active (reinstatement)', async () => {
    vi.spyOn(mockPrisma.student, 'findUnique').mockResolvedValue({
      id: 'stud_suspended',
      currentLifecycleStatus: 'Suspended',
      studentCode: 'MAFED/2025/0020',
    } as never);

    const updated = await service.transitionStatus({
      studentId: 'stud_suspended',
      targetStatus: 'Active',
      actorUserId: 'dir_1',
      actorCode: ActorCode.ACT_02,
      reason: 'Disciplinary board approved reinstatement following hearing',
    });

    expect(updated.currentLifecycleStatus).toBe('Active');
  });
});
