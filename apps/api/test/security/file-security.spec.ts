import { describe, expect, it, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { FileValidationService } from '../../src/storage/file-validation.service.js';
import { ClamavScannerService, EICAR_TEST_STRING } from '../../src/storage/clamav-scanner.service.js';
import { PrivateStorageAdapter } from '../../src/storage/private-storage.adapter.js';
import { FileDownloadService } from '../../src/storage/file-download.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('Phase 4 File Security & Antivirus Pipeline (TC-088..TC-090)', () => {
  const config = {
    get: (key: string, def: unknown) => def,
  } as unknown as ConfigService;

  let validationService: FileValidationService;
  let scannerService: ClamavScannerService;
  let storageAdapter: PrivateStorageAdapter;
  let downloadService: FileDownloadService;

  beforeEach(() => {
    validationService = new FileValidationService(config);
    scannerService = new ClamavScannerService(config);
    storageAdapter = new PrivateStorageAdapter(config);
    downloadService = new FileDownloadService(config);
  });

  it('TC-088: blocks disguised executable scripts claiming to be PDF documents', () => {
    const maliciousScript = Buffer.from('#!/usr/bin/env bash\necho "Malicious payload"');

    expect(() =>
      validationService.validate(maliciousScript, 'application/pdf', 'innocent.pdf'),
    ).toThrow(SmisDomainError);
  });

  it('TC-089: intercepts and blocks files infected with EICAR malware signature', async () => {
    const infectedBuffer = Buffer.from(
      `%PDF-1.4\n${EICAR_TEST_STRING}\n%%EOF`,
    );

    await expect(scannerService.scan(infectedBuffer)).rejects.toThrow('malware detected');
  });

  it('TC-090: enforces path traversal prevention and signed token validation', () => {
    expect(() => storageAdapter.resolveSafePath('../../../etc/shadow')).toThrow(SmisDomainError);
    expect(() => storageAdapter.resolveSafePath('..\\..\\windows\\system32')).toThrow(SmisDomainError);

    const { token, expiresAt } = downloadService.generateSignedToken('doc_secure_123', 15);
    expect(() => downloadService.verifyToken('doc_secure_123', token, expiresAt)).not.toThrow();

    // Wrong fileId must fail verification
    expect(() => downloadService.verifyToken('different_file_id', token, expiresAt)).toThrow(
      SmisDomainError,
    );
  });
});
