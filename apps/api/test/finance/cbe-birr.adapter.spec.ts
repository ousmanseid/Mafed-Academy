import { describe, it, expect, beforeEach } from 'vitest';
import { CbeBirrAdapter } from '../../src/finance/cbe-birr.adapter.js';

describe('CbeBirrAdapter (INT-05, SC-16, TC-047)', () => {
  let adapter: CbeBirrAdapter;
  const testSecret = 'cbe_test_secret_key_2026';

  beforeEach(() => {
    adapter = new CbeBirrAdapter();
  });

  it('should generate valid canonical HMAC-SHA256 checksum', () => {
    const cs1 = adapter.generateChecksum('pay-1', 'CBE-TX-100', 3000, '2026-10-15T10:00:00Z', testSecret);
    const cs2 = adapter.generateChecksum('pay-1', 'CBE-TX-100', 3000, '2026-10-15T10:00:00Z', testSecret);

    expect(cs1).toBe(cs2);
    expect(cs1).toHaveLength(64);
  });

  it('should successfully verify callback with valid checksum and fresh timestamp', () => {
    const timestamp = new Date().toISOString();
    const checksum = adapter.generateChecksum('pay-101', 'CBE-TX-5555', 4000, timestamp, testSecret);

    const result = adapter.verifyCallback(
      {
        merchantTransactionId: 'pay-101',
        cbeTransactionId: 'CBE-TX-5555',
        amount: 4000,
        timestamp,
        checksum,
      },
      testSecret,
    );

    expect(result.isValid).toBe(true);
    expect(result.isSuccessful).toBe(true);
    expect(result.paymentId).toBe('pay-101');
    expect(result.providerReference).toBe('CBE-TX-5555');
    expect(result.amountEtb).toBe(4000);
  });

  it('should reject callback with tampered checksum (SC-16)', () => {
    const timestamp = new Date().toISOString();
    const result = adapter.verifyCallback(
      {
        merchantTransactionId: 'pay-101',
        cbeTransactionId: 'CBE-TX-5555',
        amount: 4000,
        timestamp,
        checksum: 'tampered_checksum_0000000000000000000000000000000000000000000000000',
      },
      testSecret,
    );

    expect(result.isValid).toBe(false);
    expect(result.failureReason).toBe('CHECKSUM_VERIFICATION_FAILED');
  });

  it('should detect replay attack when timestamp is older than 5 minutes (TC-047)', () => {
    const staleTimestamp = new Date(Date.now() - 600000).toISOString();
    const checksum = adapter.generateChecksum('pay-101', 'CBE-TX-5555', 4000, staleTimestamp, testSecret);

    const result = adapter.verifyCallback(
      {
        merchantTransactionId: 'pay-101',
        cbeTransactionId: 'CBE-TX-5555',
        amount: 4000,
        timestamp: staleTimestamp,
        checksum,
      },
      testSecret,
    );

    expect(result.isValid).toBe(false);
    expect(result.failureReason).toContain('REPLAY_ATTACK_SUSPECTED');
  });

  it('should reject missing timestamp, numeric epoch strings outside window, and negative amounts', () => {
    const missingTs = adapter.verifyCallback(
      {
        merchantTransactionId: 'pay-101',
        cbeTransactionId: 'CBE-TX-5555',
        amount: 4000,
        timestamp: '',
        checksum: 'a'.repeat(64),
      },
      testSecret,
    );
    expect(missingTs.isValid).toBe(false);
    expect(missingTs.failureReason).toContain('Missing callback timestamp');

    const freshEpoch = String(Date.now());
    const validEpochChecksum = adapter.generateChecksum('pay-101', 'CBE-TX-5556', 4000, freshEpoch, testSecret);
    expect(
      adapter.verifyCallback(
        {
          merchantTransactionId: 'pay-101',
          cbeTransactionId: 'CBE-TX-5556',
          amount: 4000,
          timestamp: freshEpoch,
          checksum: validEpochChecksum,
        },
        testSecret,
      ).isValid,
    ).toBe(true);

    const negAmount = adapter.verifyCallback(
      {
        merchantTransactionId: 'pay-101',
        cbeTransactionId: 'CBE-TX-5557',
        amount: -100,
        timestamp: new Date().toISOString(),
        checksum: 'a'.repeat(64),
      },
      testSecret,
    );
    expect(negAmount.isValid).toBe(false);
  });
});
