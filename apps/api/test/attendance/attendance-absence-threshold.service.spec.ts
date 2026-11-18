import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AttendanceAbsenceThresholdService } from '../../src/attendance/attendance-absence-threshold.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('AttendanceAbsenceThresholdService (MOD-07, BR-008, TC-026..TC-029)', () => {
  let service: AttendanceAbsenceThresholdService;
  let mockPrisma: any;
  let mockOutbox: any;
  let mockAudit: any;

  const enrollmentId = '11111111-1111-1111-1111-111111111111';
  const studentId = '22222222-2222-2222-2222-222222222222';
  const evaluatorUserId = '33333333-3333-3333-3333-333333333333';

  beforeEach(() => {
    mockOutbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    };

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    };

    mockPrisma = {
      studentEnrollment: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
      },
      attendanceRecord: {
        findMany: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
    };

    service = new AttendanceAbsenceThresholdService(
      mockPrisma as unknown as PrismaService,
      mockOutbox as unknown as OutboxService,
      mockAudit as unknown as AuditLogService,
    );
  });

  it('should return zero absence rate when student has all Present records', async () => {
    mockPrisma.studentEnrollment.findUnique.mockResolvedValue({
      id: enrollmentId,
      studentId,
      student: { studentCode: 'MAFED/2026/0001' },
      section: { name: 'Section 9A' },
    });

    const mockRecords = [
      { id: '1', status: 'Present', attendanceDate: new Date('2026-10-01') },
      { id: '2', status: 'Present', attendanceDate: new Date('2026-10-02') },
      { id: '3', status: 'Present', attendanceDate: new Date('2026-10-03') },
      { id: '4', status: 'Present', attendanceDate: new Date('2026-10-04') },
    ];
    mockPrisma.attendanceRecord.findMany.mockResolvedValue(mockRecords);

    const result = await service.evaluateStudentAbsences(enrollmentId);

    expect(result.totalSessions).toBe(4);
    expect(result.presentCount).toBe(4);
    expect(result.absentUnexcusedCount).toBe(0);
    expect(result.absenceRatePercentage).toBe(0);
    expect(result.consecutiveAbsences).toBe(0);
    expect(result.isWarningThresholdExceeded).toBe(false);
    expect(result.isCriticalThresholdExceeded).toBe(false);
    expect(result.alerts).toHaveLength(0);
  });

  it('should trigger warning when absence rate exceeds 15% threshold (BR-008)', async () => {
    mockPrisma.studentEnrollment.findUnique.mockResolvedValue({
      id: enrollmentId,
      studentId,
      student: { studentCode: 'MAFED/2026/0001' },
      section: { name: 'Section 9A' },
    });

    // 2 absences out of 10 sessions = 20% absence rate
    const mockRecords = [
      { id: '1', status: 'Present', attendanceDate: new Date('2026-10-01') },
      { id: '2', status: 'Present', attendanceDate: new Date('2026-10-02') },
      { id: '3', status: 'Present', attendanceDate: new Date('2026-10-03') },
      { id: '4', status: 'Present', attendanceDate: new Date('2026-10-04') },
      { id: '5', status: 'AbsentUnexcused', attendanceDate: new Date('2026-10-05') },
      { id: '6', status: 'Present', attendanceDate: new Date('2026-10-06') },
      { id: '7', status: 'Present', attendanceDate: new Date('2026-10-07') },
      { id: '8', status: 'Present', attendanceDate: new Date('2026-10-08') },
      { id: '9', status: 'Present', attendanceDate: new Date('2026-10-09') },
      { id: '10', status: 'AbsentExcused', attendanceDate: new Date('2026-10-10') },
    ];
    mockPrisma.attendanceRecord.findMany.mockResolvedValue(mockRecords);

    const result = await service.evaluateStudentAbsences(enrollmentId, {}, evaluatorUserId);

    expect(result.totalSessions).toBe(10);
    expect(result.absenceRatePercentage).toBe(20);
    expect(result.isWarningThresholdExceeded).toBe(true);
    expect(result.isCriticalThresholdExceeded).toBe(true);
    expect(result.alerts.length).toBeGreaterThan(0);
    expect(mockOutbox.emit).toHaveBeenCalled();
    expect(mockAudit.log).toHaveBeenCalled();
  });

  it('should trigger alert when consecutive absences reach 3 days (TC-026..TC-029)', async () => {
    mockPrisma.studentEnrollment.findUnique.mockResolvedValue({
      id: enrollmentId,
      studentId,
      student: { studentCode: 'MAFED/2026/0001' },
      section: { name: 'Section 9A' },
    });

    const mockRecords = [
      { id: '1', status: 'Present', attendanceDate: new Date('2026-10-01') },
      { id: '2', status: 'Present', attendanceDate: new Date('2026-10-02') },
      { id: '3', status: 'Present', attendanceDate: new Date('2026-10-03') },
      { id: '4', status: 'AbsentUnexcused', attendanceDate: new Date('2026-10-04') },
      { id: '5', status: 'AbsentUnexcused', attendanceDate: new Date('2026-10-05') },
      { id: '6', status: 'AbsentUnexcused', attendanceDate: new Date('2026-10-06') },
    ];
    mockPrisma.attendanceRecord.findMany.mockResolvedValue(mockRecords);

    const result = await service.evaluateStudentAbsences(enrollmentId);

    expect(result.consecutiveAbsences).toBe(3);
    expect(result.isCriticalThresholdExceeded).toBe(true);
    expect(result.alerts).toEqual(
      expect.arrayContaining([expect.stringContaining('CONSECUTIVE_ABSENCE_ALERT')]),
    );
  });

  it('should throw notFound if enrollment does not exist', async () => {
    mockPrisma.studentEnrollment.findUnique.mockResolvedValue(null);

    await expect(service.evaluateStudentAbsences('non-existent')).rejects.toThrow(SmisDomainError);
  });
});
