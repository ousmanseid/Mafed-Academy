import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';

// Services
import { SystemHealthService } from './system-health.service.js';

// Controller
import { HealthController } from './health.controller.js';

/**
 * Enterprise System Health & Diagnostics Module (MOD-16)
 * Source Authority: ARCHITECTURE.md, INT-13, SC-32, Table 4.1
 */
@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [HealthController],
  providers: [SystemHealthService],
  exports: [SystemHealthService],
})
export class HealthModule {}
