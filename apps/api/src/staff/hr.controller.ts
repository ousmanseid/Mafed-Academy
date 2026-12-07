import {
  Body,
  Controller,
  Get,
  Optional,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { HrWorkflowService } from './hr-workflow.service.js';
import { StaffProfileService } from './staff-profile.service.js';

@Controller('hr')
@UseGuards(SmisAuthzGuard)
export class HrController {
  constructor(
    private readonly hr: HrWorkflowService,
    @Optional() private readonly staffProfile?: StaffProfileService,
  ) {}

  @Get('overview')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03, ActorCode.ACT_02)
  async getOverview() {
    return await this.hr.getOverview();
  }

  @Get('subjects')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03, ActorCode.ACT_02)
  async listSubjects() {
    return await this.hr.listSubjects();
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

  @Put('vacancies/:id')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03)
  async updateVacancy(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.updateVacancy(id, body, session.userId, session.actorCode);
  }

  @Post('vacancies/:id/publish')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03)
  async publishVacancy(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.publishVacancy(id, session.userId, session.actorCode);
  }

  @Post('vacancies/:id/close')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03)
  async closeVacancy(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.closeVacancy(id, session.userId, session.actorCode);
  }

  @Get('vacancies/:id/applicants')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03)
  async getVacancyApplicants(@Param('id', ParseUUIDPipe) id: string) {
    return await this.hr.getVacancyApplicants(id);
  }

  @Get('candidates')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03, ActorCode.ACT_02)
  async getHrCandidates() {
    return await this.hr.listHrCandidates();
  }

  @Post('candidates')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03, ActorCode.ACT_02)
  async postHrCandidate(@Body() body: any, @CurrentSession() session: SmisSession) {
    return await this.hr.registerCandidateManually(body, session.userId, session.actorCode);
  }

  @Get('applications')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03)
  async listApplications(
    @Query('vacancyId') vacancyId?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('submittedFrom') submittedFrom?: string,
    @Query('submittedTo') submittedTo?: string,
  ) {
    return await this.hr.listApplications({
      vacancyId,
      status,
      search,
      submittedFrom,
      submittedTo,
    });
  }

  @Get('applications/:id')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03)
  async getApplicationDetail(@Param('id', ParseUUIDPipe) id: string) {
    return await this.hr.getApplicationDetail(id);
  }

  @Post('applications/:id/status')
  @RequireActor(ActorCode.ACT_06)
  async updateApplicationStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.updateApplicationStatus(id, body ?? {}, session.userId, session.actorCode);
  }

  @Post('applications/:id/communicate')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03)
  async communicateWithApplicant(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.communicateWithApplicant(
      id,
      body ?? {},
      session.userId,
      session.actorCode,
    );
  }

  @Post('applications/:id/resend-notification')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03)
  async resendNotification(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.resendApplicantNotification(
      id,
      body ?? {},
      session.userId,
      session.actorCode,
    );
  }

  @Post('applications/:id/review')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03)
  async reviewApplication(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.reviewApplication(id, body ?? {}, session.userId, session.actorCode);
  }

  @Post('applications/:id/shortlist')
  @RequireActor(ActorCode.ACT_06)
  async shortlist(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.shortlistApplication(id, session.userId, session.actorCode, body?.comment);
  }

  @Post('applications/:id/reject')
  @RequireActor(ActorCode.ACT_06)
  async reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.rejectApplication(id, body, session.userId, session.actorCode);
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

  @Put('interviews/:interviewId')
  @RequireActor(ActorCode.ACT_06)
  async rescheduleInterview(
    @Param('interviewId', ParseUUIDPipe) interviewId: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.rescheduleInterview(interviewId, body, session.userId, session.actorCode);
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

  @Post('applications/:id/recommend')
  @RequireActor(ActorCode.ACT_06)
  async recommendForHiring(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.recommendForHiring(id, body ?? {}, session.userId, session.actorCode);
  }

  @Post('applications/:id/submit-director')
  @RequireActor(ActorCode.ACT_06)
  async submitToDirector(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.submitToDirector(id, session.userId, session.actorCode, body?.comment);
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

  @Post('applications/:id/issue-offer')
  @RequireActor(ActorCode.ACT_06)
  async issueOffer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.issueEmploymentOffer(id, body, session.userId, session.actorCode);
  }

  @Post('applications/:id/onboard')
  @RequireActor(ActorCode.ACT_06)
  async onboardCandidate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.onboardHiredCandidate(id, body ?? {}, session.userId, session.actorCode);
  }

  @Post('applications/:id/resend-contract')
  @RequireActor(ActorCode.ACT_06)
  async resendContract(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.resendContractOffer(id, session.userId, session.actorCode);
  }

  @Post('applications/:id/close')
  @RequireActor(ActorCode.ACT_06)
  async closeApplication(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.hr.closeApplication(id, body?.comment, session.userId, session.actorCode);
  }

  @Get('hiring-docket')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03)
  async listHiringDocket() {
    return await this.hr.listHiringDocket();
  }

  @Get('employees/:id')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03, ActorCode.ACT_02)
  async getEmployeeDossier(@Param('id', ParseUUIDPipe) id: string) {
    return await this.staffProfile!.getEmployee(id);
  }

  @Put('employees/:id')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_02)
  async updateEmployeeDossier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.staffProfile!.updateEmployee(id, body, session.userId);
  }

  @Post('teachers/existing')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03)
  async registerExistingTeacher(@Body() body: any, @CurrentSession() session: SmisSession) {
    return await this.staffProfile!.registerExistingTeacher(
      body,
      session.userId,
      session.actorCode,
    );
  }

  @Post('employees/:id/resend-activation')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_02)
  async resendActivation(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.staffProfile!.resendActivationInvite(
      id,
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
