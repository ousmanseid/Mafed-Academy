import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { Errors } from '@mafed/shared';
import { Prisma } from '@prisma/client';

export interface SubmitBankSlipDto {
  paymentId: string;
  bankName: string; // CBE, Awash, Abyssinia, Dashen, etc.
  depositReference: string; // Bank deposit slip number (IC-07)
  depositDate: string | Date;
  evidenceFileId: string; // Mandatory scanned deposit slip (SC-17, P-9)
}

export interface VerifyBankTransferDto {
  paymentId: string;
  verifiedAmountEtb: number;
}

export interface RejectBankTransferDto {
  paymentId: string;
  rejectionReason: string;
}

/**
 * Enterprise Bank Direct Transfer Adapter & Verification Service
 * Source Authority: INT-06, SC-17, TC-048, BR-007, P-6, P-9
 *
 * Rules:
 * - SC-17: Deposit slip attachment (evidenceFileId) is strictly mandatory
 * - IC-07: Deposit slip reference must be unique per bank provider
 * - ACT-07 Accountant conducts human officer verification (P-9: upload != verification)
 * - Transitions payment to Verified (enabling allocation IC-08/09) or Failed
 */
@Injectable()
export class BankDirectTransferAdapter {
  private readonly logger = new Logger(BankDirectTransferAdapter.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Submit bank deposit slip by parent/student (SC-17, P-9)
   */
  async submitBankSlip(dto: SubmitBankSlipDto, submittedByUserId?: string) {
    if (!dto.evidenceFileId) {
      throw Errors.validation('Bank deposit slip file attachment (evidenceFileId) is strictly mandatory (SC-17).');
    }

    if (!dto.depositReference || dto.depositReference.trim().length === 0) {
      throw Errors.validation('Bank deposit slip reference is required.');
    }

    const providerRef = `${dto.bankName}:${dto.depositReference.trim()}`;
    const [payment, existingRef] = await Promise.all([
      this.prisma.payment.findUnique({
        where: { id: dto.paymentId },
      }),
      // Verify IC-07: uniqueness of providerReference
      this.prisma.payment.findFirst({
        where: {
          provider: 'bank_transfer',
          providerReference: providerRef,
          id: { not: dto.paymentId },
        },
      }),
    ]);

    if (!payment) {
      throw Errors.notFound(`Payment ${dto.paymentId} not found.`);
    }

    if (payment.status !== 'Initiated') {
      throw Errors.conflict(`Cannot attach bank slip to payment with status '${payment.status}'.`);
    }

    if (existingRef) {
      throw Errors.conflict(
        `A payment with bank reference '${providerRef}' already exists in the system (IC-07).`,
      );
    }

    return await this.prisma.$transaction(async (tx) => {
      const updatedPayment = await tx.payment.update({
        where: { id: dto.paymentId },
        data: {
          provider: 'bank_transfer',
          providerReference: providerRef,
          evidenceFileId: dto.evidenceFileId,
          status: 'Pending', // Pending Accountant verification
        },
      });

      await tx.paymentEvent.create({
        data: {
          paymentId: dto.paymentId,
          fromStatus: 'Initiated',
          toStatus: 'Pending',
          actorUserId: submittedByUserId || null,
          metadataJson: {
            bankName: dto.bankName,
            depositReference: dto.depositReference,
            evidenceFileId: dto.evidenceFileId,
          },
        },
      });

      await this.audit.log(
        {
          actorUserId: submittedByUserId || 'SYSTEM',
          action: 'BANK_SLIP_SUBMITTED',
          entityType: 'Payment',
          entityId: dto.paymentId,
          details: {
            bankName: dto.bankName,
            depositReference: dto.depositReference,
            evidenceFileId: dto.evidenceFileId,
          },
        },
        tx,
      );

      this.logger.log(`Bank slip submitted for payment ${dto.paymentId}: ref ${providerRef}`);
      return updatedPayment;
    });
  }

  /**
   * Verify bank transfer by Accountant ACT-07 (BR-007, TC-048)
   */
  async verifyBankTransfer(
    dto: VerifyBankTransferDto,
    accountantUserId: string,
    prefetchedPayment?: any,
  ) {
    const payment =
      prefetchedPayment ??
      (await this.prisma.payment.findUnique({
        where: { id: dto.paymentId },
      }));

    if (!payment) {
      throw Errors.notFound(`Payment ${dto.paymentId} not found.`);
    }

    if (payment.status !== 'Pending') {
      throw Errors.conflict(
        `Payment cannot be verified in status '${payment.status}'. Expected 'Pending'.`,
      );
    }

    if (!payment.evidenceFileId) {
      throw Errors.validation('Cannot verify bank transfer without mandatory deposit slip attachment.');
    }

    return await this.prisma.$transaction(async (tx) => {
      // Two officers may press Verify at the same moment: only the first one still finds the payment pending.
      if (typeof tx.payment.updateMany === 'function') {
        const claimed = await tx.payment.updateMany({
          where: { id: dto.paymentId, status: 'Pending' },
          data: { status: 'Verified' },
        });
        if (claimed?.count === 0) throw Errors.conflict('This payment has already been checked by someone else.');
      }
      const updatedPayment = await tx.payment.update({
        where: { id: dto.paymentId },
        data: {
          amount: new Prisma.Decimal(dto.verifiedAmountEtb),
          status: 'Verified',
          verifiedByUserId: accountantUserId,
        },
      });

      await tx.paymentEvent.create({
        data: {
          paymentId: dto.paymentId,
          fromStatus: 'Pending',
          toStatus: 'Verified',
          actorUserId: accountantUserId,
          metadataJson: {
            verifiedAmountEtb: dto.verifiedAmountEtb,
          },
        },
      });

      await this.audit.log(
        {
          actorUserId: accountantUserId,
          action: 'BANK_TRANSFER_VERIFIED',
          entityType: 'Payment',
          entityId: dto.paymentId,
          details: {
            verifiedAmountEtb: dto.verifiedAmountEtb,
            providerReference: payment.providerReference,
          },
        },
        tx,
      );

      this.logger.log(
        `Bank transfer payment ${dto.paymentId} verified by Accountant ${accountantUserId} for ${dto.verifiedAmountEtb} ETB`,
      );

      return updatedPayment;
    });
  }

  /**
   * Reject invalid bank transfer by Accountant ACT-07
   */
  async rejectBankTransfer(dto: RejectBankTransferDto, accountantUserId: string) {
    if (!dto.rejectionReason || dto.rejectionReason.trim().length === 0) {
      throw Errors.validation('Mandatory rejection reason must be provided.');
    }

    const payment = await this.prisma.payment.findUnique({
      where: { id: dto.paymentId },
    });

    if (!payment) {
      throw Errors.notFound(`Payment ${dto.paymentId} not found.`);
    }

    if (payment.status !== 'Pending') {
      throw Errors.conflict(`Cannot reject payment in status '${payment.status}'. Expected 'Pending'.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const updatedPayment = await tx.payment.update({
        where: { id: dto.paymentId },
        data: {
          status: 'Failed',
          verifiedByUserId: accountantUserId,
        },
      });

      await tx.paymentEvent.create({
        data: {
          paymentId: dto.paymentId,
          fromStatus: 'Pending',
          toStatus: 'Failed',
          actorUserId: accountantUserId,
          metadataJson: {
            rejectionReason: dto.rejectionReason,
          },
        },
      });

      await this.audit.log(
        {
          actorUserId: accountantUserId,
          action: 'BANK_TRANSFER_REJECTED',
          entityType: 'Payment',
          entityId: dto.paymentId,
          details: {
            rejectionReason: dto.rejectionReason,
          },
        },
        tx,
      );

      return updatedPayment;
    });
  }

  /**
   * Verify a manually submitted deposit slip from the finance controller.
   * Kept as the controller-facing entry point; delegates to the canonical
   * verify/reject flows so the payment transition and audit rules stay in one place.
   */
  async verifyDepositSlip(
    paymentId: string,
    isVerified: boolean,
    accountantUserId: string,
    notes?: string,
  ) {
    if (!isVerified) {
      return await this.rejectBankTransfer(
        {
          paymentId,
          rejectionReason: notes?.trim() || 'Deposit slip verification failed.',
        },
        accountantUserId,
      );
    }

    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
    });

    if (!payment) {
      throw Errors.notFound(`Payment ${paymentId} not found.`);
    }

    return await this.verifyBankTransfer(
      { paymentId, verifiedAmountEtb: Number(payment.amount) },
      accountantUserId,
      payment,
    );
  }
}
