import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { NotificationPreferenceService } from './notification-preference.service.js';
import { NotificationPreferenceController } from './notification-preference.controller.js';

/** Per-user notification preferences for every actor (Part 4). */
@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [NotificationPreferenceController],
  providers: [NotificationPreferenceService],
  exports: [NotificationPreferenceService],
})
export class NotificationPreferencesModule {}
