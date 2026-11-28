import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { EventsModule } from '../events/events.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { StaffProfileService } from './staff-profile.service.js';
import { EmploymentContractService } from './employment-contract.service.js';
import { LeadershipAppointmentService } from './leadership-appointment.service.js';
import { TeacherSubjectAssignmentService } from './teacher-subject-assignment.service.js';
import { StaffManagementController } from './staff-management.controller.js';
import { HrWorkflowService } from './hr-workflow.service.js';
import { HrController } from './hr.controller.js';

@Module({
  imports: [DatabaseModule, AuditModule, EventsModule, StorageModule],
  controllers: [StaffManagementController, HrController],
  providers: [
    StaffProfileService,
    EmploymentContractService,
    LeadershipAppointmentService,
    TeacherSubjectAssignmentService,
    HrWorkflowService,
  ],
  exports: [
    StaffProfileService,
    EmploymentContractService,
    LeadershipAppointmentService,
    TeacherSubjectAssignmentService,
    HrWorkflowService,
  ],
})
export class StaffModule {}
