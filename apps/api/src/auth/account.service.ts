import { Injectable } from '@nestjs/common';
import { randomBytes, createHash } from 'node:crypto';
import { Errors } from '@mafed/shared';

export enum AccountStatus {
  PENDING_ACTIVATION = 'PendingActivation',
  INVITED = 'Invited',
  ACTIVE = 'Active',
  SUSPENDED = 'Suspended',
  LOCKED = 'Locked',
  RESTRICTED = 'Restricted',
  ARCHIVED = 'Archived',
  DEACTIVATED = 'Deactivated',
}

export interface ActivationTokenRecord {
  tokenHash: string;
  userId: string;
  expiresAt: Date;
  /** Legacy field name used by existing domain callers and persisted records. */
  usedAt?: Date;
  consumedAt?: Date | null;
}

/**
 * User Account & Token Lifecycle Management Service
 * Source Authority: UC-01, UC-02, SR-09, WF-10, BR-032
 */
@Injectable()
export class AccountService {
  /**
   * Generates a 256-bit cryptographically secure token and its SHA-256 hash.
   * Only the SHA-256 hash is persisted in the database to prevent token exposure.
   */
  generateSecureToken(validityHours = 72): { rawToken: string; tokenHash: string; expiresAt: Date } {
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + validityHours * 60 * 60 * 1000);

    return { rawToken, tokenHash, expiresAt };
  }

  /**
   * Hashes a raw token with SHA-256 for secure storage / lookup
   */
  hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  /**
   * Validates a token record against current time and usage status
   */
  validateTokenRecord(record: ActivationTokenRecord | null | undefined): void {
    if (!record) {
      throw Errors.notFound('Activation or password recovery token is invalid or has expired.');
    }

    if (record.usedAt || record.consumedAt) {
      throw Errors.illegalState(
        'This token has already been consumed. Please request a new activation link.',
        'TOKEN_ALREADY_USED',
      );
    }

    if (record.expiresAt < new Date()) {
      throw Errors.illegalState(
        'This activation token has expired. Please request a new link.',
        'TOKEN_EXPIRED',
      );
    }
  }

  /**
   * Enforces Account State Transitions (WF-10)
   */
  assertCanTransition(fromStatus: AccountStatus, toStatus: AccountStatus): void {
    const allowedTransitions: Record<string, string[]> = {
      [AccountStatus.PENDING_ACTIVATION]: [AccountStatus.ACTIVE, AccountStatus.DEACTIVATED, AccountStatus.ARCHIVED],
      [AccountStatus.INVITED]: [AccountStatus.ACTIVE, AccountStatus.DEACTIVATED, AccountStatus.ARCHIVED],
      [AccountStatus.ACTIVE]: [AccountStatus.LOCKED, AccountStatus.SUSPENDED, AccountStatus.RESTRICTED, AccountStatus.DEACTIVATED, AccountStatus.ARCHIVED],
      [AccountStatus.LOCKED]: [AccountStatus.ACTIVE, AccountStatus.DEACTIVATED, AccountStatus.ARCHIVED],
      [AccountStatus.SUSPENDED]: [AccountStatus.ACTIVE, AccountStatus.DEACTIVATED, AccountStatus.ARCHIVED],
      [AccountStatus.RESTRICTED]: [AccountStatus.ACTIVE, AccountStatus.SUSPENDED, AccountStatus.DEACTIVATED, AccountStatus.ARCHIVED],
      [AccountStatus.ARCHIVED]: [],
      [AccountStatus.DEACTIVATED]: [], // Final state
    };

    if (!allowedTransitions[fromStatus]?.includes(toStatus)) {
      throw Errors.illegalState(
        `Invalid account transition from ${fromStatus} to ${toStatus} (WF-10).`,
        'INVALID_ACCOUNT_TRANSITION',
      );
    }
  }
}
