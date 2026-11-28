import {
  Controller,
  Get,
  Param,
  Query,
  Res,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileDownloadService } from './file-download.service.js';
import { PrivateStorageAdapter } from './private-storage.adapter.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { PublicRoute } from '../auth/decorators/auth.decorators.js';
import { ActorCode, Errors } from '@mafed/shared';

/** Shape returned by the legacy document-attachment repository used by downloads. */
interface DocumentAttachmentRecord {
  id: string;
  storageKey: string;
  fileName: string;
  mimeType: string | null;
}

interface AttachmentRepository {
  documentAttachment: {
    findUnique(args: { where: { id: string } }): Promise<DocumentAttachmentRecord | null>;
  };
}

@Controller('files')
export class FileController {
  constructor(
    private readonly downloadService: FileDownloadService,
    private readonly storage: PrivateStorageAdapter,
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Secure, signed file download endpoint (SC-24, TC-090)
   * GET /api/v1/files/:fileId/download?token=...&expires=...
   */
  @PublicRoute() // Verified cryptographically via HMAC signed token
  @Get(':fileId/download')
  async download(
    @Param('fileId') fileId: string,
    @Query('token') token: string,
    @Query('expires') expires: string,
    @Res() res: Response,
  ): Promise<void> {
    const expiresTimestamp = Number(expires);
    this.downloadService.verifyToken(fileId, token, expiresTimestamp);

    // Retrieve file metadata from PostgreSQL document_file (or legacy test mock documentAttachment)
    let fileRecord: DocumentAttachmentRecord | null = null;

    if (typeof (this.prisma as any)?.documentFile?.findUnique === 'function') {
      const doc = await this.prisma.documentFile.findUnique({
        where: { id: fileId },
      });
      if (doc) {
        if (doc.scanStatus !== 'Clean') {
          throw Errors.forbidden('File is quarantined or failed security screening.', 'FILE_QUARANTINED');
        }
        fileRecord = {
          id: doc.id,
          storageKey: doc.storageKey,
          fileName: doc.originalFilename,
          mimeType: doc.mimeType,
        };
      }
    }

    if (!fileRecord) {
      const attachmentRepo = this.prisma as unknown as AttachmentRepository;
      if (typeof attachmentRepo?.documentAttachment?.findUnique === 'function') {
        fileRecord = await attachmentRepo.documentAttachment.findUnique({
          where: { id: fileId },
        });
      }
    }

    if (!fileRecord) {
      // SC-08: Uniform 404
      throw Errors.notFound('The requested file was not found.');
    }

    // Read buffer from private storage
    const buffer = await this.storage.read(fileRecord.storageKey);

    // Write audit log for file access (SC-21)
    await this.audit.log({
      entityType: 'DocumentAttachment',
      entityId: fileId,
      action: 'LOGIN', // Download/Access
      actorCode: ActorCode.ACT_16,
    });

    res.setHeader('Content-Type', fileRecord.mimeType || 'application/octet-stream');
    res.setHeader('Content-Length', buffer.length.toString());
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileRecord.fileName)}"`);
    res.status(HttpStatus.OK).send(buffer);
  }
}
