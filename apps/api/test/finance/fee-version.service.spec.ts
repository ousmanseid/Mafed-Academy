import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FeeVersionService } from '../../src/finance/fee-version.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('FeeVersionService (MOD-10, WF-14, BR-023, PR-04, TC-040)', () => {
  let service: FeeVersionService;
  let mockPrisma: any;
  let mockAudit: any;
  let mockOutbox: any;

  const academicYearId = 'ay-2026';
  const accountantUserId = 'user-accountant-1';
  const directorUserId = 'user-director-2';

  beforeEach(() => {
    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    };

    mockOutbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    };

    mockPrisma = {
      academicYear: {
        findUnique: vi.fn().mockResolvedValue({ id: academicYearId, name: '2026/2027' }),
      },
      feeVersion: {
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
    };

    service = new FeeVersionService(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditLogService,
      mockOutbox as unknown as OutboxService,
    );
  });

  describe('proposeFeeVersion (PR-04)', () => {
    it('should propose fee version with versionNo 1 and status Proposed', async () => {
      mockPrisma.feeVersion.create.mockResolvedValue({
        id: 'fv-1',
        academicYearId,
        versionNo: 1,
        name: '2026/2027 Standard Schedule',
        currency: 'ETB',
        periodCount: 10,
        status: 'Proposed',
      });

      const result = await service.proposeFeeVersion(
        {
          academicYearId,
          name: '2026/2027 Standard Schedule',
          effectiveFrom: '2026-09-01',
          effectiveTo: '2027-06-30',
          periodCount: 10,
        },
        accountantUserId,
      );

      expect(result.id).toBe('fv-1');
      expect(result.currency).toBe('ETB');
      expect(result.status).toBe('Proposed');
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('should reject if effectiveTo is before effectiveFrom', async () => {
      await expect(
        service.proposeFeeVersion(
          {
            academicYearId,
            name: 'Invalid Schedule',
            effectiveFrom: '2026-09-01',
            effectiveTo: '2026-08-01',
          },
          accountantUserId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });
  });

  describe('approveFeeVersion (BR-023, SC-06, TC-040, EV-09)', () => {
    it('should approve fee version, supersede prior versions, and emit fee_version.approved', async () => {
      mockPrisma.feeVersion.findUnique.mockResolvedValue({
        id: 'fv-1',
        academicYearId,
        versionNo: 1,
        status: 'Proposed',
        proposedByUserId: accountantUserId,
        feeItems: [{ id: 'fi-1', category: 'Tuition' }],
        effectiveFrom: new Date('2026-09-01'),
      });

      mockPrisma.feeVersion.update.mockResolvedValue({
        id: 'fv-1',
        status: 'Active',
        approvedByUserId: directorUserId,
      });

      const result = await service.approveFeeVersion('fv-1', directorUserId);

      expect(result.status).toBe('Active');
      expect(mockPrisma.feeVersion.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: 'Superseded' },
        }),
      );
      expect(mockOutbox.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'fee_version.approved',
          aggregateType: 'fee_version',
        }),
        expect.anything(),
      );
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('should reject self-approval when submitter attempts to approve own fee version (SC-06)', async () => {
      mockPrisma.feeVersion.findUnique.mockResolvedValue({
        id: 'fv-1',
        proposedByUserId: directorUserId, // Same as approver!
        status: 'Proposed',
        feeItems: [],
      });

      await expect(service.approveFeeVersion('fv-1', directorUserId)).rejects.toThrow(
        SmisDomainError,
      );
    });

    it('should reject approval if fee version is not in Proposed status', async () => {
      mockPrisma.feeVersion.findUnique.mockResolvedValue({
        id: 'fv-1',
        proposedByUserId: accountantUserId,
        status: 'Active', // Already active
        feeItems: [],
      });

      await expect(service.approveFeeVersion('fv-1', directorUserId)).rejects.toThrow(
        SmisDomainError,
      );
    });
  });

  describe('getActiveFeeVersion', () => {
    it('should return active fee version with feeItems', async () => {
      mockPrisma.feeVersion.findFirst.mockResolvedValue({
        id: 'fv-1',
        status: 'Active',
        feeItems: [{ id: 'fi-1', category: 'Tuition' }],
      });

      const active = await service.getActiveFeeVersion(academicYearId);
      expect(active.id).toBe('fv-1');
      expect(active.feeItems).toHaveLength(1);
    });

    it('should throw notFound if no active fee version exists', async () => {
      mockPrisma.feeVersion.findFirst.mockResolvedValue(null);

      await expect(service.getActiveFeeVersion(academicYearId)).rejects.toThrow(SmisDomainError);
    });
  });
});
