import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { ConfigModule } from '../config/config.module.js';
import { FileValidationService } from './file-validation.service.js';
import { ClamavScannerService } from './clamav-scanner.service.js';
import { PrivateStorageAdapter } from './private-storage.adapter.js';
import { FileDownloadService } from './file-download.service.js';
import { FileController } from './file.controller.js';

@Module({
  imports: [DatabaseModule, AuditModule, ConfigModule],
  controllers: [FileController],
  providers: [
    FileValidationService,
    ClamavScannerService,
    PrivateStorageAdapter,
    FileDownloadService,
  ],
  exports: [
    FileValidationService,
    ClamavScannerService,
    PrivateStorageAdapter,
    FileDownloadService,
  ],
})
export class StorageModule {}
