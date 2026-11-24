import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { Errors } from '@mafed/shared';
import { Prisma } from '@prisma/client';

export type PaymentProvider = 'telebirr' | 'cbe_birr' | 'bank_transfer';

export interface InitiatePaymentDto {
  payerUserId?: string;
  studentId?: string;
  applicationId?: string;
  provider: PaymentProvider;
  amountEtb: number;
  providerReference?: string;
}

export interface PaymentInitiationResult {
  paymentId: string;
  status: string;
  provider: PaymentProvider;
  amountEtb: number;
  currency: string;
  providerReference: string | null;
  checkoutUrl?: string;
  fulfillment?: string;
}

/**
 * Enterprise Payment Initiation Service
 * Source Authority: MOD-10, BR-007, P-6, PR-02, PR-03, TC-043
 *
 * Rules:
 * - P-6: Payment attempt != verified payment. Initiated/Pending payments have ZERO balance impact (BR-007)
 * - PR-02: Every payment state transition appends an immutable PaymentEvent row
 * - amountEtb must be > 0.00
 * - currency is strictly ETB
 * - Supports telebirr, cbe_birr, and bank_transfer providers
 */
@Injectable()
export class PaymentInitiationService {
  private readonly logger = new Logger(PaymentInitiationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Initiate a payment order with zero immediate balance impact (P-6, BR-007, TC-043)
   */
  async initiatePayment(
    dto: InitiatePaymentDto,
    initiatorUserId?: string,
  ): Promise<PaymentInitiationResult> {
    if (dto.amountEtb <= 0) {
      throw Errors.validation('Payment amount must be greater than zero ETB.');
    }

    if (!['telebirr', 'cbe_birr', 'bank_transfer'].includes(dto.provider)) {
      throw Errors.validation(`Unsupported payment provider '${dto.provider}'.`);
    }

    if (!dto.studentId && !dto.applicationId) {
      throw Errors.validation('Either studentId or applicationId must be specified for payment.');
    }

    return await this.prisma.$transaction(async (tx) => {
      // 1. Create Payment record in Initiated status (P-6: zero balance impact)
      const payment = await tx.payment.create({
        data: {
          payerUserId: dto.payerUserId || initiatorUserId || null,
          studentId: dto.studentId || null,
          applicationId: dto.applicationId || null,
          provider: dto.provider,
          providerReference: dto.providerReference || null,
          amount: new Prisma.Decimal(dto.amountEtb),
          currency: 'ETB',
          status: 'Initiated',
        },
      });

      // 2. Append immutable PaymentEvent (PR-02)
      await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          fromStatus: null,
          toStatus: 'Initiated',
          actorUserId: initiatorUserId || null,
          metadataJson: {
            provider: dto.provider,
            amount: dto.amountEtb,
            currency: 'ETB',
          },
        },
      });

      // 3. Audit log
      await this.audit.log(
        {
          actorUserId: initiatorUserId || 'SYSTEM',
          action: 'PAYMENT_INITIATED',
          entityType: 'Payment',
          entityId: payment.id,
          details: {
            provider: dto.provider,
            amountEtb: dto.amountEtb,
            studentId: dto.studentId,
            applicationId: dto.applicationId,
          },
        },
        tx,
      );

      this.logger.log(
        `Initiated ${dto.provider} payment ${payment.id} for ${dto.amountEtb} ETB (status: Initiated)`,
      );

      return {
        paymentId: payment.id,
        status: payment.status,
        provider: dto.provider,
        amountEtb: dto.amountEtb,
        currency: 'ETB',
        providerReference: payment.providerReference,
        // ZERO-MOCK: no fabricated checkout URL is returned. A gateway order must
        // be created by the configured provider adapter before a redirect exists;
        // until then the payer uses the official reference with a manual deposit
        // that Finance verifies against the bank statement.
        checkoutUrl: undefined,
        fulfillment: 'Manual confirmation required — payment remains Unverified until the gateway callback or Finance verification is recorded.',
      };
    });
  }

  /**
   * Retrieve payment record with event history and receipt
   */
  async getPaymentById(paymentId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        paymentEvents: { orderBy: { createdAt: 'asc' } },
        paymentAllocations: {
          include: { obligation: true },
        },
        receipt: true,
      },
    });

    if (!payment) {
      throw Errors.notFound(`Payment ${paymentId} not found.`);
    }

    return payment;
  }
}
