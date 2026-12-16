import { ActorCode } from '@mafed/shared';
import type { PrismaService } from '../../database/prisma.service.js';
import type { KelemeCallerContext } from '../keleme-rbac.guard.js';

export const DAY_NAMES = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function callerRoleSet(caller: KelemeCallerContext): Set<string> {
  return new Set<string>([String(caller.actorCode), ...(caller.roles ?? [])].filter(Boolean));
}

export function hasAnyActor(caller: KelemeCallerContext, actors: ReadonlyArray<string>): boolean {
  const set = callerRoleSet(caller);
  return actors.some((a) => set.has(a));
}

export function formatPersonName(person?: {
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
} | null): string {
  if (!person) return '';
  return [person.firstName, person.middleName, person.lastName].filter(Boolean).join(' ').trim();
}

export function toNumber(val: unknown): number {
  if (val === null || val === undefined) return 0;
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function isoDate(val?: Date | string | null): string {
  if (!val) return '';
  return (val instanceof Date ? val.toISOString() : String(val)).slice(0, 10);
}

export interface ResolvedStudentTarget {
  ok: boolean;
  studentId?: string;
  studentCode?: string;
  studentName?: string;
  error?: string;
  scope?: string;
}

/**
 * Strictly resolve a student ID from authenticated session & DB verification links.
 * Never trusts user-supplied student identifiers to grant access beyond caller authority (SC-25).
 */
export async function resolveAuthorizedStudent(
  prisma: PrismaService,
  caller: KelemeCallerContext,
  requestedStudentRef?: string,
  requiredCategory: 'academic' | 'financial' | 'any' = 'any',
): Promise<ResolvedStudentTarget> {
  const roles = callerRoleSet(caller);
  const requested = requestedStudentRef?.trim();

  if (roles.has(ActorCode.ACT_11)) {
    const own = await prisma.student.findFirst({
      where: caller.studentId
        ? { id: caller.studentId }
        : caller.personId
          ? { personId: caller.personId }
          : { person: { userAccount: { id: caller.userId } } },
      select: {
        id: true,
        studentCode: true,
        person: { select: { firstName: true, middleName: true, lastName: true } },
      },
    });
    if (!own) {
      return { ok: false, error: 'No student profile is linked to your signed-in account.' };
    }
    if (requested && requested !== own.id && requested.toUpperCase() !== own.studentCode.toUpperCase()) {
      return {
        ok: false,
        error: 'Privacy Policy (SC-25): Students may only access their own academic and financial records.',
      };
    }
    return {
      ok: true,
      studentId: own.id,
      studentCode: own.studentCode,
      studentName: formatPersonName(own.person),
      scope: `Student ${own.studentCode}`,
    };
  }

  if (roles.has(ActorCode.ACT_12)) {
    const guardian = await prisma.guardian.findFirst({
      where: caller.personId ? { personId: caller.personId } : { person: { userAccount: { id: caller.userId } } },
      include: {
        parentStudentLinks: {
          where: { verificationStatus: 'Verified', isActive: true },
          include: {
            student: {
              select: {
                id: true,
                studentCode: true,
                person: { select: { firstName: true, middleName: true, lastName: true } },
              },
            },
          },
          orderBy: { isPrimary: 'desc' },
        },
      },
    });

    const verifiedLinks = guardian?.parentStudentLinks ?? [];
    if (verifiedLinks.length === 0) {
      return {
        ok: false,
        error:
          'No verified guardian-child relationship is active for your account. Knowing a Student ID alone does not grant access until Registrar verification is complete.',
      };
    }

    const chosen = requested
      ? verifiedLinks.find(
          (l) =>
            l.studentId === requested ||
            l.student.studentCode.toUpperCase() === requested.toUpperCase() ||
            formatPersonName(l.student.person).toLowerCase().includes(requested.toLowerCase()),
        )
      : verifiedLinks[0];

    if (!chosen) {
      return {
        ok: false,
        error:
          'Privacy Policy (SC-25): Requested child is not linked and verified on your guardian account.',
      };
    }

    if (requiredCategory === 'academic' && chosen.academicAccess === false) {
      return {
        ok: false,
        error: `Academic access permission is disabled on your guardian link for ${chosen.student.studentCode}.`,
      };
    }
    if (requiredCategory === 'financial' && chosen.financialAccess === false) {
      return {
        ok: false,
        error: `Financial access permission is disabled on your guardian link for ${chosen.student.studentCode}.`,
      };
    }

    return {
      ok: true,
      studentId: chosen.studentId,
      studentCode: chosen.student.studentCode,
      studentName: formatPersonName(chosen.student.person),
      scope: `Verified Guardian Link -> ${chosen.student.studentCode}`,
    };
  }

  // Authorized staff lookup only for Registrar, Director, Admin, SuperAdmin (or Accountant for financial)
  const allowedLookupRoles =
    requiredCategory === 'financial'
      ? [ActorCode.ACT_07, ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01]
      : [ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01];

  if (!allowedLookupRoles.some((r) => roles.has(r))) {
    return {
      ok: false,
      error: 'Your role does not permit viewing individual student records outside your assigned authority.',
    };
  }

  if (!requested) {
    return {
      ok: false,
      error: 'Please specify a Student ID (e.g. STD-2026-0001) or student UUID for staff lookup.',
    };
  }

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requested);
  const student = await prisma.student.findFirst({
    where: isUuid ? { OR: [{ id: requested }, { studentCode: requested }] } : { studentCode: requested },
    select: {
      id: true,
      studentCode: true,
      person: { select: { firstName: true, middleName: true, lastName: true } },
    },
  });

  if (!student) {
    return { ok: false, error: `No student found matching reference '${requested}'.` };
  }

  return {
    ok: true,
    studentId: student.id,
    studentCode: student.studentCode,
    studentName: formatPersonName(student.person),
    scope: `Authorized Staff Lookup -> ${student.studentCode}`,
  };
}

/**
 * Re-verify an active, non-expired leadership appointment directly against PostgreSQL.
 */
export async function resolveActiveLeadershipAppointment(
  prisma: PrismaService,
  caller: KelemeCallerContext,
  appointmentType: 'DepartmentHead' | 'HeadOfGrade',
) {
  if (!caller.personId && !caller.employeeId) return null;
  const now = new Date();
  return prisma.appointment.findFirst({
    where: {
      appointmentType,
      status: 'Active',
      startDate: { lte: now },
      endDate: { gte: now },
      ...(caller.employeeId ? { employeeId: caller.employeeId } : { employee: { personId: caller.personId } }),
    },
    select: {
      id: true,
      employeeId: true,
      appointmentType: true,
      departmentId: true,
      gradeId: true,
      sectionId: true,
      startDate: true,
      endDate: true,
    },
  });
}
