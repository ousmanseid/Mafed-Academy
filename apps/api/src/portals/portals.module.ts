import { forwardRef, Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { IamModule } from '../iam/iam.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { ParentsModule } from '../parents/parents.module.js';
import { EnrollmentWorkflowService } from './enrollment-workflow.service.js';
import {
  AdmissionsWorkflowController,
  FinanceWorkflowController,
  RegistrarWorkflowController,
  StudentWorkflowController,
} from './enrollment-workflow.controller.js';
import { OperationsPortalService } from './operations-portal.service.js';
import { OperationsPortalController } from './operations-portal.controller.js';
import { AcademicRecordsService } from './academic-records.service.js';
import { StudentAcademicResultsService } from './student-academic-results.service.js';
import { YearResultsService } from '../examinations/year-results.service.js';
import { StudentCourseManagementService } from './student-course-management.service.js';
import { StudentPortalService } from './student-portal.service.js';

@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    AuthModule,
    IamModule,
    StorageModule,
    forwardRef(() => ParentsModule),
  ],
  controllers: [
    AdmissionsWorkflowController,
    FinanceWorkflowController,
    RegistrarWorkflowController,
    StudentWorkflowController,
    OperationsPortalController,
  ],
  providers: [
    EnrollmentWorkflowService,
    OperationsPortalService,
    AcademicRecordsService,
    StudentAcademicResultsService,
    StudentPortalService,
    StudentCourseManagementService,
    YearResultsService,
  ],
  exports: [EnrollmentWorkflowService, OperationsPortalService, AcademicRecordsService, StudentAcademicResultsService],
})
export class PortalsModule {}
