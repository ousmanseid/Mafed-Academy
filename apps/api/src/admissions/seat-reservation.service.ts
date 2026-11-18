import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { SeatCapacityService } from './seat-capacity.service.js';
import { ActorCode, Errors, OutboxEventType } from '@mafed/shared';

export interface IssueOfferResult {
  offerId: string;
  reservationId: string;
  expiresAt: Date;
}

/**
 * Enterprise Seat Reservation & Offer Generation Service
 * Source Authority: UC-09, IC-10, WF-01, TC-010
 *
 * Rules:
 * - Application must be in Accepted status
 * - Atomically locks and increments reservedSeats in SeatCapacity (IC-10)
 * - Emits EV-02 outbox event for applicant notification
 * - Supports automatic expiration and seat release
 */
@Injectable()
export class SeatReservationService {
  private readonly logger = new Logger(SeatReservationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly outbox: OutboxService,
    private readonly capacity: SeatCapacityService,
  ) {}

  /**
   * Issues official admission offer and reserves a seat atomically (UC-09, IC-10)
   */
  async issueOffer(
    applicationId: string,
    issuerUserId: string,
    validityDays = 7,
  ): Promise<IssueOfferResult> {
    const application = await this.prisma.application.findUnique({
      where: { id: applicationId },
      include: { campaign: true },
    });

    if (!application) {
      throw Errors.notFound('Application not found.');
    }

    if (application.status !== 'Accepted') {
      throw Errors.illegalState(
        `Cannot issue offer for application in '${application.status}' status. Application must be 'Accepted' first (WF-01).`,
        'INVALID_APPLICATION_STATUS',
      );
    }

    // 1. Verify seat capacity ceiling (IC-10)
    const cap = await this.capacity.assertSeatAvailable(
      application.campaignId,
      application.targetGradeId,
      application.targetStreamId,
    );

    const now = new Date();
    const expiresAt = new Date(now.getTime() + validityDays * 24 * 60 * 60 * 1000);

    // 2. Atomic Transaction: Reserve Seat + Issue Offer + Update Application + Outbox + Audit
    return await this.prisma.$transaction(async (tx) => {
      // Increment reservedSeats
      await this.capacity.reserveSeat(cap.id, tx);

      // Create SeatReservation record
      const reservation = await tx.seatReservation.create({
        data: {
          seatCapacityId: cap.id,
          applicationId,
          status: 'Active',
          expiresAt,
        },
      });

      // Create Offer record
      const offer = await tx.offer.create({
        data: {
          applicationId,
          seatReservationId: reservation.id,
          issuedByUserId: issuerUserId,
          status: 'OfferIssued',
          expiresAt,
        },
      });

      // Update Application status
      await tx.application.update({
        where: { id: applicationId },
        data: { status: 'OfferIssued' },
      });

      // Emit Outbox Event (EV-02)
      await this.outbox.emit(
        {
          eventType: OutboxEventType.EV_02_ADMISSION_DECISION_OR_OFFER,
          aggregateType: 'Offer',
          aggregateId: offer.id,
          payload: {
            applicationId,
            offerId: offer.id,
            expiresAt: expiresAt.toISOString(),
            status: 'OfferIssued',
          },
        },
        tx,
      );

      // Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'Offer',
          entityId: offer.id,
          action: 'CREATE',
          actorCode: ActorCode.ACT_04,
          afterState: { offerId: offer.id, expiresAt, status: 'OfferIssued' },
        },
        tx,
      );

      this.logger.log(`Offer issued: ${offer.id} for app ${applicationId} (Expires: ${expiresAt})`);

      return {
        offerId: offer.id,
        reservationId: reservation.id,
        expiresAt,
      };
    });
  }

  /**
   * Expires overdue offers and releases reserved seats (IC-10)
   */
  async expireOverdueOffers(): Promise<number> {
    const now = new Date();
    const expiredOffers = await this.prisma.offer.findMany({
      where: {
        status: 'OfferIssued',
        expiresAt: { lt: now },
      },
      include: {
        seatReservation: true,
      },
    });

    let count = 0;
    for (const offer of expiredOffers) {
      await this.prisma.$transaction(async (tx) => {
        await tx.offer.update({
          where: { id: offer.id },
          data: { status: 'OfferExpired' },
        });

        if (offer.seatReservationId && offer.seatReservation) {
          await tx.seatReservation.update({
            where: { id: offer.seatReservationId },
            data: { status: 'Expired' },
          });

          await this.capacity.releaseReservation(offer.seatReservation.seatCapacityId, tx);
        }

        await tx.application.update({
          where: { id: offer.applicationId },
          data: { status: 'OfferExpired' },
        });

        await this.audit.log(
          {
            entityType: 'Offer',
            entityId: offer.id,
            action: 'UPDATE',
            actorCode: ActorCode.ACT_16,
            beforeState: { status: 'OfferIssued' },
            afterState: { status: 'OfferExpired' },
          },
          tx,
        );
      });
      count++;
    }

    if (count > 0) {
      this.logger.log(`Expired ${count} overdue admission offer(s) and released seats.`);
    }

    return count;
  }
}
