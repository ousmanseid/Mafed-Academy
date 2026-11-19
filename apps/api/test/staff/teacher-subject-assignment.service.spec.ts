import { describe, expect, it, vi, beforeEach } from 'vitest';
import { TeacherSubjectAssignmentService } from '../../src/staff/teacher-subject-assignment.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('TeacherSubjectAssignmentService (MOD-06, BR-004, BR-017)', () => {
  let service: TeacherSubjectAssignmentService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  beforeEach(() => {
    mockPrisma = {
      employee: {
        findUnique: vi.fn(),
      },
      teacherAssignment: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        findMany: vi.fn(),
      },
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    service = new TeacherSubjectAssignmentService(mockPrisma, mockAudit);
  });

  it('rejects assignment if employee is not found or not active', async () => {
    vi.spyOn(mockPrisma.employee, 'findUnique').mockResolvedValue({
      id: 'emp_1',
      employmentStatus: 'Suspended', // Inactive!
    } as never);

    await expect(
      service.assignTeacher(
        {
          academicYearId: 'ay_1',
          sectionId: 'sec_1',
          subjectId: 'sub_1',
          employeeId: 'emp_1',
        },
        'admin_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects assignment if another primary teacher is already assigned', async () => {
    vi.spyOn(mockPrisma.employee, 'findUnique').mockResolvedValue({
      id: 'emp_2',
      employmentStatus: 'Active',
      person: { firstName: 'Biniam', lastName: 'Girmay' },
    } as never);

    vi.spyOn(mockPrisma.teacherAssignment, 'findFirst').mockResolvedValue({
      id: 'asgn_1',
      employeeId: 'emp_1', // Different employee is primary!
      assignmentRole: 'Primary',
      employee: { person: { firstName: 'Yared', lastName: 'Nega' } },
    } as never);

    await expect(
      service.assignTeacher(
        {
          academicYearId: 'ay_1',
          sectionId: 'sec_1',
          subjectId: 'sub_1',
          employeeId: 'emp_2',
          assignmentRole: 'Primary',
        },
        'admin_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('assigns primary teacher successfully and writes audit log (BR-017)', async () => {
    vi.spyOn(mockPrisma.employee, 'findUnique').mockResolvedValue({
      id: 'emp_1',
      employeeCode: 'EMP-2026-0001',
      employmentStatus: 'Active',
      person: { firstName: 'Alemayehu', lastName: 'Bekele' },
    } as never);

    vi.spyOn(mockPrisma.teacherAssignment, 'findFirst').mockResolvedValue(null);
    vi.spyOn(mockPrisma.teacherAssignment, 'create').mockResolvedValue({
      id: 'asgn_new',
      assignmentRole: 'Primary',
      isActive: true,
    } as never);

    const assignment = await service.assignTeacher(
      {
        academicYearId: 'ay_1',
        sectionId: 'sec_1',
        subjectId: 'sub_math',
        employeeId: 'emp_1',
      },
      'admin_1',
    );

    expect(assignment.id).toBe('asgn_new');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'TeacherAssignment',
        action: 'CREATE',
      }),
    );
  });

  it('verifies teacher teaching authority (BR-017)', async () => {
    vi.spyOn(mockPrisma.teacherAssignment, 'findFirst').mockResolvedValue({
      id: 'asgn_1',
      employeeId: 'emp_1',
      isActive: true,
    } as never);

    const isAssigned = await service.isTeacherAssigned('emp_1', 'sec_1', 'sub_math', 'ay_1');
    expect(isAssigned).toBe(true);

    vi.spyOn(mockPrisma.teacherAssignment, 'findFirst').mockResolvedValue(null);
    const notAssigned = await service.isTeacherAssigned('emp_unassigned', 'sec_1', 'sub_math', 'ay_1');
    expect(notAssigned).toBe(false);
  });
});
