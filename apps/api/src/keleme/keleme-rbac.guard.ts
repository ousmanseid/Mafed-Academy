import { Injectable, CanActivate, ExecutionContext, ForbiddenException, Optional, Logger } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { QueryClassifierService } from './query-classifier.service.js';
import { SessionService, type SmisSession } from '../auth/session.service.js';
import { SESSION_COOKIE_NAME } from '../auth/guards/smis-authz.guard.js';
import { PrismaService } from '../database/prisma.service.js';

export interface KelemeCallerContext {
  userId?: string;
  actorCode: ActorCode | string;
  roles?: string[];
  allowedScopes: string[];
  studentId?: string;
  linkedChildIds?: string[];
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
  ActorCode.ACT_16,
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
      return await this.sessionService.getSession(token);
    } catch {
      // Invalid or expired session token falls back strictly to anonymous Public visitor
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

    const actor: string = identity.actorCode || identity.role || 'ACT-PUBLIC';
    const roles: string[] = Array.isArray(identity.roles) && identity.roles.length > 0
      ? identity.roles
      : actor !== 'ACT-PUBLIC'
        ? [actor]
        : [];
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

    let studentId: string | undefined = identity.studentId;
    let linkedChildIds: string[] = Array.isArray(identity.linkedChildIds) ? identity.linkedChildIds : [];

    // Hydrate verified student/guardian scope from PostgreSQL when personId is present
    if (this.prisma && identity.personId) {
      try {
        if (allowedScopes.has('Student') && !studentId && (this.prisma as any).student?.findUnique) {
          const student = await this.prisma.student.findUnique({
            where: { personId: identity.personId },
            select: { id: true },
          });
          studentId = student?.id;
        }
        if (allowedScopes.has('Parent') && linkedChildIds.length === 0 && (this.prisma as any).guardian?.findUnique) {
          const guardian = await this.prisma.guardian.findUnique({
            where: { personId: identity.personId },
            include: { parentStudentLinks: { select: { studentId: true } } },
          });
          linkedChildIds = guardian?.parentStudentLinks?.map((sg: { studentId: string }) => sg.studentId) ?? [];
        }
      } catch (err) {
        this.logger.warn(`Unable to hydrate Keleme caller student/guardian links: ${err}`);
      }
    }

    return {
      userId: identity.userId || identity.id,
      actorCode: actor,
      roles,
      allowedScopes: Array.from(allowedScopes),
      studentId,
      linkedChildIds,
      isAnonymous: actor === 'ACT-PUBLIC',
    };
  }
}
