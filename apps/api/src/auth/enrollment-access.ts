import { ActorCode, Errors } from '@mafed/shared';
import type { PrismaService } from '../database/prisma.service.js';
import type { SmisSession } from './session.service.js';
import { isAssignmentScopedActor, resolveOwnEmployeeId } from './teacher-assignment-scope.js';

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

const RECORD_OFFICE = [ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_10];

/**
 * Who may read one student's marks and history. Every role the account holds counts, not only the first one, so an
 * account that is also a guardian or student is never let through as if it were staff:
 * - the school office and leadership: every student;
 * - a teacher or department head: a student of a section they teach (BR-017);
 * - a student: their own record; a guardian: a verified, active link with academic access.
 */
export async function assertMayReadStudentRecord(
  prisma: PrismaService,
  session: SmisSession,
  student: { id: string; userId?: string | null; sectionIds: Array<string | null | undefined> },
  what = 'academic history',
): Promise<void> {
  const held = new Set<string>([session.actorCode, ...(session.roles ?? [])]);
  const scoped = isAssignmentScopedActor(session);
  if (!scoped && RECORD_OFFICE.some((actor) => held.has(actor))) return;

  const asStudent = held.has(ActorCode.ACT_11);
  if (asStudent && student.userId && student.userId === session.userId) return;

  const teaches = scoped || held.has(ActorCode.ACT_08) || held.has(ActorCode.ACT_09);
  const sectionIds = [...new Set(student.sectionIds.filter((id): id is string => Boolean(id)))];
  if (teaches && sectionIds.length > 0) {
    const employeeId = await resolveOwnEmployeeId(prisma, session);
    const assignment = await prisma.teacherAssignment.findFirst({
      where: { employeeId, sectionId: { in: sectionIds }, isActive: true },
      select: { id: true },
    });
    if (assignment) return;
  }

  const asParent = held.has(ActorCode.ACT_12);
  if (asParent) {
    const link = await prisma.parentStudentLink.findFirst({
      where: {
        studentId: student.id,
        verificationStatus: 'Verified',
        academicAccess: true,
        isActive: true,
        guardian: { person: { userAccount: { id: session.userId } } },
      },
    });
    if (link) return;
  }
  throw Errors.forbidden(
    teaches
      ? `Teachers may only view ${what} for students they teach (BR-017).`
      : asParent
        ? `Parents may only view ${what} for verified linked children.`
        : `Students may only inspect their own ${what}.`,
  );
}
