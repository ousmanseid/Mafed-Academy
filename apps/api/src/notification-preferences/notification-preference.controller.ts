import { Body, Controller, Get, Put, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { NotificationPreferenceService } from './notification-preference.service.js';

/**
 * Self-service notification preferences for every authenticated actor (Part 4).
 * The user is always taken from the verified session; no user id is read from the request.
 */
@Controller('profile/notification-preferences')
@UseGuards(SmisAuthzGuard)
export class NotificationPreferenceController {
  constructor(private readonly preferences: NotificationPreferenceService) {}

  @Get()
  async getMine(@CurrentSession() session: SmisSession) {
    return await this.preferences.getForUser(session.userId);
  }

  @Put()
  async updateMine(@Body() body: unknown, @CurrentSession() session: SmisSession, @Req() req?: Request) {
    return await this.preferences.updateForUser(session.userId, body, {
      actorCode: session.actorCode,
      ipAddress: req?.ip,
      userAgent: req?.headers?.['user-agent'],
    });
  }
}
