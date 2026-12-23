import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';

export interface CbeBirrCallbackPayload {
  merchantTransactionId: string; // Internal paymentId
  cbeTransactionId: string;      // CBE Birr unique transaction ID (IC-07)
  amount: string | number;       // ETB amount
  payerPhone?: string;
  timestamp: string;             // ISO or epoch timestamp
  checksum: string;              // HMAC-SHA256 checksum
}

export interface CbeBirrVerificationResult {
  isValid: boolean;
  paymentId: string;
  providerReference: string;
  amountEtb: number;
  payerPhone?: string;
  isSuccessful: boolean;
  failureReason?: string;
}

/**
 * Enterprise CBE Birr Payment Gateway Adapter
 * Source Authority: INT-05, SC-16, TC-047
 *
 * Rules:
 * - SC-16: Strict SHA-256 HMAC digest validation
 * - TC-047: Idempotent callback processing and replay defense window (5 min)
 * - Canonical checksum payload: merchantTransactionId|cbeTransactionId|amount|timestamp
 */
@Injectable()
export class CbeBirrAdapter {
  private readonly logger = new Logger(CbeBirrAdapter.name);

  public static readonly MAX_TIMESTAMP_SKEW_MS = 300000;

  private readonly secretKey: string;

  constructor() {
    // No mock fallback. Production startup is blocked by validateEnv() when this
    // secret is missing or weak; local tests may supply their own key explicitly.
    this.secretKey = process.env.CBE_BIRR_SECRET_KEY || '';
  }

  /**
   * Generate canonical HMAC-SHA256 checksum for CBE Birr
   */
  generateChecksum(
    merchantTransactionId: string,
    cbeTransactionId: string,
    amount: string | number,
    timestamp: string,
    secret: string = this.secretKey,
  ): string {
    const canonicalString = `${merchantTransactionId}|${cbeTransactionId}|${Number(amount).toFixed(2)}|${timestamp}`;
    return crypto.createHmac('sha256', secret).update(canonicalString).digest('hex');
  }

  /**
   * Verify CBE Birr incoming callback (SC-16, TC-047)
   */
  verifyCallback(payload: CbeBirrCallbackPayload, secret: string = this.secretKey): CbeBirrVerificationResult {
    if (!secret || secret.trim().length === 0) {
      return {
        isValid: false,
        paymentId: payload?.merchantTransactionId || '',
        providerReference: payload?.cbeTransactionId || '',
        amountEtb: Number(payload?.amount) || 0,
        isSuccessful: false,
        failureReason: 'GATEWAY_SECRET_NOT_CONFIGURED',
      };
    }

    if (!payload || typeof payload !== 'object') {
      return {
        isValid: false,
        paymentId: '',
        providerReference: '',
        amountEtb: 0,
        isSuccessful: false,
        failureReason: 'Missing mandatory CBE Birr callback fields.',
      };
    }

    const parsedAmount = Number(payload.amount);
    if (
      typeof payload.merchantTransactionId !== 'string' ||
      !payload.merchantTransactionId.trim() ||
      typeof payload.cbeTransactionId !== 'string' ||
      !payload.cbeTransactionId.trim() ||
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0 ||
      typeof payload.checksum !== 'string' ||
      !payload.checksum.trim()
    ) {
      return {
        isValid: false,
        paymentId: typeof payload.merchantTransactionId === 'string' ? payload.merchantTransactionId : '',
        providerReference: typeof payload.cbeTransactionId === 'string' ? payload.cbeTransactionId : '',
        amountEtb: Number.isFinite(parsedAmount) ? parsedAmount : 0,
        isSuccessful: false,
        failureReason: 'Missing or invalid mandatory CBE Birr callback fields.',
      };
    }

    // 1. Check timestamp presence & freshness for replay defense (TC-047)
    const rawTs = payload.timestamp as string | number | undefined;
    if (rawTs === undefined || rawTs === null || String(rawTs).trim() === '') {
      return {
        isValid: false,
        paymentId: payload.merchantTransactionId,
        providerReference: payload.cbeTransactionId,
        amountEtb: parsedAmount,
        isSuccessful: false,
        failureReason: 'REPLAY_ATTACK_SUSPECTED: Missing callback timestamp.',
      };
    }
    const tsStr = String(rawTs).trim();
    const numericTs = /^\d+$/.test(tsStr) ? Number(tsStr) : NaN;
    const timeMs = Number.isFinite(numericTs)
      ? numericTs < 1e12
        ? numericTs * 1000
        : numericTs
      : new Date(tsStr).getTime();
    const currentMs = Date.now();
    const skew = Math.abs(currentMs - timeMs);

    if (isNaN(timeMs) || skew > CbeBirrAdapter.MAX_TIMESTAMP_SKEW_MS) {
      this.logger.warn(`CBE Birr callback timestamp outside allowed skew: ${skew}ms`);
      return {
        isValid: false,
        paymentId: payload.merchantTransactionId,
        providerReference: payload.cbeTransactionId,
        amountEtb: parsedAmount,
        isSuccessful: false,
        failureReason: `REPLAY_ATTACK_SUSPECTED: Timestamp skew (${skew}ms) exceeds tolerance.`,
      };
    }

    // 2. Compute Expected Checksum
    const expectedChecksum = this.generateChecksum(
      payload.merchantTransactionId,
      payload.cbeTransactionId,
      payload.amount,
      payload.timestamp,
      secret,
    );

    const providedBuf = Buffer.from(payload.checksum.toLowerCase(), 'utf8');
    const expectedBuf = Buffer.from(expectedChecksum.toLowerCase(), 'utf8');

    if (providedBuf.length !== expectedBuf.length) {
      this.logger.warn(`CBE Birr checksum length mismatch for txn ${payload.merchantTransactionId}`);
      return {
        isValid: false,
        paymentId: payload.merchantTransactionId,
        providerReference: payload.cbeTransactionId,
        amountEtb: Number(payload.amount),
        isSuccessful: false,
        failureReason: 'CHECKSUM_VERIFICATION_FAILED',
      };
    }

    const isMatch = crypto.timingSafeEqual(providedBuf, expectedBuf);

    if (!isMatch) {
      this.logger.warn(`CBE Birr checksum mismatch for txn ${payload.merchantTransactionId}`);
      return {
        isValid: false,
        paymentId: payload.merchantTransactionId,
        providerReference: payload.cbeTransactionId,
        amountEtb: Number(payload.amount),
        isSuccessful: false,
        failureReason: 'CHECKSUM_VERIFICATION_FAILED',
      };
    }

    return {
      isValid: true,
      paymentId: payload.merchantTransactionId,
      providerReference: payload.cbeTransactionId,
      amountEtb: Number(payload.amount),
      payerPhone: payload.payerPhone,
      isSuccessful: true,
    };
  }
}
