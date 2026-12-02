import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { PublicRoute, RequireActor } from '../auth/decorators/auth.decorators.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { TelebirrAdapter, type TelebirrCallbackPayload } from './telebirr.adapter.js';
import { CbeBirrAdapter, type CbeBirrCallbackPayload } from './cbe-birr.adapter.js';
import { ActorCode, Errors } from '@mafed/shared';
import { Prisma } from '@prisma/client';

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

    if (!verification.isValid) {
      // Quarantine suspicious callback (SC-18, TC-084)
      await this.prisma.reconciliationRecord.create({
        data: {
          paymentId: payload.outTradeNo || null,
          discrepancyType: verification.failureReason?.includes('REPLAY')
            ? 'Replay'
            : 'UnmatchedReference',
          status: 'Quarantined',
          notes: `Telebirr callback quarantined: ${verification.failureReason}`,
        },
      });

      throw Errors.validation(`Webhook verification failed: ${verification.failureReason}`);
    }

    // Process valid verification
    return await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: verification.paymentId },
      });

      if (!payment) {
        await tx.reconciliationRecord.create({
          data: {
            paymentId: null,
            discrepancyType: 'UnmatchedReference',
            status: 'Quarantined',
            notes: `Telebirr payment ${verification.paymentId} not found in system.`,
          },
        });
        throw Errors.notFound(`Payment ${verification.paymentId} not found.`);
      }

      // Check amount matching
      const expectedAmount = Number(payment.amount);
      if (Math.abs(expectedAmount - verification.amountEtb) > 0.01) {
        await tx.reconciliationRecord.create({
          data: {
            paymentId: payment.id,
            discrepancyType: 'AmountMismatch',
            status: 'Quarantined',
            notes: `Amount mismatch: expected ${expectedAmount} ETB, received ${verification.amountEtb} ETB.`,
          },
        });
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
        await tx.reconciliationRecord.create({
          data: {
            paymentId: payment.id,
            discrepancyType: 'Replay',
            status: 'Quarantined',
            notes: `Duplicate provider reference ${verification.providerReference} (IC-07 conflict).`,
          },
        });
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

      return { code: 0, message: 'success', paymentId: updatedPayment.id };
    });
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

    if (!verification.isValid) {
      await this.prisma.reconciliationRecord.create({
        data: {
          paymentId: payload.merchantTransactionId || null,
          discrepancyType: verification.failureReason?.includes('REPLAY')
            ? 'Replay'
            : 'UnmatchedReference',
          status: 'Quarantined',
          notes: `CBE Birr callback quarantined: ${verification.failureReason}`,
        },
      });

      throw Errors.validation(`Webhook verification failed: ${verification.failureReason}`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: verification.paymentId },
      });

      if (!payment) {
        await tx.reconciliationRecord.create({
          data: {
            paymentId: null,
            discrepancyType: 'UnmatchedReference',
            status: 'Quarantined',
            notes: `CBE Birr payment ${verification.paymentId} not found in system.`,
          },
        });
        throw Errors.notFound(`Payment ${verification.paymentId} not found.`);
      }

      const expectedAmount = Number(payment.amount);
      if (Math.abs(expectedAmount - verification.amountEtb) > 0.01) {
        await tx.reconciliationRecord.create({
          data: {
            paymentId: payment.id,
            discrepancyType: 'AmountMismatch',
            status: 'Quarantined',
            notes: `Amount mismatch: expected ${expectedAmount} ETB, received ${verification.amountEtb} ETB.`,
          },
        });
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
        await tx.reconciliationRecord.create({
          data: {
            paymentId: payment.id,
            discrepancyType: 'Replay',
            status: 'Quarantined',
            notes: `Duplicate provider reference ${verification.providerReference} (IC-07 conflict).`,
          },
        });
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

      return { status: 'SUCCESS', paymentId: updatedPayment.id };
    });
  }

  /**
   * Retrieve quarantined callbacks for reconciliation (SC-18)
   */
  @Get('quarantined')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01, ActorCode.ACT_16)
  async getQuarantinedRecords() {
    return await this.prisma.reconciliationRecord.findMany({
      where: { status: 'Quarantined' },
      orderBy: { createdAt: 'desc' },
    });
  }
}
