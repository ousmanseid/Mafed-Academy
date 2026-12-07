import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor, PublicRoute, SkipSessionHydration } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { ActorCode } from '@mafed/shared';
import { InstitutionalMetricsService } from './institutional-metrics.service.js';
import { SchoolBoardPackService, type GenerateBoardPackDto } from './school-board-pack.service.js';

/**
 * Enterprise Reports & Institutional Analytics Controller (MOD-12, UC-44, UC-45)
 * Source Authority: ARCHITECTURE.md, TC-059, TC-068, SC-07, ACT-03, ACT-15
 */
@Controller('reports')
@UseGuards(SmisAuthzGuard)
export class ReportsController {
  constructor(
    private readonly metricsService: InstitutionalMetricsService,
    private readonly boardPackService: SchoolBoardPackService,
  ) {}

  /**
   * Public Landing Page Institutional Statistics
   * Serves verified student enrollment totals, gender distribution, and academic stream metrics
   */
  @Get('public-stats')
  @PublicRoute()
  @SkipSessionHydration()
  async getPublicLandingStats() {
    return await this.metricsService.getPublicLandingStats();
  }

  /**
   * Executive Overview Institutional KPIs (TC-068, UC-44)
   */
  @Get('executive-overview')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_15,
    ActorCode.ACT_01,
    ActorCode.ACT_02,
  )
  async getExecutiveOverview(@Query('academicYearId') academicYearId?: string) {
    return await this.metricsService.getExecutiveOverview(academicYearId);
  }

  /**
   * Generate School Board Review Pack (TC-059, SC-07, UC-45)
   */
  @Post('board-pack')
  @RequireActor(ActorCode.ACT_03, ActorCode.ACT_15, ActorCode.ACT_01)
  async generateBoardPack(
    @Body() dto: GenerateBoardPackDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.boardPackService.generateBoardPack(dto, session.userId);
  }

  /**
   * Retrieve Board Pack by Snapshot ID (TC-059)
   */
  @Get('board-pack/:snapshotId')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_15,
    ActorCode.ACT_01,
    ActorCode.ACT_02,
  )
  async getBoardPackBySnapshotId(@Param('snapshotId', ParseUUIDPipe) snapshotId: string) {
    return await this.boardPackService.getBoardPackBySnapshotId(snapshotId);
  }

  /**
   * List Historical Board Pack Snapshots (TC-059)
   */
  @Get('board-packs')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_15,
    ActorCode.ACT_01,
    ActorCode.ACT_02,
  )
  async listBoardPackSnapshots() {
    return await this.boardPackService.listBoardPackSnapshots();
  }
}
