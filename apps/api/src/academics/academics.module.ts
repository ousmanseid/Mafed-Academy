import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AcademicYearService } from './academic-year.service.js';
import { CurriculumService } from './curriculum.service.js';
import { ClassroomService } from './classroom.service.js';
import { TimetablePeriodService } from './timetable-period.service.js';
import { TimetableClashValidator } from './timetable-clash.validator.js';
import { TimetableService } from './timetable.service.js';
import { AcademicStructureController } from './academic-structure.controller.js';
import { GradeTimetableService } from './grade-timetable.service.js';
import { GradeTimetableController } from './grade-timetable.controller.js';

@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [AcademicStructureController, GradeTimetableController],
  providers: [
    AcademicYearService,
    CurriculumService,
    ClassroomService,
    TimetablePeriodService,
    TimetableClashValidator,
    TimetableService,
    GradeTimetableService,
  ],
  exports: [
    AcademicYearService,
    CurriculumService,
    ClassroomService,
    TimetablePeriodService,
    TimetableClashValidator,
    TimetableService,
    GradeTimetableService,
  ],
})
export class AcademicStructureModule {}
export { AcademicStructureModule as AcademicsModule };
