import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { EventsModule } from '../events/events.module.js';
import { StaffModule } from '../staff/staff.module.js';
import { DailyAttendanceService } from './daily-attendance.service.js';
import { PeriodAttendanceService } from './period-attendance.service.js';
import { AttendanceAbsenceThresholdService } from './attendance-absence-threshold.service.js';
import { AttendanceCorrectionService } from './attendance-correction.service.js';
import { AttendanceController } from './attendance.controller.js';

@Module({
  imports: [DatabaseModule, AuditModule, EventsModule, StaffModule],
  controllers: [AttendanceController],
  providers: [
    DailyAttendanceService,
    PeriodAttendanceService,
    AttendanceAbsenceThresholdService,
    AttendanceCorrectionService,
  ],
  exports: [
    DailyAttendanceService,
    PeriodAttendanceService,
    AttendanceAbsenceThresholdService,
    AttendanceCorrectionService,
  ],
})
export class AttendanceModule {}
