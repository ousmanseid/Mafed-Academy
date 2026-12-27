import { Global, Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { KelemeModule } from '../keleme/keleme.module.js';
import { IamMailerService } from './iam-mailer.service.js';
import { ImapInboxService } from './imap-inbox.service.js';
import { ImapSyncService } from './imap-sync.service.js';
import { StorageModule } from '../storage/storage.module.js';
import { BackupService } from './backup/backup.service.js';
import { SecurityStatusService } from './security-status.service.js';
import { IamService } from './iam.service.js';
import { IamController } from './iam.controller.js';
import { SharedAuditController } from './shared-audit.controller.js';
import { EmailSettingsController } from './email-settings.controller.js';

@Global()
@Module({
  imports: [DatabaseModule, AuditModule, AuthModule, KelemeModule, StorageModule],
  controllers: [IamController, SharedAuditController, EmailSettingsController],
  providers: [IamMailerService, ImapInboxService, ImapSyncService, IamService, BackupService, SecurityStatusService],
  exports: [IamMailerService, ImapInboxService, ImapSyncService, IamService, BackupService],
})
export class IamModule { }
