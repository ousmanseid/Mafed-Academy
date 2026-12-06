import { ActorCode, Errors } from '@mafed/shared';
import type { PrismaService } from '../database/prisma.service.js';
import type { SmisSession } from './session.service.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface EnrollmentAccessPolicy {
  /**
   * Staff actors whose existing institutional access to any enrollment is kept (normally the route's
   * own @RequireActor list minus ACT-11 / ACT-12). Matched against the session's primary actor and
   * every role it holds, exactly like SmisAuthzGuard does.
   */
  staffActors: readonly ActorCode[];
  /** Used in the denial message, e.g. "attendance records". */
  resourceLabel?: string;
}

/**
 * Ownership check for routes keyed by a student enrollment id (`:enrollmentId`).
 *
 * SmisAuthzGuard scopes students and parents only on a `studentId` parameter, so a route that takes
 * an enrollment id must verify ownership itself; the id supplied by the browser is never trusted.
 *
 * - A listed staff actor (primary actor or any held role): existing access, unchanged.
 * - Otherwise, a student (ACT-11): only an enrollment of their own student record.
 * - Otherwise, a parent (ACT-12): only enrollments of students they hold an active, Verified link with
 *   academic access to.
 * - Anyone else: denied. The decision never depends on which role happens to be primary, so an account
 *   that reached the route through a student/parent role cannot fall through to staff access.
 *
 * Missing, malformed and foreign enrollments are rejected identically (403), so the response never
 * reveals whether another student's enrollment exists. Fails closed: without a session it throws 401.
 */
export async function assertEnrollmentAccess(
  prisma: PrismaService,
  enrollmentId: string,
  session: SmisSession | undefined,
  policy: EnrollmentAccessPolicy,
): Promise<void> {
  if (!session?.userId) {
    throw Errors.unauthorized('Authentication required.');
  }

  const held = new Set<string>([session.actorCode, ...(session.roles ?? [])]);
  if (policy.staffActors.some((actor) => held.has(actor))) return;

  const resourceLabel = policy.resourceLabel ?? 'student records';
  const asStudent = held.has(ActorCode.ACT_11);
  const asParent = held.has(ActorCode.ACT_12);
  const denied = () =>
    Errors.forbidden(
      asStudent
        ? `Students may only access their own ${resourceLabel}.`
        : asParent
          ? `Parents may only access ${resourceLabel} of verified linked students.`
          : `Access to ${resourceLabel} denied.`,
      'ENROLLMENT_ACCESS_DENIED',
    );

  if (!asStudent && !asParent) throw denied();
  if (typeof enrollmentId !== 'string' || !UUID_PATTERN.test(enrollmentId)) {
    throw denied();
  }

  const ownAccount = { userAccount: { is: { id: session.userId } } };
  const ownership = [
    ...(asStudent ? [{ student: { person: ownAccount } }] : []),
    ...(asParent
      ? [
          {
            student: {
              parentStudentLinks: {
                some: {
                  verificationStatus: 'Verified',
                  academicAccess: true,
                  isActive: true,
                  guardian: { person: ownAccount },
                },
              },
            },
          },
        ]
      : []),
  ];
  const owned = await prisma.studentEnrollment.count({
    where: ownership.length === 1 ? { id: enrollmentId, ...ownership[0] } : { id: enrollmentId, OR: ownership },
  });

  if (owned === 0) throw denied();
}
