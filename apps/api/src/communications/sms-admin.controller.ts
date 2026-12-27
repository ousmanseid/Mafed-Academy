import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { SmsAdminService } from './sms-admin.service.js';

/** SMS status, on/off switch and history. Super Admin only. */
@Controller('superadmin/sms')
@UseGuards(SmisAuthzGuard)
@RequireActor(ActorCode.ACT_01)
export class SmsAdminController {
  constructor(private readonly sms: SmsAdminService) {}

  @Get()
  async getStatus() {
    return this.sms.getStatus();
  }

  @Put('switch')
  async setEnabled(@Body() body: { enabled?: unknown }, @CurrentSession() session: SmisSession) {
    return this.sms.setEnabled(body?.enabled, session.userId);
  }

  @Get('messages')
  async listMessages(@Query('status') status?: string, @Query('page') page?: string) {
    return this.sms.listMessages({ status, page });
  }

  @Post('messages/:id/resend')
  @HttpCode(HttpStatus.OK)
  async resend(@Param('id', ParseUUIDPipe) id: string, @CurrentSession() session: SmisSession) {
    return this.sms.resend(id, session.userId);
  }
}
