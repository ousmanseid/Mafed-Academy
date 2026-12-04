import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { Errors, OutboxEventType } from '@mafed/shared';

export interface AttendanceMetrics {
  studentEnrollmentId: string;
  totalSessions: number;
  presentCount: number;
  absentUnexcusedCount: number;
  absentExcusedCount: number;
  lateCount: number;
  partialDayCount: number;
  absenceRatePercentage: number;
  consecutiveAbsences: number;
  isWarningThresholdExceeded: boolean; // Rate >= 15%
  isCriticalThresholdExceeded: boolean; // Rate >= 20% or consecutive >= 3
  alerts: string[];
}

export interface ThresholdEvaluationOptions {
  startDate?: Date;
  endDate?: Date;
  subjectId?: string;
}

/**
 * Enterprise Attendance Absence Threshold Monitoring Service
 * Source Authority: MOD-07, BR-008, TC-026..TC-029
 *
 * Enforces institutional attendance policy:
 * - 15% Warning threshold triggers automated notification alert to Head of Grade
 * - 20% Critical threshold triggers escalation alert (EV-11)
 * - 3+ Consecutive absences triggers immediate guardian and counsellor alert
 */
@Injectable()
export class AttendanceAbsenceThresholdService {
  private readonly logger = new Logger(AttendanceAbsenceThresholdService.name);

  public static readonly WARNING_ABSENCE_RATE_PCT = 15.0;
  public static readonly CRITICAL_ABSENCE_RATE_PCT = 20.0;
  public static readonly CONSECUTIVE_ABSENCE_ALERT_DAYS = 3;

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditLogService,
    @Optional() private readonly mailer?: IamMailerService,
  ) {}

  /**
   * Evaluate absence rate and consecutive absences for a student enrollment
   * Source Authority: MOD-07, BR-008, TC-026..TC-029
   */
  async evaluateStudentAbsences(
    studentEnrollmentId: string,
    options?: ThresholdEvaluationOptions,
    evaluatedByUserId?: string,
  ): Promise<AttendanceMetrics> {
    const enrollment = await this.prisma.studentEnrollment.findUnique({
      where: { id: studentEnrollmentId },
      include: {
        student: true,
        section: true,
      },
    });

    if (!enrollment) {
      throw Errors.notFound(`Student enrollment ${studentEnrollmentId} not found.`);
    }

    const whereClause: any = {
      studentEnrollmentId,
    };

    if (options?.startDate || options?.endDate) {
      whereClause.attendanceDate = {};
      if (options.startDate) whereClause.attendanceDate.gte = options.startDate;
      if (options.endDate) whereClause.attendanceDate.lte = options.endDate;
    }

    if (options?.subjectId) {
      whereClause.subjectId = options.subjectId;
    }

    const records = await this.prisma.attendanceRecord.findMany({
      where: whereClause,
      orderBy: { attendanceDate: 'asc' },
    });

    let presentCount = 0;
    let absentUnexcusedCount = 0;
    let absentExcusedCount = 0;
    let lateCount = 0;
    let partialDayCount = 0;

    for (const rec of records) {
      switch (rec.status) {
        case 'Present':
          presentCount++;
          break;
        case 'AbsentUnexcused':
          absentUnexcusedCount++;
          break;
        case 'AbsentExcused':
          absentExcusedCount++;
          break;
        case 'Late':
          lateCount++;
          break;
        case 'PartialDay':
          partialDayCount++;
          break;
        default:
          break;
      }
    }

    const totalSessions = records.length;
    const totalAbsences = absentUnexcusedCount + absentExcusedCount;
    const absenceRatePercentage =
      totalSessions > 0
        ? Math.round((totalAbsences / totalSessions) * 10000) / 100
        : 0;

    // Calculate current consecutive absences backwards from latest record
    let consecutiveAbsences = 0;
    for (let i = records.length - 1; i >= 0; i--) {
      const status = records[i]?.status;
      if (status === 'AbsentUnexcused' || status === 'AbsentExcused') {
        consecutiveAbsences++;
      } else {
        break;
      }
    }

    const alerts: string[] = [];
    const isWarningThresholdExceeded =
      absenceRatePercentage >= AttendanceAbsenceThresholdService.WARNING_ABSENCE_RATE_PCT;
    const isCriticalThresholdExceeded =
      absenceRatePercentage >= AttendanceAbsenceThresholdService.CRITICAL_ABSENCE_RATE_PCT ||
      consecutiveAbsences >= AttendanceAbsenceThresholdService.CONSECUTIVE_ABSENCE_ALERT_DAYS;

    if (consecutiveAbsences >= AttendanceAbsenceThresholdService.CONSECUTIVE_ABSENCE_ALERT_DAYS) {
      alerts.push(
        `CONSECUTIVE_ABSENCE_ALERT: Student has accumulated ${consecutiveAbsences} consecutive absences.`,
      );
    }

    if (absenceRatePercentage >= AttendanceAbsenceThresholdService.CRITICAL_ABSENCE_RATE_PCT) {
      alerts.push(
        `CRITICAL_ABSENCE_RATE_ALERT: Student absence rate is ${absenceRatePercentage}%, exceeding critical threshold of ${AttendanceAbsenceThresholdService.CRITICAL_ABSENCE_RATE_PCT}%.`,
      );
    } else if (isWarningThresholdExceeded) {
      alerts.push(
        `WARNING_ABSENCE_RATE: Student absence rate is ${absenceRatePercentage}%, exceeding warning threshold of ${AttendanceAbsenceThresholdService.WARNING_ABSENCE_RATE_PCT}%.`,
      );
    }

    const result: AttendanceMetrics = {
      studentEnrollmentId,
      totalSessions,
      presentCount,
      absentUnexcusedCount,
      absentExcusedCount,
      lateCount,
      partialDayCount,
      absenceRatePercentage,
      consecutiveAbsences,
      isWarningThresholdExceeded,
      isCriticalThresholdExceeded,
      alerts,
    };

    if (alerts.length > 0 && evaluatedByUserId) {
      await this.prisma.$transaction(async (tx) => {
        await this.outbox.emit(
          {
            eventType: OutboxEventType.EV_11_ANNOUNCEMENT_OR_ALERT_PUBLISHED,
            aggregateType: 'attendance_alert',
            aggregateId: studentEnrollmentId,
            payload: {
              studentEnrollmentId,
              studentId: enrollment.studentId,
              studentCode: enrollment.student.studentCode,
              absenceRatePercentage,
              consecutiveAbsences,
              alerts,
              isCritical: isCriticalThresholdExceeded,
            },
          },
          tx,
        );

        await this.audit.log(
          {
            actorUserId: evaluatedByUserId,
            action: 'ATTENDANCE_THRESHOLD_ALERT_TRIGGERED',
            entityType: 'StudentEnrollment',
            entityId: studentEnrollmentId,
            details: {
              absenceRatePercentage,
              consecutiveAbsences,
              alerts,
            },
          },
          tx,
        );
      });
      this.logger.warn(
        `Triggered ${alerts.length} attendance alerts for student enrollment ${studentEnrollmentId}`,
      );

      if (this.mailer && typeof (this.prisma as any).parentStudentLink?.findMany === 'function') {
        try {
          const links = await this.prisma.parentStudentLink.findMany({
            where: { studentId: enrollment.studentId, verificationStatus: 'Verified', notificationAccess: true },
            include: {
              guardian: { include: { person: { select: { firstName: true, lastName: true, primaryEmail: true } } } },
            },
          });
          for (const link of links) {
            const gEmail = link.guardian?.person?.primaryEmail?.trim();
            if (!gEmail) continue;
            const gName =
              `${link.guardian?.person?.firstName ?? ''} ${link.guardian?.person?.lastName ?? ''}`.trim() ||
              'Parent / Guardian';
            await this.mailer.sendAttendanceAbsenceEmail({
              toEmail: gEmail,
              recipientName: gName,
              studentName: enrollment.student.studentCode,
              studentCode: enrollment.student.studentCode,
              details: alerts.join(' '),
            });
          }
        } catch (err: any) {
          this.logger.warn(`Non-blocking threshold alert email failed: ${err?.message || err}`);
        }
      }
    }

    return result;
  }

  /**
   * Scan all active students in a section and identify those exceeding thresholds
   */
  async scanSectionAbsenceThresholds(
    sectionId: string,
    evaluatedByUserId?: string,
  ): Promise<AttendanceMetrics[]> {
    const enrollments = await this.prisma.studentEnrollment.findMany({
      where: {
        sectionId,
        status: 'Active',
      },
    });

    const flaggedStudents: AttendanceMetrics[] = [];

    for (const enrollment of enrollments) {
      const metrics = await this.evaluateStudentAbsences(enrollment.id, {}, evaluatedByUserId);
      if (
        metrics.isWarningThresholdExceeded ||
        metrics.consecutiveAbsences >=
          AttendanceAbsenceThresholdService.CONSECUTIVE_ABSENCE_ALERT_DAYS
      ) {
        flaggedStudents.push(metrics);
      }
    }

    return flaggedStudents;
  }
}
