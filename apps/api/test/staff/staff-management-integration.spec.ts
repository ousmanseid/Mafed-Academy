import { describe, expect, it, vi, beforeEach } from 'vitest';
import { StaffProfileService } from '../../src/staff/staff-profile.service.js';
import { EmploymentContractService } from '../../src/staff/employment-contract.service.js';
import { LeadershipAppointmentService } from '../../src/staff/leadership-appointment.service.js';
import { TeacherSubjectAssignmentService } from '../../src/staff/teacher-subject-assignment.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { OutboxEventType, SmisDomainError } from '@mafed/shared';

describe('Staff Management & Temporal Appointment Integration Suite (MOD-06, IC-11, WF-13, BR-016, BR-017, TC-068..TC-070)', () => {
  let prisma: PrismaService;
  let audit: AuditLogService;
  let outbox: OutboxService;

  let profileService: StaffProfileService;
  let contractService: EmploymentContractService;
  let appointmentService: LeadershipAppointmentService;
  let assignmentService: TeacherSubjectAssignmentService;

  beforeEach(() => {
    prisma = {
      person: {
        findUnique: vi.fn(),
      },
      employee: {
        findUnique: vi.fn(),
        count: vi.fn().mockResolvedValue(5),
        create: vi.fn(),
        update: vi.fn(),
      },
      employmentContract: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      appointment: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      teacherAssignment: {
        findFirst: vi.fn(),
        create: vi.fn(),
      },
      academicYear: {
        findUnique: vi.fn(async ({ where }: any) => ({ id: where.id, name: '2026/27', status: 'Active' })),
      },
      section: {
        // Every section used in this suite belongs to the requested academic year and an active grade.
        findUnique: vi.fn(async ({ where }: any) => ({
          id: where.id,
          name: 'A',
          isActive: true,
          gradeId: 'eb2bf670-ce63-573c-bb53-b5cc2ac6b207',
          academicYearId: '743641e9-5f36-5b02-8662-6dd38d029a27',
          grade: { id: 'eb2bf670-ce63-573c-bb53-b5cc2ac6b207', name: 'Grade 9', isActive: true },
        })),
      },
      $transaction: vi.fn(async (cb) => {
        const tx = {
          employmentContract: {
            findFirst: vi.fn().mockResolvedValue(null),
            updateMany: vi.fn().mockResolvedValue({ count: 0 }),
            create: vi.fn().mockResolvedValue({ id: 'con_1', versionNo: 1, salaryEtb: 25000, status: 'Active' }),
          },
          appointment: {
            update: vi.fn().mockImplementation((args) => ({
              id: args.where.id,
              ...args.data,
              employeeId: '405ec3f8-de45-5b62-ba5f-62cefaa49601',
              appointmentType: 'DepartmentHead',
              departmentId: 'dept_math',
            })),
          },
        };
        return await cb(tx);
      }),
    } as unknown as PrismaService;

    audit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    outbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    } as unknown as OutboxService;

    profileService = new StaffProfileService(prisma, audit);
    contractService = new EmploymentContractService(prisma, audit);
    appointmentService = new LeadershipAppointmentService(prisma, audit, outbox);
    assignmentService = new TeacherSubjectAssignmentService(prisma, audit);
  });

  it('End-to-End Staff Lifecycle: Profile -> Contract -> Appointment -> Activation (EV-10) -> Teaching Assignment -> Expiry', async () => {
    // 1. Create Employee Profile (BR-016)
    vi.spyOn(prisma.person, 'findUnique').mockResolvedValue({
      id: 'p_staff_1',
      firstName: 'Tewodros',
      lastName: 'Kassahun',
    } as never);
    vi.spyOn(prisma.employee, 'findUnique').mockResolvedValue(null);
    vi.spyOn(prisma.employee, 'create').mockResolvedValue({
      id: '405ec3f8-de45-5b62-ba5f-62cefaa49601',
      personId: 'p_staff_1',
      employeeCode: 'EMP-2026-0006',
      jobTitle: 'Mathematics Teacher',
      employmentStatus: 'Active',
      person: { firstName: 'Tewodros', lastName: 'Kassahun' },
    } as never);

    const employee = await profileService.createEmployee(
      {
        personId: 'p_staff_1',
        jobTitle: 'Mathematics Teacher',
        hireDate: '2026-09-01',
      },
      'admin_1',
    );
    expect(employee.employeeCode).toBe('EMP-2026-0006');

    // 2. Issue Contract (BR-016)
    vi.spyOn(prisma.employee, 'findUnique').mockResolvedValue({
      id: '405ec3f8-de45-5b62-ba5f-62cefaa49601',
      employeeCode: 'EMP-2026-0006',
    } as never);

    const contract = await contractService.issueContract(
      {
        employeeId: '405ec3f8-de45-5b62-ba5f-62cefaa49601',
        contractType: 'Permanent',
        startDate: '2026-09-01',
        salaryEtb: 25000,
      },
      'admin_1',
    );
    expect(contract.versionNo).toBe(1);

    // 3. Create Leadership Appointment with IC-11 date order check
    // Invalid dates fail IC-11
    await expect(
      appointmentService.createAppointment(
        {
          employeeId: '405ec3f8-de45-5b62-ba5f-62cefaa49601',
          appointmentType: 'DepartmentHead',
          departmentId: 'dept_math',
          startDate: '2027-06-30',
          endDate: '2026-09-01', // Invalid order!
        },
        'admin_1',
      ),
    ).rejects.toThrow(SmisDomainError);

    // Valid dates succeed
    vi.spyOn(prisma.appointment, 'findFirst').mockResolvedValue(null); // No conflict
    vi.spyOn(prisma.appointment, 'create').mockResolvedValue({
      id: 'app_1',
      employeeId: '405ec3f8-de45-5b62-ba5f-62cefaa49601',
      appointmentType: 'DepartmentHead',
      departmentId: 'dept_math',
      status: 'Draft',
    } as never);

    const appointment = await appointmentService.createAppointment(
      {
        employeeId: '405ec3f8-de45-5b62-ba5f-62cefaa49601',
        appointmentType: 'DepartmentHead',
        departmentId: 'dept_math',
        startDate: '2026-09-01',
        endDate: '2027-06-30',
      },
      'admin_1',
    );
    expect(appointment.status).toBe('Draft');

    // 4. Activate Appointment and Emit EV-10 (WF-13, TC-069)
    vi.spyOn(prisma.appointment, 'findUnique').mockResolvedValue({
      id: 'app_1',
      employeeId: '405ec3f8-de45-5b62-ba5f-62cefaa49601',
      appointmentType: 'DepartmentHead',
      departmentId: 'dept_math',
      status: 'Draft',
    } as never);

    const activated = await appointmentService.activateAppointment('app_1', 'admin_1');
    expect(activated.status).toBe('Active');
    expect(outbox.emit).toHaveBeenCalledWith(
      OutboxEventType.EV_10_APPOINTMENT_STATUS_CHANGED,
      expect.objectContaining({
        appointmentId: 'app_1',
        newStatus: 'Active',
      }),
      expect.anything(),
    );

    // 5. Evaluate Temporal Validity (Layer 4 AuthZ, BR-030, TC-070)
    vi.spyOn(prisma.appointment, 'findFirst').mockResolvedValue({
      id: 'app_1',
      employeeId: '405ec3f8-de45-5b62-ba5f-62cefaa49601',
      appointmentType: 'DepartmentHead',
      status: 'Active',
    } as never);

    const validCheck = await appointmentService.hasActiveAppointment('405ec3f8-de45-5b62-ba5f-62cefaa49601', 'DepartmentHead', 'dept_math');
    expect(validCheck.active).toBe(true);

    // 6. Assign Teacher to Section & Subject (BR-017)
    vi.spyOn(prisma.employee, 'findUnique').mockResolvedValue({
      id: '405ec3f8-de45-5b62-ba5f-62cefaa49601',
      employmentStatus: 'Active',
      person: { firstName: 'Tewodros', lastName: 'Kassahun' },
    } as never);
    vi.spyOn(prisma.teacherAssignment, 'findFirst').mockResolvedValue(null);
    vi.spyOn(prisma.teacherAssignment, 'create').mockResolvedValue({
      id: 'asgn_1',
      assignmentRole: 'Primary',
      isActive: true,
    } as never);

    const teachingAsgn = await assignmentService.assignTeacher(
      {
        academicYearId: '743641e9-5f36-5b02-8662-6dd38d029a27',
        sectionId: '85eedcf4-5aad-5fdf-a1da-6738a8894f5e',
        subjectId: 'b6da5e49-60ba-5c07-b712-1192de2b39c5',
        employeeId: '405ec3f8-de45-5b62-ba5f-62cefaa49601',
      },
      'admin_1',
    );
    expect(teachingAsgn.assignmentRole).toBe('Primary');

    // 7. End Appointment and Emit EV-10
    const ended = await appointmentService.endAppointment(
      'app_1',
      'admin_1',
      'Regular rotation of department head role',
    );
    expect(ended.status).toBe('Ended');
    expect(outbox.emit).toHaveBeenCalledWith(
      OutboxEventType.EV_10_APPOINTMENT_STATUS_CHANGED,
      expect.objectContaining({
        appointmentId: 'app_1',
        newStatus: 'Ended',
      }),
      expect.anything(),
    );
  });
});
