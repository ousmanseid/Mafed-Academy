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

  // School-wide mark listings (including unapproved drafts): Registrar office and Director only.
  // Department Heads and Heads of Grade use their department/grade-scoped review queues.
  @Get('examinations/marks')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03)
  getExamMarks() {
    return this.ops.listMarksAndSubmissions();
  }

  @Get('examinations/marks/submissions')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03)
  getExamSubmissions() {
    return this.ops.listMarksAndSubmissions();
  }

  // Whole-school directory with contact details: registrar office and leadership only (least privilege).
  @Get('students')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02)
  listStudents() {
    return this.ops.listStudentsDirectory();
  }
}
