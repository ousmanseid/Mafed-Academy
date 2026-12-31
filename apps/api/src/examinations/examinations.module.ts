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
import { MarksWorkflowNotifierService } from './marks-workflow-notifier.service.js';
import { ExaminationSetupService } from './examination-setup.service.js';
import { MarksLockService } from './marks-lock.service.js';
import { MarksAuditAdjustmentService } from './marks-audit-adjustment.service.js';
import { StudentReportCardService } from './student-report-card.service.js';
import { DirectorMarksService } from './director-marks.service.js';
import { ConsolidatedResultsService } from './consolidated-results.service.js';
import { ExaminationsController } from './examinations.controller.js';
import { PreliminaryResultsController } from './preliminary-results.controller.js';
import { PreliminaryResultsService } from './preliminary-results.service.js';
import { YearResultsService } from './year-results.service.js';
import { AcademicProgressionService } from './academic-progression.service.js';
import { DecisionRefreshService } from './decision-refresh.service.js';
import { BulkProgressionService } from './bulk-progression.service.js';
import { StreamChoiceService } from './stream-choice.service.js';
import { ResultRegisterService } from './result-register.service.js';
import { StudentCaseService } from './student-case.service.js';
import { StudentCaseController } from './student-case.controller.js';
import { AcademicProgressionController } from './academic-progression.controller.js';

@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    EventsModule,
    StaffModule,
    AttendanceModule,
  ],
  controllers: [ExaminationsController, PreliminaryResultsController, AcademicProgressionController, StudentCaseController],
  providers: [
    ExaminationSetupService,
    MarksWorkflowNotifierService,
    AssessmentWeightingService,
    GradeScaleService,
    MarkEntryService,
    MarkVerificationService,
    MarksLockService,
    YearResultsService,
    MarksAuditAdjustmentService,
    StudentReportCardService,
    ConsolidatedResultsService,
    DirectorMarksService,
    PreliminaryResultsService,
    AcademicProgressionService,
    DecisionRefreshService,
    BulkProgressionService,
    StreamChoiceService,
    ResultRegisterService,
    StudentCaseService,
  ],
  exports: [
    DirectorMarksService,
    MarksWorkflowNotifierService,
    AssessmentWeightingService,
    GradeScaleService,
    MarkEntryService,
    MarkVerificationService,
    MarksLockService,
    YearResultsService,
    MarksAuditAdjustmentService,
    StudentReportCardService,
    ConsolidatedResultsService,
    AcademicProgressionService,
    BulkProgressionService,
    ResultRegisterService,
    StudentCaseService,
  ],
})
export class ExaminationsModule {}
