import { Global, Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { KelemeModule } from '../keleme/keleme.module.js';
import { IamMailerService } from './iam-mailer.service.js';
import { IamService } from './iam.service.js';
import { IamController } from './iam.controller.js';
import { AuditorController, SharedAuditController } from './auditor.controller.js';

@Global()
@Module({
  imports: [DatabaseModule, AuditModule, AuthModule, KelemeModule],
  controllers: [IamController, AuditorController, SharedAuditController],
  providers: [IamMailerService, IamService],
  exports: [IamMailerService, IamService],
})
export class IamModule {}
