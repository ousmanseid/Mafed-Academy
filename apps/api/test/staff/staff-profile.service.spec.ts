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

  it('registers existing teacher with Draft ACT-09 appointment + policy conflict flag instead of bypassing Director authority', async () => {
    const mockMailer = {
      isConfigured: vi.fn().mockReturnValue(false),
      sendActivationInvite: vi.fn().mockResolvedValue({
        sent: false,
        status: 'SMTP_NOT_CONFIGURED',
        error: 'Missing SMTP config',
      }),
    };
    const mockAcct = {
      generateSecureToken: vi.fn().mockReturnValue({
        rawToken: 'raw-existing-tok',
        tokenHash: 'hash-existing-tok',
        expiresAt: new Date(Date.now() + 72 * 3600000),
      }),
    };

    const regPrisma: any = {
      department: { findUnique: vi.fn().mockResolvedValue({ id: 'dept-1', name: 'Natural Sciences' }) },
      role: { findUnique: vi.fn().mockResolvedValue({ id: 'role-t', code: 'ACT-08' }) },
      userAccount: {
        findFirst: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockResolvedValue({
          id: 'ua-1',
          username: 'hanna.tesfaye',
          status: 'PendingActivation',
          mustChangePassword: false,
        }),
      },
      person: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'p-existing' }),
      },
      employee: {
        count: vi.fn().mockResolvedValue(12),
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockResolvedValue({
          id: 'emp-existing',
          employeeCode: 'EMP-2026-0013',
          teachingMajor: 'Physics',
          person: { firstName: 'Hanna', lastName: 'Tesfaye' },
        }),
      },
      employmentContract: { create: vi.fn() },
      employeeCredential: { create: vi.fn() },
      userRole: {
        findMany: vi.fn().mockResolvedValue([{ userId: 'dir-1' }]),
        create: vi.fn(),
      },
      activationToken: { create: vi.fn() },
      appointment: {
        create: vi.fn().mockResolvedValue({ id: 'appt-draft', appointmentType: 'DepartmentHead', status: 'Draft' }),
      },
      notification: { createMany: vi.fn(), create: vi.fn().mockResolvedValue({ id: 'n-1' }) },
      notificationDelivery: { create: vi.fn() },
      $transaction: vi.fn(async (cb: any) => await cb(regPrisma)),
    };

    const existingTeacherService = new StaffProfileService(
      regPrisma,
      mockAudit,
      mockMailer as any,
      mockAcct as any,
    );

    const res = await existingTeacherService.registerExistingTeacher(
      {
        firstName: 'Hanna',
        lastName: 'Tesfaye',
        email: 'hanna.tesfaye@mafed.edu.et',
        phone: '+251911223344',
        departmentId: 'dept-1',
        hireDate: '2022-09-01',
        qualificationName: 'M.Sc. Physics',
        teachingMajor: 'Physics',
        qualifiedSubjectIds: ['subj-phys'],
        requestedResponsibilities: ['ACT-08', 'ACT-09'],
      },
      'hr-1',
      'ACT-06',
    );

    expect(res.accountStatus).toBe('PendingActivation');
    expect(res.mustChangePassword).toBe(false);
    expect(res.policyConflictFlags).toHaveLength(1);
    expect(res.policyConflictFlags[0]?.roleCode).toBe('ACT-09');
    expect(res.draftAppointments[0]?.status).toBe('Draft');
    expect(regPrisma.userRole.create).toHaveBeenCalledTimes(1); // Only ACT-08 assigned automatically
    expect(res.emailDelivery.sent).toBe(false);
    expect(res.emailDelivery.status).toBe('SMTP_NOT_CONFIGURED');
  });
});
