import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { SeatCapacityService } from './seat-capacity.service.js';
import { SystemConfigService } from '../config/system-config.service.js';
import { ActorCode, Errors } from '@mafed/shared';
import { registrationFeeItemsFor } from '../finance/admission-fee.js';
import { round2 } from '../finance/invoice-builder.js';

/**
 * Enterprise Applicant Offer Acceptance & Fee Obligation Service
 * Source Authority: UC-10, UC-11, BR-009, WF-01
 *
 * Rules:
 * - Offer must be in OfferIssued status and unexpired
 * - Acceptance triggers registration fee obligation creation (BR-009, UC-11)
 * - Declining releases the reserved seat immediately
 */
@Injectable()
export class OfferAcceptanceService {
  private readonly logger = new Logger(OfferAcceptanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly capacity: SeatCapacityService,
    private readonly config: SystemConfigService,
  ) {}

  /**
   * Applicant accepts admission offer (UC-10, UC-11)
   */
  async acceptOffer(
    offerId: string,
    applicantUserId: string,
    allowStaffOverride = false,
  ): Promise<{ success: boolean; registrationFeeAmount: number }> {
    const offer = await this.prisma.offer.findUnique({
      where: { id: offerId },
      include: {
        application: true,
        seatReservation: true,
      },
    });

    if (!offer) {
      throw Errors.notFound('Admission offer not found.');
    }

    if (
      !allowStaffOverride &&
      offer.application?.applicantUserId &&
      offer.application.applicantUserId !== applicantUserId
    ) {
      throw Errors.forbidden('You are only permitted to respond to your own admission offer.');
    }

    if (offer.status !== 'OfferIssued') {
      throw Errors.illegalState(
        `Cannot accept offer currently in '${offer.status}' status (WF-01).`,
        'INVALID_OFFER_STATUS',
      );
    }

    if (offer.expiresAt < new Date()) {
      throw Errors.illegalState(
        'Admission offer has expired. The reserved seat has been released.',
        'OFFER_EXPIRED',
      );
    }

    // Registration fees owed next: the Registration and Enrollment items of the approved tariff in force for the
    // admission's academic year and grade (BR-034). Never a default amount: 0 when the tariff charges none.
    const fees = offer.application ? await registrationFeeItemsFor(this.prisma, offer.application) : null;
    const registrationFeeAmount = round2((fees?.items ?? []).reduce((sum, i) => sum + Number(i.amountEtb), 0));

    await this.prisma.$transaction(async (tx) => {
      // 1. Update Offer to OfferAccepted, unless it expired or was answered in the meantime
      const claimed = await tx.offer.updateMany({
        where: { id: offerId, status: 'OfferIssued' },
        data: {
          status: 'OfferAccepted',
          respondedAt: new Date(),
        },
      });
      if (claimed.count === 0) {
        throw Errors.illegalState('This offer has already been answered or has expired.', 'INVALID_OFFER_STATUS');
      }

      // 2. Update Application status
      await tx.application.update({
        where: { id: offer.applicationId },
        data: { status: 'OfferAccepted' },
      });

      // 3. Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'Offer',
          entityId: offerId,
          action: 'APPROVE',
          actorCode: ActorCode.ACT_13, // Applicant
          beforeState: { status: 'OfferIssued' },
          afterState: { status: 'OfferAccepted', registrationFeeAmount },
        },
        tx,
      );
    });

    this.logger.log(`Offer accepted: ${offerId} for application ${offer.applicationId}`);
    return { success: true, registrationFeeAmount };
  }

  /**
   * Applicant declines admission offer (UC-10)
   */
  async declineOffer(
    offerId: string,
    reason?: string,
    callerUserId?: string,
    allowStaffOverride = false,
  ): Promise<{ success: boolean }> {
    const offer = await this.prisma.offer.findUnique({
      where: { id: offerId },
      include: {
        application: true,
        seatReservation: true,
      },
    });

    if (!offer) {
      throw Errors.notFound('Admission offer not found.');
    }

    if (
      !allowStaffOverride &&
      callerUserId &&
      offer.application?.applicantUserId &&
      offer.application.applicantUserId !== callerUserId
    ) {
      throw Errors.forbidden('You are only permitted to respond to your own admission offer.');
    }

    if (offer.status !== 'OfferIssued') {
      throw Errors.illegalState(
        `Cannot decline offer currently in '${offer.status}' status.`,
        'INVALID_OFFER_STATUS',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      // 1. Update Offer to OfferDeclined
      await tx.offer.update({
        where: { id: offerId },
        data: {
          status: 'OfferDeclined',
          respondedAt: new Date(),
        },
      });

      // 2. Release Seat Reservation (IC-10)
      if (offer.seatReservationId && offer.seatReservation) {
        await tx.seatReservation.update({
          where: { id: offer.seatReservationId },
          data: { status: 'Released' },
        });

        await this.capacity.releaseReservation(offer.seatReservation.seatCapacityId, tx);
      }

      // 3. Update Application status to Withdrawn
      await tx.application.update({
        where: { id: offer.applicationId },
        data: { status: 'Withdrawn' },
      });

      // 4. Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'Offer',
          entityId: offerId,
          action: 'REVOKE',
          actorCode: ActorCode.ACT_13,
          beforeState: { status: 'OfferIssued' },
          afterState: { status: 'OfferDeclined', reason },
        },
        tx,
      );
    });

    this.logger.log(`Offer declined: ${offerId}; seat reservation released.`);
    return { success: true };
  }
}
