import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import { Errors } from '@mafed/shared';

export interface TelebirrCallbackPayload {
  outTradeNo: string; // Internal paymentId
  tradeNo: string;    // Telebirr transaction reference
  totalAmount: string | number; // Amount in ETB
  tradeDate: string;  // Epoch or ISO string
  tradeStatus: string; // 'Completed' | 'Success' | 'Failed'
  sign: string;       // SHA256withRSA or HMAC-SHA256 signature
}

export interface TelebirrVerificationResult {
  isValid: boolean;
  paymentId: string;
  providerReference: string;
  amountEtb: number;
  tradeStatus: string;
  isSuccessful: boolean;
  failureReason?: string;
}

/**
 * Enterprise Telebirr Payment Gateway Adapter
 * Source Authority: INT-04, SC-14, SC-15, TC-044, TC-084
 *
 * Rules:
 * - SC-14 / SC-15: Cryptographic signature verification using HMAC-SHA256 or RSA
 * - TC-044: Timestamp freshness check prevents replay attacks (max skew: 5 minutes)
 * - Validates ETB currency amounts and parses provider reference for IC-07 uniqueness
 */
@Injectable()
export class TelebirrAdapter {
  private readonly logger = new Logger(TelebirrAdapter.name);

  // Maximum allowed timestamp skew for replay protection (5 minutes in ms)
  public static readonly MAX_TIMESTAMP_SKEW_MS = 300000;

  private readonly secretKey: string;

  constructor() {
    // No mock fallback. Production startup is blocked by validateEnv() when this
    // secret is missing or weak; local tests may supply their own key explicitly.
    this.secretKey = process.env.TELEBIRR_API_KEY || '';
  }

  /**
   * Generate signature for Telebirr outbound request payload
   */
  generateSignature(payload: Record<string, any>, secret: string = this.secretKey): string {
    const sortedKeys = Object.keys(payload)
      .filter((k) => k !== 'sign' && payload[k] !== undefined && payload[k] !== null)
      .sort();

    const stringToSign = sortedKeys.map((k) => `${k}=${payload[k]}`).join('&');
    return crypto.createHmac('sha256', secret).update(stringToSign).digest('hex');
  }

  /**
   * Verify Telebirr inbound callback signature and freshness (SC-14, SC-15, TC-044)
   */
  verifyCallback(payload: TelebirrCallbackPayload, secret: string = this.secretKey): TelebirrVerificationResult {
    if (!secret || secret.trim().length === 0) {
      return {
        isValid: false,
        paymentId: payload?.outTradeNo || '',
        providerReference: payload?.tradeNo || '',
        amountEtb: Number(payload?.totalAmount) || 0,
        tradeStatus: payload?.tradeStatus || 'Failed',
        isSuccessful: false,
        failureReason: 'GATEWAY_SECRET_NOT_CONFIGURED',
      };
    }

    if (!payload.outTradeNo || !payload.tradeNo || !payload.sign) {
      return {
        isValid: false,
        paymentId: payload.outTradeNo || '',
        providerReference: payload.tradeNo || '',
        amountEtb: Number(payload.totalAmount) || 0,
        tradeStatus: payload.tradeStatus || 'Failed',
        isSuccessful: false,
        failureReason: 'Missing mandatory Telebirr callback fields.',
      };
    }

    // 1. Verify Timestamp Freshness for Replay Attack Prevention (TC-044, TC-084)
    if (payload.tradeDate) {
      const tradeTime = new Date(payload.tradeDate).getTime();
      const currentTime = Date.now();
      const skew = Math.abs(currentTime - tradeTime);

      if (isNaN(tradeTime) || skew > TelebirrAdapter.MAX_TIMESTAMP_SKEW_MS) {
        this.logger.warn(`Telebirr callback timestamp outside allowed skew: ${skew}ms`);
        return {
          isValid: false,
          paymentId: payload.outTradeNo,
          providerReference: payload.tradeNo,
          amountEtb: Number(payload.totalAmount),
          tradeStatus: payload.tradeStatus,
          isSuccessful: false,
          failureReason: `REPLAY_ATTACK_SUSPECTED: Timestamp skew (${skew}ms) exceeds tolerance.`,
        };
      }
    }

    // 2. Compute Expected Signature
    const expectedSignature = this.generateSignature(payload, secret);

    const providedBuf = Buffer.from(payload.sign.toLowerCase(), 'utf8');
    const expectedBuf = Buffer.from(expectedSignature.toLowerCase(), 'utf8');

    if (providedBuf.length !== expectedBuf.length) {
      this.logger.warn(`Telebirr callback signature length mismatch for outTradeNo ${payload.outTradeNo}`);
      return {
        isValid: false,
        paymentId: payload.outTradeNo,
        providerReference: payload.tradeNo,
        amountEtb: Number(payload.totalAmount),
        tradeStatus: payload.tradeStatus,
        isSuccessful: false,
        failureReason: 'SIGNATURE_VERIFICATION_FAILED',
      };
    }

    const isSignatureValid = crypto.timingSafeEqual(providedBuf, expectedBuf);

    if (!isSignatureValid) {
      this.logger.warn(`Telebirr callback signature mismatch for outTradeNo ${payload.outTradeNo}`);
      return {
        isValid: false,
        paymentId: payload.outTradeNo,
        providerReference: payload.tradeNo,
        amountEtb: Number(payload.totalAmount),
        tradeStatus: payload.tradeStatus,
        isSuccessful: false,
        failureReason: 'SIGNATURE_VERIFICATION_FAILED',
      };
    }

    const isSuccessful =
      payload.tradeStatus.toLowerCase() === 'completed' ||
      payload.tradeStatus.toLowerCase() === 'success';

    return {
      isValid: true,
      paymentId: payload.outTradeNo,
      providerReference: payload.tradeNo,
      amountEtb: Number(payload.totalAmount),
      tradeStatus: payload.tradeStatus,
      isSuccessful,
    };
  }
}
