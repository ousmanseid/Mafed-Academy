import { describe, it, expect, beforeEach } from 'vitest';
import { TelebirrAdapter } from '../../src/finance/telebirr.adapter.js';

describe('TelebirrAdapter (INT-04, SC-14, SC-15, TC-044, TC-084)', () => {
  let adapter: TelebirrAdapter;
  const testSecret = 'test_telebirr_secret_123';

  beforeEach(() => {
    adapter = new TelebirrAdapter();
  });

  it('should generate valid deterministic HMAC-SHA256 signature for payload', () => {
    const payload = {
      outTradeNo: 'pay-123',
      totalAmount: 2500,
      tradeDate: '2026-10-15T12:00:00Z',
    };

    const sig1 = adapter.generateSignature(payload, testSecret);
    const sig2 = adapter.generateSignature(payload, testSecret);

    expect(sig1).toBe(sig2);
    expect(sig1).toHaveLength(64); // SHA-256 hex string length
  });

  it('should successfully verify callback with valid signature and fresh timestamp', () => {
    const freshDate = new Date().toISOString();
    const data = {
      outTradeNo: 'pay-123',
      tradeNo: 'TBR-TXN-9999',
      totalAmount: 2500,
      tradeDate: freshDate,
      tradeStatus: 'Completed',
    };

    const sign = adapter.generateSignature(data, testSecret);
    const result = adapter.verifyCallback({ ...data, sign }, testSecret);

    expect(result.isValid).toBe(true);
    expect(result.isSuccessful).toBe(true);
    expect(result.paymentId).toBe('pay-123');
    expect(result.providerReference).toBe('TBR-TXN-9999');
    expect(result.amountEtb).toBe(2500);
  });

  it('should reject callback with tampered signature (SC-14, SC-15)', () => {
    const data = {
      outTradeNo: 'pay-123',
      tradeNo: 'TBR-TXN-9999',
      totalAmount: 2500,
      tradeDate: new Date().toISOString(),
      tradeStatus: 'Completed',
      sign: 'bad_forged_signature_000000000000000000000000000000000000000000000000',
    };

    const result = adapter.verifyCallback(data, testSecret);
    expect(result.isValid).toBe(false);
    expect(result.failureReason).toBe('SIGNATURE_VERIFICATION_FAILED');
  });

  it('should detect replay attack when timestamp is older than 5 minutes (TC-044, TC-084)', () => {
    // 10 minutes in the past
    const staleDate = new Date(Date.now() - 600000).toISOString();
    const data = {
      outTradeNo: 'pay-123',
      tradeNo: 'TBR-TXN-9999',
      totalAmount: 2500,
      tradeDate: staleDate,
      tradeStatus: 'Completed',
    };

    const sign = adapter.generateSignature(data, testSecret);
    const result = adapter.verifyCallback({ ...data, sign }, testSecret);

    expect(result.isValid).toBe(false);
    expect(result.failureReason).toContain('REPLAY_ATTACK_SUSPECTED');
  });

  it('should reject missing timestamp, accept fresh epoch timestamp, and reject non-positive amounts', () => {
    const missingTs = adapter.verifyCallback(
      {
        outTradeNo: 'pay-123',
        tradeNo: 'TBR-TXN-9999',
        totalAmount: 2500,
        tradeDate: '',
        tradeStatus: 'Completed',
        sign: 'a'.repeat(64),
      },
      testSecret,
    );
    expect(missingTs.isValid).toBe(false);
    expect(missingTs.failureReason).toContain('Missing callback timestamp');

    const freshEpoch = String(Math.floor(Date.now() / 1000));
    const epochData = {
      outTradeNo: 'pay-123',
      tradeNo: 'TBR-TXN-9998',
      totalAmount: 2500,
      tradeDate: freshEpoch,
      tradeStatus: 'Completed',
    };
    const epochSign = adapter.generateSignature(epochData, testSecret);
    expect(adapter.verifyCallback({ ...epochData, sign: epochSign }, testSecret).isValid).toBe(true);

    const badAmount = adapter.verifyCallback(
      {
        outTradeNo: 'pay-123',
        tradeNo: 'TBR-TXN-9997',
        totalAmount: 0,
        tradeDate: new Date().toISOString(),
        tradeStatus: 'Completed',
        sign: 'a'.repeat(64),
      },
      testSecret,
    );
    expect(badAmount.isValid).toBe(false);
  });
});
