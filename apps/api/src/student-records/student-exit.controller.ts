import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { StudentCaseService } from '../examinations/student-case.service.js';
import { StudentExitService } from './student-exit.service.js';
import { StudentTransferService, type CreateTransferInput } from './student-transfer.service.js';

const OFFICES = [ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01] as const;
const FAMILY = [ActorCode.ACT_11, ActorCode.ACT_12] as const;
type Q = Record<string, string | undefined>;

/** Graduation, transfer requests, former students and document fees. */
@Controller('student-exit')
@UseGuards(SmisAuthzGuard)
export class StudentExitController {
  constructor(
    private readonly exit: StudentExitService,
    private readonly transfers: StudentTransferService,
    private readonly cases: StudentCaseService,
  ) {}

  @Get('summary')
  @RequireActor(...OFFICES)
  async summary() {
    return { success: true, data: await this.exit.summary() };
  }

  @Get('graduation')
  @RequireActor(...OFFICES)
  async graduation(@Query() q: Q) {
    return { success: true, data: await this.exit.graduation(q) };
  }

  @Get('graduation/:decisionId/check')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03)
  async graduationCheck(@Param('decisionId', ParseUUIDPipe) id: string) {
    return { success: true, data: await this.cases.graduationCheck(id) };
  }

  @Get('former')
  @RequireActor(...OFFICES)
  async former(@Query() q: Q) {
    return { success: true, data: await this.exit.former(q) };
  }

  @Get('documents')
  @RequireActor(...OFFICES)
  async documents(@Query() q: Q) {
    return { success: true, data: await this.exit.documents(q) };
  }

  @Get('fees')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async fees(@Query() q: Q) {
    return { success: true, data: await this.exit.fees(q) };
  }

  @Get('record')
  @RequireActor(...FAMILY, ...OFFICES)
  async record(@CurrentSession() session: SmisSession, @Query('studentId') studentId?: string) {
    return { success: true, data: await this.exit.record(session, studentId) };
  }

  @Get('settings')
  @RequireActor(...OFFICES)
  async settings() {
    return { success: true, data: await this.exit.settings() };
  }

  @Post('settings')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_01)
  async saveSettings(@Body() body: { directorApproval?: string }, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.exit.saveSettings(body, session) };
  }

  @Get('transfers')
  @RequireActor(...OFFICES)
  async listTransfers(@Query() q: Q) {
    return { success: true, data: await this.transfers.list(q) };
  }

  @Get('transfers/mine')
  @RequireActor(...FAMILY, ...OFFICES)
  async studentTransfers(@CurrentSession() session: SmisSession, @Query('studentId') studentId?: string) {
    return { success: true, data: await this.transfers.ofStudent(session, studentId) };
  }

  @Post('transfers')
  @RequireActor(...FAMILY, ActorCode.ACT_04)
  async createTransfer(@Body() body: CreateTransferInput, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.transfers.create(body, session) };
  }

  @Post('transfers/:id/transcript')
  @HttpCode(HttpStatus.OK)
  @RequireActor(...FAMILY, ActorCode.ACT_04)
  async addTranscript(@Param('id', ParseUUIDPipe) id: string, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.transfers.addTranscript(id, session) };
  }

  @Post('transfers/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequireActor(...FAMILY, ActorCode.ACT_04)
  async cancelTransfer(@Param('id', ParseUUIDPipe) id: string, @Body() body: { note?: string }, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.transfers.cancel(id, body?.note, session) };
  }

  @Post('transfers/:id/review')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04)
  async reviewTransfer(@Param('id', ParseUUIDPipe) id: string, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.transfers.review(id, session) };
  }

  @Post('transfers/:id/approve')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04)
  async approveTransfer(@Param('id', ParseUUIDPipe) id: string, @Body() body: { effectiveDate?: string; note?: string }, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.transfers.approve(id, body, session) };
  }

  @Post('transfers/:id/reject')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04)
  async rejectTransfer(@Param('id', ParseUUIDPipe) id: string, @Body() body: { note?: string }, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.transfers.reject(id, body?.note, session) };
  }

  @Post('transfers/:id/complete')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04)
  async completeTransfer(@Param('id', ParseUUIDPipe) id: string, @Body() body: { clearanceReviewed?: boolean }, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.transfers.complete(id, body, session) };
  }
}
