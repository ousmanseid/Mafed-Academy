import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { ActorCode, SmisError, ErrorCode } from '@mafed/shared';
import { QueryClassifierService } from './query-classifier.service.js';

export interface KelemeCallerContext {
  userId?: string;
  actorCode: ActorCode | string;
  allowedScopes: string[];
  studentId?: string;
  linkedChildIds?: string[];
  isAnonymous: boolean;
}

@Injectable()
export class KelemeRbacGuard implements CanActivate {
  constructor(private readonly queryClassifier: QueryClassifierService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user;
    const body = request.body || {};
    const prompt = body.prompt || body.query || '';

    // Build caller context
    const callerContext = this.deriveCallerContext(user);
    request.kelemeContext = callerContext;

    // Run classification
    const classification = this.queryClassifier.classifyQuery(
      prompt,
      callerContext.actorCode,
      callerContext.userId
    );

    if (!classification.isAuthorizedForCaller) {
      throw new ForbiddenException(
        classification.rejectionReason || 'Access to this knowledge scope is restricted (SC-25).'
      );
    }

    request.kelemeClassification = classification;
    return true;
  }

  deriveCallerContext(user?: any): KelemeCallerContext {
    if (!user) {
      return {
        actorCode: 'ACT-PUBLIC',
        allowedScopes: ['Public', 'All'],
        isAnonymous: true,
      };
    }

    const actor = user.actorCode || user.role || 'ACT-PUBLIC';
    const allowedScopes = ['Public', 'All'];

    if (actor === ActorCode.ACT_11 || actor === 'ACT-11') {
      allowedScopes.push('Student');
    } else if (actor === ActorCode.ACT_12 || actor === 'ACT-12') {
      allowedScopes.push('Parent');
    } else if (
      [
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
      ].includes(actor)
    ) {
      allowedScopes.push('Staff');
    }

    return {
      userId: user.id || user.userId,
      actorCode: actor,
      allowedScopes,
      studentId: user.studentId,
      linkedChildIds: user.linkedChildIds || [],
      isAnonymous: false,
    };
  }
}
