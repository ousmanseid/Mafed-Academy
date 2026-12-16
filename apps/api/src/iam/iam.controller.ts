import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { SessionService } from '../auth/session.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { IamService } from './iam.service.js';
import { IamMailerService } from './iam-mailer.service.js';

@Controller('superadmin')
@UseGuards(SmisAuthzGuard)
@RequireActor(ActorCode.ACT_01)
export class IamController {
  constructor(
    private readonly iamService: IamService,
    private readonly sessionService: SessionService,
    private readonly auditService: AuditLogService,
    @Optional() private readonly mailer?: IamMailerService,
  ) {}

  @Get('actors')
  async listActors(
    @Query('search') search?: string,
    @Query('roleCode') roleCode?: string,
    @Query('status') status?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.iamService.listActors({ search, roleCode, status, limit, offset });
  }

  @Post('actors')
  async createActor(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    return this.iamService.createActor(body, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch('actors/:id')
  async updateActor(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    return this.iamService.updateActor(id, body, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Delete('actors/:id')
  async deleteOrArchiveActor(
    @Param('id') id: string,
    @Query('hard') hard: string | undefined,
    @Query('reason') reason: string | undefined,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    return this.iamService.deleteOrArchiveActor(id, hard === 'true', {
      userId: session.userId,
      actorCode: session.actorCode,
      reason,
      ipAddress: req.ip,
    });
  }

  @Post('actors/:id/reset-password')
  @HttpCode(HttpStatus.OK)
  async resetActorPassword(
    @Param('id') id: string,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    return this.iamService.issuePasswordReset(id, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Get('actors/:id/history')
  async getActorHistory(@Param('id') id: string) {
    return this.iamService.getActorHistory(id);
  }

  @Get('audit')
  async getAuditLogs(
    @Query('targetEntity') targetEntity?: string,
    @Query('eventCategory') eventCategory?: string,
    @Query('action') action?: string,
    @Query('actorRole') actorRole?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
  ) {
    const logs = await this.auditService.queryLogs({
      targetEntity,
      eventCategory,
      action,
      actorRole,
      search,
      limit: limit ? Number(limit) : 150,
    });
    return { logs, total: logs.length };
  }

  @Get('roles')
  async listRoles() {
    return this.iamService.listRolesWithPermissions();
  }

  @Put('roles/:code/permissions')
  async updateRolePermissions(
    @Param('code') code: string,
    @Body() body: { permissions: string[] },
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    return this.iamService.updateRolePermissions(code, body?.permissions ?? [], {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
    });
  }

  @Get('sessions')
  async listSessions() {
    const sessions = await this.sessionService.listActiveSessions();
    return { sessions };
  }

  @Post('sessions/:id/revoke')
  @HttpCode(HttpStatus.OK)
  async revokeSession(
    @Param('id') sessionId: string,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    await this.sessionService.revokeSessionById(sessionId, 'SuperAdminRevoked');
    await this.auditService.log({
      entityType: 'Session',
      entityId: sessionId,
      eventCategory: 'Security',
      action: 'SESSION_REVOKED_BY_ADMIN',
      actorUserId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
    });
    return { success: true };
  }

  @Get('lockouts')
  async listLockouts() {
    return this.iamService.listLockouts();
  }

  @Post('lockouts/:userId/unlock')
  @HttpCode(HttpStatus.OK)
  async unlockAccount(
    @Param('userId') userId: string,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    return this.iamService.unlockAccount(userId, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
    });
  }

  @Get('backups')
  async listBackups() {
    return this.iamService.listBackups();
  }

  @Post('backups')
  async createBackup(@CurrentSession() session: SmisSession, @Req() req: Request) {
    return this.iamService.createBackup({
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
    });
  }

  @Get('telemetry')
  async getTelemetry() {
    return this.iamService.getTelemetry();
  }

  @Get('emails')
  async listEmailDeliveryLogs(
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
  ) {
    const logs = this.mailer
      ? await this.mailer.listEmailDeliveryLogs({
          status,
          search,
          limit: limit ? Number(limit) : 100,
        })
      : [];
    const smtp = this.mailer?.getSmtpConfig();
    return {
      logs,
      total: logs.length,
      smtpConfigured: this.mailer?.isConfigured() ?? false,
      officialEmail: this.mailer?.getOfficialEmail() || 'mafedacademyteam@gmail.com',
      // Secret-free view of the sending identity: Gmail sends as the authenticated account.
      sendingAccount: smtp?.user ? smtp.user.replace(/^(.).*(@.*)$/, '$1***$2') : null,
      smtpHost: smtp?.host || null,
      linkBaseUrl: smtp?.webBaseUrl || null,
      warnings: this.mailer?.getSmtpConfigWarnings() ?? [],
      summary: this.mailer ? await this.mailer.emailDeliverySummary(7) : null,
    };
  }

  @Post('emails/:id/retry')
  @HttpCode(HttpStatus.OK)
  async retryEmailDelivery(
    @Param('id') auditId: string,
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.mailer) {
      return { sent: false, status: 'SMTP_NOT_CONFIGURED', error: 'Mailer service unavailable.' };
    }
    return await this.mailer.retryEmailByAuditId(auditId, session.userId);
  }
}
