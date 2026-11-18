import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { FileDownloadService } from '../../src/storage/file-download.service.js';
import { FileController } from '../../src/storage/file.controller.js';
import { PrivateStorageAdapter } from '../../src/storage/private-storage.adapter.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';
import type { Response } from 'express';

describe('FileDownloadService & FileController (SC-24, TC-090)', () => {
  let downloadService: FileDownloadService;
  let mockConfig: ConfigService;

  beforeEach(() => {
    mockConfig = {
      get: vi.fn((key: string, defaultVal: unknown) => defaultVal),
    } as unknown as ConfigService;

    downloadService = new FileDownloadService(mockConfig);
  });

  describe('HMAC Signed Download Token Validation', () => {
    it('generates and verifies valid signed token', () => {
      const fileId = 'doc_file_101';
      const { token, expiresAt } = downloadService.generateSignedToken(fileId, 15);

      expect(() => downloadService.verifyToken(fileId, token, expiresAt)).not.toThrow();
    });

    it('rejects expired token with TOKEN_EXPIRED subcode', () => {
      const fileId = 'doc_file_102';
      const { token } = downloadService.generateSignedToken(fileId, -5); // 5 minutes ago

      try {
        downloadService.verifyToken(fileId, token, Date.now() - 1000);
        expect.fail('Expected expired token error');
      } catch (err) {
        expect(err).toBeInstanceOf(SmisDomainError);
        expect((err as SmisDomainError).subCode).toBe('TOKEN_EXPIRED');
      }
    });

    it('rejects tampered token with TOKEN_INVALID subcode', () => {
      const fileId = 'doc_file_103';
      const { expiresAt } = downloadService.generateSignedToken(fileId, 15);

      try {
        downloadService.verifyToken(fileId, 'tampered_invalid_token_hash_string', expiresAt);
        expect.fail('Expected invalid token error');
      } catch (err) {
        expect(err).toBeInstanceOf(SmisDomainError);
        expect((err as SmisDomainError).subCode).toBe('TOKEN_INVALID');
      }
    });
  });

  describe('FileController Secure Streaming', () => {
    it('streams file buffer and writes audit entry upon valid token verification', async () => {
      const mockStorage = {
        read: vi.fn().mockResolvedValue(Buffer.from('%PDF-1.4 file content')),
      } as unknown as PrivateStorageAdapter;

      const mockPrisma = {
        documentAttachment: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'file_valid_1',
            storageKey: 'file_storage_key.pdf',
            fileName: 'admission_transcript.pdf',
            mimeType: 'application/pdf',
          }),
        },
      } as unknown as PrismaService;

      const mockAudit = {
        log: vi.fn().mockResolvedValue(undefined),
      } as unknown as AuditLogService;

      const controller = new FileController(downloadService, mockStorage, mockPrisma, mockAudit);

      const { token, expiresAt } = downloadService.generateSignedToken('file_valid_1', 15);

      const headers: Record<string, string> = {};
      const res = {
        setHeader: (name: string, val: string) => {
          headers[name] = val;
        },
        status: vi.fn().mockReturnThis(),
        send: vi.fn(),
      } as unknown as Response;

      await controller.download('file_valid_1', token, expiresAt.toString(), res);

      expect(headers['Content-Type']).toBe('application/pdf');
      expect(headers['Content-Disposition']).toContain('admission_transcript.pdf');
      expect(res.send).toHaveBeenCalledWith(expect.any(Buffer));
      expect(mockAudit.log).toHaveBeenCalledTimes(1);
    });
  });
});
