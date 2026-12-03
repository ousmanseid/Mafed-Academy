import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { SystemConfigService } from '../config/system-config.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface ScheduleAssessmentDto {
  applicationId: string;
  assessmentType: 'WrittenExam' | 'OralInterview' | 'PlacementTest';
  scheduledAt: Date;
  venue: string;
}

export interface AssessmentResult {
  applicationId: string;
  score: number;
  isPassed: boolean;
  notes?: string;
}

/**
 * Enterprise Entrance Assessment & Interview Scheduling Service
 * Source Authority: UC-07, BR-034
 *
 * Rules:
 * - Scores bounded between 0.00 and 100.00
 * - Passing threshold dynamically configured (BR-034)
 */
@Injectable()
export class EntranceAssessmentService {
  private readonly logger = new Logger(EntranceAssessmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly config: SystemConfigService,
  ) {}

  /**
   * Schedules an entrance assessment or interview (UC-07)
   */
  async scheduleAssessment(
    dto: ScheduleAssessmentDto,
    schedulerUserId: string,
  ): Promise<{ applicationId: string; scheduledAt: Date; venue: string }> {
    const application = await this.prisma.application.findUnique({
      where: { id: dto.applicationId },
    });

    if (!application) {
      throw Errors.notFound('Application not found.');
    }

    if (dto.scheduledAt < new Date()) {
      throw Errors.validation('Scheduled assessment date cannot be in the past.');
    }

    await this.audit.log({
      entityType: 'Application',
      entityId: dto.applicationId,
      action: 'UPDATE',
      actorCode: ActorCode.ACT_04,
      afterState: {
        assessmentScheduledAt: dto.scheduledAt,
        assessmentType: dto.assessmentType,
        venue: dto.venue,
      },
    });

    this.logger.log(`Assessment scheduled for app ${dto.applicationId} at ${dto.scheduledAt}`);
    return {
      applicationId: dto.applicationId,
      scheduledAt: dto.scheduledAt,
      venue: dto.venue,
    };
  }

  /**
   * Records entrance assessment score and evaluates passing status dynamically (BR-034)
   */
  async recordScore(params: {
    applicationId: string;
    score: number;
    notes?: string;
    evaluatorUserId: string;
  }): Promise<AssessmentResult> {
    if (params.score < 0 || params.score > 100) {
      throw Errors.validation('Assessment score must be between 0 and 100.');
    }

    const application = await this.prisma.application.findUnique({
      where: { id: params.applicationId },
    });

    if (!application) {
      throw Errors.notFound('Application not found.');
    }

    // Dynamic passing threshold from configuration (BR-034)
    const passThreshold = await this.config.getNumber('PASSING_SCORE_PERCENTAGE', 50);
    const isPassed = params.score >= passThreshold;

    await this.prisma.application.update({
      where: { id: params.applicationId },
      data: {
        personalInfoJson: {
          ...((application.personalInfoJson as Record<string, unknown>) || {}),
          entranceAssessment: {
            score: params.score,
            isPassed,
            passThreshold,
            notes: params.notes?.trim() || null,
            recordedAt: new Date().toISOString(),
            evaluatorUserId: params.evaluatorUserId,
          },
        },
      },
    });

    await this.audit.log({
      entityType: 'Application',
      entityId: params.applicationId,
      action: 'UPDATE',
      actorCode: ActorCode.ACT_04,
      afterState: {
        assessmentScore: params.score,
        isPassed,
        passThreshold,
        notes: params.notes,
      },
    });

    this.logger.log(
      `Assessment score recorded for app ${params.applicationId}: ${params.score}/100 (Passed: ${isPassed})`,
    );

    return {
      applicationId: params.applicationId,
      score: params.score,
      isPassed,
      notes: params.notes,
    };
  }
}
