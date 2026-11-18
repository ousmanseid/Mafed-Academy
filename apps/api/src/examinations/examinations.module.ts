import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { EventsModule } from '../events/events.module.js';
import { StaffModule } from '../staff/staff.module.js';
import { AttendanceModule } from '../attendance/attendance.module.js';
import { AssessmentWeightingService } from './assessment-weighting.service.js';
import { GradeScaleService } from './grade-scale.service.js';
import { MarkEntryService } from './mark-entry.service.js';
import { MarkVerificationService } from './mark-verification.service.js';
import { MarksLockService } from './marks-lock.service.js';
import { MarksAuditAdjustmentService } from './marks-audit-adjustment.service.js';
import { StudentReportCardService } from './student-report-card.service.js';
import { ExaminationsController } from './examinations.controller.js';

@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    EventsModule,
    StaffModule,
    AttendanceModule,
  ],
  controllers: [ExaminationsController],
  providers: [
    AssessmentWeightingService,
    GradeScaleService,
    MarkEntryService,
    MarkVerificationService,
    MarksLockService,
    MarksAuditAdjustmentService,
    StudentReportCardService,
  ],
  exports: [
    AssessmentWeightingService,
    GradeScaleService,
    MarkEntryService,
    MarkVerificationService,
    MarksLockService,
    MarksAuditAdjustmentService,
    StudentReportCardService,
  ],
})
export class ExaminationsModule {}
