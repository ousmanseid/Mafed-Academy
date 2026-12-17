import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { MessagingPolicyService } from './messaging-policy.service.js';
import { MessagingService } from './messaging.service.js';
import { MessagingController } from './messaging.controller.js';

/** Messages between authorized users (direct, department, grade staff, class and staff groups). */
@Module({
  imports: [DatabaseModule, AuditModule, StorageModule],
  controllers: [MessagingController],
  providers: [MessagingPolicyService, MessagingService],
  exports: [MessagingPolicyService, MessagingService],
})
export class MessagingModule {}
