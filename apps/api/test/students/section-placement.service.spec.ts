import { describe, expect, it, vi, beforeEach } from 'vitest';
import { SectionPlacementService } from '../../src/students/section-placement.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('SectionPlacementService (UC-14, IC-07, IC-10, TC-014)', () => {
  let service: SectionPlacementService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  beforeEach(() => {
    mockPrisma = {
      studentEnrollment: { findFirst: vi.fn() },
      section: { findUnique: vi.fn() },
      $transaction: vi.fn(async (cb) => {
        const fakeTx = {
          $queryRaw: vi.fn().mockResolvedValue([]),
          outboxEvent: { createMany: vi.fn() },
          studentCourseRegistration: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
          studentEnrollment: {
            count: vi.fn().mockResolvedValue(20),
            update: vi.fn().mockResolvedValue({ id: 'enr_1', sectionId: 'sec_9a' }),
          },
        };
        return await cb(fakeTx);
      }),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    service = new SectionPlacementService(mockPrisma, mockAudit);
  });

  it('rejects assignment if active enrollment is not found', async () => {
    vi.spyOn(mockPrisma.studentEnrollment, 'findFirst').mockResolvedValue(null);

    await expect(
      service.assignSection({
        studentId: 'stud_1',
        academicYearId: 'year_2026',
        sectionId: 'sec_9a',
        assignedByUserId: 'reg_1',
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects assignment if section belongs to a different grade', async () => {
    vi.spyOn(mockPrisma.studentEnrollment, 'findFirst').mockResolvedValue({
      id: 'enr_1',
      gradeId: 'grade_9',
      academicYearId: 'year_2026',
      student: { studentCode: 'MAFED/2026/0001' },
    } as never);

    vi.spyOn(mockPrisma.section, 'findUnique').mockResolvedValue({
      id: 'sec_10a',
      name: 'Section 10A',
      gradeId: 'grade_10', // Different grade
      academicYearId: 'year_2026',
      capacity: 35,
    } as never);

    await expect(
      service.assignSection({
        studentId: 'stud_1',
        academicYearId: 'year_2026',
        sectionId: 'sec_10a',
        assignedByUserId: 'reg_1',
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('enforces IC-07: rejects assignment if section capacity is exceeded (TC-014)', async () => {
    vi.spyOn(mockPrisma.studentEnrollment, 'findFirst').mockResolvedValue({
      id: 'enr_1',
      gradeId: 'grade_9',
      academicYearId: 'year_2026',
      student: { studentCode: 'MAFED/2026/0001' },
    } as never);

    vi.spyOn(mockPrisma.section, 'findUnique').mockResolvedValue({
      id: 'sec_9a',
      name: 'Section 9A',
      gradeId: 'grade_9',
      academicYearId: 'year_2026',
      capacity: 35,
    } as never);

    // Mock count returning 35 (already full)
    vi.spyOn(mockPrisma, '$transaction').mockImplementation(async (cb: any) => {
      const fakeTx = {
        $queryRaw: vi.fn().mockResolvedValue([]),
        studentEnrollment: {
          count: vi.fn().mockResolvedValue(35), // at maximum capacity
        },
      };
      return await cb(fakeTx);
    });

    await expect(
      service.assignSection({
        studentId: 'stud_1',
        academicYearId: 'year_2026',
        sectionId: 'sec_9a',
        assignedByUserId: 'reg_1',
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('successfully places student into section when under capacity ceiling (TC-014)', async () => {
    vi.spyOn(mockPrisma.studentEnrollment, 'findFirst').mockResolvedValue({
      id: 'enr_1',
      gradeId: 'grade_9',
      academicYearId: 'year_2026',
      student: { studentCode: 'MAFED/2026/0001' },
    } as never);

    vi.spyOn(mockPrisma.section, 'findUnique').mockResolvedValue({
      id: 'sec_9a',
      name: 'Section 9A',
      gradeId: 'grade_9',
      academicYearId: 'year_2026',
      capacity: 35,
    } as never);

    const result = await service.assignSection({
      studentId: 'stud_1',
      academicYearId: 'year_2026',
      sectionId: 'sec_9a',
      assignedByUserId: 'reg_1',
    });

    expect(result.sectionId).toBe('sec_9a');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'StudentEnrollment',
        action: 'UPDATE',
      }),
      expect.anything(),
    );
  });

  it('derives the academic year from the section and moves registered courses with the student', async () => {
    const findFirst = vi.spyOn(mockPrisma.studentEnrollment, 'findFirst').mockResolvedValue({
      id: 'enr_1',
      gradeId: 'grade_9',
      sectionId: 'sec_9b',
      academicYearId: 'year_2026',
      student: { studentCode: 'MAFED/2026/0001' },
    } as never);
    vi.spyOn(mockPrisma.section, 'findUnique').mockResolvedValue({
      id: 'sec_9a',
      name: 'Section 9A',
      gradeId: 'grade_9',
      academicYearId: 'year_2026',
      capacity: 35,
    } as never);
    const updateMany = vi.fn().mockResolvedValue({ count: 8 });
    vi.spyOn(mockPrisma, '$transaction').mockImplementation(async (cb: any) =>
      cb({
        $queryRaw: vi.fn().mockResolvedValue([]),
        studentEnrollment: {
          count: vi.fn().mockResolvedValue(10),
          update: vi.fn().mockResolvedValue({ id: 'enr_1', sectionId: 'sec_9a' }),
        },
        outboxEvent: { createMany: vi.fn() },
        studentCourseRegistration: { updateMany },
      }),
    );

    await service.assignSection({ studentId: 'stud_1', sectionId: 'sec_9a', assignedByUserId: 'reg_1' });

    expect(findFirst.mock.calls[0]![0]).toMatchObject({ where: { academicYearId: 'year_2026' } });
    expect(updateMany).toHaveBeenCalledWith({
      where: { studentEnrollmentId: 'enr_1', status: 'Registered' },
      data: { sectionId: 'sec_9a' },
    });
  });
});
