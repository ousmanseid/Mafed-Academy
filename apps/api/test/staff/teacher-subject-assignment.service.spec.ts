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
      id: '405ec3f8-de45-5b62-ba5f-62cefaa49601',
      employmentStatus: 'Suspended', // Inactive!
    } as never);

    await expect(
      service.assignTeacher(
        {
          academicYearId: '743641e9-5f36-5b02-8662-6dd38d029a27',
          sectionId: '554ae7cb-877f-5617-ab61-6383553a86ec',
          subjectId: 'eb5ad091-65af-5caf-bd29-3bcf8b6a9741',
          employeeId: '405ec3f8-de45-5b62-ba5f-62cefaa49601',
        },
        'admin_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects assignment if another primary teacher is already assigned', async () => {
    vi.spyOn(mockPrisma.employee, 'findUnique').mockResolvedValue({
      id: '7a7e2d0a-e8a1-5c22-ae77-d0158115d06c',
      employmentStatus: 'Active',
      person: { firstName: 'Biniam', lastName: 'Girmay' },
    } as never);

    vi.spyOn(mockPrisma.teacherAssignment, 'findFirst').mockResolvedValue({
      id: 'asgn_1',
      employeeId: '405ec3f8-de45-5b62-ba5f-62cefaa49601', // Different employee is primary!
      assignmentRole: 'Primary',
      employee: { person: { firstName: 'Yared', lastName: 'Nega' } },
    } as never);

    await expect(
      service.assignTeacher(
        {
          academicYearId: '743641e9-5f36-5b02-8662-6dd38d029a27',
          sectionId: '554ae7cb-877f-5617-ab61-6383553a86ec',
          subjectId: 'eb5ad091-65af-5caf-bd29-3bcf8b6a9741',
          employeeId: '7a7e2d0a-e8a1-5c22-ae77-d0158115d06c',
          assignmentRole: 'Primary',
        },
        'admin_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('assigns primary teacher successfully and writes audit log (BR-017)', async () => {
    vi.spyOn(mockPrisma.employee, 'findUnique').mockResolvedValue({
      id: '405ec3f8-de45-5b62-ba5f-62cefaa49601',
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
        academicYearId: '743641e9-5f36-5b02-8662-6dd38d029a27',
        sectionId: '554ae7cb-877f-5617-ab61-6383553a86ec',
        subjectId: 'b6da5e49-60ba-5c07-b712-1192de2b39c5',
        employeeId: '405ec3f8-de45-5b62-ba5f-62cefaa49601',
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
      employeeId: '405ec3f8-de45-5b62-ba5f-62cefaa49601',
      isActive: true,
    } as never);

    const isAssigned = await service.isTeacherAssigned('405ec3f8-de45-5b62-ba5f-62cefaa49601', '554ae7cb-877f-5617-ab61-6383553a86ec', 'b6da5e49-60ba-5c07-b712-1192de2b39c5', '743641e9-5f36-5b02-8662-6dd38d029a27');
    expect(isAssigned).toBe(true);

    vi.spyOn(mockPrisma.teacherAssignment, 'findFirst').mockResolvedValue(null);
    const notAssigned = await service.isTeacherAssigned('e63424fd-3835-5ba8-8600-829cbc69e478', '554ae7cb-877f-5617-ab61-6383553a86ec', 'b6da5e49-60ba-5c07-b712-1192de2b39c5', '743641e9-5f36-5b02-8662-6dd38d029a27');
    expect(notAssigned).toBe(false);
  });

  it('rejects assigning a teacher to a subject outside their teaching major or qualified subjects', async () => {
    (mockPrisma as any).subject = {
      findUnique: vi.fn().mockResolvedValue({
        id: 'bf2bac30-d964-5ae2-8361-4353220ba55d',
        code: 'BIO-10',
        name: 'Biology',
        departmentId: 'dept_sci',
        isActive: true,
      }),
    };
    vi.spyOn(mockPrisma.employee, 'findUnique').mockResolvedValue({
      id: 'f5a597b4-2cc2-5641-965d-f0461d2ec172',
      employeeCode: 'EMP-2026-0009',
      departmentId: 'dept_sci',
      employmentStatus: 'Active',
      teachingMajor: 'Mathematics',
      qualifiedSubjectIdsJson: ['b6da5e49-60ba-5c07-b712-1192de2b39c5'],
      person: { firstName: 'Dawit', lastName: 'Kassa' },
    } as never);

    await expect(
      service.assignTeacher(
        {
          academicYearId: '743641e9-5f36-5b02-8662-6dd38d029a27',
          sectionId: '554ae7cb-877f-5617-ab61-6383553a86ec',
          subjectId: 'bf2bac30-d964-5ae2-8361-4353220ba55d',
          employeeId: 'f5a597b4-2cc2-5641-965d-f0461d2ec172',
        },
        'depthead_1',
      ),
    ).rejects.toThrow('not qualified');
  });

  it('rejects duplicate assignments and workload overload cleanly', async () => {
    (mockPrisma as any).subject = {
      findUnique: vi.fn().mockResolvedValue({
        id: 'b6da5e49-60ba-5c07-b712-1192de2b39c5',
        code: 'MATH-10',
        name: 'Mathematics',
        departmentId: 'dept_math',
        isActive: true,
      }),
    };
    vi.spyOn(mockPrisma.employee, 'findUnique').mockResolvedValue({
      id: 'f5a597b4-2cc2-5641-965d-f0461d2ec172',
      employeeCode: 'EMP-2026-0009',
      departmentId: 'dept_math',
      employmentStatus: 'Active',
      teachingMajor: 'Mathematics',
      qualifiedSubjectIdsJson: ['b6da5e49-60ba-5c07-b712-1192de2b39c5'],
      person: { firstName: 'Dawit', lastName: 'Kassa' },
    } as never);
    vi.spyOn(mockPrisma.teacherAssignment, 'findFirst').mockResolvedValue({
      id: 'asgn_dup',
      employeeId: 'f5a597b4-2cc2-5641-965d-f0461d2ec172',
    } as never);

    await expect(
      service.assignTeacher(
        {
          academicYearId: '743641e9-5f36-5b02-8662-6dd38d029a27',
          sectionId: '554ae7cb-877f-5617-ab61-6383553a86ec',
          subjectId: 'b6da5e49-60ba-5c07-b712-1192de2b39c5',
          employeeId: 'f5a597b4-2cc2-5641-965d-f0461d2ec172',
        },
        'depthead_1',
      ),
    ).rejects.toThrow('already actively assigned');

    vi.spyOn(mockPrisma.teacherAssignment, 'findFirst').mockResolvedValue(null);
    (mockPrisma.teacherAssignment as any).count = vi.fn().mockResolvedValue(8);
    (mockPrisma as any).systemConfig = {
      findUnique: vi.fn().mockResolvedValue({ valueJson: { max: 8 } }),
    };

    await expect(
      service.assignTeacher(
        {
          academicYearId: '743641e9-5f36-5b02-8662-6dd38d029a27',
          sectionId: '99f5485a-ffda-5da3-ac75-8d03beeff551',
          subjectId: 'b6da5e49-60ba-5c07-b712-1192de2b39c5',
          employeeId: 'f5a597b4-2cc2-5641-965d-f0461d2ec172',
        },
        'depthead_1',
      ),
    ).rejects.toThrow('maximum configured workload');
  });

  describe('grade / section / academic year integrity (no phantom classes)', () => {
    const EMP = '90300b5a-7ab4-5086-8b18-90586d62100c';
    const SUB = '4ce302fb-c4d0-5106-975a-601e64855bba';
    const AY = '743641e9-5f36-5b02-8662-6dd38d029a27';
    const OTHER_AY = '953df8c6-9379-57d2-b7bc-7fa46a7d64c2';
    const SEC = '113bdd8f-8f36-5724-8dbd-3902eed02bfe';
    const GRADE = 'eb2bf670-ce63-573c-bb53-b5cc2ac6b207';
    const OTHER_GRADE = '3e318850-08b5-5c79-961c-7417e1fcc368';

    beforeEach(() => {
      vi.spyOn(mockPrisma.employee, 'findUnique').mockResolvedValue({
        id: EMP,
        employmentStatus: 'Active',
        person: { firstName: 'Test', lastName: 'Teacher' },
      } as never);
    });

    const assign = (over: Record<string, string> = {}) =>
      service.assignTeacher(
        { academicYearId: AY, sectionId: SEC, subjectId: SUB, employeeId: EMP, ...over } as never,
        'depthead_1',
      );

    it('rejects malformed ids with a 400 instead of a database error', async () => {
      await expect(assign({ employeeId: 'not-a-uuid' })).rejects.toThrow('A valid teacher and subject are required.');
      await expect(assign({ sectionId: 'nope' })).rejects.toThrow('Valid academic year and section are required.');
    });

    it('rejects a section that does not exist', async () => {
      vi.spyOn((mockPrisma as any).section, 'findUnique').mockResolvedValue(null);
      await expect(assign()).rejects.toThrow('does not exist or is inactive');
      expect(mockPrisma.teacherAssignment.create).not.toHaveBeenCalled();
    });

    it('rejects a section from a different academic year', async () => {
      vi.spyOn((mockPrisma as any).section, 'findUnique').mockResolvedValue({
        id: SEC,
        name: 'A',
        isActive: true,
        gradeId: GRADE,
        academicYearId: OTHER_AY,
        grade: { id: GRADE, name: 'Grade 9', isActive: true },
      });
      await expect(assign()).rejects.toThrow('does not belong to academic year');
      expect(mockPrisma.teacherAssignment.create).not.toHaveBeenCalled();
    });

    it('rejects a section that does not belong to the chosen grade', async () => {
      await expect(assign({ gradeId: OTHER_GRADE })).rejects.toThrow('does not belong to the selected grade');
      expect(mockPrisma.teacherAssignment.create).not.toHaveBeenCalled();
    });

    it('rejects assignments in a closed academic year', async () => {
      vi.spyOn((mockPrisma as any).academicYear, 'findUnique').mockResolvedValue({
        id: AY,
        name: '2024/25',
        status: 'Closed',
      });
      await expect(assign()).rejects.toThrow('cannot be added');
      expect(mockPrisma.teacherAssignment.create).not.toHaveBeenCalled();
    });
  });
});
