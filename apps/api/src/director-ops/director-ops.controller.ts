import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { DirectorOpsService } from './director-ops.service.js';
import { DirectorMarksService } from '../examinations/director-marks.service.js';
import type { DisciplinaryStatus } from '../governance/disciplinary-case.service.js';

@Controller('director')
@UseGuards(SmisAuthzGuard)
@RequireActor(ActorCode.ACT_03)
export class DirectorOpsController {
  constructor(
    private readonly directorOps: DirectorOpsService,
    private readonly directorMarks: DirectorMarksService,
  ) { }

  /** Mark sheets a Department Head or Head of Grade may not decide because the marks are their own (IC-05). */
  @Get('marks')
  getMarks() {
    return this.directorMarks.list();
  }

  @Get('marks/count')
  countMarks() {
    return this.directorMarks.count();
  }

  @Post('marks')
  reviewMarks(
    @Body() body: { markSubmissionId: string; decision: 'Approved' | 'Returned'; comments?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return this.directorMarks.review(body, session.userId);
  }

  @Get('overview')
  getOverview(
    @CurrentSession() session: SmisSession,
    @Query('academicYearId') academicYearId?: string,
  ) {
    return this.directorOps.getExecutiveOverview(session, academicYearId);
  }

  @Get('analytics')
  getAnalytics(@Query('academicYearId') academicYearId?: string) {
    return this.directorOps.getAnalytics(academicYearId);
  }

  @Get('appeals')
  getAppeals() {
    return this.directorOps.listAppealsAndApprovals();
  }

  @Post('appeals/hiring/:id')
  decideHiring(
    @Param('id') id: string,
    @Body() body: { decision: 'Approved' | 'Rejected'; reason?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return this.directorOps.reviewHiringDecision(id, body, session);
  }

  @Post('appeals/corrections/:id')
  decideCorrection(
    @Param('id') id: string,
    @Body() body: { decision: 'Approved' | 'Rejected'; reviewReason?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return this.directorOps.reviewCorrection(id, body, session);
  }

  @Post('appeals/corrections/:id/publish')
  publishCorrection(@Param('id') id: string, @CurrentSession() session: SmisSession) {
    return this.directorOps.publishCorrection(id, session);
  }

  @Post('appeals/restrictions/:reviewId')
  decideRestrictionAppeal(
    @Param('reviewId') reviewId: string,
    @Body() body: { outcome: 'Upheld' | 'Restored'; decisionNotes?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return this.directorOps.reviewRestrictionAppeal(reviewId, body, session);
  }

  @Post('appeals/disciplinary/:id')
  transitionDisciplinary(
    @Param('id') id: string,
    @Body() body: { newStatus: DisciplinaryStatus; notes?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return this.directorOps.transitionDisciplinaryCase(id, body, session);
  }

  @Get('appointments')
  getAppointments() {
    return this.directorOps.listAppointmentsWorkbench();
  }

  @Post('appointments')
  createAppointment(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.directorOps.createAppointment(body, session);
  }

  @Post('appointments/:id/activate')
  activateAppointment(@Param('id') id: string, @CurrentSession() session: SmisSession) {
    return this.directorOps.activateAppointment(id, session);
  }

  @Post('appointments/:id/end')
  endAppointment(
    @Param('id') id: string,
    @Body() body: { reason: string },
    @CurrentSession() session: SmisSession,
  ) {
    return this.directorOps.endAppointment(id, body.reason, session);
  }

  @Get('curriculum')
  getCurriculum() {
    return this.directorOps.getCurriculumGovernance();
  }

  @Put('curriculum/policies')
  updateCurriculumPolicies(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.directorOps.updateAcademicPolicies(body, session);
  }

  @Get('faculty')
  getFaculty() {
    return this.directorOps.listFacultyGovernance();
  }

  @Get('circulars')
  getCirculars(@Query('audienceScope') audienceScope?: string) {
    return this.directorOps.listCirculars(audienceScope);
  }

  @Post('circulars')
  createCircular(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.directorOps.createCircular(body, session);
  }

  @Post('circulars/:id/publish')
  publishCircular(@Param('id') id: string, @CurrentSession() session: SmisSession) {
    return this.directorOps.publishCircular(id, session);
  }

  @Post('circulars/:id/withdraw')
  withdrawCircular(@Param('id') id: string, @CurrentSession() session: SmisSession) {
    return this.directorOps.withdrawCircular(id, session);
  }

  @Get('requests')
  getRequests() {
    return this.directorOps.listStrategicRequests();
  }

  @Post('requests/:id')
  handleRequest(
    @Param('id') id: string,
    @Body() body: { action: 'assign' | 'comment' | 'resolve' | 'close'; message?: string; ownerUserId?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return this.directorOps.respondOrResolveRequest(id, body, session);
  }

  @Get('profile')
  getProfile(@CurrentSession() session: SmisSession) {
    return this.directorOps.getProfile(session);
  }

  @Put('profile')
  updateProfile(@Body() body: { phone?: string; officeLocation?: string }, @CurrentSession() session: SmisSession) {
    return this.directorOps.updateProfileContact(body, session);
  }
}
