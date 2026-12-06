import { ActorCode, Errors } from '@mafed/shared';
import type { PrismaService } from '../database/prisma.service.js';
import type { SmisSession } from '../auth/session.service.js';

/** Self-service finance actors: they may touch only payments that are theirs. Staff are not limited here. */
const SELF_SERVICE: ReadonlySet<string> = new Set([ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_13]);

export function isSelfServicePayer(session: SmisSession | undefined): boolean {
  return !!session && SELF_SERVICE.has(session.actorCode);
}

/** Does the student record belong to this caller (student themself, or a verified parent with financial access)? */
async function ownsStudent(prisma: PrismaService, session: SmisSession, studentId: string): Promise<boolean> {
  if (session.actorCode === ActorCode.ACT_11) {
    const n = await prisma.student.count({
      where: { id: studentId, person: { userAccount: { is: { id: session.userId } } } },
    });
    return n > 0;
  }
  if (session.actorCode === ActorCode.ACT_12) {
    const n = await prisma.parentStudentLink.count({
      where: {
        studentId,
        verificationStatus: 'Verified',
        financialAccess: true,
        isActive: true,
        guardian: { person: { userAccount: { is: { id: session.userId } } } },
      },
    });
    return n > 0;
  }
  return false;
}

async function ownsApplication(prisma: PrismaService, session: SmisSession, applicationId: string): Promise<boolean> {
  const n = await prisma.application.count({ where: { id: applicationId, applicantUserId: session.userId } });
  return n > 0;
}

/**
 * Throws a uniform 404 unless a self-service caller owns the payment: they paid it, or it is for
 * their own student record / verified financially-linked child / own application.
 */
export async function assertPaymentOwnership(
  prisma: PrismaService,
  session: SmisSession | undefined,
  payment: { payerUserId?: string | null; studentId?: string | null; applicationId?: string | null } | null,
  notFoundMessage = 'Payment not found.',
): Promise<void> {
  if (!payment) throw Errors.notFound(notFoundMessage);
  if (!isSelfServicePayer(session)) return;
  const s = session as SmisSession;
  if (payment.payerUserId && payment.payerUserId === s.userId) return;
  if (payment.studentId && (await ownsStudent(prisma, s, payment.studentId))) return;
  if (payment.applicationId && (await ownsApplication(prisma, s, payment.applicationId))) return;
  throw Errors.notFound(notFoundMessage);
}

/**
 * For payment initiation by a self-service caller: the payer is always the caller, and the
 * student / application paid for must be theirs.
 */
export async function assertCanInitiateFor(
  prisma: PrismaService,
  session: SmisSession,
  target: { studentId?: string; applicationId?: string },
): Promise<void> {
  if (!isSelfServicePayer(session)) return;
  if (target.studentId && !(await ownsStudent(prisma, session, target.studentId))) {
    throw Errors.forbidden('You may only pay for your own record or a verified linked child.', 'PAYMENT_TARGET_NOT_OWNED');
  }
  if (target.applicationId && !(await ownsApplication(prisma, session, target.applicationId))) {
    throw Errors.forbidden('You may only pay for your own application.', 'PAYMENT_TARGET_NOT_OWNED');
  }
}
