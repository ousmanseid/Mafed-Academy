import {
  Controller,
  Get,
  Post,
  Param,
  Req,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import type { Request } from 'express';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  PublicRoute,
  SkipSessionHydration,
  RequireActor,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { ActorCode } from '@mafed/shared';
import { BackupService } from '../iam/backup/backup.service.js';
import { SystemHealthService } from './system-health.service.js';

/**
 * Enterprise System Health & Probes Controller (MOD-16, INT-13, SC-32)
 * Source Authority: ARCHITECTURE.md, INT-13, SC-32, Table 4.1
 */
@Controller('health')
@UseGuards(SmisAuthzGuard)
export class HealthController {
  constructor(
    private readonly healthService: SystemHealthService,
    private readonly backups: BackupService,
  ) {}

  /**
   * Kubernetes / Container Orchestrator Liveness Probe (INT-13)
   */
  @Get('live')
  @PublicRoute()
  @SkipSessionHydration()
  getLiveness() {
    return this.healthService.getLiveness();
  }

  /**
   * Kubernetes / Container Orchestrator Readiness Probe (INT-13, SC-32)
   */
  @Get('ready')
  @PublicRoute()
  @SkipSessionHydration()
  async getReadiness() {
    return await this.healthService.getReadiness();
  }

  /**
   * Runs a real restore rehearsal in the background (SC-32). A rehearsal cannot be declared as passed: only a restore
   * that was compared with its snapshot sets the date readiness reports.
   */
  @Post('backups/:id/rehearsal')
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_14)
  async recordBackupRehearsal(
    @Param('id', ParseUUIDPipe) backupId: string,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    return await this.backups.startCheck(backupId, 'Rehearsal', {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
    });
  }
}
