import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { HealthModule } from '../health/health.module.js';
import { StaffModule } from '../staff/staff.module.js';
import { ItSupportService } from './it-support.service.js';
import { ItSupportController } from './it-support.controller.js';

@Module({
  imports: [DatabaseModule, AuditModule, HealthModule, StaffModule],
  controllers: [ItSupportController],
  providers: [ItSupportService],
  exports: [ItSupportService],
})
export class ItSupportModule {}
