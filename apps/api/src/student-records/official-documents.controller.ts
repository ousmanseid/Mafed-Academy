import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, PublicRoute, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { OfficialDocumentsService } from './official-documents.service.js';

/** Official documents: the Registrar verifies; they or the Director issue, by school policy; anyone can check one. */
@Controller('official-documents')
@UseGuards(SmisAuthzGuard)
export class OfficialDocumentsController {
  constructor(private readonly documents: OfficialDocumentsService) {}

  @Get('verify/:code')
  @PublicRoute()
  async verifyPublic(@Param('code') code: string) {
    return await this.documents.verifyPublic(code);
  }

  @Get('requests/:id/review')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03)
  async review(@Param('id', ParseUUIDPipe) id: string) {
    return { success: true, data: await this.documents.review(id) };
  }

  @Post('requests/:id/verify')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04)
  async verify(@Param('id', ParseUUIDPipe) id: string, @Body() body: { reviewed?: boolean; note?: string; issue?: boolean }, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.documents.verify(id, body, session) };
  }

  @Post('requests/:id/return')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_03, ActorCode.ACT_04)
  async sendBack(@Param('id', ParseUUIDPipe) id: string, @Body() body: { note?: string }, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.documents.sendBack(id, body?.note, session) };
  }

  @Post('requests/:id/approve')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_03, ActorCode.ACT_04)
  async approve(@Param('id', ParseUUIDPipe) id: string, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.documents.approve(id, session) };
  }

  @Post('requests')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04)
  async start(@Body() body: { studentId?: string; docType?: string; transferRequestId?: string }, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.documents.start(body, session) };
  }

  @Post(':id/reissue')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03)
  async reissue(@Param('id', ParseUUIDPipe) id: string, @Body() body: { reason?: string }, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.documents.reissue(id, body?.reason, session) };
  }

  @Post(':id/revoke')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_03, ActorCode.ACT_04)
  async revoke(@Param('id', ParseUUIDPipe) id: string, @Body() body: { reason?: string }, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.documents.revoke(id, body?.reason, session) };
  }

  @Get(':id')
  @RequireActor(ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async getIssued(@Param('id', ParseUUIDPipe) id: string, @CurrentSession() session: SmisSession) {
    return { success: true, data: await this.documents.getIssued(id, session) };
  }
}
