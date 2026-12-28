import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import type { SmisSession } from '../auth/session.service.js';
import { SignaturesService } from './signatures.service.js';

const { ACT_01, ACT_02, ACT_03, ACT_04, ACT_07, ACT_08, ACT_09, ACT_10, ACT_11, ACT_12, ACT_13, ACT_15 } = ActorCode;
const uuid = new ParseUUIDPipe();
const optionalUuid = new ParseUUIDPipe({ optional: true });

/** Signatures on printed documents. A signature is only ever the signed-in person's own. */
@Controller('signatures')
@UseGuards(SmisAuthzGuard)
export class SignaturesController {
  constructor(private readonly signatures: SignaturesService) {}

  @Get('mine')
  @RequireActor(ACT_03, ACT_04, ACT_07, ACT_08, ACT_09, ACT_10)
  async mine(@CurrentSession() session: SmisSession) {
    return { success: true, data: await this.signatures.mine(session) };
  }

  @Post('mine')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ACT_03, ACT_04, ACT_07, ACT_08, ACT_09, ACT_10)
  async saveMine(@Body() body: { image?: unknown }, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.signatures.saveMine(body?.image, session) };
  }

  @Delete('mine')
  @RequireActor(ACT_03, ACT_04, ACT_07, ACT_08, ACT_09, ACT_10)
  async removeMine(@CurrentSession() session: SmisSession) {
    return { success: true, data: await this.signatures.removeMine(session) };
  }

  @Get('waiting')
  @RequireActor(ACT_03)
  async waiting(@CurrentSession() session: SmisSession) {
    return { success: true, data: await this.signatures.waiting(session) };
  }

  @Post('sign')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ACT_03)
  async sign(@Body() body: { kind?: string; ids?: unknown; registerId?: string; semester?: number; publishedAt?: string }, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.signatures.sign(body, session) };
  }

  @Post('auto')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ACT_03)
  async setAutoSign(@Body('on') on: unknown, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.signatures.setAutoSign(on, session) };
  }

  @Get('results')
  @RequireActor(ACT_11, ACT_12, ACT_04, ACT_03, ACT_02, ACT_01)
  async studentResults(@CurrentSession() session: SmisSession, @Query('studentId') studentId?: string) {
    return { success: true, data: await this.signatures.forStudentResults(session, studentId) };
  }

  @Get('register')
  @RequireActor(ACT_01, ACT_02, ACT_03, ACT_04, ACT_08, ACT_09, ACT_10)
  async register(
    @Query('academicYearId', uuid) academicYearId: string,
    @Query('gradeId', uuid) gradeId: string,
    @Query('sectionId', optionalUuid) sectionId: string | undefined,
    @CurrentSession() session: SmisSession,
  ) {
    return { success: true, data: await this.signatures.forRegister(session, { academicYearId, gradeId, sectionId }) };
  }

  @Get('timetable')
  @RequireActor(ACT_11, ACT_12)
  async timetable(@CurrentSession() session: SmisSession, @Query('studentId') studentId?: string) {
    return { success: true, data: await this.signatures.forTimetable(session, studentId) };
  }

  @Get('receipt/:id')
  @RequireActor(ACT_07, ACT_03, ACT_04, ACT_11, ACT_12, ACT_13, ACT_01, ACT_02)
  async receipt(@Param('id', uuid) id: string, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.signatures.forReceipt(session, id) };
  }

  @Get('id-card/:id')
  @RequireActor(ACT_04, ACT_03, ACT_02, ACT_01)
  async idCard(@Param('id', uuid) id: string) {
    return { success: true, data: await this.signatures.forIdCard(id) };
  }

  @Get('finance-report')
  @RequireActor(ACT_07, ACT_03, ACT_01, ACT_02, ACT_15)
  async financeReport(@Query('academicYearId', uuid) academicYearId: string) {
    return { success: true, data: await this.signatures.forFinanceReport(academicYearId) };
  }

  @Post('finance-report')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ACT_07)
  async signFinanceReport(@Body('academicYearId', uuid) academicYearId: string, @Body('version') version: string, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.signatures.signFinanceReport(academicYearId, version, session) };
  }
}
