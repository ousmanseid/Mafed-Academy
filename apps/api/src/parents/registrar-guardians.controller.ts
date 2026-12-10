import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { GuardianManagementService } from './guardian-management.service.js';
import { normalizePhoneOnWrite } from '../common/phone-input.js';

@Controller('registrar/guardians')
@UseGuards(SmisAuthzGuard)
export class RegistrarGuardiansController {
  constructor(private readonly guardianMgmt: GuardianManagementService) {}

  @Get()
  @RequireActor(
    ActorCode.ACT_04,
    ActorCode.ACT_03,
    ActorCode.ACT_02,
    ActorCode.ACT_01,
  )
  async listGuardiansAndLinks(
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('limit') limit?: string,
  ) {
    return await this.guardianMgmt.listRegistrarGuardiansAndLinks({ q, status, limit });
  }

  @Post()
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async createGuardian(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    // Phones are stored in international form (+2519XXXXXXXX / +2517XXXXXXXX).
    body = { ...body, phone: normalizePhoneOnWrite(body?.phone, { required: true, label: 'Guardian phone number' }) };
    return await this.guardianMgmt.createStandaloneGuardian(body, {
      userId: session.userId,
      actorCode: session.actorCode,
    });
  }

  @Patch(':guardianId')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async updateGuardian(
    @Param('guardianId', ParseUUIDPipe) guardianId: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    if (body?.phone !== undefined && body?.phone !== null && String(body.phone).trim() !== '') {
      body = { ...body, phone: normalizePhoneOnWrite(body.phone, { label: 'Guardian phone number' }) };
    }
    return await this.guardianMgmt.updateGuardian(guardianId, body, {
      userId: session.userId,
      actorCode: session.actorCode,
    });
  }

  @Post(':guardianId/resend-activation')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async resendGuardianActivation(
    @Param('guardianId', ParseUUIDPipe) guardianId: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.guardianMgmt.resendGuardianActivation(guardianId, {
      userId: session.userId,
      actorCode: session.actorCode,
    });
  }

  @Post('links')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async createOrAttachLink(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.guardianMgmt.linkExistingGuardianToStudent(body, {
      userId: session.userId,
      actorCode: session.actorCode,
    });
  }

  @Patch('links/:linkId')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async updateLink(
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.guardianMgmt.updateLinkDetails(linkId, body, {
      userId: session.userId,
      actorCode: session.actorCode,
    });
  }

  @Post('links/:linkId/verify')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async verifyLinkById(
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.guardianMgmt.decideLinkVerification(linkId, body, {
      userId: session.userId,
      actorCode: session.actorCode,
    });
  }

  @Post('links/:linkId/deactivate')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async deactivateLink(
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @Body() body: { reason?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return await this.guardianMgmt.deactivateLink(linkId, body?.reason, {
      userId: session.userId,
      actorCode: session.actorCode,
    });
  }
}
