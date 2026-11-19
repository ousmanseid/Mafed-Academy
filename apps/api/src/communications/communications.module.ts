import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { EventsModule } from '../events/events.module.js';

// Services
import { AnnouncementService } from './announcement.service.js';
import { InstitutionalRequestService } from './institutional-request.service.js';
import { NotificationDispatcherService } from './notification-dispatcher.service.js';
import { AlumniService } from './alumni.service.js';

// Controller
import { CommunicationsController } from './communications.controller.js';

/**
 * Enterprise Multichannel Communications Module (MOD-13)
 * Source Authority: ARCHITECTURE.md, WF-15, WF-17, TC-052, TC-053, TC-054, SC-19, EV-11
 */
@Module({
  imports: [DatabaseModule, AuditModule, EventsModule],
  controllers: [CommunicationsController],
  providers: [
    AnnouncementService,
    InstitutionalRequestService,
    NotificationDispatcherService,
    AlumniService,
  ],
  exports: [
    AnnouncementService,
    InstitutionalRequestService,
    NotificationDispatcherService,
    AlumniService,
  ],
})
export class CommunicationsModule {}
