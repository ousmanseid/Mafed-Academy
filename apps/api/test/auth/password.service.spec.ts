import { describe, expect, it } from 'vitest';
import { PasswordService } from '../../src/auth/password.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('PasswordService Argon2id (SC-12, TC-081)', () => {
  const service = new PasswordService();
  const validPassword = 'Secure#2026Password!';

  describe('Password Complexity Policy (TC-081)', () => {
    it('rejects passwords shorter than 12 characters', () => {
      expect(() => service.validatePasswordPolicy('Short#1')).toThrow(SmisDomainError);
    });

    it('rejects passwords missing an uppercase letter', () => {
      expect(() => service.validatePasswordPolicy('alllowercase#2026!')).toThrow(SmisDomainError);
    });

    it('rejects passwords missing a lowercase letter', () => {
      expect(() => service.validatePasswordPolicy('ALLUPPERCASE#2026!')).toThrow(SmisDomainError);
    });

    it('rejects passwords missing numeric digits', () => {
      expect(() => service.validatePasswordPolicy('NoDigitsHereAtAll!#')).toThrow(SmisDomainError);
    });

    it('rejects passwords missing special characters', () => {
      expect(() => service.validatePasswordPolicy('NoSpecialChars123456')).toThrow(SmisDomainError);
    });

    it('accepts passwords satisfying all 5 criteria', () => {
      expect(() => service.validatePasswordPolicy(validPassword)).not.toThrow();
    });
  });

  describe('Argon2id Hashing & Verification (SC-12)', () => {
    it('hashes passwords using Argon2id with 64MB memory and 3 iterations', async () => {
      const hash = await service.hash(validPassword);
      expect(hash).toContain('$argon2id$v=19$m=65536,t=3,p=4');
    }, 30000);

    it('verifies valid password against generated hash', async () => {
      const hash = await service.hash(validPassword);
      const isMatch = await service.verify(validPassword, hash);
      expect(isMatch).toBe(true);
    }, 30000);

    it('rejects incorrect password against generated hash', async () => {
      const hash = await service.hash(validPassword);
      const isMatch = await service.verify('WrongPassword#2026!', hash);
      expect(isMatch).toBe(false);
    }, 30000);

    it('handles malformed hash string gracefully returning false', async () => {
      const isMatch = await service.verify(validPassword, 'not_a_valid_hash');
      expect(isMatch).toBe(false);
    }, 30000);
  });
});
