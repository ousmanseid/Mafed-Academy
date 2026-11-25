import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { OperationsPortalService } from './operations-portal.service.js';

@Controller()
@UseGuards(SmisAuthzGuard)
export class OperationsPortalController {
  constructor(private readonly ops: OperationsPortalService) {}

  @Get('admin/facilities')
  @RequireActor(ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_03)
  getFacilities() {
    return this.ops.listFacilities();
  }

  @Post('admin/facilities')
  @RequireActor(ActorCode.ACT_02, ActorCode.ACT_01)
  createFacility(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.ops.createFacility(body, { userId: session.userId, actorCode: session.actorCode });
  }

  @Get('hr/candidates')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03, ActorCode.ACT_02)
  getHrCandidates() {
    return this.ops.listHrCandidates();
  }

  @Post('hr/candidates')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03, ActorCode.ACT_02)
  postHrCandidate(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.ops.createVacancyOrCandidate(body, { userId: session.userId, actorCode: session.actorCode });
  }

  @Get('hr/leaves')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03, ActorCode.ACT_02)
  getHrLeaves() {
    return this.ops.listHrLeaves();
  }

  @Post('hr/leaves')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03, ActorCode.ACT_02)
  postHrLeave(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.ops.handleHrLeave(body, { userId: session.userId, actorCode: session.actorCode });
  }

  @Get('teacher/assignments')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10, ActorCode.ACT_03)
  getTeacherAssignments(@CurrentSession() session: SmisSession) {
    return this.ops.listTeacherAssignments(session);
  }

  @Post('teacher/assignments')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09)
  createTeacherAssignment(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.ops.createTeacherAssignment(body, session);
  }

  @Get('depthead/lesson-reviews')
  @RequireActor(ActorCode.ACT_09, ActorCode.ACT_03, ActorCode.ACT_02)
  getLessonReviews() {
    return this.ops.listLessonReviews();
  }

  @Post('depthead/lesson-reviews')
  @RequireActor(ActorCode.ACT_09, ActorCode.ACT_03)
  postLessonReview(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.ops.createOrReviewLessonPlan(body, { userId: session.userId, actorCode: session.actorCode });
  }

  @Get('gradehead/houses')
  @RequireActor(ActorCode.ACT_10, ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_02)
  getGradeHeadHouses() {
    return this.ops.listGradeHeadHouses();
  }

  @Post('gradehead/houses')
  @RequireActor(ActorCode.ACT_10, ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_02)
  createGradeHeadHouse(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.ops.createGradeSection(body, { userId: session.userId, actorCode: session.actorCode });
  }

  @Get('itsupport/tickets')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01, ActorCode.ACT_02)
  getItTickets() {
    return this.ops.listSupportTickets();
  }

  @Post('itsupport/tickets')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_08, ActorCode.ACT_04)
  postItTicket(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.ops.createOrUpdateSupportTicket(body, session);
  }

  @Get('itsupport/workstations')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  getWorkstations() {
    return this.ops.listWorkstations();
  }

  @Post('itsupport/workstations')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  registerWorkstation(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.ops.registerWorkstation(body, session);
  }

  @Get('itsupport/passwords')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  getItPasswords() {
    return this.ops.listRecoverableAccountsForItSupport();
  }

  @Post('itsupport/passwords')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  issueItRecovery(
    @Body() body: { userId: string },
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    return this.ops.issueItRecoveryLink(body.userId, session, req.ip);
  }

  @Get('finance/payments')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01, ActorCode.ACT_16)
  async getFinancePayments() {
    const res = await this.ops.listFinancePaymentsAndRefunds();
    return { success: true, data: res.payments };
  }

  @Get('finance/refunds')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01, ActorCode.ACT_16)
  async getFinanceRefunds() {
    const res = await this.ops.listFinancePaymentsAndRefunds();
    return { success: true, data: res.refunds };
  }

  @Get('staff/appointments')
  @RequireActor(ActorCode.ACT_03, ActorCode.ACT_06, ActorCode.ACT_02, ActorCode.ACT_01)
  getStaffAppointments() {
    return this.ops.listStaffAppointments();
  }

  @Get('examinations/marks')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10, ActorCode.ACT_04, ActorCode.ACT_03)
  getExamMarks() {
    return this.ops.listMarksAndSubmissions();
  }

  @Get('examinations/marks/submissions')
  @RequireActor(ActorCode.ACT_09, ActorCode.ACT_10, ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_08)
  getExamSubmissions() {
    return this.ops.listMarksAndSubmissions();
  }

  @Get('students')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  listStudents() {
    return this.ops.listStudentsDirectory();
  }
}
