import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import type { PrismaService } from '../database/prisma.service.js';
import type { RealtimeService } from '../events/realtime.service.js';
import { applyReduction, invoiceFigures, lockInvoicesTx, PAYMENT_FIGURE_SELECT, refreshInvoiceStatusTx, round2 } from '../finance/invoice-builder.js';
import { filterRecipientsByPreference } from '../notification-preferences/notification-preference.policy.js';

/**
 * School policy for students who leave or ask for official documents, read from system_config:
 *  - students.clearance_policy: 'Block' (default: a transfer, a graduation and their documents wait until the fees are
 *    paid, or the Director makes an exception), 'Warn' (the Registrar sees the balance and confirms the review) or 'Off';
 *  - students.former_portal_access: 'Keep' (default: former students can still read their own records) or 'Close';
 *  - students.director_approval: 'Optional' (default: the Registrar finalizes graduations, transfers, withdrawals and
 *    official documents) or 'Required' (the Registrar verifies and the Director approves).
 */
export interface StudentRecordPolicy {
  clearance: 'Warn' | 'Block' | 'Off';
  formerPortalAccess: 'Keep' | 'Close';
  directorApproval: 'Optional' | 'Required';
}

export const POLICY_KEYS = {
  clearance: 'students.clearance_policy',
  formerPortalAccess: 'students.former_portal_access',
  directorApproval: 'students.director_approval',
} as const;

export async function readStudentRecordPolicy(prisma: PrismaService | Prisma.TransactionClient): Promise<StudentRecordPolicy> {
  const rows = await prisma.systemConfig.findMany({
    where: { key: { in: Object.values(POLICY_KEYS) } },
    take: 3,
  });
  const value = (key: string) => {
    const v = rows.find((r) => r.key === key)?.valueJson as any;
    return String((v && typeof v === 'object' && 'value' in v ? v.value : v) ?? '').toLowerCase();
  };
  const clearance = value(POLICY_KEYS.clearance);
  return {
    clearance: clearance === 'warn' ? 'Warn' : clearance === 'off' ? 'Off' : 'Block',
    formerPortalAccess: value(POLICY_KEYS.formerPortalAccess) === 'close' ? 'Close' : 'Keep',
    directorApproval: value(POLICY_KEYS.directorApproval) === 'required' ? 'Required' : 'Optional',
  };
}

/** The Director always decides; the Registrar only where school policy does not ask for the Director. */
export async function assertMayFinalize(prisma: PrismaService, actorCode: string): Promise<void> {
  if (actorCode === ActorCode.ACT_03) return;
  if (actorCode !== ActorCode.ACT_04) throw Errors.forbidden('Only the Registrar or the Director can decide this.');
  if ((await readStudentRecordPolicy(prisma)).directorApproval === 'Required') {
    throw Errors.forbidden('School policy asks for the Director to approve this.', 'DIRECTOR_APPROVAL_REQUIRED');
  }
}

/** School fee invoices of a student over every year. Document fees and a return that is not confirmed yet are apart. */
const schoolInvoicesOf = async (db: PrismaService | Prisma.TransactionClient, studentId: string) => {
  const enrollments = await db.studentEnrollment.findMany({ where: { studentId }, select: { id: true }, take: 50 });
  return {
    studentEnrollmentId: { in: enrollments.map((e) => e.id) },
    transferRequestId: null,
    documentRequestId: null,
    status: { not: 'Cancelled' },
  } satisfies Prisma.InvoiceWhereInput;
};

/** The last day of the month of a date. */
const monthEnd = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 23, 59, 59));
type Period = { periodNo: number; dueDate: Date; amountDue: Prisma.Decimal; amountAllocated: Prisma.Decimal; status: string };
const openOf = (o: Period) => (o.status === 'Adjusted' ? 0 : round2(Math.max(0, Number(o.amountDue) - Number(o.amountAllocated))));
/** School months after the leaving month. The first period holds the one-time fees of the year and is always owed. */
const isLaterMonth = (o: Period, leavingOn: Date) => o.periodNo > 1 && o.dueDate > monthEnd(leavingOn);

/**
 * Open school fees with the same figures Finance shows. With a leaving date only what is due up to the end of that month
 * is owed; the months after it are `laterEtb`.
 */
export async function schoolFees(prisma: PrismaService | Prisma.TransactionClient, studentId: string, leavingOn?: Date | null): Promise<{ owedEtb: number; laterEtb: number }> {
  const invoices = await prisma.invoice.findMany({
    where: await schoolInvoicesOf(prisma, studentId),
    select: {
      status: true,
      totalAmountEtb: true,
      monthlyObligations: { select: { periodNo: true, dueDate: true, amountDue: true, amountAllocated: true, status: true } },
      adjustments: { select: { adjustmentType: true, amountEtb: true } },
      payments: { select: PAYMENT_FIGURE_SELECT },
    },
    take: 500,
  });
  const all = invoices.reduce((s, i) => s + invoiceFigures(i).outstanding, 0);
  const laterEtb = leavingOn ? round2(invoices.flatMap((i) => i.monthlyObligations).filter((o) => isLaterMonth(o, leavingOn)).reduce((s, o) => s + openOf(o), 0)) : 0;
  return { owedEtb: round2(all - laterEtb), laterEtb };
}

/** All open school fees of the student. */
export const outstandingFees = async (prisma: PrismaService, studentId: string) => (await schoolFees(prisma, studentId)).owedEtb;

export interface CancelledMonths {
  invoiceId: string;
  periods: Array<{ obligationId: string; amountEtb: number }>;
}

/** The student leaves: the unpaid school months after the leaving month are waived. Money paid for them stays with Finance. */
export async function cancelLaterMonthsTx(tx: Prisma.TransactionClient, input: { studentId: string; leavingOn: Date; userId: string }): Promise<CancelledMonths[]> {
  const found = await tx.invoice.findMany({
    where: { ...(await schoolInvoicesOf(tx, input.studentId)), monthlyObligations: { some: { periodNo: { gt: 1 }, dueDate: { gt: monthEnd(input.leavingOn) }, status: { in: ['Unpaid', 'PartiallyPaid'] } } } },
    select: { id: true },
    orderBy: { id: 'asc' },
    take: 50,
  });
  const cancelled: CancelledMonths[] = [];
  for (const { id } of found) {
    await lockInvoicesTx(tx, { invoiceId: id });
    if (await tx.payment.findFirst({ where: { invoiceId: id, status: { in: ['Initiated', 'Pending'] } }, select: { id: true } })) {
      throw Errors.conflict('An online payment of the school fees is still open. Wait until it is confirmed or fails, then try again.', 'CHECKOUT_IN_PROGRESS');
    }
    const periods = (await tx.monthlyObligation.findMany({ where: { invoiceId: id } }))
      .filter((o) => isLaterMonth(o, input.leavingOn) && openOf(o) > 0)
      .map((o) => ({ obligationId: o.id, amountEtb: openOf(o) }));
    for (const p of periods) {
      await applyReduction(tx, { invoiceId: id, obligationId: p.obligationId, kind: 'Waiver', amountEtb: p.amountEtb, reason: 'School month after the student left', approvedByUserId: input.userId });
    }
    if (periods.length > 0) cancelled.push({ invoiceId: id, periods });
  }
  return cancelled;
}

/** The student is back in the same academic year: the months from now on are owed again. */
export async function restoreMonthsTx(tx: Prisma.TransactionClient, input: { studentId: string; studentEnrollmentId: string; from: Date; userId: string }): Promise<number> {
  const last = await tx.studentStatusCase.findFirst({
    where: { studentId: input.studentId, enrollmentId: input.studentEnrollmentId, kind: 'Transfer', status: 'Approved' },
    orderBy: { decidedAt: 'desc' },
    select: { id: true, clearanceJson: true },
  });
  const clearance = (last?.clearanceJson ?? {}) as { cancelledMonths?: CancelledMonths[] };
  if (!last || !clearance.cancelledMonths?.length) return 0;
  const firstDay = new Date(Date.UTC(input.from.getUTCFullYear(), input.from.getUTCMonth(), 1));
  let restored = 0;
  for (const { invoiceId, periods } of clearance.cancelledMonths) {
    await lockInvoicesTx(tx, { invoiceId });
    for (const p of periods) {
      const o = await tx.monthlyObligation.findUnique({ where: { id: p.obligationId } });
      if (!o || o.dueDate < firstDay) continue;
      await tx.monthlyObligation.update({
        where: { id: o.id },
        data: { amountDue: new Prisma.Decimal(round2(Number(o.amountDue) + p.amountEtb).toFixed(2)), status: Number(o.amountAllocated) > 0 ? 'PartiallyPaid' : 'Unpaid' },
      });
      await tx.adjustment.create({ data: { invoiceId, obligationId: o.id, adjustmentType: 'Debit', amountEtb: new Prisma.Decimal(p.amountEtb.toFixed(2)), reason: 'The student came back in this school year', approvedByUserId: input.userId } });
      restored = round2(restored + p.amountEtb);
    }
    await refreshInvoiceStatusTx(tx, invoiceId);
  }
  const { cancelledMonths: _done, ...rest } = clearance;
  await tx.studentStatusCase.update({ where: { id: last.id }, data: { clearanceJson: rest as Prisma.InputJsonObject } });
  return restored;
}

const LEFT_STATUSES = ['Withdrawn', 'Transferred_Out', 'Graduated', 'Deceased'];
export const hasLeftSchool = (lifecycleStatus: string | null | undefined) => LEFT_STATUSES.includes(lifecycleStatus ?? '');

/** A new enrollment is only for a student of the school. A former student comes back through the returning-student step. */
export function assertStudying(lifecycleStatus: string | null | undefined, { returning = false } = {}): void {
  if (lifecycleStatus === 'Graduated') throw Errors.conflict('This student has graduated and cannot be enrolled again.', 'STUDENT_GRADUATED');
  if (!returning && hasLeftSchool(lifecycleStatus)) {
    throw Errors.conflict('This student has left the school. Use the returning-student registration first.', 'STUDENT_ALREADY_LEFT');
  }
}

export interface Clearance {
  policy: StudentRecordPolicy['clearance'];
  /** Owed now: with a leaving date, up to the end of that month. */
  outstandingEtb: number;
  /** Unpaid school months after the leaving month; they are cancelled when the student transfers. */
  laterEtb: number;
  /** The Director's permission that covers the open amount. */
  exception: { amountEtb: number; reason: string; byName: string; at: string } | null;
  blocks: boolean;
}

/**
 * Whether the fees let a student leave, graduate, or come back. Somebody who transferred owes only the months up to the
 * day they left.
 */
export async function readClearance(
  prisma: PrismaService | Prisma.TransactionClient,
  studentId: string,
  { leavingOn, purpose = 'Leaving' }: { leavingOn?: Date | null; purpose?: 'Leaving' | 'Returning' } = {},
): Promise<Clearance> {
  const student = await prisma.student.findUnique({ where: { id: studentId }, select: { currentLifecycleStatus: true, withdrawalDate: true } });
  const [policy, fees, given] = await Promise.all([
    readStudentRecordPolicy(prisma),
    schoolFees(prisma, studentId, (student?.currentLifecycleStatus === 'Transferred_Out' && student.withdrawalDate) || leavingOn),
    prisma.feeClearanceException.findFirst({
      where: { studentId, purpose, endedAt: null },
      orderBy: { createdAt: 'desc' },
      select: { amountEtb: true, reason: true, createdAt: true, approvedBy: { select: { person: { select: { firstName: true, lastName: true } } } } },
    }),
  ]);
  const covers = given && fees.owedEtb > 0 && Number(given.amountEtb) + 0.009 >= fees.owedEtb;
  const by = given?.approvedBy.person;
  return {
    policy: policy.clearance,
    outstandingEtb: fees.owedEtb,
    laterEtb: fees.laterEtb,
    exception: covers ? { amountEtb: Number(given.amountEtb), reason: given.reason, byName: by ? `${by.firstName} ${by.lastName}` : 'the Director', at: given.createdAt.toISOString() } : null,
    blocks: policy.clearance === 'Block' && fees.owedEtb > 0 && !covers,
  };
}

export const feesOpenMessage = (c: Clearance) => `School fees of ETB ${c.outstandingEtb.toFixed(2)} are not paid yet. They must be paid first, or the Director makes an exception.`;

/** In-app notice to people of a role, or to named accounts. Best effort: the decision stands either way. */
export async function notify(
  prisma: PrismaService,
  realtime: RealtimeService | undefined,
  to: { actor: ActorCode } | { userIds: string[] },
  title: string,
  body: string,
  studentId?: string,
): Promise<void> {
  try {
    const userIds =
      'userIds' in to
        ? to.userIds
        : (
            await prisma.userRole.findMany({
              where: { revokedAt: null, role: { code: to.actor }, user: { status: 'Active' } },
              select: { userId: true },
              take: 100,
            })
          ).map((r) => r.userId);
    const recipients = await filterRecipientsByPreference(prisma, [...new Set(userIds)], 'Academic');
    if (recipients.length === 0) return;
    await prisma.notification.createMany({
      data: recipients.map((recipientUserId) => ({ recipientUserId, studentContextId: studentId, category: 'Academic', title, body })),
    });
    realtime?.pushNotifications(recipients);
  } catch {
    // A missing notice never undoes a saved decision; the case itself shows the outcome.
  }
}

/** The student's own account and those of guardians with academic access. */
export async function familyAccounts(prisma: PrismaService, studentId: string): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT u.id::text AS id FROM user_account u
    WHERE u.status = 'Active' AND (
      u.person_id = (SELECT person_id FROM student WHERE id = ${studentId}::uuid)
      OR u.person_id IN (
        SELECT g.person_id FROM parent_student_link l JOIN guardian g ON g.id = l.guardian_id
        WHERE l.student_id = ${studentId}::uuid AND l.is_active AND l.academic_access AND l.verification_status = 'Verified'))`;
  return rows.map((r) => r.id);
}
