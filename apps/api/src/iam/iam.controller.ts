import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { ActorCode, Errors } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { SessionService } from '../auth/session.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { IamService } from './iam.service.js';
import { BackupService } from './backup/backup.service.js';
import { SecurityStatusService } from './security-status.service.js';
import { IamMailerService, OFFICIAL_SCHOOL_EMAIL } from './iam-mailer.service.js';
import { RealtimeService } from '../events/realtime.service.js';

/**
 * Super Admin console. Admins (ACT-02) use the same console except creating accounts, changing roles and
 * permissions, and acting on Super Admin / Administrator accounts (checked in the service).
 */
@Controller('superadmin')
@UseGuards(SmisAuthzGuard)
@RequireActor(ActorCode.ACT_01, ActorCode.ACT_02)
export class IamController {
  constructor(
    private readonly iamService: IamService,
    private readonly sessionService: SessionService,
    private readonly auditService: AuditLogService,
    private readonly backups: BackupService,
    private readonly securityStatus: SecurityStatusService,
    @Optional() private readonly mailer?: IamMailerService,
    @Optional() private readonly realtime?: RealtimeService,
  ) { }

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
  @RequireActor(ActorCode.ACT_01)
  async createActor(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    const res = await this.iamService.createActor(body, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    this.realtime?.publish({ domain: 'admin', action: 'actor.created', broad: true });
    return res;
  }

  @Patch('actors/:id')
  async updateActor(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    const res = await this.iamService.updateActor(id, body, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    if (body?.status === 'Suspended' || body?.status === 'Archived' || body?.roleCode) {
      this.realtime?.closeUserStreams(id);
    }
    this.realtime?.publish({ domain: 'admin', action: 'actor.updated', broad: true });
    return res;
  }

  @Delete('actors/:id')
  async deleteOrArchiveActor(
    @Param('id') id: string,
    @Query('hard') hard: string | undefined,
    @Query('reason') reason: string | undefined,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    const res = await this.iamService.deleteOrArchiveActor(id, hard === 'true', {
      userId: session.userId,
      actorCode: session.actorCode,
      reason,
      ipAddress: req.ip,
    });
    this.realtime?.closeUserStreams(id);
    this.realtime?.publish({ domain: 'admin', action: 'actor.deleted', broad: true });
    return res;
  }

  @Post('actors/:id/reset-password')
  @HttpCode(HttpStatus.OK)
  async resetActorPassword(
    @Param('id') id: string,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    const res = await this.iamService.issuePasswordReset(id, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    this.realtime?.closeUserStreams(id);
    this.realtime?.publish({ domain: 'admin', action: 'actor.password_reset', broad: true });
    return res;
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
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('before') before?: string,
  ) {
    const date = (v?: string) => (v && !Number.isNaN(new Date(v).getTime()) ? new Date(v) : undefined);
    const take = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const logs = await this.auditService.queryLogs({
      targetEntity,
      eventCategory,
      action,
      actorRole,
      search,
      from: date(from),
      to: date(to),
      before: date(before),
      limit: take,
    });
    const sanitizedLogs = logs.map((row: any) => {
      if (row?.targetEntity === 'EmailDelivery' && row.afterRedacted && typeof row.afterRedacted === 'object' && 'retryPayload' in row.afterRedacted) {
        const { retryPayload: _omitted, ...rest } = row.afterRedacted as Record<string, unknown>;
        return { ...row, afterRedacted: { ...rest, retryPayloadOmitted: Boolean(_omitted) } };
      }
      return row;
    });
    return { success: true, logs: sanitizedLogs, total: sanitizedLogs.length, hasMore: logs.length === take };
  }

  @Get('roles')
  async listRoles() {
    return this.iamService.listRolesWithPermissions();
  }

  @Put('roles/:code/permissions')
  @RequireActor(ActorCode.ACT_01)
  async updateRolePermissions(
    @Param('code') code: string,
    @Body() body: { permissions: string[] },
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    const res = await this.iamService.updateRolePermissions(code, body?.permissions ?? [], {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
    });
    this.realtime?.publish({ domain: 'admin', action: 'role.permissions_updated', broad: true });
    return res;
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
    const target = await this.sessionService.describeSession(sessionId);
    if (!target) throw Errors.notFound('Session not found.');
    if (target.userId === session.userId && target.id === session.sessionRecordId) {
      throw Errors.conflict('This is your own current session. Use Sign out instead.', 'OWN_SESSION');
    }
    await this.iamService.assertMayManageUser(session.actorCode, target.userId);
    await this.sessionService.revokeSessionById(sessionId, session.actorCode === ActorCode.ACT_01 ? 'SuperAdminRevoked' : 'AdminRevoked');
    // The revoked browser loses its live stream now (not at the next minute's check) and its next request is refused.
    this.realtime?.closeSessionStreams(sessionId);
    await this.auditService.log({
      entityType: 'Session',
      entityId: sessionId,
      eventCategory: 'Security',
      action: 'SESSION_REVOKED_BY_ADMIN',
      actorUserId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
      reason: `Session of ${target.username} revoked`,
      beforeState: { username: target.username, ipAddress: target.ipAddress, userAgent: target.userAgent, createdAt: target.createdAt },
      afterState: { revokedAt: new Date().toISOString() },
    });
    this.realtime?.publish({ domain: 'admin', action: 'session.revoked', broad: true });
    return { success: true, sessionId, revoked: true };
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
    const res = await this.iamService.unlockAccount(userId, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
    });
    this.realtime?.publish({ domain: 'admin', action: 'lockout.unlocked', broad: true });
    return res;
  }

  @Get('backups')
  @RequireActor(ActorCode.ACT_01)
  async listBackups() {
    return this.backups.list();
  }

  /** Records the snapshot and answers at once; the work runs in the background and the list shows its outcome. */
  @Post('backups')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequireActor(ActorCode.ACT_01)
  async createBackup(@CurrentSession() session: SmisSession, @Req() req: Request) {
    return this.backups.start({ userId: session.userId, actorCode: session.actorCode, ipAddress: req.ip });
  }

  @Post('backups/:id/verify')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequireActor(ActorCode.ACT_01)
  async verifyBackup(@Param('id', ParseUUIDPipe) id: string, @CurrentSession() session: SmisSession, @Req() req: Request) {
    return this.backups.startCheck(id, 'Integrity', { userId: session.userId, actorCode: session.actorCode, ipAddress: req.ip });
  }

  /** Restores the snapshot into the separate recovery database and compares it. Never touches the live database. */
  @Post('backups/:id/rehearsal')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequireActor(ActorCode.ACT_01)
  async rehearseBackup(@Param('id', ParseUUIDPipe) id: string, @CurrentSession() session: SmisSession, @Req() req: Request) {
    return this.backups.startCheck(id, 'Rehearsal', { userId: session.userId, actorCode: session.actorCode, ipAddress: req.ip });
  }

  @Get('security-status')
  @RequireActor(ActorCode.ACT_01)
  async getSecurityStatus() {
    return this.securityStatus.getStatus();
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
    const [logs, summary] = this.mailer
      ? await Promise.all([
        this.mailer.listEmailDeliveryLogs({
          status,
          search,
          limit: limit ? Number(limit) : 100,
        }),
        this.mailer.emailDeliverySummary(7),
      ])
      : [[], null];
    const smtp = this.mailer?.getSmtpConfig();
    return {
      logs,
      total: logs.length,
      smtpConfigured: this.mailer?.isConfigured() ?? false,
      officialEmail: this.mailer?.getOfficialEmail() || OFFICIAL_SCHOOL_EMAIL,
      // Secret-free view of the sending identity: Gmail sends as the authenticated account.
      sendingAccount: smtp?.user ? smtp.user.replace(/^(.).*(@.*)$/, '$1***$2') : null,
      smtpHost: smtp?.host || null,
      linkBaseUrl: smtp?.webBaseUrl || null,
      warnings: this.mailer?.getSmtpConfigWarnings() ?? [],
      summary,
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
