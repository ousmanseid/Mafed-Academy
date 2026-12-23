import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { ItSupportService } from './it-support.service.js';

@Controller('itsupport')
@UseGuards(SmisAuthzGuard)
export class ItSupportController {
  constructor(private readonly itSupport: ItSupportService) {}

  @Get('overview')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  getOverview() {
    return this.itSupport.getOverview();
  }

  @Get('tickets')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01, ActorCode.ACT_02)
  listTickets() {
    return this.itSupport.listTickets();
  }

  @Post('tickets')
  @RequireActor(
    ActorCode.ACT_14,
    ActorCode.ACT_01,
    ActorCode.ACT_02,
    ActorCode.ACT_06,
    ActorCode.ACT_08,
    ActorCode.ACT_04,
  )
  createTicket(@Body() body: { category: string; summary: string }, @CurrentSession() session: SmisSession) {
    return this.itSupport.createTicket(body, session);
  }

  @Patch('tickets/:id')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  updateTicket(
    @Param('id') id: string,
    @Body() body: { status: 'Open' | 'InProgress' | 'EscalatedToSuperAdmin' | 'Resolved' | 'Closed'; assignToSelf?: boolean },
    @CurrentSession() session: SmisSession,
  ) {
    return this.itSupport.updateTicketStatus(id, body, session);
  }

  @Get('workstations')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  listWorkstations() {
    return this.itSupport.listWorkstations();
  }

  @Post('workstations')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  registerWorkstation(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.itSupport.registerWorkstation(body, session);
  }

  @Patch('workstations/:id/status')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  updateWorkstationStatus(
    @Param('id') id: string,
    @Body() body: { status: string },
    @CurrentSession() session: SmisSession,
  ) {
    return this.itSupport.updateWorkstationStatus(id, body.status, session);
  }

  @Get('network')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  listNetworkAps() {
    return this.itSupport.listNetworkAps();
  }

  @Post('network')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  upsertNetworkAp(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.itSupport.upsertNetworkAp(body, session);
  }

  @Get('hardware')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  listHardware() {
    return this.itSupport.listHardwareAssets();
  }

  @Post('hardware')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  createHardware(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.itSupport.createHardwareAsset(body, session);
  }

  @Get('software')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  listSoftware() {
    return this.itSupport.listSoftwareLicenses();
  }

  @Post('software')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  createSoftware(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.itSupport.createSoftwareLicense(body, session);
  }

  @Get('passwords')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  async listRecoverableAccounts(
    @Query('search') search: string | undefined,
    @Query('limit') limit: string | undefined,
    @Res({ passthrough: true }) res: Response,
    @Query('status') status?: string,
  ) {
    // Bounded, server-searched list; the body stays an array and the exact total is a header.
    const { items, total } = await this.itSupport.listRecoverableAccountsPage({ search, limit, status });
    res.setHeader('x-total-count', String(total));
    return items;
  }

  @Post('passwords')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  issueRecovery(
    @Body() body: { userId: string },
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    return this.itSupport.issueSupervisedRecoveryLink(body.userId, session, req.ip);
  }

  @Get('telemetry')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  getTelemetry() {
    return this.itSupport.getTelemetry();
  }

  @Get('profile')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  getProfile(@CurrentSession() session: SmisSession) {
    return this.itSupport.getProfile(session);
  }

  @Put('profile')
  @RequireActor(ActorCode.ACT_14, ActorCode.ACT_01)
  updateProfile(
    @Body() body: { phone?: string; officeLocation?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return this.itSupport.updateContact(body, session);
  }
}
