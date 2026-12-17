import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FeeVersionService, tariffDeleteBlocker } from '../../src/finance/fee-version.service.js';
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
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: vi.fn(),
      },
      // Row locks (SELECT ... FOR UPDATE) taken inside the transaction.
      $queryRaw: vi.fn().mockResolvedValue([{ id: 'locked' }]),
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
    };

    service = new FeeVersionService(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditLogService,
      mockOutbox as unknown as OutboxService,
    );
  });

  describe('proposeFeeVersion (PR-04)', () => {
    it('should create the fee version as a Draft with versionNo 1 (Finance submits it later)', async () => {
      mockPrisma.feeVersion.create.mockResolvedValue({
        id: 'fv-1',
        academicYearId,
        versionNo: 1,
        name: '2026/2027 Standard Schedule',
        currency: 'ETB',
        periodCount: 10,
        status: 'Draft',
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
      expect(result.status).toBe('Draft');
      expect(mockPrisma.feeVersion.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'Draft' }) }));
      expect(mockAudit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'FEE_VERSION_CREATED', actorUserId: accountantUserId }), expect.anything());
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

  describe('submitFeeVersion (WF-14)', () => {
    it('moves a Draft with fees to Proposed and records who submitted it', async () => {
      mockPrisma.feeVersion.findUnique.mockResolvedValue({
        id: 'fv-1', status: 'Draft', academicYearId, versionNo: 1, name: 'T', _count: { feeItems: 2 },
      });
      mockPrisma.feeVersion.findUniqueOrThrow.mockResolvedValue({ id: 'fv-1', status: 'Proposed' });

      const out = await service.submitFeeVersion('fv-1', accountantUserId);

      expect(out.status).toBe('Proposed');
      expect(mockPrisma.feeVersion.updateMany).toHaveBeenCalledWith({ where: { id: 'fv-1', status: 'Draft' }, data: { status: 'Proposed' } });
      expect(mockAudit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'FEE_VERSION_SUBMITTED', actorUserId: accountantUserId, entityId: 'fv-1' }),
        expect.anything(),
      );
    });

    it('refuses to submit a tariff without fees', async () => {
      mockPrisma.feeVersion.findUnique.mockResolvedValue({ id: 'fv-1', status: 'Draft', _count: { feeItems: 0 } });
      await expect(service.submitFeeVersion('fv-1', accountantUserId)).rejects.toThrow(/at least one fee/);
    });

    it('refuses to resubmit an approved tariff', async () => {
      mockPrisma.feeVersion.findUnique.mockResolvedValue({ id: 'fv-1', status: 'Active', _count: { feeItems: 2 } });
      await expect(service.submitFeeVersion('fv-1', accountantUserId)).rejects.toThrow(SmisDomainError);
    });

    it('a revised Rejected tariff can be submitted again', async () => {
      mockPrisma.feeVersion.findUnique.mockResolvedValue({ id: 'fv-1', status: 'Rejected', academicYearId, versionNo: 1, _count: { feeItems: 1 } });
      mockPrisma.feeVersion.findUniqueOrThrow.mockResolvedValue({ id: 'fv-1', status: 'Proposed' });
      await service.submitFeeVersion('fv-1', accountantUserId);
      expect(mockPrisma.feeVersion.updateMany).toHaveBeenCalledWith({ where: { id: 'fv-1', status: 'Rejected' }, data: { status: 'Proposed' } });
    });

    it('loses a race cleanly when the version changed meanwhile', async () => {
      mockPrisma.feeVersion.findUnique.mockResolvedValue({ id: 'fv-1', status: 'Draft', _count: { feeItems: 1 } });
      mockPrisma.feeVersion.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.submitFeeVersion('fv-1', accountantUserId)).rejects.toThrow(/changed/);
    });
  });

  describe('rejectFeeVersion (BR-023)', () => {
    it('rejects a submitted tariff with a reason and records the Director', async () => {
      mockPrisma.feeVersion.findUnique.mockResolvedValue({ id: 'fv-1', status: 'Proposed', academicYearId, versionNo: 2 });
      mockPrisma.feeVersion.findUniqueOrThrow.mockResolvedValue({ id: 'fv-1', status: 'Rejected' });

      const out = await service.rejectFeeVersion('fv-1', directorUserId, '  Tuition too high for Grade 9  ');

      expect(out.status).toBe('Rejected');
      expect(mockPrisma.feeVersion.updateMany).toHaveBeenCalledWith({ where: { id: 'fv-1', status: 'Proposed' }, data: { status: 'Rejected' } });
      expect(mockAudit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'FEE_VERSION_REJECTED', actorUserId: directorUserId, reason: 'Tuition too high for Grade 9' }),
        expect.anything(),
      );
    });

    it('requires a reason', async () => {
      await expect(service.rejectFeeVersion('fv-1', directorUserId, 'no')).rejects.toThrow(/reason/);
      expect(mockPrisma.feeVersion.findUnique).not.toHaveBeenCalled();
    });

    it('only a tariff awaiting approval can be rejected', async () => {
      mockPrisma.feeVersion.findUnique.mockResolvedValue({ id: 'fv-1', status: 'Draft' });
      await expect(service.rejectFeeVersion('fv-1', directorUserId, 'Not ready yet')).rejects.toThrow(SmisDomainError);
    });
  });

  describe('approveFeeVersion (BR-023, SC-06, TC-040, EV-09)', () => {
    const proposed = (effectiveFrom: string) => ({
      id: 'fv-2',
      academicYearId,
      versionNo: 2,
      status: 'Proposed',
      proposedByUserId: accountantUserId,
      feeItems: [{ id: 'fi-1', category: 'Tuition' }],
      effectiveFrom: new Date(effectiveFrom),
    });

    it('approves a version in force today, supersedes the earlier one and emits fee_version.approved', async () => {
      mockPrisma.feeVersion.findUnique.mockResolvedValue(proposed('2020-09-01'));
      mockPrisma.feeVersion.findMany.mockResolvedValue([{ id: 'fv-1', effectiveFrom: new Date('2020-09-01'), effectiveTo: null }]);
      mockPrisma.feeVersion.findUniqueOrThrow.mockResolvedValue({ id: 'fv-2', status: 'Active', approvedByUserId: directorUserId });

      const result = await service.approveFeeVersion('fv-2', directorUserId);

      expect(result.status).toBe('Active');
      expect(mockPrisma.feeVersion.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['fv-1'] } }, data: { status: 'Superseded' } });
      expect(mockPrisma.feeVersion.updateMany).toHaveBeenCalledWith({
        where: { id: 'fv-2', status: 'Proposed' },
        data: { status: 'Active', approvedByUserId: directorUserId },
      });
      expect(mockOutbox.emit).toHaveBeenCalledWith(
        expect.objectContaining({ eventType: 'fee_version.approved', aggregateType: 'fee_version' }),
        expect.anything(),
      );
      expect(mockAudit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'FEE_VERSION_APPROVED', actorUserId: directorUserId }), expect.anything());
    });

    it('a future-dated version leaves the current one in force until the day before it starts', async () => {
      const future = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
      mockPrisma.feeVersion.findUnique.mockResolvedValue(proposed(future));
      mockPrisma.feeVersion.findMany.mockResolvedValue([{ id: 'fv-1', effectiveFrom: new Date('2020-09-01'), effectiveTo: null }]);
      mockPrisma.feeVersion.findUniqueOrThrow.mockResolvedValue({ id: 'fv-2', status: 'Active' });

      await service.approveFeeVersion('fv-2', directorUserId);

      const calls = mockPrisma.feeVersion.updateMany.mock.calls.map((c: any[]) => c[0]);
      expect(calls.some((c: any) => c.data?.status === 'Superseded')).toBe(false);
      const ended = calls.find((c: any) => c.data?.effectiveTo);
      expect(ended.where).toEqual({ id: { in: ['fv-1'] } });
      expect(ended.data.effectiveTo.toISOString().slice(0, 10)).toBe(
        new Date(new Date(future).getTime() - 86_400_000).toISOString().slice(0, 10),
      );
    });

    it('two Directors cannot both approve: the second loses the conditional update', async () => {
      mockPrisma.feeVersion.findUnique.mockResolvedValue(proposed('2020-09-01'));
      mockPrisma.feeVersion.findMany.mockResolvedValue([]);
      mockPrisma.feeVersion.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.approveFeeVersion('fv-2', directorUserId)).rejects.toThrow(/someone else/);
      expect(mockOutbox.emit).not.toHaveBeenCalled();
    });

    it('should reject self-approval when submitter attempts to approve own fee version (SC-06)', async () => {
      mockPrisma.feeVersion.findUnique.mockResolvedValue({
        id: 'fv-1',
        proposedByUserId: directorUserId, // Same as approver!
        status: 'Proposed',
        feeItems: [{ id: 'fi-1' }],
      });

      await expect(service.approveFeeVersion('fv-1', directorUserId)).rejects.toThrow(SmisDomainError);
    });

    it('should reject approval if fee version is not in Proposed status (Draft, Rejected, Active)', async () => {
      for (const status of ['Draft', 'Rejected', 'Active']) {
        mockPrisma.feeVersion.findUnique.mockResolvedValue({ id: 'fv-1', proposedByUserId: accountantUserId, status, feeItems: [{ id: 'x' }] });
        await expect(service.approveFeeVersion('fv-1', directorUserId)).rejects.toThrow(SmisDomainError);
      }
    });
  });

  describe('getActiveFeeVersion (effective-dated)', () => {
    const v = (id: string, versionNo: number, from: string, to: string | null = null, status = 'Active') => ({
      id, versionNo, status, effectiveFrom: new Date(from), effectiveTo: to ? new Date(to) : null, feeItems: [{ id: `${id}-item` }],
    });

    it('returns the newest approved version in force today', async () => {
      mockPrisma.feeVersion.findMany.mockResolvedValue([v('fv-2', 2, '2021-01-01'), v('fv-1', 1, '2020-09-01')]);
      const active = await service.getActiveFeeVersion(academicYearId);
      expect(active.id).toBe('fv-2');
      expect(active.feeItems).toHaveLength(1);
    });

    it('keeps billing the current version until a later-approved one takes effect', async () => {
      const future = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
      const dayBefore = new Date(new Date(future).getTime() - 86_400_000).toISOString().slice(0, 10);
      mockPrisma.feeVersion.findMany.mockResolvedValue([v('fv-2', 2, future), v('fv-1', 1, '2020-09-01', dayBefore)]);
      expect((await service.getActiveFeeVersion(academicYearId)).id).toBe('fv-1');
      expect((await service.getActiveFeeVersion(academicYearId, new Date(future))).id).toBe('fv-2');
    });

    it('a year billed in advance uses the version that takes effect first', async () => {
      const soon = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
      mockPrisma.feeVersion.findMany.mockResolvedValue([v('fv-1', 1, soon)]);
      expect((await service.getActiveFeeVersion(academicYearId)).id).toBe('fv-1');
    });

    it('never bills a Draft, Proposed, Rejected or Superseded version', async () => {
      mockPrisma.feeVersion.findMany.mockResolvedValue([
        v('d', 4, '2020-01-01', null, 'Draft'),
        v('p', 3, '2020-01-01', null, 'Proposed'),
        v('r', 2, '2020-01-01', null, 'Rejected'),
        v('s', 1, '2020-01-01', null, 'Superseded'),
      ]);
      await expect(service.getActiveFeeVersion(academicYearId)).rejects.toThrow(SmisDomainError);
    });

    it('should throw notFound if no active fee version exists', async () => {
      mockPrisma.feeVersion.findMany.mockResolvedValue([]);
      await expect(service.getActiveFeeVersion(academicYearId)).rejects.toThrow(SmisDomainError);
    });
  });

  describe('deactivateFeeVersion', () => {
    it('requires a reason', async () => {
      await expect(service.deactivateFeeVersion('fv-1', directorUserId, 'no')).rejects.toThrow(SmisDomainError);
      expect(mockPrisma.feeVersion.updateMany).not.toHaveBeenCalled();
    });

    it('only a published tariff can be deactivated', async () => {
      mockPrisma.feeVersion.findUnique.mockResolvedValue({
        id: 'fv-1',
        status: 'Draft',
        academicYearId,
        versionNo: 1,
        name: 'Draft',
        effectiveFrom: new Date('2026-09-01T00:00:00Z'),
      });
      await expect(service.deactivateFeeVersion('fv-1', directorUserId, 'Wrong amounts entered')).rejects.toMatchObject({
        subCode: 'TARIFF_NOT_PUBLISHED',
      });
    });

    it('deactivates a published tariff with who, when and why, and audits it', async () => {
      mockPrisma.feeVersion.findUnique.mockResolvedValue({
        id: 'fv-1',
        status: 'Active',
        academicYearId,
        versionNo: 2,
        name: '2026/2027',
        effectiveFrom: new Date('2020-09-01T00:00:00Z'),
      });
      mockPrisma.feeVersion.findUniqueOrThrow.mockResolvedValue({ id: 'fv-1', status: 'Deactivated' });

      const out = await service.deactivateFeeVersion('fv-1', directorUserId, 'Board cancelled this tariff');

      expect(out.status).toBe('Deactivated');
      expect(mockPrisma.feeVersion.updateMany).toHaveBeenCalledWith({
        where: { id: 'fv-1', status: 'Active' },
        data: expect.objectContaining({
          status: 'Deactivated',
          deactivatedByUserId: directorUserId,
          deactivationReason: 'Board cancelled this tariff',
        }),
      });
      expect(mockAudit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'FEE_VERSION_DEACTIVATED', entityId: 'fv-1', reason: 'Board cancelled this tariff' }),
        expect.anything(),
      );
    });

    it('withdrawing a scheduled replacement lets the tariff it would have replaced keep applying', async () => {
      const future = new Date(Date.now() + 30 * 86_400_000);
      future.setUTCHours(0, 0, 0, 0);
      mockPrisma.feeVersion.findUnique.mockResolvedValue({
        id: 'fv-2',
        status: 'Approved',
        academicYearId,
        versionNo: 3,
        name: 'Revised',
        effectiveFrom: future,
      });
      mockPrisma.feeVersion.findMany.mockResolvedValue([{ id: 'fv-1' }]);
      mockPrisma.feeVersion.findUniqueOrThrow.mockResolvedValue({ id: 'fv-2', status: 'Deactivated' });

      await service.deactivateFeeVersion('fv-2', directorUserId, 'Replacement withdrawn by the board');

      expect(mockPrisma.feeVersion.updateMany).toHaveBeenLastCalledWith({ where: { id: { in: ['fv-1'] } }, data: { effectiveTo: null } });
    });
  });

  describe('deleteUnusedFeeVersion (permanent delete of an unused tariff)', () => {
    const tariff = (status: string, invoices: number) => ({
      id: 'fv-9',
      name: 'School Fee',
      versionNo: 11,
      status,
      academicYearId,
      feeItems: [{ category: 'Registration', description: null, gradeId: null, amountEtb: 500 }],
      _count: { invoices },
    });
    beforeEach(() => {
      mockPrisma.feeVersion.delete = vi.fn().mockResolvedValue({});
    });

    it.each(['Draft', 'Rejected', 'Proposed', 'Superseded', 'Deactivated'])('deletes a %s tariff that no invoice uses, with an audit entry', async (status) => {
      mockPrisma.feeVersion.findUniqueOrThrow.mockResolvedValue(tariff(status, 0));
      const out = await service.deleteUnusedFeeVersion('fv-9', accountantUserId);
      expect(out).toMatchObject({ deleted: true, id: 'fv-9', versionNo: 11 });
      expect(mockPrisma.feeVersion.delete).toHaveBeenCalledWith({ where: { id: 'fv-9' } });
      expect(mockAudit.log.mock.calls.at(-1)[0]).toMatchObject({
        action: 'FEE_VERSION_DELETED',
        entityId: 'fv-9',
        details: { status, feeItems: [{ category: 'Registration', amountEtb: 500 }] },
      });
    });

    it.each(['Active', 'Approved'])('refuses to delete the %s tariff that is billing now', async (status) => {
      mockPrisma.feeVersion.findUniqueOrThrow.mockResolvedValue(tariff(status, 0));
      await expect(service.deleteUnusedFeeVersion('fv-9', accountantUserId)).rejects.toMatchObject({ subCode: 'TARIFF_NOT_DELETABLE' });
      expect(mockPrisma.feeVersion.delete).not.toHaveBeenCalled();
    });

    it.each(['Superseded', 'Deactivated', 'Active'])('keeps a %s tariff that invoices were issued from', async (status) => {
      mockPrisma.feeVersion.findUniqueOrThrow.mockResolvedValue(tariff(status, 3));
      await expect(service.deleteUnusedFeeVersion('fv-9', accountantUserId)).rejects.toThrow(/3 invoices were issued/);
      expect(mockPrisma.feeVersion.delete).not.toHaveBeenCalled();
    });

    it('locks the tariff row first and reports a missing tariff', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([]);
      await expect(service.deleteUnusedFeeVersion('fv-missing', accountantUserId)).rejects.toThrow(/not found/i);
    });

    it('the list and the delete action use the same rule', () => {
      expect(tariffDeleteBlocker('Superseded', 0)).toBeNull();
      expect(tariffDeleteBlocker('Deactivated', 0)).toBeNull();
      expect(tariffDeleteBlocker('Active', 0)).toMatch(/billing now/);
      expect(tariffDeleteBlocker('Draft', 1)).toMatch(/1 invoice was issued/);
    });
  });
});
