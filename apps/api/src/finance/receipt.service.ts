import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { Errors, OutboxEventType } from '@mafed/shared';
import { Prisma } from '@prisma/client';
import * as crypto from 'crypto';
import { nextReceiptNumber } from './invoice-builder.js';

export interface IssueReceiptDto {
  paymentId: string;
  issuedToName?: string;
}

export interface CoveredPeriodSummary {
  obligationId: string;
  periodNo: number;
  periodLabel: string;
  amountAllocated: number;
}

export interface ReceiptVerificationPayload {
  receiptId: string;
  receiptNumber: string;
  amountEtb: number;
  issuedToName: string;
  issuedAt: string;
  verificationHash: string;
  qrPayload: string;
}

export interface IssueReceiptResult {
  receiptId: string;
  receiptNumber: string;
  paymentId: string;
  issuedToName: string;
  amountEtb: number;
  coveredPeriods: CoveredPeriodSummary[];
  issuedAt: Date;
  verification: ReceiptVerificationPayload;
}

type SealedReceipt = { receiptNumber: string; paymentId: string; amountEtb: unknown; issuedAt: Date | string };

function receiptSeal(r: SealedReceipt): string {
  return crypto
    .createHash('sha256')
    .update(`${r.receiptNumber}:${r.paymentId}:${Number(r.amountEtb)}:${new Date(r.issuedAt).toISOString()}:MAFED_ACADEMY`)
    .digest('hex');
}

/** Address for the receipt's QR code. The `vfy` code is what lets the public page confirm the payer and the amount. */
export function receiptVerifyPath(r: SealedReceipt): string {
  return `/verify/receipt/${encodeURIComponent(r.receiptNumber)}?vfy=${receiptSeal(r).slice(0, 16)}`;
}

/**
 * Enterprise Receipt Service
 * Source Authority: MOD-10, IC-13, EV-08, TC-045
 *
 * Rules:
 * - IC-13: Exactly 1 Receipt per payment (Receipt.paymentId is @unique).
 * - EV-08: Emits EV_08_PAYMENT_ALLOCATED_AND_RECEIPTED transactional outbox event.
 * - Sequence format: RCT-YYYY-NNNNNN (sequential 6-digit zero-padded monotonic counter per year).
 * - QR verification payload: SHA-256 cryptographic verification token for tamper-proof validation.
 * - Captures immutable snapshot of covered periods and obligations.
 * - Updates payment status to 'Receipted'.
 */
@Injectable()
export class ReceiptService {
  private readonly logger = new Logger(ReceiptService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly outbox: OutboxService,
    @Optional() private readonly mailer?: IamMailerService,
  ) {}

  /**
   * Issues official ETB receipt for a verified/allocated payment (IC-13, EV-08, TC-045)
   */
  async issueReceipt(
    dto: IssueReceiptDto,
    actorUserId?: string,
  ): Promise<IssueReceiptResult> {
    const issued = await this.prisma.$transaction(async (tx) => {
      // 1. Fetch payment with allocations and relations
      const payment = await tx.payment.findUnique({
        where: { id: dto.paymentId },
        include: {
          receipt: true,
          paymentAllocations: {
            include: {
              obligation: true,
            },
          },
        },
      });

      if (!payment) {
        throw Errors.notFound(`Payment ${dto.paymentId} not found.`);
      }

      // IC-13 Enforce: Exactly 1 receipt per payment
      if (payment.receipt) {
        throw Errors.illegalState(
          `IC-13 Violation: Receipt already exists for payment ${dto.paymentId} (Receipt: ${payment.receipt.receiptNumber}).`,
          'RECEIPT_ALREADY_ISSUED',
        );
      }

      // Status check: Payment must be Verified or Allocated
      if (payment.status !== 'Verified' && payment.status !== 'Allocated') {
        throw Errors.illegalState(
          `Cannot issue receipt for payment in status '${payment.status}'. Payment must be Verified or Allocated.`,
          'PAYMENT_NOT_VERIFIED',
        );
      }

      // 2. Resolve recipient name
      let recipientName = dto.issuedToName;
      if (!recipientName) {
        if (payment.studentId) {
          const student = await tx.student.findUnique({
            where: { id: payment.studentId },
            include: { person: true },
          });
          if (student?.person) {
            const person = student.person as typeof student.person & { fatherName?: string | null };
            recipientName = `${person.firstName} ${person.fatherName ?? person.middleName ?? ''}`.trim();
          }
        }
        recipientName = recipientName || 'MAFED Academy Guardian';
      }

      // 3. Generate sequential receipt number: RCT-YYYY-NNNNNN (locked max + 1; a count could repeat a number)
      const receiptNumber = await nextReceiptNumber(tx);

      // 4. Build covered periods snapshot
      const coveredPeriods: CoveredPeriodSummary[] = payment.paymentAllocations.map((alloc) => ({
        obligationId: alloc.obligationId,
        periodNo: alloc.obligation.periodNo,
        periodLabel: alloc.obligation.periodLabel,
        amountAllocated: Number(alloc.amount),
      }));

      const now = new Date();
      const amountEtbNumber = Number(payment.amount);

      // 5. Generate cryptographic verification payload (SHA-256)
      const verificationHash = crypto
        .createHash('sha256')
        .update(`${receiptNumber}:${payment.id}:${amountEtbNumber}:${now.toISOString()}:MAFED_ACADEMY`)
        .digest('hex');

      const qrPayload = JSON.stringify({
        inst: 'MAFED Academy',
        rct: receiptNumber,
        amt: amountEtbNumber,
        curr: 'ETB',
        date: now.toISOString().slice(0, 10),
        vfy: verificationHash.slice(0, 16),
      });

      // 6. Create immutable Receipt record (IC-13)
      const receipt = await tx.receipt.create({
        data: {
          receiptNumber,
          paymentId: payment.id,
          issuedToName: recipientName,
          amountEtb: new Prisma.Decimal(amountEtbNumber),
          coveredPeriodsJson: coveredPeriods as unknown as Prisma.InputJsonValue,
          issuedAt: now,
        },
      });

      // 7. Transition payment status to 'Receipted' and append PaymentEvent
      const previousStatus = payment.status;
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: 'Receipted' },
      });

      await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          fromStatus: previousStatus,
          toStatus: 'Receipted',
          actorUserId: actorUserId || null,
          metadataJson: {
            receiptId: receipt.id,
            receiptNumber,
            amountEtb: amountEtbNumber,
          },
        },
      });

      // 8. Emit EV-08 transactional outbox event
      await this.outbox.emit(
        {
          eventType: OutboxEventType.EV_08_PAYMENT_ALLOCATED_AND_RECEIPTED,
          aggregateType: 'Payment',
          aggregateId: payment.id,
          payload: {
            paymentId: payment.id,
            receiptId: receipt.id,
            receiptNumber,
            amountEtb: amountEtbNumber,
            coveredObligationIds: coveredPeriods.map((c) => c.obligationId),
            timestamp: now.toISOString(),
          },
        },
        tx,
      );

      // 9. Audit log
      await this.audit.log(
        {
          actorUserId: actorUserId || 'SYSTEM',
          action: 'RECEIPT_ISSUED',
          entityType: 'receipt',
          entityId: receipt.id,
          details: {
            receiptNumber,
            paymentId: payment.id,
            amountEtb: amountEtbNumber,
            recipientName,
            periodsCoveredCount: coveredPeriods.length,
          },
        },
        tx,
      );

      this.logger.log(`Issued official ETB receipt ${receiptNumber} for payment ${payment.id}`);

      return {
        receiptId: receipt.id,
        receiptNumber,
        paymentId: payment.id,
        issuedToName: recipientName,
        amountEtb: amountEtbNumber,
        coveredPeriods,
        issuedAt: now,
        studentId: payment.studentId || null,
        payerUserId: payment.payerUserId || null,
        verification: {
          receiptId: receipt.id,
          receiptNumber,
          amountEtb: amountEtbNumber,
          issuedToName: recipientName,
          issuedAt: now.toISOString(),
          verificationHash,
          qrPayload,
        },
      };
    });

    // The receipt email goes out in the background: the payer's confirmation must not wait for the
    // recipient lookups and the mail server. Failures are logged; the receipt itself is already stored.
    if (
      this.mailer &&
      ((issued.studentId && typeof (this.prisma as any).student?.findUnique === 'function') ||
        (issued.payerUserId && typeof (this.prisma as any).userAccount?.findUnique === 'function') ||
        (!issued.studentId && issued.paymentId && typeof (this.prisma as any).payment?.findUnique === 'function'))
    ) {
      void this.emailReceipt(issued);
    }

    const { studentId: _omitStudentId, payerUserId: _omitPayerUserId, ...publicResult } = issued;
    return publicResult;
  }

  private async emailReceipt(issued: {
    receiptNumber: string;
    paymentId?: string;
    issuedToName: string;
    amountEtb: number;
    studentId: string | null;
    payerUserId?: string | null;
    coveredPeriods: Array<{ periodLabel: string }>;
  }): Promise<void> {
    if (!this.mailer) return;
    if (!issued.studentId && !issued.paymentId && !issued.payerUserId) return;
    {
      try {
        const recipients = new Map<string, { email: string; name: string }>();
        const addRecipient = (rawEmail?: string | null, name?: string | null) => {
          const email = rawEmail?.trim();
          if (!email) return;
          const key = email.toLowerCase();
          if (!recipients.has(key)) {
            recipients.set(key, { email, name: name?.trim() || issued.issuedToName });
          }
        };
        let sName = issued.issuedToName;
        if (issued.studentId && typeof (this.prisma as any).student?.findUnique === 'function') {
          const student = await this.prisma.student.findUnique({
            where: { id: issued.studentId },
            include: {
              person: { select: { firstName: true, lastName: true, primaryEmail: true } },
              parentStudentLinks: {
                where: { verificationStatus: 'Verified', notificationAccess: true, isActive: true },
                include: { guardian: { include: { person: { select: { primaryEmail: true, firstName: true, lastName: true } } } } },
              },
            },
          });
          sName =
            `${student?.person?.firstName ?? ''} ${student?.person?.lastName ?? ''}`.trim() || issued.issuedToName;
          addRecipient(student?.person?.primaryEmail, sName);
          for (const link of student?.parentStudentLinks || []) {
            const gName = `${link.guardian?.person?.firstName ?? ''} ${link.guardian?.person?.lastName ?? ''}`.trim();
            addRecipient(link.guardian?.person?.primaryEmail, gName || 'Parent / Guardian');
          }
        } else if (
          issued.paymentId &&
          typeof this.prisma.payment?.findUnique === 'function' &&
          typeof this.prisma.application?.findUnique === 'function'
        ) {
          const pay = await this.prisma.payment.findUnique({
            where: { id: issued.paymentId },
            select: { applicationId: true },
          });
          if (pay?.applicationId) {
            const app = await this.prisma.application.findUnique({
              where: { id: pay.applicationId },
              select: { applicantEmail: true, studentName: true },
            });
            if (app?.studentName) sName = app.studentName;
            addRecipient(app?.applicantEmail, app?.studentName || issued.issuedToName);
          }
        }
        // Always include the actual payer's account email when distinct from student/guardian/applicant.
        if (issued.payerUserId && typeof (this.prisma as any).userAccount?.findUnique === 'function') {
          const payer = await this.prisma.userAccount.findUnique({
            where: { id: issued.payerUserId },
            select: {
              email: true,
              person: { select: { firstName: true, lastName: true, primaryEmail: true } },
            },
          });
          const payerName = `${payer?.person?.firstName ?? ''} ${payer?.person?.lastName ?? ''}`.trim() || issued.issuedToName;
          addRecipient(payer?.email || payer?.person?.primaryEmail, payerName);
        }
        if (recipients.size === 0) return;
        const mailer = this.mailer;
        await Promise.allSettled(
          Array.from(recipients.values()).map(({ email, name }) =>
            mailer.sendOfficialReceiptEmail({
              toEmail: email,
              recipientName: name,
              receiptNumber: issued.receiptNumber,
              amountEtb: issued.amountEtb,
              studentName: sName,
              purpose:
                issued.coveredPeriods.map((p) => p.periodLabel).join(', ') || 'Tuition & Fees',
            }),
          ),
        );
      } catch (err: any) {
        this.logger.warn(`Non-blocking receipt email failure for ${issued.receiptNumber}: ${err?.message || err}`);
      }
    }
  }

  /**
   * Fetch receipt by ID with relations
   */
  async getReceiptById(receiptId: string) {
    const receipt = await this.prisma.receipt.findUnique({
      where: { id: receiptId },
      include: {
        payment: {
          include: {
            paymentAllocations: {
              include: { obligation: true },
            },
          },
        },
      },
    });

    if (!receipt) {
      throw Errors.notFound(`Receipt ${receiptId} not found.`);
    }

    return receipt;
  }

  /**
   * Verify receipt by receipt number and hash
   */
  /**
   * Public receipt verification. Receipt numbers are sequential, so the number alone confirms only
   * that the receipt exists and its status; payer name and amount are disclosed only with the
   * `vfy` code printed in the receipt's QR payload (first 16 hex chars of its SHA-256 seal).
   */
  async verifyReceipt(receiptNumber: string, vfy?: string) {
    const receipt = await this.prisma.receipt.findUnique({
      where: { receiptNumber },
      include: { payment: true },
    });

    if (!receipt) {
      return { valid: false, message: 'Receipt not found' };
    }

    const seal = receiptSeal(receipt);
    const code = Buffer.from(String(vfy ?? '').trim().toLowerCase());
    const expected = Buffer.from(seal).subarray(0, code.length);
    const sealVerified = code.length >= 16 && code.length === expected.length && crypto.timingSafeEqual(code, expected);

    const base = {
      valid: true,
      receiptNumber: receipt.receiptNumber,
      issuedAt: receipt.issuedAt,
      paymentStatus: receipt.payment.status,
      institution: 'MAFED Academy',
      sealVerified,
    };
    if (!sealVerified) {
      return {
        ...base,
        detailsWithheld: true,
        message: 'Receipt exists. Scan the QR code on the receipt to confirm the payer and amount.',
      };
    }
    return { ...base, issuedToName: receipt.issuedToName, amountEtb: Number(receipt.amountEtb) };
  }
}
