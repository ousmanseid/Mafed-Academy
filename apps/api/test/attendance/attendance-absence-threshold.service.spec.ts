import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  ATTENDANCE_ALERT_AUDIT_ACTION,
  AttendanceAbsenceThresholdService,
} from '../../src/attendance/attendance-absence-threshold.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';
import { Prisma } from '@prisma/client';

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

  it('should flag the warning threshold when absence rate exceeds 15% (BR-008), without side effects', async () => {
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

    const result = await service.evaluateStudentAbsences(enrollmentId, {});

    expect(result.totalSessions).toBe(10);
    expect(result.absenceRatePercentage).toBe(20);
    expect(result.isWarningThresholdExceeded).toBe(true);
    expect(result.isCriticalThresholdExceeded).toBe(true);
    expect(result.alerts.length).toBeGreaterThan(0);
    // Reading is side-effect free: alerts are raised only by the explicit alert workflow.
    expect(mockOutbox.emit).not.toHaveBeenCalled();
    expect(mockAudit.log).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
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

  it('only queries fields that exist on StudentEnrollment (regression: nonexistent `section` broke report cards)', async () => {
    // TypeScript does not reject unknown keys nested inside Prisma `include` / `select` objects, so
    // validate every enrollment query the service makes against the generated data model.
    const fields = new Set(
      Prisma.dmmf.datamodel.models.find((m) => m.name === 'StudentEnrollment')!.fields.map((f) => f.name),
    );
    expect(fields.has('section')).toBe(false);

    mockPrisma.studentEnrollment.findUnique.mockResolvedValue({
      id: enrollmentId,
      studentId,
      student: { studentCode: 'MAFED/2026/0001' },
    });
    mockPrisma.attendanceRecord.findMany.mockResolvedValue([
      { id: '1', status: 'Present', attendanceDate: new Date('2026-10-01') },
      { id: '2', status: 'AbsentUnexcused', attendanceDate: new Date('2026-10-02') },
    ]);
    mockPrisma.$executeRaw = vi.fn().mockResolvedValue(0);
    mockPrisma.auditLog = { findMany: vi.fn().mockResolvedValue([]) };

    const result = await service.evaluateStudentAbsences(enrollmentId);
    await service.generateStudentAbsenceAlerts(enrollmentId, { userId: evaluatorUserId });

    for (const [args] of mockPrisma.studentEnrollment.findUnique.mock.calls) {
      for (const key of [...Object.keys(args.include ?? {}), ...Object.keys(args.select ?? {})]) {
        expect(fields.has(key), `unknown StudentEnrollment field "${key}"`).toBe(true);
      }
    }
    expect(result.totalSessions).toBe(2);
    expect(result.absenceRatePercentage).toBe(50);
  });
});

describe('AttendanceAbsenceThresholdService — explicit alert workflow (BR-008, EV-11)', () => {
  const enrollmentA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const enrollmentB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const studentA = 'student-a';
  const studentB = 'student-b';
  const actor = { userId: 'gradehead-user', actorCode: 'ACT-10' };
  const absent = (n: number) => Array.from({ length: n }, () => ({ status: 'AbsentUnexcused' }));
  const present = (n: number) => Array.from({ length: n }, () => ({ status: 'Present' }));

  let prisma: any;
  let outbox: any;
  let audit: any;
  let mailer: any;
  let service: AttendanceAbsenceThresholdService;
  let records: Record<string, Array<{ status: string }>>;
  let auditRows: Array<{ targetId: string; afterRedacted: any }>;
  let events: string[];

  beforeEach(() => {
    events = [];
    auditRows = [];
    records = {
      // 3 trailing absences of 10 sessions: CONSECUTIVE + CRITICAL (30%)
      [enrollmentA]: [...present(7), ...absent(3)],
      // 2 absences of 12 sessions, not trailing: WARNING (16.67%)
      [enrollmentB]: [...absent(2), ...present(10)],
    };
    const enrollments: Record<string, any> = {
      [enrollmentA]: { id: enrollmentA, studentId: studentA, student: { studentCode: 'MAFED/A' } },
      [enrollmentB]: { id: enrollmentB, studentId: studentB, student: { studentCode: 'MAFED/B' } },
    };
    outbox = { emit: vi.fn(async () => void events.push('emit')) };
    audit = {
      log: vi.fn(async (entry: any) => {
        events.push('audit');
        auditRows.push({ targetId: entry.entityId, afterRedacted: entry.details });
      }),
    };
    mailer = {
      sendAttendanceAbsenceEmail: vi.fn(async () => {
        events.push('email');
        return { sent: true, status: 'sent' };
      }),
    };
    prisma = {
      studentEnrollment: {
        findUnique: vi.fn(async ({ where }: any) => enrollments[where.id] ?? null),
        findMany: vi.fn(async () => [
          { id: enrollmentA, sectionId: 'sec-1' },
          { id: enrollmentB, sectionId: 'sec-1' },
        ]),
      },
      attendanceRecord: {
        findMany: vi.fn(async ({ where }: any) => records[where.studentEnrollmentId] ?? []),
      },
      auditLog: {
        findMany: vi.fn(async ({ where }: any) => auditRows.filter((r) => r.targetId === where.targetId)),
      },
      parentStudentLink: {
        findMany: vi.fn(async () => [
          { studentId: studentA, guardian: { person: { firstName: 'Ada', lastName: 'Guardian', primaryEmail: 'ada@example.test' } } },
          // same mailbox linked twice (e.g. two links) is emailed once
          { studentId: studentA, guardian: { person: { firstName: 'Ada', lastName: 'G', primaryEmail: 'ADA@example.test ' } } },
          { studentId: studentA, guardian: { person: { firstName: 'No', lastName: 'Mail', primaryEmail: null } } },
          { studentId: studentB, guardian: { person: { firstName: 'Ben', lastName: 'Guardian', primaryEmail: 'ben@example.test' } } },
        ]),
      },
      $executeRaw: vi.fn(async () => {
        events.push('lock');
        return 0;
      }),
      $transaction: vi.fn(async (cb: any) => {
        events.push('tx:begin');
        const out = await cb(prisma);
        events.push('tx:commit');
        return out;
      }),
      $queryRaw: vi.fn(async () =>
        Object.entries(records).map(([id, recs]) => {
          const m = AttendanceAbsenceThresholdService.metricsFromRecords(id, recs);
          return {
            studentEnrollmentId: id,
            total: m.totalSessions,
            present: m.presentCount,
            absentUnexcused: m.absentUnexcusedCount,
            absentExcused: m.absentExcusedCount,
            late: m.lateCount,
            partialDay: m.partialDayCount,
            consecutive: m.consecutiveAbsences,
          };
        }),
      ),
    };
    service = new AttendanceAbsenceThresholdService(prisma, outbox, audit, mailer);
  });

  it('records the alert once, inside a locked transaction, and emails only after commit', async () => {
    const result = await service.generateStudentAbsenceAlerts(enrollmentA, actor);

    expect(result.status).toBe('ALERT_RECORDED');
    expect(result.newAlertKinds).toEqual(['CONSECUTIVE_ABSENCE', 'CRITICAL_ABSENCE_RATE']);
    expect(events).toEqual(['tx:begin', 'lock', 'emit', 'audit', 'tx:commit', 'email']);
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: actor.userId,
        actorCode: actor.actorCode,
        action: ATTENDANCE_ALERT_AUDIT_ACTION,
        entityType: 'StudentEnrollment',
        entityId: enrollmentA,
        details: expect.objectContaining({
          alertKinds: ['CONSECUTIVE_ABSENCE', 'CRITICAL_ABSENCE_RATE'],
          alertDay: result.alertDay,
        }),
      }),
      prisma,
    );
    expect(outbox.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        aggregateType: 'attendance_alert',
        aggregateId: enrollmentA,
        payload: expect.objectContaining({ studentId: studentA, studentCode: 'MAFED/A' }),
      }),
      prisma,
    );
  });

  it('is idempotent for the same student and school day: no second event, audit row or email', async () => {
    await service.generateStudentAbsenceAlerts(enrollmentA, actor);
    const again = await service.generateStudentAbsenceAlerts(enrollmentA, actor);
    const third = await service.generateStudentAbsenceAlerts(enrollmentA, actor);

    expect(again.status).toBe('ALREADY_ALERTED_TODAY');
    expect(third.status).toBe('ALREADY_ALERTED_TODAY');
    expect(again.guardianNotifications).toEqual({ attempted: 0, sent: 0, failed: 0 });
    expect(outbox.emit).toHaveBeenCalledTimes(1);
    expect(audit.log).toHaveBeenCalledTimes(1);
    expect(mailer.sendAttendanceAbsenceEmail).toHaveBeenCalledTimes(1);
    // The dedup read is scoped to this student, this action and today's school day.
    const where = prisma.auditLog.findMany.mock.calls[1][0].where;
    expect(where).toEqual({
      targetEntity: 'StudentEnrollment',
      targetId: enrollmentA,
      action: ATTENDANCE_ALERT_AUDIT_ACTION,
      createdAt: { gte: AttendanceAbsenceThresholdService.schoolDay(new Date()).dayStart },
    });
  });

  it('records an escalation to a new threshold the same day, for the new threshold only', async () => {
    records[enrollmentA] = [...present(8), ...absent(1), ...present(1), ...absent(2)]; // 25%, run 2
    const first = await service.generateStudentAbsenceAlerts(enrollmentA, actor);
    expect(first.newAlertKinds).toEqual(['CRITICAL_ABSENCE_RATE']);

    records[enrollmentA].push({ status: 'AbsentUnexcused' }); // run reaches 3
    const escalated = await service.generateStudentAbsenceAlerts(enrollmentA, actor);

    expect(escalated.status).toBe('ALERT_RECORDED');
    expect(escalated.newAlertKinds).toEqual(['CONSECUTIVE_ABSENCE']);
    expect(outbox.emit).toHaveBeenCalledTimes(2);
    expect(mailer.sendAttendanceAbsenceEmail).toHaveBeenCalledTimes(2);
  });

  it('treats an earlier same-day alert without recorded kinds (legacy row) as covering every threshold', async () => {
    auditRows.push({ targetId: enrollmentA, afterRedacted: { alerts: ['legacy'] } });
    const result = await service.generateStudentAbsenceAlerts(enrollmentA, actor);
    expect(result.status).toBe('ALREADY_ALERTED_TODAY');
    expect(outbox.emit).not.toHaveBeenCalled();
    expect(mailer.sendAttendanceAbsenceEmail).not.toHaveBeenCalled();
  });

  it('writes and sends nothing when no threshold is exceeded', async () => {
    records[enrollmentA] = present(10);
    const result = await service.generateStudentAbsenceAlerts(enrollmentA, actor);
    expect(result.status).toBe('NO_THRESHOLD_EXCEEDED');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(outbox.emit).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
    expect(mailer.sendAttendanceAbsenceEmail).not.toHaveBeenCalled();
  });

  it("emails only the alerted student's active, verified, notification-enabled guardians, once per mailbox", async () => {
    const result = await service.generateStudentAbsenceAlerts(enrollmentA, actor);

    expect(prisma.parentStudentLink.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          studentId: { in: [studentA] },
          verificationStatus: 'Verified',
          notificationAccess: true,
          isActive: true,
        },
      }),
    );
    expect(mailer.sendAttendanceAbsenceEmail).toHaveBeenCalledTimes(1);
    expect(mailer.sendAttendanceAbsenceEmail).toHaveBeenCalledWith({
      toEmail: 'ada@example.test',
      recipientName: 'Ada Guardian',
      studentName: 'MAFED/A',
      studentCode: 'MAFED/A',
      details: result.metrics.alerts.join(' '),
    });
    const recipients = mailer.sendAttendanceAbsenceEmail.mock.calls.map((c: any) => c[0].toEmail);
    expect(recipients).not.toContain('ben@example.test');
    expect(result.guardianNotifications).toEqual({ attempted: 1, sent: 1, failed: 0 });
  });

  it('counts email failures without throwing or undoing the recorded alert', async () => {
    mailer.sendAttendanceAbsenceEmail
      .mockRejectedValueOnce(new Error('SMTP down'));
    const thrown = await service.generateStudentAbsenceAlerts(enrollmentA, actor);
    expect(thrown.status).toBe('ALERT_RECORDED');
    expect(thrown.guardianNotifications).toEqual({ attempted: 1, sent: 0, failed: 1 });

    mailer.sendAttendanceAbsenceEmail.mockResolvedValueOnce({ sent: false, status: 'failed' });
    const notSent = await service.generateStudentAbsenceAlerts(enrollmentB, actor);
    expect(notSent.status).toBe('ALERT_RECORDED');
    expect(notSent.guardianNotifications).toEqual({ attempted: 1, sent: 0, failed: 1 });
    expect(audit.log).toHaveBeenCalledTimes(2);
  });

  it('a guardian lookup failure is logged and does not fail the alert', async () => {
    prisma.parentStudentLink.findMany.mockRejectedValueOnce(new Error('db blip'));
    const result = await service.generateStudentAbsenceAlerts(enrollmentA, actor);
    expect(result.status).toBe('ALERT_RECORDED');
    expect(result.guardianNotifications).toEqual({ attempted: 0, sent: 0, failed: 0 });
  });

  it('section workflow records each flagged student, then sends email in one pass for new alerts only', async () => {
    auditRows.push({ targetId: enrollmentB, afterRedacted: { alertKinds: ['WARNING_ABSENCE_RATE'] } });

    const results = await service.generateSectionAbsenceAlerts('sec-1', actor);

    expect(results.map((r) => [r.studentEnrollmentId, r.status])).toEqual([
      [enrollmentA, 'ALERT_RECORDED'],
      [enrollmentB, 'ALREADY_ALERTED_TODAY'],
    ]);
    // all alert transactions finish before any email goes out; one guardian query for the batch
    expect(events.lastIndexOf('tx:commit')).toBeLessThan(events.indexOf('email'));
    expect(prisma.parentStudentLink.findMany).toHaveBeenCalledTimes(1);
    expect(mailer.sendAttendanceAbsenceEmail).toHaveBeenCalledTimes(1);
    expect(mailer.sendAttendanceAbsenceEmail.mock.calls[0][0].toEmail).toBe('ada@example.test');
    expect(results[0].guardianNotifications).toEqual({ attempted: 1, sent: 1, failed: 0 });

    // Running it again the same day changes nothing.
    events.length = 0;
    const rerun = await service.generateSectionAbsenceAlerts('sec-1', actor);
    expect(rerun.every((r) => r.status === 'ALREADY_ALERTED_TODAY')).toBe(true);
    expect(events).not.toContain('emit');
    expect(events).not.toContain('email');
  });

  it('read-only scans never lock, write, emit or email', async () => {
    const flagged = await service.scanSectionAbsenceThresholds('sec-1');
    await service.scanSectionsAbsenceThresholds(['sec-1', 'sec-2']);
    await service.evaluateStudentAbsences(enrollmentA);

    expect(flagged.map((m) => m.studentEnrollmentId)).toEqual([enrollmentA, enrollmentB]);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
    expect(outbox.emit).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
    expect(mailer.sendAttendanceAbsenceEmail).not.toHaveBeenCalled();
  });

  it('batch scan metrics equal single-student evaluation', async () => {
    const batch = (await service.scanSectionsAbsenceThresholds(['sec-1'])).get('sec-1')!;
    for (const m of batch) {
      expect(m).toEqual(await service.evaluateStudentAbsences(m.studentEnrollmentId));
    }
  });

  it('computes the school day in Africa/Addis_Ababa (UTC+3)', () => {
    // 22:30 UTC on Dec 3 is already Dec 4 in Addis Ababa
    const late = AttendanceAbsenceThresholdService.schoolDay(new Date('2026-12-03T22:30:00Z'));
    expect(late.day).toBe('2026-12-04');
    expect(late.dayStart.toISOString()).toBe('2026-12-03T21:00:00.000Z');
    const early = AttendanceAbsenceThresholdService.schoolDay(new Date('2026-12-03T20:59:59Z'));
    expect(early.day).toBe('2026-12-03');
  });

  it('keeps the original threshold messages and rules', () => {
    const m = AttendanceAbsenceThresholdService.metricsFromRecords('x', [...present(8), ...absent(2)]);
    expect(m.alerts).toEqual([
      'CRITICAL_ABSENCE_RATE_ALERT: Student absence rate is 20%, exceeding critical threshold of 20%.',
    ]);
    const w = AttendanceAbsenceThresholdService.metricsFromRecords('x', [...absent(1), ...present(5)]);
    expect(w.absenceRatePercentage).toBe(16.67);
    expect(w.alerts).toEqual([
      'WARNING_ABSENCE_RATE: Student absence rate is 16.67%, exceeding warning threshold of 15%.',
    ]);
    expect(AttendanceAbsenceThresholdService.alertKindsOf(w)).toEqual(['WARNING_ABSENCE_RATE']);
  });
});
