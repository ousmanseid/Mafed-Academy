import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AttendanceCorrectionService } from '../../src/attendance/attendance-correction.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('AttendanceCorrectionService (MOD-07, BR-008, FR-011, TC-030)', () => {
  let service: AttendanceCorrectionService;
  let mockPrisma: any;
  let mockAudit: any;

  const recordId = '11111111-1111-1111-1111-111111111111';
  const approverUserId = '22222222-2222-2222-2222-222222222222';

  beforeEach(() => {
    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    };

    mockPrisma = {
      attendanceRecord: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      attendanceCorrection: {
        create: vi.fn(),
      },
      absenceExplanation: {
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
    };

    service = new AttendanceCorrectionService(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditLogService,
    );
  });

  describe('correctAttendanceStatus (TC-030)', () => {
    it('should successfully correct attendance status and create an immutable correction record', async () => {
      mockPrisma.attendanceRecord.findUnique.mockResolvedValue({
        id: recordId,
        status: 'AbsentUnexcused',
      });

      mockPrisma.attendanceRecord.update.mockResolvedValue({
        id: recordId,
        status: 'AbsentExcused',
      });

      mockPrisma.attendanceCorrection.create.mockResolvedValue({
        id: 'corr-1',
        attendanceRecordId: recordId,
        previousStatus: 'AbsentUnexcused',
        correctedStatus: 'AbsentExcused',
        reason: 'Medical certificate submitted retroactively',
        approvedByUserId: approverUserId,
      });

      const result = await service.correctAttendanceStatus(
        {
          attendanceRecordId: recordId,
          correctedStatus: 'AbsentExcused',
          reason: 'Medical certificate submitted retroactively',
        },
        approverUserId,
      );

      expect(result.record.status).toBe('AbsentExcused');
      expect(result.correction.previousStatus).toBe('AbsentUnexcused');
      expect(result.correction.correctedStatus).toBe('AbsentExcused');
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('should reject correction if mandatory reason is missing or too short (TC-030)', async () => {
      await expect(
        service.correctAttendanceStatus(
          {
            attendanceRecordId: recordId,
            correctedStatus: 'Present',
            reason: '   ',
          },
          approverUserId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });

    it('should reject correction if record does not exist', async () => {
      mockPrisma.attendanceRecord.findUnique.mockResolvedValue(null);

      await expect(
        service.correctAttendanceStatus(
          {
            attendanceRecordId: recordId,
            correctedStatus: 'Present',
            reason: 'Legitimate administrative update',
          },
          approverUserId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });

    it('should reject correction if status is unchanged', async () => {
      mockPrisma.attendanceRecord.findUnique.mockResolvedValue({
        id: recordId,
        status: 'Present',
      });

      await expect(
        service.correctAttendanceStatus(
          {
            attendanceRecordId: recordId,
            correctedStatus: 'Present',
            reason: 'Already present duplicate attempt',
          },
          approverUserId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });
  });

  describe('submitAbsenceExplanation (UC-22)', () => {
    it('should submit absence explanation with explanation text', async () => {
      mockPrisma.attendanceRecord.findUnique.mockResolvedValue({ id: recordId, status: 'AbsentUnexcused' });
      mockPrisma.absenceExplanation.create.mockResolvedValue({
        id: 'exp-1',
        attendanceRecordId: recordId,
        status: 'Submitted',
      });

      const result = await service.submitAbsenceExplanation(
        {
          attendanceRecordId: recordId,
          explanationText: 'Student had fever and visited clinic.',
        },
        'student-user-1',
      );

      expect(result.status).toBe('Submitted');
    });

    it('should reject explanation with empty text', async () => {
      await expect(
        service.submitAbsenceExplanation(
          {
            attendanceRecordId: recordId,
            explanationText: '   ',
          },
          'student-user-1',
        ),
      ).rejects.toThrow(SmisDomainError);
    });
  });

  describe('reviewAbsenceExplanation', () => {
    it('should approve absence explanation and convert status to AbsentExcused', async () => {
      mockPrisma.absenceExplanation.findUnique.mockResolvedValue({
        id: 'exp-1',
        attendanceRecordId: recordId,
        status: 'Submitted',
        explanationText: 'Medical reason with clinic receipt',
        attendanceRecord: {
          id: recordId,
          status: 'AbsentUnexcused',
        },
      });

      mockPrisma.absenceExplanation.update.mockResolvedValue({
        id: 'exp-1',
        status: 'Approved',
      });

      mockPrisma.attendanceRecord.update.mockResolvedValue({
        id: recordId,
        status: 'AbsentExcused',
      });

      mockPrisma.attendanceCorrection.create.mockResolvedValue({
        id: 'corr-2',
        previousStatus: 'AbsentUnexcused',
        correctedStatus: 'AbsentExcused',
      });

      const result = await service.reviewAbsenceExplanation(
        {
          explanationId: 'exp-1',
          status: 'Approved',
        },
        approverUserId,
      );

      expect(result.explanation.status).toBe('Approved');
      expect(result.correction).toBeDefined();
      expect(mockAudit.log).toHaveBeenCalled();
    });
  });
});
