import { describe, expect, it, vi, beforeEach } from 'vitest';
import { DailyAttendanceService } from '../../src/attendance/daily-attendance.service.js';
import { PeriodAttendanceService } from '../../src/attendance/period-attendance.service.js';
import { AttendanceAbsenceThresholdService } from '../../src/attendance/attendance-absence-threshold.service.js';
import { AttendanceCorrectionService } from '../../src/attendance/attendance-correction.service.js';
import type { TeacherSubjectAssignmentService } from '../../src/staff/teacher-subject-assignment.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('Attendance Management Integration Suite (MOD-07, WF-06, BR-008, BR-017, TC-024..TC-030)', () => {
  let prisma: PrismaService;
  let audit: AuditLogService;
  let outbox: OutboxService;
  let teacherAssignment: TeacherSubjectAssignmentService;

  let dailyService: DailyAttendanceService;
  let periodService: PeriodAttendanceService;
  let thresholdService: AttendanceAbsenceThresholdService;
  let correctionService: AttendanceCorrectionService;

  const sectionId = 'sec-101';
  const subjectId = 'sub-201';
  const enrollmentId = 'enr-301';
  const studentId = 'stu-401';
  const teacherUserId = 'user-teacher-501';
  const teacherEmployeeId = 'emp-teacher-701';
  const supervisorUserId = 'user-sup-601';

  beforeEach(() => {
    outbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    } as unknown as OutboxService;

    audit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    teacherAssignment = {
      isTeacherAssigned: vi.fn().mockResolvedValue(true),
    } as unknown as TeacherSubjectAssignmentService;

    prisma = {
      section: {
        findUnique: vi.fn().mockResolvedValue({
          id: sectionId,
          name: 'Section 9A',
          gradeId: 'grade-9',
          academicYearId: 'ay-2026',
        }),
      },
      subject: {
        findUnique: vi.fn().mockResolvedValue({
          id: subjectId,
          name: 'Mathematics',
          code: 'MATH-09',
        }),
      },
      studentEnrollment: {
        findUnique: vi.fn().mockResolvedValue({
          id: enrollmentId,
          studentId,
          sectionId,
          status: 'Active',
          student: {
            id: studentId,
            studentCode: 'MAFED/2026/0101',
          },
          section: {
            name: 'Section 9A',
          },
        }),
        findMany: vi.fn().mockResolvedValue([
          {
            id: enrollmentId,
            studentId,
            sectionId,
            status: 'Active',
            student: { studentCode: 'MAFED/2026/0101' },
          },
        ]),
      },
      attendanceRecord: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      attendanceCorrection: {
        create: vi.fn(),
      },
      absenceExplanation: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => {
        const tx = {
          attendanceRecord: {
            findFirst: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockImplementation((args) => ({
              id: 'att-rec-1',
              ...args.data,
              createdAt: new Date(),
            })),
            update: vi.fn().mockImplementation((args) => ({
              id: args.where.id,
              ...args.data,
            })),
          },
          attendanceCorrection: {
            create: vi.fn().mockImplementation((args) => ({
              id: 'att-corr-1',
              ...args.data,
              createdAt: new Date(),
            })),
          },
          absenceExplanation: {
            update: vi.fn().mockImplementation((args) => ({
              id: args.where.id,
              ...args.data,
            })),
          },
        };
        return cb(tx);
      }),
    } as unknown as PrismaService;

    dailyService = new DailyAttendanceService(prisma, audit);
    periodService = new PeriodAttendanceService(prisma, audit, teacherAssignment, outbox);
    thresholdService = new AttendanceAbsenceThresholdService(prisma, outbox, audit);
    correctionService = new AttendanceCorrectionService(prisma, audit);
  });

  describe('Daily and Period Attendance Workflow (WF-06, TC-024, TC-025)', () => {
    it('should record daily homeroom attendance and record audit log', async () => {
      const result = await dailyService.recordDailyAttendance(
        {
          sectionId,
          attendanceDate: '2026-10-15',
          entries: [
            { studentEnrollmentId: enrollmentId, status: 'Present' },
          ],
        },
        teacherUserId,
      );

      expect(result.totalRecorded).toBe(1);
      expect(result.summary.present).toBe(1);
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CREATE',
          entityType: 'AttendanceRecord',
        }),
        expect.anything(),
      );
    });

    it('should reject recording attendance for future dates (TC-024)', async () => {
      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + 7);

      await expect(
        dailyService.recordDailyAttendance(
          {
            sectionId,
            attendanceDate: futureDate,
            entries: [{ studentEnrollmentId: enrollmentId, status: 'Present' }],
          },
          teacherUserId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });

    it('should record subject period-level attendance with periodNo and subjectId (TC-025)', async () => {
      const result = await periodService.recordPeriodAttendance(
        {
          academicYearId: 'ay-2026',
          sectionId,
          subjectId,
          periodNo: 3,
          attendanceDate: '2026-10-15',
          employeeId: teacherEmployeeId,
          entries: [
            { studentEnrollmentId: enrollmentId, status: 'AbsentUnexcused' },
          ],
        },
        teacherUserId,
      );

      expect(result.totalRecorded).toBe(1);
      expect(result.periodNo).toBe(3);
      expect(result.subjectId).toBe(subjectId);
      expect(teacherAssignment.isTeacherAssigned).toHaveBeenCalledWith(
        teacherEmployeeId,
        sectionId,
        subjectId,
        'ay-2026',
      );
    });
  });

  describe('Absence Threshold and Alerting Workflow (BR-008, TC-026..TC-029)', () => {
    it('should identify student exceeding 15% warning threshold; only the explicit alert workflow emits EV-11', async () => {
      (prisma.attendanceRecord.findMany as any).mockResolvedValue([
        { id: '1', status: 'Present', attendanceDate: new Date('2026-10-01') },
        { id: '2', status: 'Present', attendanceDate: new Date('2026-10-02') },
        { id: '3', status: 'Present', attendanceDate: new Date('2026-10-03') },
        { id: '4', status: 'Present', attendanceDate: new Date('2026-10-04') },
        { id: '5', status: 'Present', attendanceDate: new Date('2026-10-05') },
        { id: '6', status: 'Present', attendanceDate: new Date('2026-10-06') },
        { id: '7', status: 'Present', attendanceDate: new Date('2026-10-07') },
        { id: '8', status: 'AbsentUnexcused', attendanceDate: new Date('2026-10-08') },
        { id: '9', status: 'AbsentUnexcused', attendanceDate: new Date('2026-10-09') },
        { id: '10', status: 'AbsentUnexcused', attendanceDate: new Date('2026-10-10') },
      ]);

      const metrics = await thresholdService.evaluateStudentAbsences(enrollmentId, {});
      // Reading never records or emits an alert.
      expect(outbox.emit).not.toHaveBeenCalled();
      expect(audit.log).not.toHaveBeenCalled();

      expect(metrics.totalSessions).toBe(10);
      expect(metrics.absenceRatePercentage).toBe(30);
      expect(metrics.consecutiveAbsences).toBe(3);
      expect(metrics.isWarningThresholdExceeded).toBe(true);
      expect(metrics.isCriticalThresholdExceeded).toBe(true);
      expect(metrics.alerts).toEqual(
        expect.arrayContaining([
          expect.stringContaining('CONSECUTIVE_ABSENCE_ALERT'),
          expect.stringContaining('CRITICAL_ABSENCE_RATE_ALERT'),
        ]),
      );

      const lock = vi.fn().mockResolvedValue(0);
      (prisma.$transaction as any).mockImplementationOnce(async (cb: any) =>
        cb({ $executeRaw: lock, auditLog: { findMany: vi.fn().mockResolvedValue([]) } }),
      );
      const alert = await thresholdService.generateStudentAbsenceAlerts(enrollmentId, {
        userId: supervisorUserId,
      });
      expect(lock).toHaveBeenCalledTimes(1);
      expect(alert.status).toBe('ALERT_RECORDED');
      expect(alert.newAlertKinds).toEqual(['CONSECUTIVE_ABSENCE', 'CRITICAL_ABSENCE_RATE']);
      expect(outbox.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'announcement_or_alert.published',
          aggregateType: 'attendance_alert',
        }),
        expect.anything(),
      );
    });
  });

  describe('Audited Attendance Corrections & IC-14 Immutability (TC-030)', () => {
    it('should adjust attendance status and record immutable correction row with mandatory reason', async () => {
      (prisma.attendanceRecord.findUnique as any).mockResolvedValue({
        id: 'att-rec-1',
        status: 'AbsentUnexcused',
      });

      const result = await correctionService.correctAttendanceStatus(
        {
          attendanceRecordId: 'att-rec-1',
          correctedStatus: 'AbsentExcused',
          reason: 'Official medical certificate provided by parent',
        },
        supervisorUserId,
      );

      expect(result.record.status).toBe('AbsentExcused');
      expect(result.correction.previousStatus).toBe('AbsentUnexcused');
      expect(result.correction.correctedStatus).toBe('AbsentExcused');
      expect(result.correction.reason).toBe('Official medical certificate provided by parent');
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'ATTENDANCE_RECORD_CORRECTED',
          entityType: 'AttendanceRecord',
        }),
        expect.anything(),
      );
    });

    it('should reject correction when mandatory reason is absent or empty (TC-030)', async () => {
      await expect(
        correctionService.correctAttendanceStatus(
          {
            attendanceRecordId: 'att-rec-1',
            correctedStatus: 'Present',
            reason: '   ',
          },
          supervisorUserId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });

    it('should approve absence explanation and convert status to AbsentExcused with correction record', async () => {
      (prisma.absenceExplanation.findUnique as any).mockResolvedValue({
        id: 'exp-1',
        attendanceRecordId: 'att-rec-1',
        status: 'Submitted',
        explanationText: 'Student had family bereavement',
        attendanceRecord: {
          id: 'att-rec-1',
          status: 'AbsentUnexcused',
        },
      });

      const result = await correctionService.reviewAbsenceExplanation(
        {
          explanationId: 'exp-1',
          status: 'Approved',
          reviewReason: 'Bereavement letter verified',
        },
        supervisorUserId,
      );

      expect(result.explanation.status).toBe('Approved');
      expect(result.correction.correctedStatus).toBe('AbsentExcused');
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'ABSENCE_EXPLANATION_APPROVED',
        }),
        expect.anything(),
      );
    });
  });
});
