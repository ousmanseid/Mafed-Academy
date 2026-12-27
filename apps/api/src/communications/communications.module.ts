import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { EventsModule } from '../events/events.module.js';
import { MessagingModule } from '../messaging/messaging.module.js';

// Services
import { AnnouncementService } from './announcement.service.js';
import { InstitutionalRequestService } from './institutional-request.service.js';
import { NotificationDispatcherService } from './notification-dispatcher.service.js';
import { NewsletterService } from './newsletter.service.js';
import { SmsAdminService } from './sms-admin.service.js';

// Controller
import { CommunicationsController } from './communications.controller.js';
import { PublicCommunicationsController } from './public-communications.controller.js';
import { SmsAdminController } from './sms-admin.controller.js';

/**
 * Enterprise Multichannel Communications Module (MOD-13)
 * Source Authority: ARCHITECTURE.md, WF-15, WF-17, TC-052, TC-053, TC-054, SC-19, EV-11
 */
@Module({
  imports: [DatabaseModule, AuditModule, EventsModule, MessagingModule],
  controllers: [CommunicationsController, PublicCommunicationsController, SmsAdminController],
  providers: [
    AnnouncementService,
    InstitutionalRequestService,
    NotificationDispatcherService,
    NewsletterService,
    SmsAdminService,
  ],
  exports: [
    AnnouncementService,
    InstitutionalRequestService,
    NotificationDispatcherService,
  ],
})
export class CommunicationsModule {}
