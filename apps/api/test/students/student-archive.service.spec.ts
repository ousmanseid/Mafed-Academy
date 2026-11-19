import { describe, expect, it, vi, beforeEach } from 'vitest';
import { StudentArchiveService } from '../../src/students/student-archive.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('StudentArchiveService (IC-01, BR-029)', () => {
  let service: StudentArchiveService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  beforeEach(() => {
    mockPrisma = {
      student: { findUnique: vi.fn() },
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    service = new StudentArchiveService(mockPrisma, mockAudit);
  });

  it('strictly blocks hard DELETE of student records (IC-01, BR-029)', async () => {
    await expect(service.deleteStudent('stud_123')).rejects.toThrow(SmisDomainError);
    await expect(service.deleteStudent('stud_123')).rejects.toMatchObject({
      subCode: 'ILLEGAL_RECORD_DELETION',
    });
  });

  it('strictly blocks hard DELETE of student enrollment records (IC-01, BR-029)', async () => {
    await expect(service.deleteEnrollment('enr_123')).rejects.toThrow(SmisDomainError);
    await expect(service.deleteEnrollment('enr_123')).rejects.toMatchObject({
      subCode: 'ILLEGAL_RECORD_DELETION',
    });
  });

  it('retrieves complete historical student portfolio and records audit log (BR-029)', async () => {
    vi.spyOn(mockPrisma.student, 'findUnique').mockResolvedValue({
      id: 'stud_1',
      studentCode: 'MAFED/2024/0001',
      currentLifecycleStatus: 'Graduated',
      person: { firstName: 'Abebe', lastName: 'Kebede' },
      enrollments: [
        { id: 'enr_1', gradeId: 'g9', status: 'Completed' },
        { id: 'enr_2', gradeId: 'g10', status: 'Completed' },
      ],
      parentStudentLinks: [],
      disciplinaryCases: [],
    } as never);

    const portfolio = await service.getStudentHistoricalPortfolio('stud_1', 'registrar_1');
    expect(portfolio.studentCode).toBe('MAFED/2024/0001');
    expect(portfolio.enrollments).toHaveLength(2);
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'Student',
        entityId: 'stud_1',
        action: 'VIEW',
      }),
    );
  });
});
