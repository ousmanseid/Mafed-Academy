import { ActorCode, Errors } from '@mafed/shared';
import type { PrismaService } from '../database/prisma.service.js';
import type { SmisSession } from './session.service.js';

/**
 * Teaching actors whose attendance access is limited to their own active teaching
 * assignments (BR-017). Supervisory actors (Head of Grade, Registrar, Director,
 * Super Admin) keep their institution- or grade-wide access.
 */
const ASSIGNMENT_SCOPED_ACTORS: ReadonlySet<string> = new Set([ActorCode.ACT_08, ActorCode.ACT_09]);

export function isAssignmentScopedActor(session: SmisSession | undefined): boolean {
  return !!session && ASSIGNMENT_SCOPED_ACTORS.has(session.actorCode);
}

/** The caller's own employee id; a teacher without an employee record has no attendance scope. */
export async function resolveOwnEmployeeId(prisma: PrismaService, session: SmisSession): Promise<string> {
  const employee = await prisma.employee.findUnique({
    where: { personId: session.personId },
    select: { id: true },
  });
  if (!employee) {
    throw Errors.forbidden('No active employee record is linked to this account.', 'TEACHER_EMPLOYEE_NOT_FOUND');
  }
  return employee.id;
}

/**
 * Throws 403 unless a scoped teacher holds an active assignment for the section
 * (and subject, when given). Non-scoped actors pass through unchanged.
 */
export async function assertTeacherSectionScope(
  prisma: PrismaService,
  session: SmisSession | undefined,
  scope: { sectionId: string; subjectId?: string | null },
): Promise<void> {
  if (!session || !isAssignmentScopedActor(session)) return;
  if (!scope.sectionId) {
    throw Errors.validation('sectionId is required.');
  }
  const employeeId = await resolveOwnEmployeeId(prisma, session);
  const assignment = await prisma.teacherAssignment.findFirst({
    where: {
      employeeId,
      sectionId: scope.sectionId,
      ...(scope.subjectId ? { subjectId: scope.subjectId } : {}),
      isActive: true,
    },
    select: { id: true },
  });
  if (!assignment) {
    throw Errors.forbidden(
      'You are not assigned to this section (BR-017).',
      'UNASSIGNED_TEACHER_ATTENDANCE_ACCESS',
    );
  }
}
