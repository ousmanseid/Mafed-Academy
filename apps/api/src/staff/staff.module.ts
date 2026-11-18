import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { EventsModule } from '../events/events.module.js';
import { StaffProfileService } from './staff-profile.service.js';
import { EmploymentContractService } from './employment-contract.service.js';
import { LeadershipAppointmentService } from './leadership-appointment.service.js';
import { TeacherSubjectAssignmentService } from './teacher-subject-assignment.service.js';
import { StaffManagementController } from './staff-management.controller.js';

@Module({
  imports: [DatabaseModule, AuditModule, EventsModule],
  controllers: [StaffManagementController],
  providers: [
    StaffProfileService,
    EmploymentContractService,
    LeadershipAppointmentService,
    TeacherSubjectAssignmentService,
  ],
  exports: [
    StaffProfileService,
    EmploymentContractService,
    LeadershipAppointmentService,
    TeacherSubjectAssignmentService,
  ],
})
export class StaffModule {}
