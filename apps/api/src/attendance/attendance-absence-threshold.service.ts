import { Injectable, Logger, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { Errors, OutboxEventType } from '@mafed/shared';
import { eager } from '../academic-ops/eager.js';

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

/** Threshold kinds an alert can be raised for; deduplicated per student per school day. */
export type AbsenceAlertKind = 'CONSECUTIVE_ABSENCE' | 'CRITICAL_ABSENCE_RATE' | 'WARNING_ABSENCE_RATE';

export interface AbsenceAlertActor {
  userId: string;
  actorCode?: string;
}

export interface GuardianNotificationSummary {
  attempted: number;
  sent: number;
  failed: number;
}

export interface AbsenceAlertResult {
  studentEnrollmentId: string;
  /** NO_THRESHOLD_EXCEEDED: nothing to alert. ALREADY_ALERTED_TODAY: deduplicated, nothing written or sent. */
  status: 'NO_THRESHOLD_EXCEEDED' | 'ALERT_RECORDED' | 'ALREADY_ALERTED_TODAY';
  alertDay: string;
  alertKinds: AbsenceAlertKind[];
  newAlertKinds: AbsenceAlertKind[];
  guardianNotifications: GuardianNotificationSummary;
  metrics: AttendanceMetrics;
}

interface AttendanceCounts {
  totalSessions: number;
  presentCount: number;
  absentUnexcusedCount: number;
  absentExcusedCount: number;
  lateCount: number;
  partialDayCount: number;
  consecutiveAbsences: number;
}

interface PendingGuardianNotification {
  studentEnrollmentId: string;
  studentId: string;
  studentCode: string;
  alerts: string[];
}

export const ATTENDANCE_ALERT_AUDIT_ACTION = 'ATTENDANCE_THRESHOLD_ALERT_TRIGGERED';
/** Alert days follow the school calendar (env TZ default; Ethiopia observes no DST, UTC+3). */
const SCHOOL_TIME_ZONE = 'Africa/Addis_Ababa';
const SCHOOL_UTC_OFFSET = '+03:00';
/** Students of one section alerted at the same time; small so one request never fills the connection pool. */
const ALERT_CONCURRENCY = 4;
const ABSENT_STATUSES = new Set(['AbsentUnexcused', 'AbsentExcused']);
/**
 * Chronological order of a student's records. Date alone leaves same-day records (several periods)
 * in arbitrary order, which made the trailing consecutive-absence run nondeterministic; period,
 * creation time and id make it total. The batch query below uses the exact reverse.
 */
const CHRONOLOGICAL_ORDER: Prisma.AttendanceRecordOrderByWithRelationInput[] = [
  { attendanceDate: 'asc' },
  { periodNo: { sort: 'asc', nulls: 'last' } },
  { createdAt: 'asc' },
  { id: 'asc' },
];

/**
 * Enterprise Attendance Absence Threshold Monitoring Service
 * Source Authority: MOD-07, BR-008, TC-026..TC-029
 *
 * Enforces institutional attendance policy:
 * - 15% Warning threshold triggers automated notification alert to Head of Grade
 * - 20% Critical threshold triggers escalation alert (EV-11)
 * - 3+ Consecutive absences triggers immediate guardian and counsellor alert
 *
 * Reading and alerting are separate:
 * - evaluateStudentAbsences / scanSection(s)AbsenceThresholds only read. They never write, emit
 *   events or send email, whoever calls them and however often.
 * - generateStudentAbsenceAlerts / generateSectionAbsenceAlerts are the explicit alert workflow.
 *   Each student/threshold is alerted at most once per school day: the append-only audit log is the
 *   ledger, and a transaction-scoped advisory lock serialises concurrent requests for the same
 *   student and day. Guardian email is sent only after the alert is committed, once per new alert.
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

  // ---------------------------------------------------------------------------------------------
  // Read-only evaluation
  // ---------------------------------------------------------------------------------------------

  /**
   * Evaluate absence rate and consecutive absences for a student enrollment (read-only).
   * Source Authority: MOD-07, BR-008, TC-026..TC-029
   */
  async evaluateStudentAbsences(
    studentEnrollmentId: string,
    options?: ThresholdEvaluationOptions,
  ): Promise<AttendanceMetrics> {
    const metrics$ = eager(() => this.computeEnrollmentMetrics(studentEnrollmentId, options));
    const enrollment = await this.prisma.studentEnrollment.findUnique({
      where: { id: studentEnrollmentId },
      select: { id: true },
    });
    if (!enrollment) {
      throw Errors.notFound(`Student enrollment ${studentEnrollmentId} not found.`);
    }
    return metrics$;
  }

  /** Students of one section at or above the warning rate or the consecutive-absence limit (read-only). */
  async scanSectionAbsenceThresholds(sectionId: string): Promise<AttendanceMetrics[]> {
    return (await this.scanSectionsAbsenceThresholds([sectionId])).get(sectionId) ?? [];
  }

  /**
   * Flagged students for several sections at once (read-only): one enrollment query and one
   * aggregate attendance query, instead of two queries per student.
   */
  async scanSectionsAbsenceThresholds(sectionIds: string[]): Promise<Map<string, AttendanceMetrics[]>> {
    const flaggedBySection = new Map<string, AttendanceMetrics[]>(sectionIds.map((id) => [id, []]));
    if (sectionIds.length === 0) return flaggedBySection;

    const counts$ = eager(() => this.loadAttendanceCounts(sectionIds));
    const enrollments = await this.prisma.studentEnrollment.findMany({
      where: { sectionId: { in: sectionIds }, status: 'Active' },
      select: { id: true, sectionId: true },
    });
    if (enrollments.length === 0) return flaggedBySection;

    const countsByEnrollment = await counts$;
    for (const enrollment of enrollments) {
      const metrics = AttendanceAbsenceThresholdService.metricsFromCounts(
        enrollment.id,
        countsByEnrollment.get(enrollment.id) ?? AttendanceAbsenceThresholdService.emptyCounts(),
      );
      if (AttendanceAbsenceThresholdService.isFlagged(metrics) && enrollment.sectionId) {
        flaggedBySection.get(enrollment.sectionId)?.push(metrics);
      }
    }
    return flaggedBySection;
  }

  // ---------------------------------------------------------------------------------------------
  // Explicit alert workflow
  // ---------------------------------------------------------------------------------------------

  /** Raise (at most once per threshold per school day) and deliver alerts for one student. */
  async generateStudentAbsenceAlerts(
    studentEnrollmentId: string,
    actor: AbsenceAlertActor,
  ): Promise<AbsenceAlertResult> {
    const { result, notification } = await this.recordAlertIfNew(studentEnrollmentId, actor);
    if (notification) {
      result.guardianNotifications =
        (await this.notifyGuardians([notification])).get(studentEnrollmentId) ?? result.guardianNotifications;
    }
    return result;
  }

  /**
   * Raise alerts for every flagged student of a section. Each student's alert is recorded in its own
   * short transaction, a few students at a time; guardian email is sent afterwards, in a single pass over the
   * newly recorded alerts only.
   */
  async generateSectionAbsenceAlerts(
    sectionId: string,
    actor: AbsenceAlertActor,
  ): Promise<AbsenceAlertResult[]> {
    const flagged = await this.scanSectionAbsenceThresholds(sectionId);
    const results: AbsenceAlertResult[] = [];
    const notifications: PendingGuardianNotification[] = [];
    for (let i = 0; i < flagged.length; i += ALERT_CONCURRENCY) {
      const recorded = await Promise.all(
        flagged.slice(i, i + ALERT_CONCURRENCY).map((metrics) => this.recordAlertIfNew(metrics.studentEnrollmentId, actor)),
      );
      for (const { result, notification } of recorded) {
        results.push(result);
        if (notification) notifications.push(notification);
      }
    }

    const delivered = await this.notifyGuardians(notifications);
    for (const result of results) {
      const summary = delivered.get(result.studentEnrollmentId);
      if (summary) result.guardianNotifications = summary;
    }
    return results;
  }

  // ---------------------------------------------------------------------------------------------
  // Internals
  // ---------------------------------------------------------------------------------------------

  private async recordAlertIfNew(
    studentEnrollmentId: string,
    actor: AbsenceAlertActor,
  ): Promise<{ result: AbsenceAlertResult; notification?: PendingGuardianNotification }> {
    const metrics$ = eager(() => this.computeEnrollmentMetrics(studentEnrollmentId));
    const enrollment = await this.prisma.studentEnrollment.findUnique({
      where: { id: studentEnrollmentId },
      select: { id: true, studentId: true, student: { select: { studentCode: true } } },
    });
    if (!enrollment) {
      throw Errors.notFound(`Student enrollment ${studentEnrollmentId} not found.`);
    }

    const metrics = await metrics$;
    const alertKinds = AttendanceAbsenceThresholdService.alertKindsOf(metrics);
    const { day, dayStart } = AttendanceAbsenceThresholdService.schoolDay(new Date());
    const result: AbsenceAlertResult = {
      studentEnrollmentId,
      status: 'NO_THRESHOLD_EXCEEDED',
      alertDay: day,
      alertKinds,
      newAlertKinds: [],
      guardianNotifications: { attempted: 0, sent: 0, failed: 0 },
      metrics,
    };
    if (alertKinds.length === 0) return { result };

    const newAlertKinds = await this.prisma.$transaction(async (tx) => {
      // Serialise concurrent alert requests for this student and day; released at commit.
      const lockKey = `attendance-alert:${studentEnrollmentId}:${day}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;

      const earlierToday = await tx.auditLog.findMany({
        where: {
          targetEntity: 'StudentEnrollment',
          targetId: studentEnrollmentId,
          action: ATTENDANCE_ALERT_AUDIT_ACTION,
          createdAt: { gte: dayStart },
        },
        select: { afterRedacted: true },
      });
      const alreadyAlerted = new Set<string>();
      for (const row of earlierToday) {
        const kinds = (row.afterRedacted as { alertKinds?: unknown } | null)?.alertKinds;
        // An earlier alert without recorded kinds is treated as covering every threshold.
        (Array.isArray(kinds) ? kinds : alertKinds).forEach((k) => alreadyAlerted.add(String(k)));
      }
      const fresh = alertKinds.filter((kind) => !alreadyAlerted.has(kind));
      if (fresh.length === 0) return fresh;

      await this.outbox.emit(
        {
          eventType: OutboxEventType.EV_11_ANNOUNCEMENT_OR_ALERT_PUBLISHED,
          aggregateType: 'attendance_alert',
          aggregateId: studentEnrollmentId,
          payload: {
            studentEnrollmentId,
            studentId: enrollment.studentId,
            studentCode: enrollment.student.studentCode,
            absenceRatePercentage: metrics.absenceRatePercentage,
            consecutiveAbsences: metrics.consecutiveAbsences,
            alerts: metrics.alerts,
            isCritical: metrics.isCriticalThresholdExceeded,
            alertKinds,
            newAlertKinds: fresh,
            alertDay: day,
          },
        },
        tx,
      );
      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorCode: actor.actorCode,
          action: ATTENDANCE_ALERT_AUDIT_ACTION,
          entityType: 'StudentEnrollment',
          entityId: studentEnrollmentId,
          details: {
            absenceRatePercentage: metrics.absenceRatePercentage,
            consecutiveAbsences: metrics.consecutiveAbsences,
            alerts: metrics.alerts,
            alertKinds,
            newAlertKinds: fresh,
            alertDay: day,
          },
        },
        tx,
      );
      return fresh;
    });

    if (newAlertKinds.length === 0) {
      result.status = 'ALREADY_ALERTED_TODAY';
      return { result };
    }

    this.logger.warn(
      `Recorded attendance alert (${newAlertKinds.join(', ')}) for student enrollment ${studentEnrollmentId}`,
    );
    result.status = 'ALERT_RECORDED';
    result.newAlertKinds = newAlertKinds;
    return {
      result,
      notification: {
        studentEnrollmentId,
        studentId: enrollment.studentId,
        studentCode: enrollment.student.studentCode,
        alerts: metrics.alerts,
      },
    };
  }

  /**
   * Emails the guardians (active, Verified links with notification access) of each student whose
   * alert was just recorded. Runs after the alert transaction has committed: a delivery failure is
   * logged by the mailer and counted here, and can never roll back or alter attendance or alert data.
   */
  private async notifyGuardians(
    items: PendingGuardianNotification[],
  ): Promise<Map<string, GuardianNotificationSummary>> {
    const summaries = new Map<string, GuardianNotificationSummary>(
      items.map((item) => [item.studentEnrollmentId, { attempted: 0, sent: 0, failed: 0 }]),
    );
    if (!this.mailer || items.length === 0) return summaries;

    let links: Array<{
      studentId: string;
      student?: { person?: { firstName: string | null; lastName: string | null } | null } | null;
      guardian: {
        person: {
          firstName: string | null;
          lastName: string | null;
          primaryEmail: string | null;
          userAccount?: { email: string | null } | null;
        } | null;
      } | null;
    }>;
    try {
      links = await this.prisma.parentStudentLink.findMany({
        where: {
          studentId: { in: [...new Set(items.map((item) => item.studentId))] },
          verificationStatus: 'Verified',
          notificationAccess: true,
          isActive: true,
        },
        select: {
          studentId: true,
          student: { select: { person: { select: { firstName: true, lastName: true } } } },
          guardian: {
            select: {
              person: {
                select: {
                  firstName: true,
                  lastName: true,
                  primaryEmail: true,
                  userAccount: { select: { email: true } },
                },
              },
            },
          },
        },
      });
    } catch (err: any) {
      this.logger.warn(`Guardian lookup for attendance alerts failed: ${err?.message || err}`);
      return summaries;
    }

    for (const item of items) {
      const summary = summaries.get(item.studentEnrollmentId)!;
      const seen = new Set<string>();
      for (const link of links) {
        if (link.studentId !== item.studentId) continue;
        const gPerson = link.guardian?.person;
        const email = (gPerson?.primaryEmail || gPerson?.userAccount?.email || '').trim();
        if (!email || seen.has(email.toLowerCase())) continue;
        seen.add(email.toLowerCase());
        const recipientName =
          `${gPerson?.firstName ?? ''} ${gPerson?.lastName ?? ''}`.trim() ||
          'Parent / Guardian';
        const studentFullName =
          `${link.student?.person?.firstName ?? ''} ${link.student?.person?.lastName ?? ''}`.trim() ||
          item.studentCode;
        summary.attempted++;
        try {
          const dispatch = await this.mailer.sendAttendanceAbsenceEmail({
            toEmail: email,
            recipientName,
            studentName: studentFullName,
            studentCode: item.studentCode,
            details: item.alerts.join(' '),
          });
          if (dispatch?.sent) summary.sent++;
          else summary.failed++;
        } catch (err: any) {
          summary.failed++;
          this.logger.warn(`Attendance alert email failed: ${err?.message || err}`);
        }
      }
    }
    return summaries;
  }

  private async computeEnrollmentMetrics(
    studentEnrollmentId: string,
    options?: ThresholdEvaluationOptions,
  ): Promise<AttendanceMetrics> {
    const where: Prisma.AttendanceRecordWhereInput = { studentEnrollmentId };
    if (options?.startDate || options?.endDate) {
      where.attendanceDate = {
        ...(options.startDate ? { gte: options.startDate } : {}),
        ...(options.endDate ? { lte: options.endDate } : {}),
      };
    }
    if (options?.subjectId) {
      where.subjectId = options.subjectId;
    }

    const records = await this.prisma.attendanceRecord.findMany({
      where,
      orderBy: CHRONOLOGICAL_ORDER,
      select: { status: true },
    });
    return AttendanceAbsenceThresholdService.metricsFromRecords(studentEnrollmentId, records);
  }

  /**
   * Counts and trailing consecutive-absence run of every active enrollment of the sections, aggregated
   * in PostgreSQL. The trailing run is the number of records after the most recent non-absent record in
   * CHRONOLOGICAL_ORDER, which is what metricsFromRecords computes in memory. It is found from the end
   * of each student's records through the (enrollment, date) index, so no full history is sorted.
   */
  private async loadAttendanceCounts(sectionIds: string[]): Promise<Map<string, AttendanceCounts>> {
    const rows = await this.prisma.$queryRaw<
      Array<{
        studentEnrollmentId: string;
        total: number;
        present: number;
        absentUnexcused: number;
        absentExcused: number;
        late: number;
        partialDay: number;
        consecutive: number;
      }>
    >`
      SELECT se.id::text AS "studentEnrollmentId", c.*,
             COALESCE(run.trailing, c.total) AS consecutive
      FROM student_enrollment se
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS total,
               (count(*) FILTER (WHERE ar.status = 'Present'))::int AS present,
               (count(*) FILTER (WHERE ar.status = 'AbsentUnexcused'))::int AS "absentUnexcused",
               (count(*) FILTER (WHERE ar.status = 'AbsentExcused'))::int AS "absentExcused",
               (count(*) FILTER (WHERE ar.status = 'Late'))::int AS late,
               (count(*) FILTER (WHERE ar.status = 'PartialDay'))::int AS "partialDay"
        FROM attendance_record ar
        WHERE ar.student_enrollment_id = se.id
      ) c
      LEFT JOIN LATERAL (
        SELECT (
          SELECT count(*) FROM attendance_record r
          WHERE r.student_enrollment_id = se.id
            AND r.attendance_date >= attended.attendance_date
            AND (r.attendance_date > attended.attendance_date
                 -- A record without a period sorts after the numbered periods of its day.
                 OR (COALESCE(r.period_no, 2147483647), r.created_at, r.id)
                    > (COALESCE(attended.period_no, 2147483647), attended.created_at, attended.id))
        )::int AS trailing
        FROM (
          SELECT x.attendance_date, x.period_no, x.created_at, x.id
          FROM attendance_record x
          WHERE x.student_enrollment_id = se.id AND x.status NOT IN ('AbsentUnexcused', 'AbsentExcused')
          ORDER BY x.attendance_date DESC, x.period_no DESC NULLS FIRST, x.created_at DESC, x.id DESC
          LIMIT 1
        ) attended
      ) run ON true
      WHERE se.section_id = ANY(${sectionIds}::uuid[]) AND se.status = 'Active'
    `;
    return new Map(
      rows.map((row) => [
        row.studentEnrollmentId,
        {
          totalSessions: Number(row.total),
          presentCount: Number(row.present),
          absentUnexcusedCount: Number(row.absentUnexcused),
          absentExcusedCount: Number(row.absentExcused),
          lateCount: Number(row.late),
          partialDayCount: Number(row.partialDay),
          consecutiveAbsences: Number(row.consecutive),
        },
      ]),
    );
  }

  // ---------------------------------------------------------------------------------------------
  // Pure policy (BR-008): one implementation for every path
  // ---------------------------------------------------------------------------------------------

  static metricsFromRecords(studentEnrollmentId: string, records: Array<{ status: string }>): AttendanceMetrics {
    const counts = AttendanceAbsenceThresholdService.emptyCounts();
    for (const rec of records) {
      switch (rec.status) {
        case 'Present':
          counts.presentCount++;
          break;
        case 'AbsentUnexcused':
          counts.absentUnexcusedCount++;
          break;
        case 'AbsentExcused':
          counts.absentExcusedCount++;
          break;
        case 'Late':
          counts.lateCount++;
          break;
        case 'PartialDay':
          counts.partialDayCount++;
          break;
        default:
          break;
      }
    }
    counts.totalSessions = records.length;

    // Current consecutive absences, counted backwards from the latest record
    for (let i = records.length - 1; i >= 0; i--) {
      if (ABSENT_STATUSES.has(records[i]?.status ?? '')) {
        counts.consecutiveAbsences++;
      } else {
        break;
      }
    }
    return AttendanceAbsenceThresholdService.metricsFromCounts(studentEnrollmentId, counts);
  }

  static metricsFromCounts(studentEnrollmentId: string, counts: AttendanceCounts): AttendanceMetrics {
    const { totalSessions, absentUnexcusedCount, absentExcusedCount, consecutiveAbsences } = counts;
    const totalAbsences = absentUnexcusedCount + absentExcusedCount;
    const absenceRatePercentage =
      totalSessions > 0 ? Math.round((totalAbsences / totalSessions) * 10000) / 100 : 0;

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

    return {
      studentEnrollmentId,
      totalSessions,
      presentCount: counts.presentCount,
      absentUnexcusedCount,
      absentExcusedCount,
      lateCount: counts.lateCount,
      partialDayCount: counts.partialDayCount,
      absenceRatePercentage,
      consecutiveAbsences,
      isWarningThresholdExceeded,
      isCriticalThresholdExceeded,
      alerts,
    };
  }

  static alertKindsOf(metrics: AttendanceMetrics): AbsenceAlertKind[] {
    const kinds: AbsenceAlertKind[] = [];
    if (metrics.consecutiveAbsences >= AttendanceAbsenceThresholdService.CONSECUTIVE_ABSENCE_ALERT_DAYS) {
      kinds.push('CONSECUTIVE_ABSENCE');
    }
    if (metrics.absenceRatePercentage >= AttendanceAbsenceThresholdService.CRITICAL_ABSENCE_RATE_PCT) {
      kinds.push('CRITICAL_ABSENCE_RATE');
    } else if (metrics.isWarningThresholdExceeded) {
      kinds.push('WARNING_ABSENCE_RATE');
    }
    return kinds;
  }

  /** Same selection rule the section scan has always used. */
  static isFlagged(metrics: AttendanceMetrics): boolean {
    return (
      metrics.isWarningThresholdExceeded ||
      metrics.consecutiveAbsences >= AttendanceAbsenceThresholdService.CONSECUTIVE_ABSENCE_ALERT_DAYS
    );
  }

  /** The school-calendar day (YYYY-MM-DD) of `now` and the instant that day starts. */
  static schoolDay(now: Date): { day: string; dayStart: Date } {
    const day = new Intl.DateTimeFormat('en-CA', {
      timeZone: SCHOOL_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    return { day, dayStart: new Date(`${day}T00:00:00${SCHOOL_UTC_OFFSET}`) };
  }

  private static emptyCounts(): AttendanceCounts {
    return {
      totalSessions: 0,
      presentCount: 0,
      absentUnexcusedCount: 0,
      absentExcusedCount: 0,
      lateCount: 0,
      partialDayCount: 0,
      consecutiveAbsences: 0,
    };
  }
}
