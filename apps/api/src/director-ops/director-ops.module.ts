import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { StaffModule } from '../staff/staff.module.js';
import { GovernanceModule } from '../governance/governance.module.js';
import { ExaminationsModule } from '../examinations/examinations.module.js';
import { CommunicationsModule } from '../communications/communications.module.js';
import { DirectorOpsService } from './director-ops.service.js';
import { DirectorOpsController } from './director-ops.controller.js';

@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    ReportsModule,
    StaffModule,
    GovernanceModule,
    ExaminationsModule,
    CommunicationsModule,
  ],
  controllers: [DirectorOpsController],
  providers: [DirectorOpsService],
  exports: [DirectorOpsService],
})
export class DirectorOpsModule {}
