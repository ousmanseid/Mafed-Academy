import { describe, expect, it, vi, beforeEach } from 'vitest';
import { PeriodAttendanceService } from '../../src/attendance/period-attendance.service.js';
import { TeacherSubjectAssignmentService } from '../../src/staff/teacher-subject-assignment.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('PeriodAttendanceService (MOD-07, BR-008, BR-017, TC-025)', () => {
  let service: PeriodAttendanceService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;
  let mockTeacherAssignment: TeacherSubjectAssignmentService;

  beforeEach(() => {
    mockPrisma = {
      section: {
        findUnique: vi.fn(),
      },
      attendanceRecord: {
        findMany: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => {
        const fakeTx = {
          attendanceRecord: {
            findFirst: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockImplementation((args) => ({ id: 'att_p1', ...args.data })),
            update: vi.fn().mockImplementation((args) => ({ id: args.where.id, ...args.data })),
          },
        };
        return await cb(fakeTx);
      }),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    mockTeacherAssignment = {
      isTeacherAssigned: vi.fn(),
    } as unknown as TeacherSubjectAssignmentService;

    service = new PeriodAttendanceService(mockPrisma, mockAudit, mockTeacherAssignment);
  });

  it('rejects recording if teacher is not assigned to this section and subject (BR-017)', async () => {
    vi.spyOn(mockTeacherAssignment, 'isTeacherAssigned').mockResolvedValue(false);

    await expect(
      service.recordPeriodAttendance(
        {
          academicYearId: 'ay_1',
          sectionId: 'sec_1',
          subjectId: 'sub_1',
          periodNo: 2,
          attendanceDate: '2026-09-15',
          employeeId: 'emp_unassigned',
          entries: [{ studentEnrollmentId: 'enr_1', status: 'Present' }],
        },
        'user_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('records period attendance successfully for assigned teacher (TC-025)', async () => {
    vi.spyOn(mockTeacherAssignment, 'isTeacherAssigned').mockResolvedValue(true);
    vi.spyOn(mockPrisma.section, 'findUnique').mockResolvedValue({
      id: 'sec_1',
      name: 'Section 9A',
    } as never);

    const result = await service.recordPeriodAttendance(
      {
        academicYearId: 'ay_1',
        sectionId: 'sec_1',
        subjectId: 'sub_math',
        periodNo: 2,
        attendanceDate: '2026-09-15',
        employeeId: 'emp_teacher_1',
        entries: [
          { studentEnrollmentId: 'enr_1', status: 'Present' },
          { studentEnrollmentId: 'enr_2', status: 'Late' },
        ],
      },
      'user_1',
    );

    expect(result.periodNo).toBe(2);
    expect(result.totalRecorded).toBe(2);
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'AttendanceRecord',
        action: 'CREATE',
      }),
      expect.anything(),
    );
  });
});
