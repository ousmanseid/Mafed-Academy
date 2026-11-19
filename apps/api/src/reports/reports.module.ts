import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';

// Services
import { InstitutionalMetricsService } from './institutional-metrics.service.js';
import { SchoolBoardPackService } from './school-board-pack.service.js';

// Controller
import { ReportsController } from './reports.controller.js';

/**
 * Enterprise Reports & Institutional Analytics Module (MOD-12)
 * Source Authority: ARCHITECTURE.md, TC-059, TC-068, SC-07, ACT-03, ACT-15, UC-44, UC-45
 */
@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [ReportsController],
  providers: [InstitutionalMetricsService, SchoolBoardPackService],
  exports: [InstitutionalMetricsService, SchoolBoardPackService],
})
export class ReportsModule {}
