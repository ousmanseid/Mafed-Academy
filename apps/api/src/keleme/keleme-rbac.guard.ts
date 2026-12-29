import { Injectable, CanActivate, ExecutionContext, ForbiddenException, Optional, Logger } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { QueryClassifierService } from './query-classifier.service.js';
import { SessionService, type SmisSession } from '../auth/session.service.js';
import { SESSION_COOKIE_NAME } from '../auth/guards/smis-authz.guard.js';
import { PrismaService } from '../database/prisma.service.js';

export interface KelemeGuardianChildLink {
  studentId: string;
  academicAccess: boolean;
  financialAccess: boolean;
  notificationAccess: boolean;
}

export interface KelemeCallerContext {
  userId?: string;
  personId?: string;
  email?: string;
  actorCode: ActorCode | string;
  roles?: string[];
  permissions?: string[];
  allowedScopes: string[];
  studentId?: string;
  linkedChildIds?: string[];
  linkedChildren?: KelemeGuardianChildLink[];
  employeeId?: string;
  departmentId?: string;
  gradeId?: string;
  isAnonymous: boolean;
}

const STAFF_ACTOR_CODES = new Set<string>([
  ActorCode.ACT_01,
  ActorCode.ACT_02,
  ActorCode.ACT_03,
  ActorCode.ACT_04,
  ActorCode.ACT_05,
  ActorCode.ACT_06,
  ActorCode.ACT_07,
  ActorCode.ACT_08,
  ActorCode.ACT_09,
  ActorCode.ACT_10,
  ActorCode.ACT_14,
  ActorCode.ACT_15,
]);

@Injectable()
export class KelemeRbacGuard implements CanActivate {
  private readonly logger = new Logger(KelemeRbacGuard.name);

  constructor(
    private readonly queryClassifier: QueryClassifierService,
    @Optional() private readonly sessionService?: SessionService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const session = await this.resolveSession(request);
    if (session) {
      request.userSession = session;
    }

    request.kelemeCredentials = {
      cookie: typeof request.headers?.cookie === 'string' ? request.headers.cookie : undefined,
      authorization: typeof request.headers?.authorization === 'string' ? request.headers.authorization : undefined,
    };

    const callerContext = await this.deriveCallerContext(session ?? request.user);
    request.kelemeContext = callerContext;

    const method = (request.method || 'POST').toUpperCase();
    const body = request.body || {};
    const prompt = typeof body.prompt === 'string' ? body.prompt : typeof body.query === 'string' ? body.query : '';

    // For GET requests (e.g. GET /keleme/documents), classify as Public unless a query is provided
    const classification = this.queryClassifier.classifyQuery(
      method === 'GET' ? '' : prompt,
      callerContext.actorCode,
      callerContext.userId,
    );

    if (!classification.isAuthorizedForCaller) {
      throw new ForbiddenException(
        classification.rejectionReason || 'Access to this knowledge scope is restricted (SC-25).',
      );
    }

    request.kelemeClassification = classification;
    return true;
  }

  private async resolveSession(request: any): Promise<SmisSession | undefined> {
    if (request.userSession) {
      return request.userSession as SmisSession;
    }
    if (!this.sessionService) return undefined;

    let token: string | undefined;
    if (request.signedCookies?.[SESSION_COOKIE_NAME]) {
      token = request.signedCookies[SESSION_COOKIE_NAME];
    } else if (request.cookies?.[SESSION_COOKIE_NAME]) {
      token = request.cookies[SESSION_COOKIE_NAME];
    } else if (typeof request.headers?.authorization === 'string' && request.headers.authorization.startsWith('Bearer ')) {
      token = request.headers.authorization.slice(7).trim();
    }

    if (!token) return undefined;

    try {
      const session = await this.sessionService.getSession(token);
      if (session.accountStatus && session.accountStatus !== 'Active') {
        throw new ForbiddenException('User account is not in an active state.');
      }
      if (session.restricted) {
        throw new ForbiddenException('Your account is restricted by a decision of the school.');
      }
      if (session.mustChangePassword) {
        throw new ForbiddenException('Mandatory password change required before accessing Keleme AI.');
      }
      if (session.mfaVerified === false) {
        throw new ForbiddenException('Multi-factor authentication verification required.');
      }
      return session;
    } catch (err) {
      if (err instanceof ForbiddenException) {
        throw err;
      }
      return undefined;
    }
  }

  async deriveCallerContext(identity?: any): Promise<KelemeCallerContext> {
    if (!identity) {
      return {
        actorCode: 'ACT-PUBLIC',
        roles: [],
        allowedScopes: ['Public', 'All'],
        isAnonymous: true,
      };
    }

    let actor: string = identity.actorCode || identity.role || 'ACT-PUBLIC';
    let roles: string[] =
      Array.isArray(identity.roles) && identity.roles.length > 0
        ? Array.from(new Set(identity.roles.map(String)))
        : actor !== 'ACT-PUBLIC' && actor !== ActorCode.ACT_13
          ? [actor]
          : actor === ActorCode.ACT_13
            ? [ActorCode.ACT_13]
            : [];

    let studentId: string | undefined = identity.studentId;
    let linkedChildIds: string[] = Array.isArray(identity.linkedChildIds) ? identity.linkedChildIds : [];
    let linkedChildren: KelemeGuardianChildLink[] = Array.isArray(identity.linkedChildren) ? identity.linkedChildren : [];
    let employeeId: string | undefined = identity.employeeId;
    let departmentId: string | undefined = identity.departmentId;
    let gradeId: string | undefined = identity.gradeId;

    // Hydrate verified student/guardian links & active leadership appointments from PostgreSQL
    if (this.prisma && identity.personId) {
      try {
        const readsStudent =
          (roles.includes(ActorCode.ACT_11) || actor === ActorCode.ACT_11) && !studentId && (this.prisma as any).student?.findUnique;
        const readsGuardian =
          (roles.includes(ActorCode.ACT_12) || actor === ActorCode.ACT_12) && linkedChildIds.length === 0 && (this.prisma as any).guardian?.findUnique;
        const readsEmployee = (this.prisma as any).employee?.findUnique;
        const now = new Date();
        const [student, guardian, emp] = await Promise.all([
          readsStudent
            ? this.prisma.student.findUnique({
                where: { personId: identity.personId },
                select: { id: true },
              })
            : null,
          readsGuardian
            ? this.prisma.guardian.findUnique({
                where: { personId: identity.personId },
                include: {
                  parentStudentLinks: {
                    where: { verificationStatus: 'Verified', isActive: true },
                    select: {
                      studentId: true,
                      academicAccess: true,
                      financialAccess: true,
                      notificationAccess: true,
                    },
                  },
                },
              })
            : null,
          readsEmployee
            ? this.prisma.employee.findUnique({
                where: { personId: identity.personId },
                select: {
                  id: true,
                  departmentId: true,
                  appointments: {
                    where: {
                      status: 'Active',
                      startDate: { lte: now },
                      endDate: { gte: now },
                    },
                    select: { appointmentType: true, departmentId: true, gradeId: true },
                  },
                },
              })
            : null,
        ]);
        if (readsStudent) studentId = student?.id;
        if (readsGuardian) {
          const links = guardian?.parentStudentLinks ?? [];
          linkedChildIds = links.map((sg: any) => sg.studentId);
          linkedChildren = links.map((sg: any) => ({
            studentId: sg.studentId,
            academicAccess: sg.academicAccess !== false,
            financialAccess: sg.financialAccess !== false,
            notificationAccess: sg.notificationAccess !== false,
          }));
        }
        if (readsEmployee) {
          if (emp) {
            employeeId = emp.id;
            const hasDeptAppt = emp.appointments.find((a: any) => a.appointmentType === 'DepartmentHead');
            const hasGradeAppt = emp.appointments.find((a: any) => a.appointmentType === 'HeadOfGrade');
            departmentId = hasDeptAppt?.departmentId ?? emp.departmentId ?? undefined;
            gradeId = hasGradeAppt?.gradeId ?? undefined;

            // Strip ACT-09 / ACT-10 if employee does not hold an active non-expired appointment
            if (!hasDeptAppt) {
              roles = roles.filter((r) => r !== ActorCode.ACT_09);
              if (actor === ActorCode.ACT_09) actor = roles[0] || ActorCode.ACT_08;
            }
            if (!hasGradeAppt) {
              roles = roles.filter((r) => r !== ActorCode.ACT_10);
              if (actor === ActorCode.ACT_10) actor = roles[0] || ActorCode.ACT_08;
            }
          }
        }
      } catch (err) {
        this.logger.warn(`Unable to hydrate Keleme caller links/appointments: ${err}`);
      }
    }

    const allowedScopes = new Set<string>(['Public', 'All']);
    if (roles.includes(ActorCode.ACT_11) || actor === ActorCode.ACT_11 || actor === 'ACT-11') {
      allowedScopes.add('Student');
    }
    if (roles.includes(ActorCode.ACT_12) || actor === ActorCode.ACT_12 || actor === 'ACT-12') {
      allowedScopes.add('Parent');
    }
    if (roles.some((r) => STAFF_ACTOR_CODES.has(r)) || STAFF_ACTOR_CODES.has(actor)) {
      allowedScopes.add('Staff');
    }

    return {
      userId: identity.userId || identity.id,
      personId: identity.personId,
      email: typeof identity.email === 'string' ? identity.email : undefined,
      actorCode: actor,
      roles,
      permissions: Array.isArray(identity.permissions) ? identity.permissions.map(String) : undefined,
      allowedScopes: Array.from(allowedScopes),
      studentId,
      linkedChildIds,
      linkedChildren: linkedChildren.length > 0 ? linkedChildren : undefined,
      employeeId,
      departmentId,
      gradeId,
      isAnonymous: actor === 'ACT-PUBLIC' || actor === ActorCode.ACT_13,
    };
  }
}
