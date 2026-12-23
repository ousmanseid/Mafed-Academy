import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { PreliminaryResultsService } from './preliminary-results.service.js';

/**
 * Preliminary results and result complaints. Students read their saved (not yet official) marks and question
 * them; guardians read them; the assigned teacher answers the complaints.
 */
@Controller('results')
@UseGuards(SmisAuthzGuard)
export class PreliminaryResultsController {
  constructor(private readonly preliminary: PreliminaryResultsService) {}

  @Get('preliminary/me')
  @RequireActor(ActorCode.ACT_11, ActorCode.ACT_12)
  async mine(@CurrentSession() session: SmisSession, @Query('studentId') studentId?: string) {
    return { success: true, data: await this.preliminary.getPreliminaryResults(session, studentId) };
  }

  @Post('complaints')
  @RequireActor(ActorCode.ACT_11)
  async submit(@CurrentSession() session: SmisSession, @Body() body: Record<string, unknown>) {
    return { success: true, data: await this.preliminary.submitComplaint(session, body ?? {}) };
  }

  @Post('complaints/:id/withdraw')
  @RequireActor(ActorCode.ACT_11)
  async withdraw(@CurrentSession() session: SmisSession, @Param('id', ParseUUIDPipe) id: string) {
    return { success: true, data: await this.preliminary.withdrawComplaint(session, id) };
  }

  @Get('complaints/teacher')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  async forTeacher(@CurrentSession() session: SmisSession, @Query('status') status?: string) {
    return { success: true, data: await this.preliminary.listForTeacher(session, status) };
  }

  @Post('complaints/:id/resolve')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  async resolve(
    @CurrentSession() session: SmisSession,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return { success: true, data: await this.preliminary.resolveComplaint(session, id, body ?? {}) };
  }
}
