import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { PreliminaryResultsService } from './preliminary-results.service.js';

/**
 * Result complaints raised before results became official-only: the assigned teacher answers the open ones and the
 * student may withdraw theirs. Students and guardians read published results only, so no route here returns marks
 * to them; a published result is questioned through the Registrar's correction process.
 */
@Controller('results')
@UseGuards(SmisAuthzGuard)
export class PreliminaryResultsController {
  constructor(private readonly preliminary: PreliminaryResultsService) {}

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
