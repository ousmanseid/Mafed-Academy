import { describe, expect, it, vi, beforeEach } from 'vitest';
import { StreamPlacementService } from '../../src/students/stream-placement.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('StreamPlacementService (WF-04, BR-011, TC-013)', () => {
  let service: StreamPlacementService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  beforeEach(() => {
    mockPrisma = {
      student: { findUnique: vi.fn() },
      stream: { findMany: vi.fn() },
      grade: { findUnique: vi.fn() },
      streamGrade: { findUnique: vi.fn() },
      studentEnrollment: { findFirst: vi.fn() },
      $transaction: vi.fn(async (cb) => {
        const fakeTx = {
          studentEnrollment: {
            update: vi.fn().mockResolvedValue({ id: 'enr_1', streamId: 'stream_nat_sci' }),
          },
          // The Natural Science catalog of the grade: courses follow the assigned stream.
          curriculum: {
            findMany: vi.fn().mockResolvedValue([{ subjectId: 'sub_phys', semester: 'Both', maxMarks: 100 }]),
          },
          subject: { findMany: vi.fn().mockResolvedValue([]) },
          studentCourseRegistration: {
            createMany: vi.fn().mockResolvedValue({ count: 2 }),
            updateMany: vi.fn().mockResolvedValue({ count: 0 }),
            count: vi.fn().mockResolvedValue(2),
          },
        };
        return await cb(fakeTx);
      }),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    service = new StreamPlacementService(mockPrisma, mockAudit);
  });

  it('rejects preference submission if choices are identical (BR-011)', async () => {
    await expect(
      service.recordPreferences({
        studentId: 'stud_1',
        targetAcademicYearId: 'year_2026',
        firstChoiceStreamId: 'stream_same',
        secondChoiceStreamId: 'stream_same',
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects assignment if grade does not require stream (e.g. Grade 10) (BR-011)', async () => {
    vi.spyOn(mockPrisma.studentEnrollment, 'findFirst').mockResolvedValue({
      id: 'enr_g10',
      studentId: 'stud_1',
      academicYearId: 'year_2026',
      gradeId: 'grade_10_id',
      student: { studentCode: 'MAFED/2025/0010' },
    } as never);

    vi.spyOn(mockPrisma.grade, 'findUnique').mockResolvedValue({
      id: 'grade_10_id',
      gradeNumber: 10,
      name: 'Grade 10',
      requiresStream: false, // Grade 10 does not have streams
    } as never);

    await expect(
      service.assignStream({
        studentId: 'stud_1',
        academicYearId: 'year_2026',
        streamId: 'stream_nat_sci',
        assignedByUserId: 'reg_1',
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects assignment if stream is not approved for this grade', async () => {
    vi.spyOn(mockPrisma.studentEnrollment, 'findFirst').mockResolvedValue({
      id: 'enr_g11',
      studentId: 'stud_1',
      academicYearId: 'year_2026',
      gradeId: 'grade_11_id',
      student: { studentCode: 'MAFED/2024/0015' },
    } as never);

    vi.spyOn(mockPrisma.grade, 'findUnique').mockResolvedValue({
      id: 'grade_11_id',
      gradeNumber: 11,
      name: 'Grade 11',
      requiresStream: true,
    } as never);

    vi.spyOn(mockPrisma.streamGrade, 'findUnique').mockResolvedValue(null); // not found

    await expect(
      service.assignStream({
        studentId: 'stud_1',
        academicYearId: 'year_2026',
        streamId: 'invalid_stream',
        assignedByUserId: 'reg_1',
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('successfully assigns Natural Science stream to Grade 11 student (TC-013)', async () => {
    vi.spyOn(mockPrisma.studentEnrollment, 'findFirst').mockResolvedValue({
      id: 'enr_g11',
      studentId: 'stud_1',
      academicYearId: 'year_2026',
      gradeId: 'grade_11_id',
      streamId: null,
      student: { studentCode: 'MAFED/2024/0015' },
    } as never);

    vi.spyOn(mockPrisma.grade, 'findUnique').mockResolvedValue({
      id: 'grade_11_id',
      gradeNumber: 11,
      name: 'Grade 11',
      requiresStream: true,
    } as never);

    vi.spyOn(mockPrisma.streamGrade, 'findUnique').mockResolvedValue({
      streamId: 'stream_nat_sci',
      gradeId: 'grade_11_id',
      stream: { code: 'NATURAL_SCIENCE', name: 'Natural Science' },
    } as never);

    const result = await service.assignStream({
      studentId: 'stud_1',
      academicYearId: 'year_2026',
      streamId: 'stream_nat_sci',
      assignedByUserId: 'reg_1',
      reason: 'Top entrance exam performance in sciences',
    });

    expect(result.streamId).toBe('stream_nat_sci');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'StudentEnrollment',
        action: 'UPDATE',
      }),
      expect.anything(),
    );
  });
});
