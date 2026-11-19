import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AttendanceController } from '../../src/attendance/attendance.controller.js';
import type { DailyAttendanceService } from '../../src/attendance/daily-attendance.service.js';
import type { PeriodAttendanceService } from '../../src/attendance/period-attendance.service.js';
import type { AttendanceAbsenceThresholdService } from '../../src/attendance/attendance-absence-threshold.service.js';
import type { AttendanceCorrectionService } from '../../src/attendance/attendance-correction.service.js';
import type { SmisSession } from '../../src/auth/session.service.js';

describe('AttendanceController (MOD-07, UC-21, UC-22, TC-024..TC-030)', () => {
  let controller: AttendanceController;
  let mockDailyService: any;
  let mockPeriodService: any;
  let mockThresholdService: any;
  let mockCorrectionService: any;

  const mockSession: SmisSession = {
    sessionId: 'sess-1',
    userId: 'user-123',
    primaryActorCode: 'ACT_08',
    actorCodes: ['ACT_08'],
    sessionExpiresAt: new Date(Date.now() + 3600000),
    impersonatorId: null,
  };

  beforeEach(() => {
    mockDailyService = {
      recordDailyAttendance: vi.fn().mockResolvedValue({ count: 2 }),
      getSectionDailyAttendance: vi.fn().mockResolvedValue({ records: [] }),
    };

    mockPeriodService = {
      recordPeriodAttendance: vi.fn().mockResolvedValue({ count: 2 }),
      getSectionPeriodAttendance: vi.fn().mockResolvedValue({ records: [] }),
    };

    mockThresholdService = {
      evaluateStudentAbsences: vi.fn().mockResolvedValue({ absenceRatePercentage: 10 }),
      scanSectionAbsenceThresholds: vi.fn().mockResolvedValue([]),
    };

    mockCorrectionService = {
      correctAttendanceStatus: vi.fn().mockResolvedValue({ id: 'corr-1' }),
      getRecordCorrections: vi.fn().mockResolvedValue({ id: 'rec-1' }),
      submitAbsenceExplanation: vi.fn().mockResolvedValue({ id: 'exp-1' }),
      reviewAbsenceExplanation: vi.fn().mockResolvedValue({ id: 'exp-1', status: 'Approved' }),
    };

    controller = new AttendanceController(
      mockDailyService as unknown as DailyAttendanceService,
      mockPeriodService as unknown as PeriodAttendanceService,
      mockThresholdService as unknown as AttendanceAbsenceThresholdService,
      mockCorrectionService as unknown as AttendanceCorrectionService,
    );
  });

  it('should delegate recordDailyAttendance to DailyAttendanceService', async () => {
    const dto = {
      sectionId: 'sec-1',
      attendanceDate: '2026-10-01',
      entries: [{ studentEnrollmentId: 'enr-1', status: 'Present' as const }],
    };

    const result = await controller.recordDailyAttendance(dto, mockSession);
    expect(mockDailyService.recordDailyAttendance).toHaveBeenCalledWith(dto, 'user-123');
    expect(result).toEqual({ count: 2 });
  });

  it('should delegate recordPeriodAttendance to PeriodAttendanceService', async () => {
    const dto = {
      sectionId: 'sec-1',
      subjectId: 'sub-1',
      periodNo: 2,
      attendanceDate: '2026-10-01',
      entries: [{ studentEnrollmentId: 'enr-1', status: 'Present' as const }],
    };

    const result = await controller.recordPeriodAttendance(dto, mockSession);
    expect(mockPeriodService.recordPeriodAttendance).toHaveBeenCalledWith(dto, 'user-123');
    expect(result).toEqual({ count: 2 });
  });

  it('should delegate evaluateStudentAbsences to AttendanceAbsenceThresholdService', async () => {
    const result = await controller.evaluateStudentAbsences('enr-1', undefined, undefined, undefined, mockSession);
    expect(mockThresholdService.evaluateStudentAbsences).toHaveBeenCalled();
    expect(result).toEqual({ absenceRatePercentage: 10 });
  });

  it('should delegate correctAttendanceStatus to AttendanceCorrectionService', async () => {
    const dto = {
      attendanceRecordId: 'rec-1',
      correctedStatus: 'AbsentExcused' as const,
      reason: 'Valid doctor certificate provided',
    };

    const result = await controller.correctAttendanceStatus(dto, mockSession);
    expect(mockCorrectionService.correctAttendanceStatus).toHaveBeenCalledWith(dto, 'user-123');
    expect(result).toEqual({ id: 'corr-1' });
  });

  it('should delegate submitAbsenceExplanation to AttendanceCorrectionService', async () => {
    const dto = {
      attendanceRecordId: 'rec-1',
      explanationText: 'Medical checkup',
    };

    const result = await controller.submitAbsenceExplanation(dto, mockSession);
    expect(mockCorrectionService.submitAbsenceExplanation).toHaveBeenCalledWith(dto, 'user-123');
    expect(result).toEqual({ id: 'exp-1' });
  });

  it('should delegate reviewAbsenceExplanation to AttendanceCorrectionService', async () => {
    const body = { status: 'Approved' as const, reviewReason: 'Verified' };
    const result = await controller.reviewAbsenceExplanation('exp-1', body, mockSession);
    expect(mockCorrectionService.reviewAbsenceExplanation).toHaveBeenCalledWith(
      { explanationId: 'exp-1', status: 'Approved', reviewReason: 'Verified' },
      'user-123',
    );
    expect(result).toEqual({ id: 'exp-1', status: 'Approved' });
  });
});
