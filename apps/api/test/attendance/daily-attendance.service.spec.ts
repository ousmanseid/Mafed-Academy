import { describe, expect, it, vi, beforeEach } from 'vitest';
import { DailyAttendanceService } from '../../src/attendance/daily-attendance.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('DailyAttendanceService (MOD-07, BR-008, WF-06, TC-024)', () => {
  let service: DailyAttendanceService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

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
            create: vi.fn().mockImplementation((args) => ({ id: 'att_1', ...args.data })),
            update: vi.fn().mockImplementation((args) => ({ id: args.where.id, ...args.data })),
          },
        };
        return await cb(fakeTx);
      }),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    service = new DailyAttendanceService(mockPrisma, mockAudit);
  });

  it('rejects recording attendance for future dates', async () => {
    const tomorrow = new Date(Date.now() + 86400000 * 2);

    await expect(
      service.recordDailyAttendance(
        {
          sectionId: 'sec_1',
          attendanceDate: tomorrow,
          entries: [{ studentEnrollmentId: 'enr_1', status: 'Present' }],
        },
        'teacher_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects recording attendance if entries list is empty', async () => {
    await expect(
      service.recordDailyAttendance(
        {
          sectionId: 'sec_1',
          attendanceDate: '2026-09-15',
          entries: [],
        },
        'teacher_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('records section daily attendance and computes summary (WF-06, TC-024)', async () => {
    vi.spyOn(mockPrisma.section, 'findUnique').mockResolvedValue({
      id: 'sec_9a',
      name: 'Section 9A',
    } as never);

    const result = await service.recordDailyAttendance(
      {
        sectionId: 'sec_9a',
        attendanceDate: '2026-09-15',
        entries: [
          { studentEnrollmentId: 'enr_1', status: 'Present' },
          { studentEnrollmentId: 'enr_2', status: 'Present' },
          { studentEnrollmentId: 'enr_3', status: 'AbsentUnexcused' },
          { studentEnrollmentId: 'enr_4', status: 'Late' },
        ],
      },
      'teacher_1',
    );

    expect(result.totalRecorded).toBe(4);
    expect(result.summary.present).toBe(2);
    expect(result.summary.absent).toBe(1);
    expect(result.summary.late).toBe(1);
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'AttendanceRecord',
        action: 'CREATE',
      }),
      expect.anything(),
    );
  });
});
