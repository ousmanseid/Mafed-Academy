import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  PublicRoute,
  SkipSessionHydration,
  RequireActor,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { ActorCode } from '@mafed/shared';
import { SystemHealthService } from './system-health.service.js';

/**
 * Enterprise System Health & Probes Controller (MOD-16, INT-13, SC-32)
 * Source Authority: ARCHITECTURE.md, INT-13, SC-32, Table 4.1
 */
@Controller('health')
@UseGuards(SmisAuthzGuard)
export class HealthController {
  constructor(private readonly healthService: SystemHealthService) {}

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
   * Record Disaster Recovery Restore Rehearsal Verification (SC-32)
   */
  @Post('backups/:id/rehearsal')
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_14)
  async recordBackupRehearsal(
    @Param('id', ParseUUIDPipe) backupId: string,
    @Body('notes') notes: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.healthService.recordBackupRehearsal(
      backupId,
      session.userId,
      notes,
    );
  }
}
