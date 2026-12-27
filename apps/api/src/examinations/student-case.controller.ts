import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ActorCode, Errors } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { StudentCaseService, type OpenLeavingCaseInput } from './student-case.service.js';

/** Transfers, withdrawals and graduations: verified by the Registrar; approved by them or the Director, by school policy. */
@Controller('student-cases')
@UseGuards(SmisAuthzGuard)
export class StudentCaseController {
  constructor(private readonly cases: StudentCaseService) {}

  @Get()
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async list(@Query('status') status?: string, @Query('kind') kind?: string, @Query('page') page?: string) {
    return { success: true, data: await this.cases.list({ status, kind, page }) };
  }

  @Post('leaving')
  @RequireActor(ActorCode.ACT_04)
  async openLeaving(@Body() body: OpenLeavingCaseInput, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.cases.openLeaving(body, session) };
  }

  @Post('graduation')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04)
  async openGraduations(@Body() body: { decisionIds: string[]; notes?: string; graduationDate?: string; finalize?: boolean }, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.cases.openGraduations(body, session) };
  }

  @Post(':id/decision')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_03, ActorCode.ACT_04)
  async decide(@Param('id', ParseUUIDPipe) id: string, @Body() body: { outcome?: string; note?: string }, @CurrentSession() session: SmisSession) {
    if (body?.outcome !== 'Approved' && body?.outcome !== 'Rejected') throw Errors.validation("outcome must be 'Approved' or 'Rejected'.");
    return { success: true, data: await this.cases.decide(id, body.outcome, body.note, session) };
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04)
  async cancel(@Param('id', ParseUUIDPipe) id: string, @Body() body: { note?: string }, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.cases.decide(id, 'Cancelled', body?.note, session) };
  }
}
