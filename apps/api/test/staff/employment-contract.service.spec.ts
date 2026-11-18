import { describe, expect, it, vi, beforeEach } from 'vitest';
import { EmploymentContractService } from '../../src/staff/employment-contract.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('EmploymentContractService (MOD-06, BR-016)', () => {
  let service: EmploymentContractService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  beforeEach(() => {
    mockPrisma = {
      employee: {
        findUnique: vi.fn(),
      },
      employmentContract: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => {
        const fakeTx = {
          employmentContract: {
            findFirst: vi.fn().mockResolvedValue({ id: 'con_v1', versionNo: 1 }),
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
            create: vi.fn().mockResolvedValue({
              id: 'con_v2',
              versionNo: 2,
              contractType: 'Permanent',
              salaryEtb: 25000,
              status: 'Active',
            }),
          },
        };
        return await cb(fakeTx);
      }),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    service = new EmploymentContractService(mockPrisma, mockAudit);
  });

  it('rejects contract creation if salary <= 0', async () => {
    await expect(
      service.issueContract(
        {
          employeeId: 'emp_1',
          contractType: 'Permanent',
          startDate: '2026-09-01',
          salaryEtb: 0,
        },
        'admin_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects FixedTerm contract if endDate is missing', async () => {
    await expect(
      service.issueContract(
        {
          employeeId: 'emp_1',
          contractType: 'FixedTerm',
          startDate: '2026-09-01',
          salaryEtb: 20000,
        },
        'admin_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('issues revised contract with incremental version and supersedes previous (BR-016)', async () => {
    vi.spyOn(mockPrisma.employee, 'findUnique').mockResolvedValue({
      id: 'emp_1',
      employeeCode: 'EMP-2026-0001',
    } as never);

    const contract = await service.issueContract(
      {
        employeeId: 'emp_1',
        contractType: 'Permanent',
        startDate: '2026-09-01',
        salaryEtb: 25000,
      },
      'admin_1',
    );

    expect(contract.versionNo).toBe(2);
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'EmploymentContract',
        action: 'CREATE',
      }),
      expect.anything(),
    );
  });

  it('requires mandatory reason (min 10 chars) to terminate contract', async () => {
    await expect(
      service.terminateContract('con_1', 'admin_1', 'too short'),
    ).rejects.toThrow(SmisDomainError);
  });
});
