import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { StorageModule } from '../storage/storage.module.js';

// Services
import { DigitalStudentCardService } from './digital-student-card.service.js';
import { StudentServicesService } from './student-services.service.js';

// Controller
import { StudentServicesController } from './student-services.controller.js';

/**
 * Enterprise Digital Student Services Module (MOD-14)
 * Source Authority: ARCHITECTURE.md, FR-023, TC-064, TC-065, UC-46, TBD-19
 */
@Module({
  imports: [DatabaseModule, AuditModule, StorageModule],
  controllers: [StudentServicesController],
  providers: [DigitalStudentCardService, StudentServicesService],
  exports: [DigitalStudentCardService, StudentServicesService],
})
export class StudentServicesModule {}
