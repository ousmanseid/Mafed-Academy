import { forwardRef, Module } from '@nestjs/common';
import { YearResultsService } from '../examinations/year-results.service.js';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { EventsModule } from '../events/events.module.js';
import { PortalsModule } from '../portals/portals.module.js';
import { GuardianProfileService } from './guardian-profile.service.js';
import { ParentStudentLinkService } from './parent-student-link.service.js';
import { PrimaryContactService } from './primary-contact.service.js';
import { GuardianManagementService } from './guardian-management.service.js';
import { ChildContextGuard } from './guards/child-context.guard.js';
import { ParentPortalController } from './parent-portal.controller.js';
import { RegistrarGuardiansController } from './registrar-guardians.controller.js';

@Module({
  imports: [DatabaseModule, AuditModule, EventsModule, forwardRef(() => PortalsModule)],
  controllers: [ParentPortalController, RegistrarGuardiansController],
  providers: [
    GuardianProfileService,
    ParentStudentLinkService,
    PrimaryContactService,
    GuardianManagementService,
    YearResultsService,
    ChildContextGuard,
  ],
  exports: [
    GuardianProfileService,
    ParentStudentLinkService,
    PrimaryContactService,
    GuardianManagementService,
    ChildContextGuard,
  ],
})
export class ParentsModule {}
