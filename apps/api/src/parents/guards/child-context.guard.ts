import {
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { ActorCode, Errors } from '@mafed/shared';
import type { SmisSession } from '../../auth/session.service.js';

export interface ChildContext {
  studentId: string;
  guardianId: string;
  academicAccess: boolean;
  financialAccess: boolean;
  notificationAccess: boolean;
}

/**
 * Enterprise Child Context Switcher & Data Ownership Guard
 * Source Authority: SC-07, SC-08, TC-019, TC-085
 *
 * Rules:
 * - Scoped Data Ownership (SC-07): A parent can ONLY access data for their own verified children
 * - Uniform 404 (SC-08, TC-085): If parent attempts to access an unlinked or unverified student,
 *   respond with generic 404 NOT FOUND (never 403) to prevent ID enumeration.
 * - Extracts student ID from header 'x-child-student-id', route param ':studentId', or query param.
 */
@Injectable()
export class ChildContextGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) { }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const session: SmisSession = request.userSession;

    // Staff actors (SuperAdmin, Admin, Director, Registrar, Admissions, Teacher, Auditor) bypass parent-child switcher
    const staffActors = [
      ActorCode.ACT_01,
      ActorCode.ACT_02,
      ActorCode.ACT_03,
      ActorCode.ACT_04,
      ActorCode.ACT_05,
      ActorCode.ACT_08,
      ActorCode.ACT_16,
    ];

    if (session && staffActors.includes(session.actorCode)) {
      return true;
    }

    if (!session || session.actorCode !== ActorCode.ACT_12) {
      // Non-parents attempting to use child context
      throw Errors.notFound('Requested resource not found.');
    }

    // Extract target studentId from header, route param, or query
    const studentId =
      request.headers['x-child-student-id'] ||
      request.params?.studentId ||
      request.query?.studentId;

    if (!studentId || typeof studentId !== 'string') {
      throw Errors.validation(
        'Child context required: provide x-child-student-id header or studentId parameter.',
      );
    }

    // Reuse Layer 5 validated link from SmisAuthzGuard when present to avoid duplicate DB lookups
    const prevalidatedLink = (request as { verifiedParentStudentLink?: any }).verifiedParentStudentLink;
    if (
      prevalidatedLink &&
      prevalidatedLink.studentId === studentId &&
      prevalidatedLink.isActive !== false &&
      prevalidatedLink.verificationStatus === 'Verified'
    ) {
      request.childContext = {
        studentId: prevalidatedLink.studentId,
        guardianId: prevalidatedLink.guardianId,
        academicAccess: Boolean(prevalidatedLink.academicAccess),
        financialAccess: Boolean(prevalidatedLink.financialAccess),
        notificationAccess: Boolean(prevalidatedLink.notificationAccess),
      };
      return true;
    }

    let link: {
      studentId: string;
      guardianId: string;
      isActive: boolean;
      verificationStatus: string;
      academicAccess: boolean;
      financialAccess: boolean;
      notificationAccess: boolean;
    } | null = null;

    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const rows = await this.prisma.$queryRaw<
        Array<{
          student_id: string;
          guardian_id: string;
          is_active: boolean;
          verification_status: string;
          academic_access: boolean;
          financial_access: boolean;
          notification_access: boolean;
        }>
      >`SELECT l.student_id, l.guardian_id, l.is_active, l.verification_status,
               l.academic_access, l.financial_access, l.notification_access
          FROM parent_student_link l
          JOIN guardian g ON g.id = l.guardian_id
         WHERE g.person_id = ${session.personId}::uuid
           AND l.student_id = ${studentId}::uuid
         LIMIT 1`;
      const row = rows[0];
      if (row) {
        link = {
          studentId: row.student_id,
          guardianId: row.guardian_id,
          isActive: Boolean(row.is_active),
          verificationStatus: row.verification_status,
          academicAccess: Boolean(row.academic_access),
          financialAccess: Boolean(row.financial_access),
          notificationAccess: Boolean(row.notification_access),
        };
      }
    } else {
      // Fallback for mocked unit tests without $queryRaw
      const guardian = await this.prisma.guardian.findUnique({
        where: { personId: session.personId },
      });

      if (!guardian) {
        throw Errors.notFound('Requested resource not found.');
      }

      link = await this.prisma.parentStudentLink.findUnique({
        where: {
          ic_03_unique_guardian_student: {
            guardianId: guardian.id,
            studentId,
          },
        },
      });
    }

    // Enforce SC-08 & TC-085: link must exist, be active, and be 'Verified'
    if (!link || link.isActive === false || link.verificationStatus !== 'Verified') {
      throw Errors.notFound('Requested resource not found.');
    }

    // Attach validated child context to request
    request.childContext = {
      studentId: link.studentId,
      guardianId: link.guardianId,
      academicAccess: link.academicAccess,
      financialAccess: link.financialAccess,
      notificationAccess: link.notificationAccess,
    };

    return true;
  }
}
