import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { FileValidationService } from '../../src/storage/file-validation.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('FileValidationService Magic Bytes & MIME Screening (SC-22, TC-088)', () => {
  let service: FileValidationService;
  let mockConfig: ConfigService;

  beforeEach(() => {
    mockConfig = {
      get: vi.fn((key: string, defaultVal: unknown) => defaultVal),
    } as unknown as ConfigService;

    service = new FileValidationService(mockConfig);
  });

  it('validates authentic PDF file with %PDF- header', () => {
    const pdfBuffer = Buffer.from('%PDF-1.4 sample document content here');
    const result = service.validate(pdfBuffer, 'application/pdf', 'transcript.pdf');

    expect(result.mimeType).toBe('application/pdf');
    expect(result.sizeBytes).toBe(pdfBuffer.length);
  });

  it('validates authentic PNG file with standard magic bytes', () => {
    const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
    const result = service.validate(pngBuffer, 'image/png', 'photo.png');

    expect(result.mimeType).toBe('image/png');
  });

  it('rejects spoofed file pretending to be PDF (TC-088)', () => {
    // Malicious shell script with .pdf declared MIME
    const spoofedBuffer = Buffer.from('#!/bin/bash\nrm -rf /');

    try {
      service.validate(spoofedBuffer, 'application/pdf', 'malicious.pdf');
      expect.fail('Expected spoofing detection error');
    } catch (err) {
      expect(err).toBeInstanceOf(SmisDomainError);
      expect((err as SmisDomainError).subCode).toBe('MIME_SPOOFING_DETECTED');
    }
  });

  it('rejects unsupported file extension/type', () => {
    const exeBuffer = Buffer.from('MZ\x90\x00\x03\x00\x00\x00');

    try {
      service.validate(exeBuffer, 'application/x-msdownload', 'virus.exe');
      expect.fail('Expected unsupported MIME error');
    } catch (err) {
      expect(err).toBeInstanceOf(SmisDomainError);
      expect((err as SmisDomainError).subCode).toBe('UNSUPPORTED_MIME_TYPE');
    }
  });

  it('rejects oversized file (> 10MB)', () => {
    const bigBuffer = Buffer.alloc(11 * 1024 * 1024); // 11MB
    bigBuffer[0] = 0x25;
    bigBuffer[1] = 0x50;
    bigBuffer[2] = 0x44;
    bigBuffer[3] = 0x46; // %PDF-

    try {
      service.validate(bigBuffer, 'application/pdf', 'huge.pdf');
      expect.fail('Expected size error');
    } catch (err) {
      expect(err).toBeInstanceOf(SmisDomainError);
      expect((err as SmisDomainError).subCode).toBe('FILE_TOO_LARGE');
    }
  });
});
