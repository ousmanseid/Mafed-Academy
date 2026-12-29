import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ActorCode, Errors } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  PublicRoute,
  RequireActor,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { FileDownloadService } from './file-download.service.js';
import { PrivateStorageAdapter } from './private-storage.adapter.js';
import { FileValidationService } from './file-validation.service.js';
import { ClamavScannerService } from './clamav-scanner.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RateLimiterGuard } from '../common/guards/rate-limiter.guard.js';
import { RateLimiterService } from '../common/guards/rate-limiter.service.js';

interface DocumentAttachmentRecord {
  id: string;
  storageKey: string;
  originalFilename?: string;
  fileName?: string;
  mimeType: string;
  scanStatus?: string;
  uploadedByUserId?: string;
}

const ANONYMOUS_UPLOAD_USER_ID = '00000000-0000-0000-0000-000000000000';

const STAFF_FILE_VIEW_ACTORS = new Set<string>([
  ActorCode.ACT_01,
  ActorCode.ACT_02,
  ActorCode.ACT_03,
  ActorCode.ACT_04,
  ActorCode.ACT_05,
  ActorCode.ACT_06,
  ActorCode.ACT_07,
]);

/**
 * Enterprise Secure File Upload, Inline Preview & Download Controller
 * Supports both authenticated institutional previews (/files/:fileId/view),
 * signed temporary download links (/files/:fileId/download?token=...&expiresAt=...),
 * and authenticated file uploads (/files/upload).
 */
@Controller('files')
@UseGuards(SmisAuthzGuard)
export class FileController {
  constructor(
    private readonly downloadService: FileDownloadService,
    private readonly storage: PrivateStorageAdapter,
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly fileValidation?: FileValidationService,
    @Optional() private readonly virusScanner?: ClamavScannerService,
    @Optional() private readonly rateLimiter?: RateLimiterService,
  ) {}

  private sanitizeFilename(name: string): string {
    const base = name.replace(/["\\\r\n/]/g, '_').trim();
    return base.length > 0 ? base : 'document.bin';
  }

  private async findFileRecord(fileId: string): Promise<DocumentAttachmentRecord | null> {
    const prismaAny = this.prisma as unknown as {
      documentFile?: { findUnique(args: { where: { id: string } }): Promise<DocumentAttachmentRecord | null> };
      documentAttachment?: { findUnique(args: { where: { id: string } }): Promise<DocumentAttachmentRecord | null> };
    };

    if (prismaAny.documentFile) {
      const found = await prismaAny.documentFile.findUnique({ where: { id: fileId } });
      if (found) return found;
    }

    if (prismaAny.documentAttachment) {
      return await prismaAny.documentAttachment.findUnique({ where: { id: fileId } });
    }

    return null;
  }

  private async assertCanAccessFile(
    fileId: string,
    fileRecord: DocumentAttachmentRecord,
    session?: SmisSession,
  ): Promise<void> {
    if (!session) {
      throw Errors.unauthorized('Authentication is required to access this document.');
    }

    if (STAFF_FILE_VIEW_ACTORS.has(session.actorCode)) {
      return;
    }

    if (fileRecord.uploadedByUserId && fileRecord.uploadedByUserId === session.userId) {
      return;
    }

    if (session.actorCode === ActorCode.ACT_13) {
      const [appDoc, transferDoc] = await Promise.all([
        this.prisma.applicationDocument.findFirst({
          where: {
            documentFileId: fileId,
            application: { applicantUserId: session.userId },
          },
          select: { id: true },
        }),
        this.prisma.transferRecord.findFirst({
          where: {
            transcriptFileId: fileId,
            application: { applicantUserId: session.userId },
          },
          select: { id: true },
        }),
      ]);
      if (appDoc || transferDoc) return;
    }

    if (session.actorCode === ActorCode.ACT_11) {
      const student = await this.prisma.student.findFirst({
        where: { person: { userAccount: { id: session.userId } } },
        select: { id: true, personId: true },
      });
      if (student) {
        const readsMaterials = typeof (this.prisma as any).teachingMaterial?.findFirst === 'function';
        const [appDoc, transferDoc, subFile, enrollments] = await Promise.all([
          this.prisma.applicationDocument.findFirst({
            where: {
              documentFileId: fileId,
              application: { applicantPersonId: student.personId },
            },
            select: { id: true },
          }),
          typeof (this.prisma as any).transferRecord?.findFirst === 'function'
            ? this.prisma.transferRecord.findFirst({
                where: {
                  transcriptFileId: fileId,
                  application: { applicantPersonId: student.personId },
                },
                select: { id: true },
              })
            : null,
          // Student's own assignment submission file
          typeof (this.prisma as any).submissionFile?.findFirst === 'function'
            ? this.prisma.submissionFile.findFirst({
                where: {
                  documentFileId: fileId,
                  assignmentSubmission: { studentEnrollment: { studentId: student.id } },
                },
                select: { id: true },
              })
            : null,
          readsMaterials
            ? this.prisma.studentEnrollment.findMany({
                where: { studentId: student.id, sectionId: { not: null }, status: { in: ['Active', 'Repeating', 'Completed'] } },
                select: {
                  academicYearId: true,
                  sectionId: true,
                  courseRegistrations: { where: { status: { not: 'Dropped' } }, select: { subjectId: true } },
                },
                take: 10,
              })
            : [],
        ]);
        if (appDoc || transferDoc || subFile) return;

        // Teaching materials & assignment attachments for courses the student is actively registered in
        if (readsMaterials) {
          const secFilters = enrollments
            .filter((e) => e.sectionId)
            .map((e) => ({
              academicYearId: e.academicYearId,
              sectionId: e.sectionId!,
              isActive: true,
              ...(e.courseRegistrations.length > 0
                ? { subjectId: { in: e.courseRegistrations.map((c) => c.subjectId) } }
                : {}),
            }));
          if (secFilters.length > 0) {
            const material = await this.prisma.teachingMaterial.findFirst({
              where: {
                documentFileId: fileId,
                teacherAssignment: { OR: secFilters },
              },
              select: { id: true },
            });
            if (material) return;
          }
        }
      }
    }

    if (
      session.actorCode === ActorCode.ACT_08 ||
      session.actorCode === ActorCode.ACT_09 ||
      session.actorCode === ActorCode.ACT_10
    ) {
      // Teacher can inspect submission files for assignments they own
      const readsEvidence = typeof (this.prisma as any).absenceExplanation?.findFirst === 'function';
      const [subFile, mat, teacherTAs] = await Promise.all([
        typeof (this.prisma as any).submissionFile?.findFirst === 'function'
          ? this.prisma.submissionFile.findFirst({
              where: {
                documentFileId: fileId,
                assignmentSubmission: {
                  assignment: {
                    teacherAssignment: { employee: { person: { userAccount: { id: session.userId } } } },
                  },
                },
              },
              select: { id: true },
            })
          : null,
        // Teacher can inspect their own published teaching materials & assignment attachments
        typeof (this.prisma as any).teachingMaterial?.findFirst === 'function'
          ? this.prisma.teachingMaterial.findFirst({
              where: {
                documentFileId: fileId,
                teacherAssignment: { employee: { person: { userAccount: { id: session.userId } } } },
              },
              select: { id: true },
            })
          : null,
        readsEvidence
          ? this.prisma.teacherAssignment.findMany({
              where: { isActive: true, employee: { person: { userAccount: { id: session.userId } } } },
              select: { sectionId: true },
              take: 50,
            })
          : [],
      ]);
      if (subFile || mat) return;

      // Teacher can inspect absence-explanation evidence for sections they are assigned to
      if (readsEvidence) {
        const sectionIds = [...new Set(teacherTAs.map((t) => t.sectionId))];
        if (sectionIds.length > 0) {
          const exp = await this.prisma.absenceExplanation.findFirst({
            where: {
              evidenceFileId: fileId,
              attendanceRecord: { studentEnrollment: { sectionId: { in: sectionIds } } },
            },
            select: { id: true },
          });
          if (exp) return;
        }
      }
    }

    if (session.actorCode === ActorCode.ACT_12) {
      const [ownGuardianDoc, guardianLinks] = await Promise.all([
        this.prisma.parentStudentLink.findFirst({
          where: {
            legalDocumentFileId: fileId,
            guardian: { person: { userAccount: { id: session.userId } } },
          },
          select: { id: true },
        }),
        this.prisma.parentStudentLink.findMany({
          where: {
            verificationStatus: 'Verified',
            isActive: true,
            guardian: { person: { userAccount: { id: session.userId } } },
          },
          include: { student: { select: { id: true, personId: true } } },
        }),
      ]);
      if (ownGuardianDoc) return;

      const personIds = guardianLinks.map((g) => g.student.personId);
      const academicStudentIds = guardianLinks.filter((g) => (g as any).academicAccess !== false).map((g) => g.student.id);
      const [appDoc, transferDoc, wardSubFile] = await Promise.all([
        personIds.length > 0
          ? this.prisma.applicationDocument.findFirst({
              where: {
                documentFileId: fileId,
                application: { applicantPersonId: { in: personIds } },
              },
              select: { id: true },
            })
          : null,
        personIds.length > 0 && typeof (this.prisma as any).transferRecord?.findFirst === 'function'
          ? this.prisma.transferRecord.findFirst({
              where: {
                transcriptFileId: fileId,
                application: { applicantPersonId: { in: personIds } },
              },
              select: { id: true },
            })
          : null,
        academicStudentIds.length > 0 && typeof (this.prisma as any).submissionFile?.findFirst === 'function'
          ? this.prisma.submissionFile.findFirst({
              where: {
                documentFileId: fileId,
                assignmentSubmission: { studentEnrollment: { studentId: { in: academicStudentIds } } },
              },
              select: { id: true },
            })
          : null,
      ]);
      if (appDoc || transferDoc || wardSubFile) return;
    }

    throw Errors.forbidden('You do not have permission to view or download this document.');
  }

  /**
   * Uploads a PDF/JPEG/PNG document into private storage and registers DocumentFile in PostgreSQL.
   * Accepts JSON payload `{ fileDataUrl?, base64Content?, mimeType?, originalName }`.
   */
  @Post('upload')
  @PublicRoute()
  @UseGuards(RateLimiterGuard)
  @HttpCode(HttpStatus.CREATED)
  async uploadDocument(
    @Body()
    body: {
      fileDataUrl?: string;
      base64Content?: string;
      mimeType?: string;
      originalName?: string;
      fileName?: string;
    },
    @CurrentSession() session?: SmisSession,
    @Req() req?: Request,
  ) {
    // The application form uploads before anyone is signed in; one address may not fill the disk.
    if (!session?.userId) {
      const check = this.rateLimiter?.checkLimit(`upload-visitor:${req?.ip || 'unknown'}`, 60, 600);
      if (check && !check.isAllowed) throw Errors.rateLimitExceeded(check.resetSeconds);
    }
    let declaredMime = (body?.mimeType || '').trim().toLowerCase();
    let base64Raw = (body?.base64Content || '').trim();

    if (body?.fileDataUrl) {
      const match = /^data:([^;,]+);base64,(.+)$/i.exec(body.fileDataUrl.trim());
      if (!match || !match[1] || !match[2]) {
        throw Errors.fileValidation('Invalid data URL format for document upload.', 'INVALID_DATA_URL');
      }
      declaredMime = match[1].toLowerCase();
      base64Raw = match[2];
    }

    if (!base64Raw) {
      throw Errors.fileValidation('Document payload is empty or missing base64 data.', 'EMPTY_FILE');
    }

    const originalName = this.sanitizeFilename(body?.originalName || body?.fileName || 'document.pdf');
    const buffer = Buffer.from(base64Raw, 'base64');
    if (buffer.length === 0 || buffer.length > 10 * 1024 * 1024) {
      throw Errors.fileValidation('Uploaded document must be between 1 byte and 10 MB.', 'INVALID_FILE_SIZE');
    }
    if (this.fileValidation) {
      this.fileValidation.validate(
        buffer,
        declaredMime || 'application/pdf',
        originalName,
      );
    }

    if (this.virusScanner) {
      await this.virusScanner.scan(buffer);
    }

    const stored = await this.storage.save(buffer, originalName);
    const saved = await this.prisma.documentFile.create({
      data: {
        storageKey: stored.storageKey,
        originalFilename: originalName,
        mimeType: declaredMime || 'application/pdf',
        byteSize: BigInt(stored.sizeBytes),
        sha256Hex: stored.sha256Checksum ?? '',
        scanStatus: 'Clean',
        uploadedByUserId: session?.userId || ANONYMOUS_UPLOAD_USER_ID,
      },
    });

    await this.audit.log({
      entityType: 'DocumentFile',
      entityId: saved.id,
      action: 'CREATE',
      actorCode: session?.actorCode || ActorCode.ACT_13,
      afterState: {
        originalFilename: saved.originalFilename,
        mimeType: saved.mimeType,
        byteSize: Number(saved.byteSize),
        sha256Hex: saved.sha256Hex,
      },
    });

    return {
      id: saved.id,
      fileName: saved.originalFilename,
      mimeType: saved.mimeType,
      byteSize: Number(saved.byteSize),
      sha256Hex: saved.sha256Hex,
      scanStatus: saved.scanStatus,
    };
  }

  /**
   * Streams document bytes inline at original quality for authenticated document viewer preview
   */
  @Get(':fileId/view')
  @RequireActor(
    ActorCode.ACT_01,
    ActorCode.ACT_02,
    ActorCode.ACT_03,
    ActorCode.ACT_04,
    ActorCode.ACT_05,
    ActorCode.ACT_06,
    ActorCode.ACT_07,
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_11,
    ActorCode.ACT_12,
    ActorCode.ACT_13,
  )
  async viewInline(
    @Param('fileId', ParseUUIDPipe) fileId: string,
    @Res() res: Response,
    @CurrentSession() session?: SmisSession,
  ) {
    const fileRecord = await this.findFileRecord(fileId);
    if (!fileRecord) {
      throw Errors.notFound('Document file not found.');
    }

    await this.assertCanAccessFile(fileId, fileRecord, session);

    if (typeof (this.storage as any).openReadStream === 'function') {
      const { stream, sizeBytes } = await (this.storage as any).openReadStream(
        fileRecord.storageKey,
      );
      const displayName = this.sanitizeFilename(
        fileRecord.originalFilename || fileRecord.fileName || 'document',
      );

      await this.audit.log({
        entityType: 'DocumentFile',
        entityId: fileId,
        action: 'VIEW',
        actorCode: session?.actorCode || ActorCode.ACT_05,
        afterState: { fileName: displayName, mode: 'inline' },
      });

      res.setHeader('Content-Type', fileRecord.mimeType);
      res.setHeader('Content-Disposition', `inline; filename="${displayName}"`);
      res.setHeader('Content-Length', String(sizeBytes));
      res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(HttpStatus.OK);
      return stream.pipe(res);
    }

    const buffer = await this.storage.read(fileRecord.storageKey);
    const displayName = this.sanitizeFilename(
      fileRecord.originalFilename || fileRecord.fileName || 'document',
    );

    await this.audit.log({
      entityType: 'DocumentFile',
      entityId: fileId,
      action: 'VIEW',
      actorCode: session?.actorCode || ActorCode.ACT_05,
      afterState: { fileName: displayName, mode: 'inline' },
    });

    res.setHeader('Content-Type', fileRecord.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${displayName}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(HttpStatus.OK).send(buffer);
  }

  /**
   * Issues a short-lived HMAC-signed download URL for authorized actors
   */
  @Get(':fileId/signed-url')
  @RequireActor(
    ActorCode.ACT_01,
    ActorCode.ACT_02,
    ActorCode.ACT_03,
    ActorCode.ACT_04,
    ActorCode.ACT_05,
    ActorCode.ACT_06,
    ActorCode.ACT_07,
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_11,
    ActorCode.ACT_12,
    ActorCode.ACT_13,
  )
  async getSignedUrl(
    @Param('fileId', ParseUUIDPipe) fileId: string,
    @CurrentSession() session?: SmisSession,
  ) {
    const fileRecord = await this.findFileRecord(fileId);
    if (!fileRecord) {
      throw Errors.notFound('Document file not found.');
    }

    await this.assertCanAccessFile(fileId, fileRecord, session);
    const { token, expiresAt } = this.downloadService.generateSignedToken(fileId, 15);
    return {
      fileId,
      token,
      expiresAt,
      downloadUrl: `/api/v1/files/${fileId}/download?token=${encodeURIComponent(token)}&expiresAt=${expiresAt}`,
      viewUrl: `/api/v1/files/${fileId}/view`,
    };
  }

  /**
   * Secure file download endpoint supporting EITHER cryptographic signed tokens
   * OR authenticated staff/applicant sessions.
   */
  @Get(':fileId/download')
  @PublicRoute()
  async download(
    @Param('fileId') fileId: string,
    @Query('token') token: string,
    @Query('expiresAt') expiresAt: string,
    @Res() res: Response,
    @CurrentSession() session?: SmisSession,
    @Query('disposition') disposition?: string,
    @Query('expires') legacyExpires?: string,
  ) {
    const fileRecord = await this.findFileRecord(fileId);
    if (!fileRecord) {
      throw Errors.notFound('Document file not found.');
    }
    if (fileRecord.scanStatus && fileRecord.scanStatus !== 'Clean') {
      throw Errors.forbidden('File is quarantined or failed security screening.', 'FILE_QUARANTINED');
    }

    const effectiveExpiresAt = expiresAt || legacyExpires;
    if (token && effectiveExpiresAt) {
      this.downloadService.verifyToken(fileId, token, Number(effectiveExpiresAt));
    } else {
      await this.assertCanAccessFile(fileId, fileRecord, session);
    }

    if (typeof (this.storage as any).openReadStream === 'function') {
      const { stream, sizeBytes } = await (this.storage as any).openReadStream(
        fileRecord.storageKey,
      );
      const fileName = this.sanitizeFilename(
        fileRecord.originalFilename || fileRecord.fileName || 'document.bin',
      );
      const dispMode = disposition === 'inline' ? 'inline' : 'attachment';

      await this.audit.log({
        entityType: 'DocumentAttachment',
        entityId: fileId,
        action: 'EXPORT',
        actorCode: session?.actorCode || 'PUBLIC_TOKEN',
        afterState: { fileName, accessedAt: new Date().toISOString() },
      });

      res.setHeader('Content-Type', fileRecord.mimeType);
      res.setHeader('Content-Disposition', `${dispMode}; filename="${fileName}"`);
      res.setHeader('Content-Length', String(sizeBytes));
      res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(HttpStatus.OK);
      return stream.pipe(res);
    }

    const buffer = await this.storage.read(fileRecord.storageKey);
    const fileName = this.sanitizeFilename(
      fileRecord.originalFilename || fileRecord.fileName || 'document.bin',
    );
    const dispMode = disposition === 'inline' ? 'inline' : 'attachment';

    await this.audit.log({
      entityType: 'DocumentAttachment',
      entityId: fileId,
      action: 'EXPORT',
      actorCode: session?.actorCode || 'PUBLIC_TOKEN',
      afterState: { fileName, accessedAt: new Date().toISOString() },
    });

    res.setHeader('Content-Type', fileRecord.mimeType);
    res.setHeader('Content-Disposition', `${dispMode}; filename="${fileName}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    return res.status(HttpStatus.OK).send(buffer);
  }
}
