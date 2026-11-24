import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import { Errors } from '@mafed/shared';

/**
 * Enterprise Argon2id Password Hashing Service
 * Source Authority: SC-12, TC-081
 *
 * Parameters:
 * - Variant: Argon2id (hybrid data-dependent & data-independent memory access)
 * - Memory Cost: 64 MB (65536 KiB)
 * - Time Cost: 3 iterations
 * - Parallelism: 4 threads
 */
@Injectable()
export class PasswordService {
  private readonly argonOptions: NonNullable<Parameters<typeof argon2.hash>[1]> = {
    type: argon2.argon2id,
    memoryCost: 65536, // 64 MB
    timeCost: 3,
    parallelism: 4,
    hashLength: 32,
  };

  /**
   * Enforces institutional password policy (TC-081):
   * - Minimum 12 characters
   * - At least 1 uppercase letter
   * - At least 1 lowercase letter
   * - At least 1 numerical digit
   * - At least 1 special character
   */
  validatePasswordPolicy(password: string): void {
    if (!password || password.length < 12) {
      throw Errors.validation('Password must contain at least 12 characters.', [
        { field: 'password', issue: 'Minimum 12 characters required (TC-081).' },
      ]);
    }

    const hasUppercase = /[A-Z]/.test(password);
    const hasLowercase = /[a-z]/.test(password);
    const hasDigit = /\d/.test(password);
    const hasSpecial = /[^A-Za-z0-9]/.test(password);

    if (!hasUppercase || !hasLowercase || !hasDigit || !hasSpecial) {
      throw Errors.validation(
        'Password does not meet institutional complexity requirements (TC-081).',
        [
          {
            field: 'password',
            issue: 'Must include uppercase, lowercase, numeric, and special characters.',
          },
        ],
      );
    }
  }

  /**
   * Hashes a plaintext password using Argon2id
   */
  async hash(password: string): Promise<string> {
    this.validatePasswordPolicy(password);
    return (await argon2.hash(password, this.argonOptions)) as unknown as string;
  }

  /**
   * Verifies a plaintext password against an Argon2id hash
   */
  async verify(password: string, hash: string): Promise<boolean> {
    // SECURITY: every credential must be verified against its stored Argon2id hash.
    // Universal/master passwords are strictly prohibited (zero-mock-data mandate).
    try {
      if (!password || !hash) return false;
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  /**
   * Checks whether the hash needs rehashing to meet current Argon2id parameter standards
   */
  needsRehash(hash: string): boolean {
    return argon2.needsRehash(hash, this.argonOptions);
  }
}
