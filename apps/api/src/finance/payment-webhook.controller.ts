import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Optional,
  Post,
  UseGuards,
} from '@nestjs/common';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { PublicRoute, RequireActor } from '../auth/decorators/auth.decorators.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { TelebirrAdapter, type TelebirrCallbackPayload } from './telebirr.adapter.js';
import { CbeBirrAdapter, type CbeBirrCallbackPayload } from './cbe-birr.adapter.js';
import { ActorCode, Errors } from '@mafed/shared';
import { Prisma } from '@prisma/client';

const SETTLED_PAYMENT_STATUSES = new Set(['Verified', 'Allocated', 'Receipted', 'Refunded']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Enterprise Payment Gateway Webhook Controller
 * Source Authority: SC-14..SC-18, TC-044, TC-047, TC-084
 *
 * Rules:
 * - Public webhook endpoints for Telebirr and CBE Birr
 * - SC-14..SC-17: Strict cryptographic HMAC / signature verification
 * - TC-044 / TC-047 / TC-084: Replay attack prevention via timestamp skew and event uniqueness
 * - SC-18: Invalid or mismatched transactions are logged as Quarantined in reconciliation_record
 * - Successful callbacks transition Payment to Verified with providerReference (IC-07)
 */
@Controller('finance/webhooks')
@UseGuards(SmisAuthzGuard)
export class PaymentWebhookController {
  private readonly logger = new Logger(PaymentWebhookController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly telebirrAdapter: TelebirrAdapter,
    private readonly cbeBirrAdapter: CbeBirrAdapter,
    @Optional() private readonly realtime?: RealtimeService,
  ) { }

  /**
   * Telebirr Payment Webhook Callback Endpoint (INT-04, SC-14, TC-044)
   */
  @Post('telebirr')
  @PublicRoute()
  @HttpCode(HttpStatus.OK)
  async handleTelebirrWebhook(@Body() payload: TelebirrCallbackPayload) {
    this.logger.log(`Received Telebirr callback for payment: ${payload?.outTradeNo}`);

    const rawPayloadString = JSON.stringify(payload);
    const verification = this.telebirrAdapter.verifyCallback(payload);

    // Record ProviderCallback row for forensic audit (SC-18)
    await this.prisma.providerCallback.create({
      data: {
        provider: 'telebirr',
        providerEventId: payload.tradeNo || null,
        rawPayload: rawPayloadString,
        signatureValid: verification.isValid,
        timestampValid: !verification.failureReason?.includes('REPLAY'),
        processingOutcome: verification.isValid ? 'Verified' : 'Quarantined',
      },
    });

    const safePaymentId =
      typeof payload?.outTradeNo === 'string' && UUID_RE.test(payload.outTradeNo)
        ? payload.outTradeNo
        : null;

    if (!verification.isValid) {
      // Quarantine suspicious callback (SC-18, TC-084)
      await this.prisma.reconciliationRecord.create({
        data: {
          paymentId: safePaymentId,
          discrepancyType: verification.failureReason?.includes('REPLAY')
            ? 'Replay'
            : 'UnmatchedReference',
          status: 'Quarantined',
          notes: `Telebirr callback quarantined (${String(payload?.outTradeNo || '').slice(0, 80)}): ${verification.failureReason}`,
        },
      });

      throw Errors.validation(`Webhook verification failed: ${verification.failureReason}`);
    }

    // Deduplicate replayed signed events inside the freshness window (TC-044, TC-084)
    if (
      payload?.tradeNo &&
      typeof (this.prisma.providerCallback as any).findFirst === 'function'
    ) {
      const priorEvent = await this.prisma.providerCallback.findFirst({
        where: {
          provider: 'telebirr',
          providerEventId: payload.tradeNo,
          processingOutcome: 'Verified',
        },
        select: { id: true },
      });
      // Allow current row just inserted above — only treat as replay when another earlier row exists
      if (priorEvent && priorEvent.id) {
        const priorCount =
          typeof (this.prisma.providerCallback as any).count === 'function'
            ? await (this.prisma.providerCallback as any).count({
                where: {
                  provider: 'telebirr',
                  providerEventId: payload.tradeNo,
                  processingOutcome: 'Verified',
                },
              })
            : 0;
        // Only an event that was really carried out is a duplicate. One that failed half way must be tried again
        // when the provider repeats it, or the payment would never be confirmed.
        if (priorCount > 1 && (await this.wasProcessed(verification.paymentId, verification.providerReference))) {
          return { code: 0, message: 'duplicate_ignored', paymentId: verification.paymentId };
        }
      }
    }

    // Process valid verification
    // Written after the transaction: a refusal rolls the transaction back, and the record of it must stay.
    let quarantine: Prisma.ReconciliationRecordUncheckedCreateInput | undefined;
    const telebirrResult = await this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function' && UUID_RE.test(verification.paymentId)) {
        await (tx as any).$queryRaw`SELECT id FROM payment WHERE id = ${verification.paymentId}::uuid FOR UPDATE`;
      }
      const payment = await tx.payment.findUnique({
        where: { id: verification.paymentId },
      });

      if (!payment) {
        quarantine = {
          paymentId: null,
          discrepancyType: 'UnmatchedReference',
          status: 'Quarantined',
          notes: `Telebirr payment ${verification.paymentId} not found in system.`,
        };
        throw Errors.notFound(`Payment ${verification.paymentId} not found.`);
      }

      if (payment.provider && payment.provider !== 'telebirr') {
        quarantine = {
          paymentId: payment.id,
          discrepancyType: 'UnmatchedReference',
          status: 'Quarantined',
          notes: `Telebirr callback received for non-Telebirr payment provider ${payment.provider}.`,
        };
        throw Errors.conflict('Payment provider mismatch on webhook callback.');
      }

      if (payment.currency && payment.currency !== 'ETB') {
        quarantine = {
          paymentId: payment.id,
          discrepancyType: 'AmountMismatch',
          status: 'Quarantined',
          notes: `Unexpected currency ${payment.currency} on Telebirr payment.`,
        };
        throw Errors.conflict('Payment currency mismatch on webhook callback.');
      }

      // Idempotency & downgrade defense: never regress an already settled payment
      if (SETTLED_PAYMENT_STATUSES.has(payment.status)) {
        return {
          code: 0,
          message: 'already_settled',
          paymentId: payment.id,
        };
      }

      // Check amount matching
      const expectedAmount = Number(payment.amount);
      if (Math.abs(expectedAmount - verification.amountEtb) > 0.01) {
        quarantine = {
          paymentId: payment.id,
          discrepancyType: 'AmountMismatch',
          status: 'Quarantined',
          notes: `Amount mismatch: expected ${expectedAmount} ETB, received ${verification.amountEtb} ETB.`,
        };
        throw Errors.conflict('Payment amount mismatch between order and callback.');
      }

      // Verify IC-07: Provider Reference uniqueness
      const existingRef = await tx.payment.findFirst({
        where: {
          provider: 'telebirr',
          providerReference: verification.providerReference,
          id: { not: payment.id },
        },
      });

      if (existingRef) {
        quarantine = {
          paymentId: payment.id,
          discrepancyType: 'Replay',
          status: 'Quarantined',
          notes: `Duplicate provider reference ${verification.providerReference} (IC-07 conflict).`,
        };
        throw Errors.conflict('Duplicate payment provider reference detected (IC-07).');
      }

      // Check tradeStatus outcome: only Completed/Success marks Payment as Verified
      if (!verification.isSuccessful) {
        const failedPayment = await tx.payment.update({
          where: { id: payment.id },
          data: {
            providerReference: verification.providerReference,
            status: 'Failed',
          },
        });

        await tx.paymentEvent.create({
          data: {
            paymentId: payment.id,
            fromStatus: payment.status,
            toStatus: 'Failed',
            actorUserId: null,
            metadataJson: {
              provider: 'telebirr',
              tradeNo: verification.providerReference,
              tradeStatus: verification.tradeStatus,
              amount: verification.amountEtb,
            },
          },
        });

        await this.audit.log(
          {
            actorUserId: 'TELEBIRR_GATEWAY',
            action: 'TELEBIRR_PAYMENT_FAILED',
            entityType: 'Payment',
            entityId: payment.id,
            details: {
              providerReference: verification.providerReference,
              tradeStatus: verification.tradeStatus,
            },
          },
          tx,
        );

        return { code: 0, message: 'failed', paymentId: failedPayment.id };
      }

      // Update payment to Verified
      const updatedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: {
          providerReference: verification.providerReference,
          status: 'Verified',
        },
      });

      // Append PaymentEvent
      await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          fromStatus: payment.status,
          toStatus: 'Verified',
          actorUserId: null,
          metadataJson: {
            provider: 'telebirr',
            tradeNo: verification.providerReference,
            amount: verification.amountEtb,
          },
        },
      });

      await this.audit.log(
        {
          actorUserId: 'TELEBIRR_GATEWAY',
          action: 'TELEBIRR_PAYMENT_VERIFIED',
          entityType: 'Payment',
          entityId: payment.id,
          details: {
            providerReference: verification.providerReference,
            amountEtb: verification.amountEtb,
          },
        },
        tx,
      );

      return {
        code: 0,
        message: 'success',
        paymentId: updatedPayment.id,
        _studentId: payment.studentId ?? null,
        _applicationId: payment.applicationId ?? null,
      };
    }).catch(async (error) => {
      if (quarantine) await this.prisma.reconciliationRecord.create({ data: quarantine });
      throw error;
    });
    if ('_studentId' in telebirrResult || '_applicationId' in telebirrResult) {
      const target = telebirrResult as { code: number; message: string; paymentId: string; _studentId?: string | null; _applicationId?: string | null };
      const scope = {
        ...(target._studentId ? { targetStudentId: target._studentId } : {}),
        ...(target._applicationId ? { targetApplicationId: target._applicationId } : {}),
        ...(!target._studentId && !target._applicationId ? { broad: true } : {}),
      };
      this.realtime?.publish({ domain: 'finance', action: 'PAYMENT_VERIFIED', ...scope });
      if (target._studentId) this.realtime?.publish({ domain: 'students', action: 'PAYMENT_VERIFIED', targetStudentId: target._studentId });
      if (target._applicationId) this.realtime?.publish({ domain: 'registrar', action: 'PAYMENT_VERIFIED', targetApplicationId: target._applicationId });
      return { code: target.code, message: target.message, paymentId: target.paymentId };
    }
    return telebirrResult;
  }

  /**
   * CBE Birr Payment Webhook Callback Endpoint (INT-05, SC-16, TC-047)
   */
  @Post('cbe-birr')
  @PublicRoute()
  @HttpCode(HttpStatus.OK)
  async handleCbeBirrWebhook(@Body() payload: CbeBirrCallbackPayload) {
    this.logger.log(`Received CBE Birr callback for payment: ${payload?.merchantTransactionId}`);

    const rawPayloadString = JSON.stringify(payload);
    const verification = this.cbeBirrAdapter.verifyCallback(payload);

    await this.prisma.providerCallback.create({
      data: {
        provider: 'cbe_birr',
        providerEventId: payload.cbeTransactionId || null,
        rawPayload: rawPayloadString,
        signatureValid: verification.isValid,
        timestampValid: !verification.failureReason?.includes('REPLAY'),
        processingOutcome: verification.isValid ? 'Verified' : 'Quarantined',
      },
    });

    const safeCbePaymentId =
      typeof payload?.merchantTransactionId === 'string' && UUID_RE.test(payload.merchantTransactionId)
        ? payload.merchantTransactionId
        : null;

    if (!verification.isValid) {
      await this.prisma.reconciliationRecord.create({
        data: {
          paymentId: safeCbePaymentId,
          discrepancyType: verification.failureReason?.includes('REPLAY')
            ? 'Replay'
            : 'UnmatchedReference',
          status: 'Quarantined',
          notes: `CBE Birr callback quarantined (${String(payload?.merchantTransactionId || '').slice(0, 80)}): ${verification.failureReason}`,
        },
      });

      throw Errors.validation(`Webhook verification failed: ${verification.failureReason}`);
    }

    if (
      payload?.cbeTransactionId &&
      typeof (this.prisma.providerCallback as any).count === 'function'
    ) {
      const priorCount = await (this.prisma.providerCallback as any).count({
        where: {
          provider: 'cbe_birr',
          providerEventId: payload.cbeTransactionId,
          processingOutcome: 'Verified',
        },
      });
      if (priorCount > 1 && (await this.wasProcessed(verification.paymentId, verification.providerReference))) {
        return { status: 'DUPLICATE_IGNORED', paymentId: verification.paymentId };
      }
    }

    // Written after the transaction: a refusal rolls the transaction back, and the record of it must stay.
    let quarantine: Prisma.ReconciliationRecordUncheckedCreateInput | undefined;
    const cbeResult = await this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function' && UUID_RE.test(verification.paymentId)) {
        await (tx as any).$queryRaw`SELECT id FROM payment WHERE id = ${verification.paymentId}::uuid FOR UPDATE`;
      }
      const payment = await tx.payment.findUnique({
        where: { id: verification.paymentId },
      });

      if (!payment) {
        quarantine = {
          paymentId: null,
          discrepancyType: 'UnmatchedReference',
          status: 'Quarantined',
          notes: `CBE Birr payment ${verification.paymentId} not found in system.`,
        };
        throw Errors.notFound(`Payment ${verification.paymentId} not found.`);
      }

      if (payment.provider && payment.provider !== 'cbe_birr') {
        quarantine = {
          paymentId: payment.id,
          discrepancyType: 'UnmatchedReference',
          status: 'Quarantined',
          notes: `CBE Birr callback received for non-CBE payment provider ${payment.provider}.`,
        };
        throw Errors.conflict('Payment provider mismatch on webhook callback.');
      }

      if (payment.currency && payment.currency !== 'ETB') {
        quarantine = {
          paymentId: payment.id,
          discrepancyType: 'AmountMismatch',
          status: 'Quarantined',
          notes: `Unexpected currency ${payment.currency} on CBE Birr payment.`,
        };
        throw Errors.conflict('Payment currency mismatch on webhook callback.');
      }

      if (SETTLED_PAYMENT_STATUSES.has(payment.status)) {
        return { status: 'ALREADY_SETTLED', paymentId: payment.id };
      }

      const expectedAmount = Number(payment.amount);
      if (Math.abs(expectedAmount - verification.amountEtb) > 0.01) {
        quarantine = {
          paymentId: payment.id,
          discrepancyType: 'AmountMismatch',
          status: 'Quarantined',
          notes: `Amount mismatch: expected ${expectedAmount} ETB, received ${verification.amountEtb} ETB.`,
        };
        throw Errors.conflict('Payment amount mismatch between order and callback.');
      }

      const existingRef = await tx.payment.findFirst({
        where: {
          provider: 'cbe_birr',
          providerReference: verification.providerReference,
          id: { not: payment.id },
        },
      });

      if (existingRef) {
        quarantine = {
          paymentId: payment.id,
          discrepancyType: 'Replay',
          status: 'Quarantined',
          notes: `Duplicate provider reference ${verification.providerReference} (IC-07 conflict).`,
        };
        throw Errors.conflict('Duplicate payment provider reference detected (IC-07).');
      }

      const updatedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: {
          providerReference: verification.providerReference,
          status: 'Verified',
        },
      });

      await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          fromStatus: payment.status,
          toStatus: 'Verified',
          actorUserId: null,
          metadataJson: {
            provider: 'cbe_birr',
            cbeTransactionId: verification.providerReference,
            amount: verification.amountEtb,
          },
        },
      });

      await this.audit.log(
        {
          actorUserId: 'CBE_BIRR_GATEWAY',
          action: 'CBE_BIRR_PAYMENT_VERIFIED',
          entityType: 'Payment',
          entityId: payment.id,
          details: {
            providerReference: verification.providerReference,
            amountEtb: verification.amountEtb,
          },
        },
        tx,
      );

      return {
        status: 'SUCCESS',
        paymentId: updatedPayment.id,
        _studentId: payment.studentId ?? null,
        _applicationId: payment.applicationId ?? null,
      };
    }).catch(async (error) => {
      if (quarantine) await this.prisma.reconciliationRecord.create({ data: quarantine });
      throw error;
    });
    if ('_studentId' in cbeResult || '_applicationId' in cbeResult) {
      const target = cbeResult as { status: string; paymentId: string; _studentId?: string | null; _applicationId?: string | null };
      const scope = {
        ...(target._studentId ? { targetStudentId: target._studentId } : {}),
        ...(target._applicationId ? { targetApplicationId: target._applicationId } : {}),
        ...(!target._studentId && !target._applicationId ? { broad: true } : {}),
      };
      this.realtime?.publish({ domain: 'finance', action: 'PAYMENT_VERIFIED', ...scope });
      if (target._studentId) this.realtime?.publish({ domain: 'students', action: 'PAYMENT_VERIFIED', targetStudentId: target._studentId });
      if (target._applicationId) this.realtime?.publish({ domain: 'registrar', action: 'PAYMENT_VERIFIED', targetApplicationId: target._applicationId });
      return { status: target.status, paymentId: target.paymentId };
    }
    return cbeResult;
  }

  /** The provider's reference is written on the payment together with its result, so it marks a finished event. */
  private async wasProcessed(paymentId: string, providerReference: string): Promise<boolean> {
    if (!UUID_RE.test(paymentId)) return false;
    const done = await this.prisma.payment.findFirst({ where: { id: paymentId, providerReference }, select: { id: true } });
    return done !== null;
  }

  /**
   * Retrieve quarantined callbacks for reconciliation (SC-18)
   */
  @Get('quarantined')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01)
  async getQuarantinedRecords() {
    return await this.prisma.reconciliationRecord.findMany({
      where: { status: 'Quarantined' },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }
}
