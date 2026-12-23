import { Injectable } from '@nestjs/common';
import { createHmac, randomBytes, createHash, timingSafeEqual } from 'node:crypto';

/**
 * Enterprise TOTP (RFC 6238 / RFC 4226) Multi-Factor Authentication Service
 * Source Authority: INT-13, SR-03, TC-078
 *
 * Implements pure RFC 6238 HMAC-SHA1 TOTP generation and timing-safe verification
 * with support for Google Authenticator / Microsoft Authenticator.
 */
@Injectable()
export class MfaService {
  private readonly stepSeconds = 30;
  private readonly digits = 6;

  /**
   * Generates a Base32-encoded random secret key and otpauth URL
   */
  generateSecret(issuer: string, userEmail: string): { secret: string; otpauthUrl: string } {
    const rawBytes = randomBytes(20);
    const secret = this.base32Encode(rawBytes);
    const encodedIssuer = encodeURIComponent(issuer);
    const encodedEmail = encodeURIComponent(userEmail);
    const otpauthUrl = `otpauth://totp/${encodedIssuer}:${encodedEmail}?secret=${secret}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;

    return { secret, otpauthUrl };
  }

  /**
   * Generates a TOTP code for a given timestamp and secret
   */
  generateTotp(secret: string, timestampMs = Date.now()): string {
    const timeStep = Math.floor(timestampMs / 1000 / this.stepSeconds);
    return this.computeTotp(secret, timeStep);
  }

  /**
   * Verifies submitted TOTP token with +/- window tolerance (drift protection)
   */
  verifyTotp(token: string, secret: string, windowSteps = 1): boolean {
    if (!token || !/^\d{6}$/.test(token.trim())) {
      return false;
    }

    const submitted = Buffer.from(token.trim());
    const currentStep = Math.floor(Date.now() / 1000 / this.stepSeconds);

    for (let delta = -windowSteps; delta <= windowSteps; delta++) {
      const expectedToken = this.computeTotp(secret, currentStep + delta);
      if (timingSafeEqual(Buffer.from(expectedToken), submitted)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Generates 8 one-time backup recovery codes
   */
  generateRecoveryCodes(count = 8): { rawCodes: string[]; hashedCodes: string[] } {
    const rawCodes: string[] = [];
    const hashedCodes: string[] = [];

    for (let i = 0; i < count; i++) {
      const code = `${randomBytes(4).toString('hex')}-${randomBytes(4).toString('hex')}`.toUpperCase();
      rawCodes.push(code);
      hashedCodes.push(createHash('sha256').update(code).digest('hex'));
    }

    return { rawCodes, hashedCodes };
  }

  private computeTotp(secret: string, step: number): string {
    const key = this.base32Decode(secret);
    const buffer = Buffer.alloc(8);
    buffer.writeBigInt64BE(BigInt(step));

    const hmac = createHmac('sha1', key);
    hmac.update(buffer);
    const digest = hmac.digest();

    const offset = (digest[digest.length - 1] ?? 0) & 0x0f;
    const binary =
      ((digest[offset] ?? 0) & 0x7f) << 24 |
      ((digest[offset + 1] ?? 0) & 0xff) << 16 |
      ((digest[offset + 2] ?? 0) & 0xff) << 8 |
      ((digest[offset + 3] ?? 0) & 0xff);

    const otp = binary % Math.pow(10, this.digits);
    return otp.toString().padStart(this.digits, '0');
  }

  private base32Encode(buffer: Buffer): string {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let bits = 0;
    let value = 0;
    let output = '';

    for (let i = 0; i < buffer.length; i++) {
      value = (value << 8) | (buffer[i] ?? 0);
      bits += 8;

      while (bits >= 5) {
        output += alphabet[(value >>> (bits - 5)) & 31];
        bits -= 5;
      }
    }

    if (bits > 0) {
      output += alphabet[(value << (5 - bits)) & 31];
    }

    return output;
  }

  private base32Decode(base32Str: string): Buffer {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    const cleaned = base32Str.toUpperCase().replace(/=+$/, '');
    let bits = 0;
    let value = 0;
    const bytes: number[] = [];

    for (let i = 0; i < cleaned.length; i++) {
      const index = alphabet.indexOf(cleaned[i] ?? '');
      if (index === -1) continue;

      value = (value << 5) | index;
      bits += 5;

      if (bits >= 8) {
        bytes.push((value >>> (bits - 8)) & 255);
        bits -= 8;
      }
    }

    return Buffer.from(bytes);
  }
}
