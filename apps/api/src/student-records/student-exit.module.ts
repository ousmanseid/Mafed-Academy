import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { EventsModule } from '../events/events.module.js';
import { ExaminationsModule } from '../examinations/examinations.module.js';
import { PortalsModule } from '../portals/portals.module.js';
import { StudentExitController } from './student-exit.controller.js';
import { StudentExitService } from './student-exit.service.js';
import { StudentReturnService } from './student-return.service.js';
import { StudentTransferService } from './student-transfer.service.js';

@Module({
  imports: [DatabaseModule, AuditModule, AuthModule, EventsModule, ExaminationsModule, PortalsModule],
  controllers: [StudentExitController],
  providers: [StudentExitService, StudentTransferService, StudentReturnService],
})
export class StudentExitModule {}
