import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { HrWorkflowService } from './hr-workflow.service.js';

@Controller('hr')
@UseGuards(SmisAuthzGuard)
export class HrController {
  constructor(private readonly hr: HrWorkflowService) {}

  @Get('overview')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03, ActorCode.ACT_02)
  async getOverview() {
    return await this.hr.getOverview();
  }

  @Post('documents/upload')
  @RequireActor(
    ActorCode.ACT_06,
    ActorCode.ACT_03,
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
  )
  async uploadDocument(@Body() body: any, @CurrentSession() session: SmisSession) {
    return await this.hr.uploadHrDocument(body, session.userId, session.actorCode);
  }

  @Get('vacancies')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03)
  async listVacancies() {
    return await this.hr.listVacancies();
  }

  @Post('vacancies')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03)
  async createVacancy(@Body() body: any, @CurrentSession() session: SmisSession) {
    return await this.hr.createVacancy(body, session.userId, session.actorCode);
  }

  @Post('vacancies/:id/close')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03)
  async closeVacancy(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.closeVacancy(id, session.userId, session.actorCode);
  }

  @Get('hiring-docket')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03)
  async listHiringDocket() {
    return await this.hr.listHiringDocket();
  }

  @Post('applications/:id/shortlist')
  @RequireActor(ActorCode.ACT_06)
  async shortlist(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.shortlistApplication(id, session.userId, session.actorCode);
  }

  @Post('applications/:id/interviews')
  @RequireActor(ActorCode.ACT_06)
  async scheduleInterview(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.scheduleInterview(id, body, session.userId, session.actorCode);
  }

  @Post('interviews/:interviewId/evaluations')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03, ActorCode.ACT_09)
  async recordEvaluation(
    @Param('interviewId', ParseUUIDPipe) interviewId: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.recordEvaluation(interviewId, body, session.userId, session.actorCode);
  }

  @Post('applications/:id/submit-director')
  @RequireActor(ActorCode.ACT_06)
  async submitToDirector(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.submitToDirector(id, session.userId, session.actorCode);
  }

  /**
   * BR-021: Exclusive School Director (ACT-03) Final Hiring Approval Gate
   */
  @Post('applications/:id/director-decision')
  @RequireActor(ActorCode.ACT_03)
  async directorDecision(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.recordDirectorHiringDecision(
      id,
      body,
      session.userId,
      session.actorCode,
    );
  }

  @Post('leaves/:id/decision')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03)
  async leaveDecision(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.decideLeave(id, body, session.userId, session.actorCode);
  }

  @Get('credentials')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03)
  async listCredentials() {
    return await this.hr.listCredentials();
  }

  @Post('credentials')
  @RequireActor(ActorCode.ACT_06)
  async createCredential(@Body() body: any, @CurrentSession() session: SmisSession) {
    return await this.hr.createCredential(body, session.userId, session.actorCode);
  }

  @Post('credentials/:id/verify')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03)
  async verifyCredential(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.verifyCredential(id, body ?? {}, session.userId, session.actorCode);
  }
}
