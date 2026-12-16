import { describe, expect, it, vi, beforeEach } from 'vitest';
import { CurriculumService } from '../../src/academics/curriculum.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('CurriculumService (MOD-04, BR-004)', () => {
  let service: CurriculumService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  beforeEach(() => {
    mockPrisma = {
      department: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      subject: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      grade: {
        findUnique: vi.fn(),
      },
      academicYear: {
        findUnique: vi.fn().mockResolvedValue({ id: 'ay_1', status: 'Active' }),
      },
      streamGrade: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
      curriculum: {
        create: vi.fn(),
        findMany: vi.fn(),
        // No mapping of the subject yet for this year, grade and stream.
        findFirst: vi.fn().mockResolvedValue(null),
      },
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    service = new CurriculumService(mockPrisma, mockAudit);
  });

  it('rejects subject creation if department does not exist', async () => {
    vi.spyOn(mockPrisma.department, 'findUnique').mockResolvedValue(null);

    await expect(
      service.createSubject(
        {
          code: 'MATH101',
          name: 'General Mathematics',
          departmentId: 'dept_nonexistent',
        },
        'user_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects curriculum mapping if weekly periods is invalid (< 1 or > 10)', async () => {
    await expect(
      service.mapCurriculumSubject(
        {
          academicYearId: 'ay_1',
          gradeId: 'g9',
          subjectId: 'sub_1',
          weeklyPeriods: 0,
        },
        'user_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('enforces BR-004: Grade 11/12 requires stream specialization', async () => {
    vi.spyOn(mockPrisma.grade, 'findUnique').mockResolvedValue({
      id: 'g11',
      name: 'Grade 11',
      gradeNumber: 11,
      requiresStream: true, // Requires stream!
    } as never);

    await expect(
      service.mapCurriculumSubject(
        {
          academicYearId: 'ay_1',
          gradeId: 'g11',
          subjectId: 'sub_physics',
          weeklyPeriods: 4,
          // streamId missing!
        },
        'user_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('enforces BR-004: Grade 9/10 must not have stream specialization', async () => {
    vi.spyOn(mockPrisma.grade, 'findUnique').mockResolvedValue({
      id: 'g9',
      name: 'Grade 9',
      gradeNumber: 9,
      requiresStream: false, // General education
    } as never);

    await expect(
      service.mapCurriculumSubject(
        {
          academicYearId: 'ay_1',
          gradeId: 'g9',
          streamId: 'stream_nat_sci', // Erroneously passed for Grade 9!
          subjectId: 'sub_math',
          weeklyPeriods: 5,
        },
        'user_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('successfully maps subject to curriculum with audit logging', async () => {
    vi.spyOn(mockPrisma.grade, 'findUnique').mockResolvedValue({
      id: 'g9',
      name: 'Grade 9',
      requiresStream: false,
    } as never);

    vi.spyOn(mockPrisma.subject, 'findUnique').mockResolvedValue({
      id: 'sub_math',
      code: 'MATH-G9',
      name: 'Grade 9 Mathematics',
    } as never);

    vi.spyOn(mockPrisma.curriculum, 'create').mockResolvedValue({
      id: 'curr_1',
      academicYearId: 'ay_1',
      gradeId: 'g9',
      subjectId: 'sub_math',
      weeklyPeriods: 5,
      passingMark: 50,
    } as never);

    const mapping = await service.mapCurriculumSubject(
      {
        academicYearId: 'ay_1',
        gradeId: 'g9',
        subjectId: 'sub_math',
        weeklyPeriods: 5,
      },
      'user_1',
    );

    expect(mapping.weeklyPeriods).toBe(5);
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'Curriculum',
        action: 'CREATE',
      }),
    );
  });

  it('queries Appointment by appointmentType (never role) when checking Department Head scope', async () => {
    const findFirst = vi.fn().mockResolvedValue({ departmentId: 'dept-math' });
    (mockPrisma as any).appointment = { findFirst };
    (mockPrisma.subject as any).findUnique = vi.fn().mockResolvedValue({ departmentId: 'dept-math' });

    await expect(
      service.assertDepartmentHeadAuthorized('user-dh', { subjectId: 'sub-math' }),
    ).resolves.toBeUndefined();

    const args = findFirst.mock.calls[0]?.[0];
    expect(args.where.appointmentType).toBe('DepartmentHead');
    expect(args.where.role).toBeUndefined();
  });

  it('applyStandardCatalog syncs active course registrations even when curriculum rows already exist', async () => {
    (mockPrisma.academicYear.findUnique as any).mockResolvedValue({
      id: 'ay_1',
      name: '2026/2027',
      status: 'Active',
    });
    (mockPrisma.grade as any).findMany = vi.fn().mockResolvedValue([
      { id: 'g9', gradeNumber: 9 },
    ]);
    (mockPrisma as any).stream = { findMany: vi.fn().mockResolvedValue([]) };
    const catalogCodes = ['ENG', 'MTL', 'MATH', 'PHYS', 'CHEM', 'BIO', 'AGRI', 'GEOG', 'HIST', 'ECON', 'CITZ', 'IT', 'HPE'];
    const subjectRows = catalogCodes.map((code) => ({ id: `sub-${code}`, code, isActive: true }));
    (mockPrisma.subject as any).findMany = vi.fn().mockResolvedValue(subjectRows);
    // Simulate Grade 9 catalog already seeded, and sync still runs for existing students missing MATH.
    (mockPrisma.curriculum.findMany as any)
      .mockResolvedValueOnce(
        subjectRows
          .filter((s) => s.code !== 'AGRI')
          .map((s) => ({ gradeId: 'g9', streamId: null, subjectId: s.id })),
      )
      .mockResolvedValueOnce([
        { gradeId: 'g9', streamId: null, sectionId: null, subjectId: 'sub-MATH', semester: 'Both', maxMarks: 100 },
      ]);
    (mockPrisma.curriculum as any).createMany = vi.fn().mockResolvedValue({ count: 0 });
    (mockPrisma as any).studentEnrollment = {
      findMany: vi.fn().mockResolvedValue([
        { id: 'enr-old', studentId: 'stu-old', gradeId: 'g9', streamId: null, sectionId: 'sec-9a' },
      ]),
    };
    const createManyRegs = vi.fn().mockResolvedValue({ count: 2 });
    (mockPrisma as any).studentCourseRegistration = { createMany: createManyRegs };
    (mockPrisma as any).stream = { findMany: vi.fn().mockResolvedValue([]) };

    const out = await service.applyStandardCatalog('ay_1', 'reg-1');
    expect(out.added).toBe(0);
    expect(out.registrationsSynced).toBe(2);
    expect(createManyRegs).toHaveBeenCalledWith(
      expect.objectContaining({
        skipDuplicates: true,
        data: expect.arrayContaining([
          expect.objectContaining({ studentEnrollmentId: 'enr-old', subjectId: 'sub-MATH', semester: 'Semester 1' }),
          expect.objectContaining({ studentEnrollmentId: 'enr-old', subjectId: 'sub-MATH', semester: 'Semester 2' }),
        ]),
      }),
    );
  });
});
