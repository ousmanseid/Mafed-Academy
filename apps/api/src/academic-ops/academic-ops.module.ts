import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AttendanceModule } from '../attendance/attendance.module.js';
import { ExaminationsModule } from '../examinations/examinations.module.js';
import { GovernanceModule } from '../governance/governance.module.js';
import { StaffModule } from '../staff/staff.module.js';
import { TeacherOpsService } from './teacher-ops.service.js';
import { LeadershipOpsService } from './leadership-ops.service.js';
import { AcademicOperationsController } from './academic-ops.controller.js';

@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    AttendanceModule,
    ExaminationsModule,
    GovernanceModule,
    StaffModule,
  ],
  controllers: [AcademicOperationsController],
  providers: [TeacherOpsService, LeadershipOpsService],
  exports: [TeacherOpsService, LeadershipOpsService],
})
export class AcademicOperationsModule {}
