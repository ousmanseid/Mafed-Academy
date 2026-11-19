import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { EventsModule } from '../events/events.module.js';
import { GuardianProfileService } from './guardian-profile.service.js';
import { ParentStudentLinkService } from './parent-student-link.service.js';
import { PrimaryContactService } from './primary-contact.service.js';
import { ChildContextGuard } from './guards/child-context.guard.js';
import { ParentPortalController } from './parent-portal.controller.js';

@Module({
  imports: [DatabaseModule, AuditModule, EventsModule],
  controllers: [ParentPortalController],
  providers: [
    GuardianProfileService,
    ParentStudentLinkService,
    PrimaryContactService,
    ChildContextGuard,
  ],
  exports: [
    GuardianProfileService,
    ParentStudentLinkService,
    PrimaryContactService,
    ChildContextGuard,
  ],
})
export class ParentsModule {}
