import { describe, expect, it, vi, beforeEach } from 'vitest';
import { StaffProfileService } from '../../src/staff/staff-profile.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('StaffProfileService (MOD-06, BR-016)', () => {
  let service: StaffProfileService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  beforeEach(() => {
    mockPrisma = {
      person: {
        findUnique: vi.fn(),
      },
      employee: {
        findUnique: vi.fn(),
        count: vi.fn().mockResolvedValue(10),
        create: vi.fn(),
        update: vi.fn(),
        findMany: vi.fn(),
      },
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    service = new StaffProfileService(mockPrisma, mockAudit);
  });

  it('rejects employee creation if person does not exist', async () => {
    vi.spyOn(mockPrisma.person, 'findUnique').mockResolvedValue(null);

    await expect(
      service.createEmployee(
        {
          personId: 'p_nonexistent',
          jobTitle: 'Senior Teacher',
          hireDate: '2026-09-01',
        },
        'admin_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects employee creation if person is already an employee', async () => {
    vi.spyOn(mockPrisma.person, 'findUnique').mockResolvedValue({ id: 'p_1' } as never);
    vi.spyOn(mockPrisma.employee, 'findUnique').mockResolvedValue({
      id: 'emp_exist',
      employeeCode: 'EMP-2025-0001',
    } as never);

    await expect(
      service.createEmployee(
        {
          personId: 'p_1',
          jobTitle: 'Teacher',
          hireDate: '2026-09-01',
        },
        'admin_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('creates employee profile with auto-generated code and records audit log (BR-016)', async () => {
    vi.spyOn(mockPrisma.person, 'findUnique').mockResolvedValue({ id: 'p_1' } as never);
    vi.spyOn(mockPrisma.employee, 'findUnique').mockResolvedValue(null);
    vi.spyOn(mockPrisma.employee, 'count').mockResolvedValue(10);
    vi.spyOn(mockPrisma.employee, 'create').mockResolvedValue({
      id: 'emp_new',
      employeeCode: 'EMP-2026-0011',
      jobTitle: 'Mathematics Teacher',
      employmentStatus: 'Active',
      person: { firstName: 'Solomon', lastName: 'Girma' },
    } as never);

    const emp = await service.createEmployee(
      {
        personId: 'p_1',
        jobTitle: 'Mathematics Teacher',
        hireDate: '2026-09-01',
      },
      'admin_1',
    );

    expect(emp.employeeCode).toBe('EMP-2026-0011');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'Employee',
        action: 'CREATE',
      }),
    );
  });

  it('updates employee profile and writes audit log', async () => {
    vi.spyOn(mockPrisma.employee, 'findUnique').mockResolvedValue({
      id: 'emp_1',
      jobTitle: 'Junior Teacher',
      employmentStatus: 'Active',
    } as never);

    vi.spyOn(mockPrisma.employee, 'update').mockResolvedValue({
      id: 'emp_1',
      jobTitle: 'Senior Teacher',
      employmentStatus: 'Active',
    } as never);

    const updated = await service.updateEmployee(
      'emp_1',
      { jobTitle: 'Senior Teacher' },
      'admin_1',
    );

    expect(updated.jobTitle).toBe('Senior Teacher');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'Employee',
        action: 'UPDATE',
      }),
    );
  });
});
