import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import type { PrismaService } from '../database/prisma.service.js';
import type { RealtimeService } from '../events/realtime.service.js';
import { invoiceFigures, PAYMENT_FIGURE_SELECT } from '../finance/invoice-builder.js';
import { filterRecipientsByPreference } from '../notification-preferences/notification-preference.policy.js';

/**
 * School policy for students who leave or ask for official documents, read from system_config:
 *  - students.clearance_policy: 'Warn' (default: the Registrar sees the balance and confirms the review),
 *    'Block' (nothing is verified while fees are open) or 'Off';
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
    clearance: clearance === 'block' ? 'Block' : clearance === 'off' ? 'Off' : 'Warn',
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

/** Open school fees over every enrollment of the student, with the same figures Finance shows. Document fees are apart. */
export async function outstandingFees(prisma: PrismaService, studentId: string): Promise<number> {
  const enrollments = await prisma.studentEnrollment.findMany({ where: { studentId }, select: { id: true }, take: 30 });
  if (enrollments.length === 0) return 0;
  const invoices = await prisma.invoice.findMany({
    where: { studentEnrollmentId: { in: enrollments.map((e) => e.id) }, transferRequestId: null, documentRequestId: null, status: { not: 'Cancelled' } },
    select: {
      status: true,
      totalAmountEtb: true,
      monthlyObligations: { select: { amountDue: true, amountAllocated: true, status: true } },
      adjustments: { select: { adjustmentType: true, amountEtb: true } },
      payments: { select: PAYMENT_FIGURE_SELECT },
    },
    take: 500,
  });
  return Math.round(invoices.reduce((s, i) => s + invoiceFigures(i).outstanding, 0) * 100) / 100;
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
  outstandingEtb: number;
  blocks: boolean;
}

export async function readClearance(prisma: PrismaService, studentId: string): Promise<Clearance> {
  const [policy, outstandingEtb] = await Promise.all([readStudentRecordPolicy(prisma), outstandingFees(prisma, studentId)]);
  return { policy: policy.clearance, outstandingEtb, blocks: policy.clearance === 'Block' && outstandingEtb > 0 };
}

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
