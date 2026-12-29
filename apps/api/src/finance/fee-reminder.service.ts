import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { BILLABLE_ENROLLMENT_STATUSES } from './monthly-obligation.service.js';

/** Finance's on/off switch in system_config. A missing row means off. */
export const FEE_REMINDER_SWITCH_KEY = 'finance.fee_reminders';
/** Also read by the worker (outbox-poller.worker.ts), which writes the email, the in-app notice and the SMS. */
export const FEE_REMINDER_EVENT = 'fee.reminder_due';

const DAYS_BEFORE_DUE = 3;
const DAYS_BETWEEN = 7;
const MAX_REMINDERS = 3;
/** Addis Ababa hours in which families are contacted: from 9:00 until 17:00. */
const FROM_HOUR = 9;
const UNTIL_HOUR = 17;
const SWEEP_MS = 15 * 60_000;
const REMINDER_LOCK_KEY = 7_201_226;
const PREVIEW_ROWS = 50;

type Db = PrismaService | Prisma.TransactionClient;

export interface DueReminder {
  studentEnrollmentId: string;
  studentCode: string;
  studentName: string;
  grade: string;
  unpaidEtb: number;
  /** The oldest unpaid fee, YYYY-MM-DD. */
  firstDueDate: string;
  overdue: boolean;
  /** A verified guardian who may see the fees gets it too, and not only the student. */
  guardianInformed: boolean;
  obligationIds: string[];
}

const addisNow = (now: Date) => new Date(now.getTime() + 3 * 3_600_000);

/**
 * Fee reminders: one message per student, 3 days before a fee is due and then weekly while it is unpaid, at most 3 for
 * any one fee. A later fee starts its own 3, and its message also counts what is still unpaid from before. The saved events are the record of what was sent, and are written under a lock, so several API servers or
 * a restart never repeat a reminder. Off until Finance switches it on.
 */
@Injectable()
export class FeeReminderService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FeeReminderService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.FEE_REMINDER_SWEEP === 'false') return;
    this.timer = setInterval(() => {
      this.sweep().catch((err) => this.logger.warn(`Fee reminder sweep failed: ${err?.code ?? err?.name ?? 'error'}`));
    }, SWEEP_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async isEnabled(db: Db): Promise<boolean> {
    const row = await db.systemConfig.findUnique({ where: { key: FEE_REMINDER_SWITCH_KEY }, select: { valueJson: true } });
    return (row?.valueJson as { enabled?: unknown } | null)?.enabled === true;
  }

  /** The students to remind now. Students nobody can be reached for are left out, so no reminder is used up on them. */
  private async due(db: Db, now: Date): Promise<DueReminder[]> {
    const today = addisNow(now).toISOString().slice(0, 10);
    const horizon = new Date(Date.parse(`${today}T00:00:00Z`) + DAYS_BEFORE_DUE * 86_400_000).toISOString().slice(0, 10);
    // An hour less than a week, so that a reminder does not move later each week.
    const lastBefore = new Date(now.getTime() - (DAYS_BETWEEN * 24 - 1) * 3_600_000);
    const rows = await db.$queryRaw<Array<Omit<DueReminder, 'overdue' | 'unpaidEtb'> & { unpaidEtb: unknown }>>`
      WITH sent AS (
        SELECT aggregate_id, created_at, payload->'obligationIds' AS ids FROM outbox_event WHERE event_type = ${FEE_REMINDER_EVENT}
      ), sent_fee AS (
        SELECT s.aggregate_id, x.id, count(*) AS times
        FROM sent s CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(s.ids) = 'array' THEN s.ids ELSE '[]'::jsonb END) x(id)
        GROUP BY 1, 2
      ), sent_last AS (
        SELECT aggregate_id, max(created_at) AS at FROM sent GROUP BY 1
      ), unpaid AS (
        SELECT e.id AS enrollment_id, e.student_id, e.grade_id, o.id, o.due_date, o.amount_due - o.amount_allocated AS amount,
               COALESCE(sf.times, 0) AS reminders
        FROM monthly_obligation o
        JOIN invoice i ON i.id = o.invoice_id AND i.status IN ('Issued', 'PartiallyPaid') AND i.transfer_request_id IS NULL AND i.document_request_id IS NULL
        JOIN student_enrollment e ON e.id = i.student_enrollment_id AND e.status IN (${Prisma.join(BILLABLE_ENROLLMENT_STATUSES)})
        LEFT JOIN sent_fee sf ON sf.aggregate_id = e.id AND sf.id = o.id::text
        WHERE o.status IN ('Unpaid', 'PartiallyPaid') AND o.due_date <= ${horizon}::date AND o.amount_due > o.amount_allocated
      ), family AS (
        SELECT u.enrollment_id, u.student_id, u.grade_id, sum(u.amount) AS amount, min(u.due_date) AS first_due,
               array_agg(u.id::text ORDER BY u.due_date, u.id) AS ids
        FROM unpaid u GROUP BY 1, 2, 3
        HAVING min(u.reminders) < ${MAX_REMINDERS}
      )
      SELECT f.enrollment_id::text AS "studentEnrollmentId", st.student_code AS "studentCode",
             trim(concat_ws(' ', p.first_name, p.last_name)) AS "studentName", g.name AS grade,
             f.amount AS "unpaidEtb", to_char(f.first_due, 'YYYY-MM-DD') AS "firstDueDate", f.ids AS "obligationIds",
             gl.reachable AS "guardianInformed"
      FROM family f
      JOIN student st ON st.id = f.student_id
      JOIN person p ON p.id = st.person_id
      JOIN grade g ON g.id = f.grade_id
      CROSS JOIN LATERAL (
        SELECT EXISTS (
          SELECT 1 FROM parent_student_link l JOIN guardian gu ON gu.id = l.guardian_id JOIN person gp ON gp.id = gu.person_id
          WHERE l.student_id = st.id AND l.verification_status = 'Verified' AND l.is_active AND l.notification_access AND l.financial_access
            AND (gp.primary_email IS NOT NULL OR EXISTS (SELECT 1 FROM user_account a WHERE a.person_id = gp.id))
        ) AS reachable
      ) gl
      LEFT JOIN sent_last sl ON sl.aggregate_id = f.enrollment_id
      WHERE (sl.at IS NULL OR sl.at <= ${lastBefore})
        AND (gl.reachable OR p.primary_email IS NOT NULL OR EXISTS (SELECT 1 FROM user_account a WHERE a.person_id = p.id))
      ORDER BY f.first_due, st.student_code`;
    return rows.map((r) => ({ ...r, unpaidEtb: Number(r.unpaidEtb), overdue: r.firstDueDate < today }));
  }

  /** What Finance sees before and after switching the reminders on. */
  async getStatus(now = new Date()) {
    const [enabled, due, last] = await Promise.all([
      this.isEnabled(this.prisma),
      this.due(this.prisma, now),
      this.prisma.outboxEvent.findFirst({ where: { eventType: FEE_REMINDER_EVENT }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    ]);
    return {
      enabled,
      dueCount: due.length,
      overdueCount: due.filter((d) => d.overdue).length,
      withoutGuardianCount: due.filter((d) => !d.guardianInformed).length,
      due: due.slice(0, PREVIEW_ROWS).map(({ obligationIds, ...d }) => ({ ...d, unpaidFees: obligationIds.length })),
      lastSentAt: last?.createdAt ?? null,
    };
  }

  async setEnabled(enabled: unknown, actorUserId: string) {
    if (typeof enabled !== 'boolean') throw Errors.validation('Say whether fee reminders should be on or off.');
    await this.prisma.$transaction(async (tx) => {
      const before = await this.isEnabled(tx);
      const data = { valueJson: { enabled }, category: 'Finance', updatedByUserId: actorUserId };
      await tx.systemConfig.upsert({ where: { key: FEE_REMINDER_SWITCH_KEY }, create: { key: FEE_REMINDER_SWITCH_KEY, ...data }, update: data });
      await this.audit.log(
        {
          entityType: 'SystemConfig',
          entityId: FEE_REMINDER_SWITCH_KEY,
          eventCategory: 'Finance',
          action: enabled ? 'FEE_REMINDERS_SWITCHED_ON' : 'FEE_REMINDERS_SWITCHED_OFF',
          actorUserId,
          beforeState: { enabled: before },
          afterState: { enabled },
        },
        tx,
      );
    });
    return this.getStatus();
  }

  /** Saves one event for each student to remind. The worker sends them. Returns how many were saved. */
  async sweep(now = new Date()): Promise<number> {
    const hour = addisNow(now).getUTCHours();
    if (hour < FROM_HOUR || hour >= UNTIL_HOUR || !(await this.isEnabled(this.prisma))) return 0;
    const count = await this.prisma.$transaction(async (tx) => {
      const [lock] = await tx.$queryRaw<Array<{ ok: boolean }>>`SELECT pg_try_advisory_xact_lock(${REMINDER_LOCK_KEY}::bigint) AS ok`;
      if (!lock?.ok || !(await this.isEnabled(tx))) return 0;
      const due = await this.due(tx, now);
      if (due.length === 0) return 0;
      const saved = await tx.outboxEvent.createMany({
        data: due.map((d) => ({
          eventType: FEE_REMINDER_EVENT,
          aggregateType: 'StudentEnrollment',
          aggregateId: d.studentEnrollmentId,
          payload: { obligationIds: d.obligationIds },
          createdAt: now,
        })),
      });
      return saved.count;
    });
    if (count > 0) this.logger.log(`Fee reminders saved for ${count} student(s)`);
    return count;
  }
}
