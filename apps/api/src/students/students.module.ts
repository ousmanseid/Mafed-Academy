import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { EventsModule } from '../events/events.module.js';
import { RegistrarEnrollmentService } from './registrar-enrollment.service.js';
import { ReturningStudentService } from './returning-student.service.js';
import { StreamPlacementService } from './stream-placement.service.js';
import { SectionPlacementService } from './section-placement.service.js';
import { StudentLifecycleService } from './student-lifecycle.service.js';
import { StudentArchiveService } from './student-archive.service.js';
import { StudentLifecycleController } from './student-lifecycle.controller.js';

@Module({
  imports: [DatabaseModule, AuditModule, EventsModule],
  controllers: [StudentLifecycleController],
  providers: [
    RegistrarEnrollmentService,
    ReturningStudentService,
    StreamPlacementService,
    SectionPlacementService,
    StudentLifecycleService,
    StudentArchiveService,
  ],
  exports: [
    RegistrarEnrollmentService,
    ReturningStudentService,
    StreamPlacementService,
    SectionPlacementService,
    StudentLifecycleService,
    StudentArchiveService,
  ],
})
export class StudentsModule {}
