import { describe, expect, it } from 'vitest';
import { AccountService, AccountStatus, type ActivationTokenRecord } from '../../src/auth/account.service.js';
import { ApiErrorCode, SmisDomainError } from '@mafed/shared';

describe('AccountService Token & Lifecycle (UC-01, UC-02, SR-09, WF-10)', () => {
  const service = new AccountService();

  describe('Secure Token Generation (SR-09)', () => {
    it('generates high-entropy 256-bit token with SHA-256 hash and future expiry', () => {
      const { rawToken, tokenHash, expiresAt } = service.generateSecureToken(24);
      expect(rawToken.length).toBe(64); // 32 bytes hex
      expect(tokenHash.length).toBe(64); // SHA-256 hex
      expect(service.hashToken(rawToken)).toBe(tokenHash);
      expect(expiresAt.getTime()).toBeGreaterThan(Date.now());
    });
  });

  describe('Token Validation Rules', () => {
    it('passes fresh, unconsumed token', () => {
      const record: ActivationTokenRecord = {
        userId: 'user_1',
        tokenHash: 'hash_123',
        expiresAt: new Date(Date.now() + 100000),
      };
      expect(() => service.validateTokenRecord(record)).not.toThrow();
    });

    it('rejects already used token with TOKEN_ALREADY_USED subcode', () => {
      const record: ActivationTokenRecord = {
        userId: 'user_1',
        tokenHash: 'hash_123',
        expiresAt: new Date(Date.now() + 100000),
        usedAt: new Date(),
      };
      try {
        service.validateTokenRecord(record);
        expect.fail('Expected exception');
      } catch (err) {
        expect(err).toBeInstanceOf(SmisDomainError);
        expect((err as SmisDomainError).subCode).toBe('TOKEN_ALREADY_USED');
      }
    });

    it('rejects expired token with TOKEN_EXPIRED subcode', () => {
      const record: ActivationTokenRecord = {
        userId: 'user_1',
        tokenHash: 'hash_123',
        expiresAt: new Date(Date.now() - 1000),
      };
      try {
        service.validateTokenRecord(record);
        expect.fail('Expected exception');
      } catch (err) {
        expect(err).toBeInstanceOf(SmisDomainError);
        expect((err as SmisDomainError).subCode).toBe('TOKEN_EXPIRED');
      }
    });

    it('rejects non-existent token with uniform not found (SC-08)', () => {
      try {
        service.validateTokenRecord(null);
        expect.fail('Expected exception');
      } catch (err) {
        expect(err).toBeInstanceOf(SmisDomainError);
        expect((err as SmisDomainError).code).toBe(ApiErrorCode.ERR_04);
      }
    });
  });

  describe('Account Lifecycle Transitions (WF-10)', () => {
    it('allows valid transitions according to WF-10', () => {
      expect(() => service.assertCanTransition(AccountStatus.PENDING_ACTIVATION, AccountStatus.ACTIVE)).not.toThrow();
      expect(() => service.assertCanTransition(AccountStatus.INVITED, AccountStatus.ACTIVE)).not.toThrow();
      expect(() => service.assertCanTransition(AccountStatus.ACTIVE, AccountStatus.LOCKED)).not.toThrow();
      expect(() => service.assertCanTransition(AccountStatus.ACTIVE, AccountStatus.SUSPENDED)).not.toThrow();
      expect(() => service.assertCanTransition(AccountStatus.LOCKED, AccountStatus.ACTIVE)).not.toThrow();
      expect(() => service.assertCanTransition(AccountStatus.ACTIVE, AccountStatus.DEACTIVATED)).not.toThrow();
    });

    it('rejects invalid or terminal state transitions', () => {
      expect(() => service.assertCanTransition(AccountStatus.DEACTIVATED, AccountStatus.ACTIVE)).toThrow(
        SmisDomainError,
      );
      expect(() => service.assertCanTransition(AccountStatus.INVITED, AccountStatus.SUSPENDED)).toThrow(
        SmisDomainError,
      );
    });
  });
});
