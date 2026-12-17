import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AttendanceModule } from '../attendance/attendance.module.js';
import { ExaminationsModule } from '../examinations/examinations.module.js';
import { GovernanceModule } from '../governance/governance.module.js';
import { StaffModule } from '../staff/staff.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { TeacherOpsService } from './teacher-ops.service.js';
import { TeacherMaterialsService } from './teacher-materials.service.js';
import { LeadershipOpsService } from './leadership-ops.service.js';
import { StudentAcademicResultsService } from '../portals/student-academic-results.service.js';
import { AcademicOperationsController } from './academic-ops.controller.js';
import { TeacherWorkspaceController } from './teacher-workspace.controller.js';

@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    AttendanceModule,
    ExaminationsModule,
    GovernanceModule,
    StaffModule,
    StorageModule,
  ],
  controllers: [AcademicOperationsController, TeacherWorkspaceController],
  providers: [TeacherOpsService, TeacherMaterialsService, LeadershipOpsService, StudentAcademicResultsService],
  exports: [TeacherOpsService, TeacherMaterialsService, LeadershipOpsService],
})
export class AcademicOperationsModule {}
