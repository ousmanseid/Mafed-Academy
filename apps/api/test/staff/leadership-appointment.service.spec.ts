import { describe, expect, it, vi, beforeEach } from 'vitest';
import { LeadershipAppointmentService } from '../../src/staff/leadership-appointment.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { OutboxEventType, SmisDomainError } from '@mafed/shared';

describe('LeadershipAppointmentService (IC-11, WF-13, BR-030, TC-068..TC-070)', () => {
  let service: LeadershipAppointmentService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;
  let mockOutbox: OutboxService;

  beforeEach(() => {
    mockPrisma = {
      employee: {
        findUnique: vi.fn(),
      },
      appointment: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => {
        const fakeTx = {
          appointment: {
            update: vi.fn().mockImplementation((args) => ({
              id: args.where.id,
              ...args.data,
              employeeId: 'emp_1',
              appointmentType: 'DepartmentHead',
              departmentId: 'dept_math',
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

    service = new LeadershipAppointmentService(mockPrisma, mockAudit, mockOutbox);
  });

  it('rejects appointment creation if startDate >= endDate (IC-11)', async () => {
    await expect(
      service.createAppointment(
        {
          employeeId: 'emp_1',
          appointmentType: 'DepartmentHead',
          startDate: '2027-01-01',
          endDate: '2026-09-01',
        },
        'admin_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects duplicate active DepartmentHead appointment for the same department (WF-13)', async () => {
    vi.spyOn(mockPrisma.employee, 'findUnique').mockResolvedValue({ id: 'emp_2' } as never);
    vi.spyOn(mockPrisma.appointment, 'findFirst').mockResolvedValue({
      id: 'app_existing',
      employeeId: 'emp_other',
      status: 'Active',
    } as never);

    await expect(
      service.createAppointment(
        {
          employeeId: 'emp_2',
          appointmentType: 'DepartmentHead',
          departmentId: 'dept_math',
          startDate: '2026-09-01',
          endDate: '2027-06-30',
        },
        'admin_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('activates appointment, updates status to Active, and emits EV-10 (TC-069)', async () => {
    vi.spyOn(mockPrisma.appointment, 'findUnique').mockResolvedValue({
      id: 'app_1',
      employeeId: 'emp_1',
      appointmentType: 'DepartmentHead',
      status: 'Draft',
    } as never);

    const activated = await service.activateAppointment('app_1', 'admin_1');
    expect(activated.status).toBe('Active');
    expect(mockOutbox.emit).toHaveBeenCalledWith(
      OutboxEventType.EV_10_APPOINTMENT_STATUS_CHANGED,
      expect.objectContaining({
        appointmentId: 'app_1',
        newStatus: 'Active',
      }),
      expect.anything(),
    );
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'Appointment',
        action: 'APPROVE',
      }),
      expect.anything(),
    );
  });

  it('evaluates temporal validity: returns active during window, inactive when expired (BR-030, TC-070)', async () => {
    // 1. Valid active appointment
    vi.spyOn(mockPrisma.appointment, 'findFirst').mockResolvedValue({
      id: 'app_active',
      employeeId: 'emp_1',
      appointmentType: 'DepartmentHead',
      status: 'Active',
    } as never);

    const activeCheck = await service.hasActiveAppointment('emp_1', 'DepartmentHead', 'dept_math');
    expect(activeCheck.active).toBe(true);

    // 2. Expired appointment (findFirst returns null because endDate < now)
    vi.spyOn(mockPrisma.appointment, 'findFirst').mockResolvedValue(null);

    const expiredCheck = await service.hasActiveAppointment('emp_1', 'DepartmentHead', 'dept_math');
    expect(expiredCheck.active).toBe(false);
  });
});
