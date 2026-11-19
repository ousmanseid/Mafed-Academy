import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Errors } from '@mafed/shared';

export interface ValidatedFile {
  buffer: Buffer;
  mimeType: string;
  sizeBytes: number;
  originalName: string;
}

/**
 * Enterprise File MIME & Magic Byte Validation Service
 * Source Authority: SC-22, TC-088
 *
 * Verifies both the declared HTTP MIME type AND the binary file signature (magic bytes).
 * Blocks executable uploads, disguised scripts, and oversized attachments.
 */
@Injectable()
export class FileValidationService {
  private readonly maxSizeBytes: number;
  private readonly allowedMimeTypes: Set<string>;

  constructor(config: ConfigService) {
    this.maxSizeBytes = config.get<number>('MAX_UPLOAD_SIZE_BYTES', 10485760); // 10MB
    const allowed = config.get<string>(
      'ALLOWED_UPLOAD_MIME_TYPES',
      'application/pdf,image/jpeg,image/png',
    );
    this.allowedMimeTypes = new Set(allowed.split(',').map((t) => t.trim().toLowerCase()));
  }

  /**
   * Validates a buffer against size limits, declared MIME type, and magic bytes
   */
  validate(buffer: Buffer, declaredMimeType: string, originalName: string): ValidatedFile {
    if (!buffer || buffer.length === 0) {
      throw Errors.fileValidation('Uploaded file cannot be empty.', 'EMPTY_FILE');
    }

    // 1. File size enforcement
    if (buffer.length > this.maxSizeBytes) {
      throw Errors.fileValidation(
        `File size (${(buffer.length / 1024 / 1024).toFixed(2)} MB) exceeds maximum allowed limit (${(this.maxSizeBytes / 1024 / 1024).toFixed(2)} MB).`,
        'FILE_TOO_LARGE',
      );
    }

    // 2. Declared MIME check
    const normalizedDeclared = declaredMimeType.toLowerCase().trim();
    if (!this.allowedMimeTypes.has(normalizedDeclared)) {
      throw Errors.fileValidation(
        `File type '${declaredMimeType}' is not permitted. Allowed types: ${Array.from(this.allowedMimeTypes).join(', ')}.`,
        'UNSUPPORTED_MIME_TYPE',
      );
    }

    // 3. Binary Magic Byte Signature Verification (SC-22, TC-088)
    const detectedMime = this.detectMagicBytesMime(buffer);

    if (!detectedMime || detectedMime !== normalizedDeclared) {
      throw Errors.fileValidation(
        `File content does not match declared type '${declaredMimeType}' (MIME spoofing detected).`,
        'MIME_SPOOFING_DETECTED',
      );
    }

    return {
      buffer,
      mimeType: detectedMime,
      sizeBytes: buffer.length,
      originalName,
    };
  }

  /**
   * Inspects binary header signatures (magic bytes)
   */
  private detectMagicBytesMime(buffer: Buffer): string | null {
    if (buffer.length < 4) return null;

    // PDF signature: %PDF- (25 50 44 46)
    if (
      buffer[0] === 0x25 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x44 &&
      buffer[3] === 0x46
    ) {
      return 'application/pdf';
    }

    // JPEG signature: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return 'image/jpeg';
    }

    // PNG signature: 89 50 4E 47 0D 0A 1A 0A
    if (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      return 'image/png';
    }

    return null;
  }
}
