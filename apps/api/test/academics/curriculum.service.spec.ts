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
});
