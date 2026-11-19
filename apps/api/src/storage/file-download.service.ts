import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Errors } from '@mafed/shared';

export interface SignedDownloadToken {
  token: string;
  expiresAt: number;
}

/**
 * Enterprise Time-Limited Signed URL / Token Service
 * Source Authority: SC-24, TC-090
 *
 * Issues cryptographic HMAC-SHA256 tokens allowing temporary, authorized file downloads
 * without exposing raw file storage keys to clients.
 */
@Injectable()
export class FileDownloadService {
  private readonly secretKey: string;
  private readonly defaultValidityMinutes = 15;

  constructor(config: ConfigService) {
    this.secretKey = config.get<string>(
      'TOKEN_ENCRYPTION_KEY',
      'aes256_encryption_key_dev_32_chars_min!',
    );
  }

  /**
   * Generates a signed token for a specific fileId
   */
  generateSignedToken(fileId: string, validityMinutes = this.defaultValidityMinutes): SignedDownloadToken {
    const expiresAt = Date.now() + validityMinutes * 60 * 1000;
    const payload = `${fileId}:${expiresAt}`;
    const token = createHmac('sha256', this.secretKey).update(payload).digest('hex');

    return { token, expiresAt };
  }

  /**
   * Validates a signed download token
   */
  verifyToken(fileId: string, token: string, expiresAt: number): void {
    if (!token || !expiresAt) {
      throw Errors.forbidden('Missing file download authorization token.', 'TOKEN_MISSING');
    }

    if (Date.now() > expiresAt) {
      throw Errors.forbidden('File download link has expired. Please request a new link.', 'TOKEN_EXPIRED');
    }

    const payload = `${fileId}:${expiresAt}`;
    const expectedToken = createHmac('sha256', this.secretKey).update(payload).digest('hex');

    const expectedBuf = Buffer.from(expectedToken);
    const actualBuf = Buffer.from(token);

    if (expectedBuf.length !== actualBuf.length || !timingSafeEqual(expectedBuf, actualBuf)) {
      throw Errors.forbidden('Invalid file download token.', 'TOKEN_INVALID');
    }
  }
}
