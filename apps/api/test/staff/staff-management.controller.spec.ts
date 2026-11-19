import { describe, expect, it, vi, beforeEach } from 'vitest';
import { StaffManagementController } from '../../src/staff/staff-management.controller.js';
import { StaffProfileService } from '../../src/staff/staff-profile.service.js';
import { EmploymentContractService } from '../../src/staff/employment-contract.service.js';
import { LeadershipAppointmentService } from '../../src/staff/leadership-appointment.service.js';
import { TeacherSubjectAssignmentService } from '../../src/staff/teacher-subject-assignment.service.js';
import { ActorCode } from '@mafed/shared';

describe('StaffManagementController (MOD-06, UC-24..UC-28)', () => {
  let controller: StaffManagementController;
  let mockProfile: StaffProfileService;
  let mockContract: EmploymentContractService;
  let mockAppointment: LeadershipAppointmentService;
  let mockAssignment: TeacherSubjectAssignmentService;

  beforeEach(() => {
    mockProfile = {
      createEmployee: vi.fn().mockResolvedValue({ id: 'emp_1', employeeCode: 'EMP-2026-0001' }),
      getEmployee: vi.fn().mockResolvedValue({ id: 'emp_1', employeeCode: 'EMP-2026-0001' }),
      updateEmployee: vi.fn().mockResolvedValue({ id: 'emp_1', jobTitle: 'Senior Teacher' }),
      listEmployees: vi.fn().mockResolvedValue([{ id: 'emp_1' }]),
    } as unknown as StaffProfileService;

    mockContract = {
      issueContract: vi.fn().mockResolvedValue({ id: 'con_1', versionNo: 1 }),
      terminateContract: vi.fn().mockResolvedValue({ id: 'con_1', status: 'Terminated' }),
      getActiveContract: vi.fn().mockResolvedValue({ id: 'con_1', status: 'Active' }),
    } as unknown as EmploymentContractService;

    mockAppointment = {
      createAppointment: vi.fn().mockResolvedValue({ id: 'app_1', status: 'Draft' }),
      activateAppointment: vi.fn().mockResolvedValue({ id: 'app_1', status: 'Active' }),
      endAppointment: vi.fn().mockResolvedValue({ id: 'app_1', status: 'Ended' }),
    } as unknown as LeadershipAppointmentService;

    mockAssignment = {
      assignTeacher: vi.fn().mockResolvedValue({ id: 'asgn_1', assignmentRole: 'Primary' }),
      getTeacherAssignments: vi.fn().mockResolvedValue([{ id: 'asgn_1' }]),
    } as unknown as TeacherSubjectAssignmentService;

    controller = new StaffManagementController(
      mockProfile,
      mockContract,
      mockAppointment,
      mockAssignment,
    );
  });

  it('delegates employee creation to StaffProfileService', async () => {
    const session = { userId: 'admin_1', actorCode: ActorCode.ACT_02 } as any;
    const res = await controller.createEmployee(
      { personId: 'p_1', jobTitle: 'Math Teacher', hireDate: '2026-09-01' },
      session,
    );
    expect(res.employeeCode).toBe('EMP-2026-0001');
    expect(mockProfile.createEmployee).toHaveBeenCalled();
  });

  it('delegates contract issuance to EmploymentContractService (BR-016)', async () => {
    const session = { userId: 'admin_1', actorCode: ActorCode.ACT_02 } as any;
    const res = await controller.issueContract(
      { employeeId: 'emp_1', contractType: 'Permanent', startDate: '2026-09-01', salaryEtb: 25000 },
      session,
    );
    expect(res.versionNo).toBe(1);
    expect(mockContract.issueContract).toHaveBeenCalled();
  });

  it('delegates leadership appointment creation and activation (WF-13)', async () => {
    const session = { userId: 'admin_1', actorCode: ActorCode.ACT_02 } as any;
    const res = await controller.activateAppointment('app_1', session);
    expect(res.status).toBe('Active');
    expect(mockAppointment.activateAppointment).toHaveBeenCalledWith('app_1', 'admin_1');
  });

  it('delegates teacher subject assignment (BR-017)', async () => {
    const session = { userId: 'admin_1', actorCode: ActorCode.ACT_02 } as any;
    const res = await controller.assignTeacher(
      { academicYearId: 'ay_1', sectionId: 'sec_1', subjectId: 'sub_1', employeeId: 'emp_1' },
      session,
    );
    expect(res.assignmentRole).toBe('Primary');
    expect(mockAssignment.assignTeacher).toHaveBeenCalled();
  });
});
