import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { AcademicProgressionService } from './academic-progression.service.js';

@Controller('progression')
@UseGuards(SmisAuthzGuard)
export class AcademicProgressionController {
  constructor(private readonly progression: AcademicProgressionService) {}

  @Get('workspace')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async getWorkspace(
    @Query('academicYearId') academicYearId?: string,
    @Query('gradeId') gradeId?: string,
    @Query('sectionId') sectionId?: string,
    @Query('q') q?: string,
  ) {
    return {
      success: true,
      data: await this.progression.getProgressionWorkspace({ academicYearId, gradeId, sectionId, q }),
    };
  }

  @Post('evaluate')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async evaluateGradeYear(
    @Body() body: { academicYearId: string; gradeId: string },
    @CurrentSession() session: SmisSession,
  ) {
    return {
      success: true,
      data: await this.progression.evaluateAcademicYearGrade(body?.academicYearId, body?.gradeId, session.userId),
    };
  }

  @Get('decisions/:decisionId')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async getDecision(@Param('decisionId', ParseUUIDPipe) decisionId: string) {
    return { success: true, data: await this.progression.getDecisionDetail(decisionId) };
  }

  @Post('decisions/:decisionId/promote')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async promoteStudent(
    @Param('decisionId', ParseUUIDPipe) decisionId: string,
    @Body() body: { targetAcademicYearId?: string; targetGradeId?: string; targetSectionId?: string; targetStreamId?: string; notes?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return {
      success: true,
      data: await this.progression.confirmPromotion(decisionId, body ?? {}, {
        userId: session.userId,
        actorCode: session.actorCode,
      }),
    };
  }

  @Post('decisions/:decisionId/repeat')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async repeatStudent(
    @Param('decisionId', ParseUUIDPipe) decisionId: string,
    @Body() body: { targetAcademicYearId?: string; targetSectionId?: string; targetStreamId?: string; notes?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return {
      success: true,
      data: await this.progression.confirmRepeating(decisionId, body ?? {}, {
        userId: session.userId,
        actorCode: session.actorCode,
      }),
    };
  }

  @Post('decisions/:decisionId/supplementary/authorize')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async authorizeSupplementary(
    @Param('decisionId', ParseUUIDPipe) decisionId: string,
    @Body() body: { subjectIds: string[]; examDate?: string; remarks?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return {
      success: true,
      data: await this.progression.authorizeSupplementaryExam(decisionId, body, {
        userId: session.userId,
        actorCode: session.actorCode,
      }),
    };
  }

  @Post('supplementary/:recordId/score')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async recordSupplementaryScore(
    @Param('recordId', ParseUUIDPipe) recordId: string,
    @Body() body: { score: number; examDate?: string; remarks?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return {
      success: true,
      data: await this.progression.recordSupplementaryScore(recordId, body, {
        userId: session.userId,
        actorCode: session.actorCode,
      }),
    };
  }

  @Post('decisions/:decisionId/supplementary/evaluate')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async evaluateSupplementary(
    @Param('decisionId', ParseUUIDPipe) decisionId: string,
    @CurrentSession() session: SmisSession,
  ) {
    return {
      success: true,
      data: await this.progression.evaluateSupplementaryDecision(decisionId, {
        userId: session.userId,
        actorCode: session.actorCode,
      }),
    };
  }

  @Get('student/me')
  @RequireActor(
    ActorCode.ACT_11,
    ActorCode.ACT_12,
    ActorCode.ACT_04,
    ActorCode.ACT_03,
    ActorCode.ACT_02,
    ActorCode.ACT_01,
  )
  async getStudentDecision(
    @CurrentSession() session: SmisSession,
    @Query('studentId') studentId?: string,
    @Query('academicYearId') academicYearId?: string,
  ) {
    return {
      success: true,
      data: await this.progression.getStudentProgression(session, studentId, academicYearId),
    };
  }
}
