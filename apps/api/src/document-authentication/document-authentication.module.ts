import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { DocumentAuthenticationController } from './document-authentication.controller.js';
import { DocumentAuthenticationService } from './document-authentication.service.js';
import { DocumentReader } from './document-reader.js';

@Module({
  imports: [DatabaseModule, AuditModule, AuthModule, StorageModule],
  controllers: [DocumentAuthenticationController],
  providers: [DocumentAuthenticationService, DocumentReader],
  exports: [DocumentAuthenticationService],
})
export class DocumentAuthenticationModule {}
