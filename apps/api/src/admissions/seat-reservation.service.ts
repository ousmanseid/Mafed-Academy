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
      take: 200,
      include: {
        seatReservation: true,
      },
    });
    if (expiredOffers.length === 0) return 0;

    const offerIds = expiredOffers.map((o) => o.id);
    const appIds = Array.from(new Set(expiredOffers.map((o) => o.applicationId)));
    const reservationIds = expiredOffers
      .map((o) => o.seatReservationId)
      .filter((id): id is string => Boolean(id));
    const capacityDecrementCounts = new Map<string, number>();
    for (const o of expiredOffers) {
      if (o.seatReservationId && o.seatReservation?.seatCapacityId) {
        const cid = o.seatReservation.seatCapacityId;
        capacityDecrementCounts.set(cid, (capacityDecrementCounts.get(cid) ?? 0) + 1);
      }
    }

    await this.prisma.$transaction(async (tx) => {
      if (typeof (tx.offer as any).updateMany === 'function') {
        await tx.offer.updateMany({
          where: { id: { in: offerIds }, status: 'OfferIssued' },
          data: { status: 'OfferExpired' },
        });
      } else {
        await Promise.all(
          offerIds.map((id) =>
            tx.offer.update({ where: { id }, data: { status: 'OfferExpired' } }),
          ),
        );
      }

      if (reservationIds.length > 0) {
        if (typeof (tx.seatReservation as any).updateMany === 'function') {
          await tx.seatReservation.updateMany({
            where: { id: { in: reservationIds }, status: 'Active' },
            data: { status: 'Expired' },
          });
        } else {
          await Promise.all(
            reservationIds.map((id) =>
              tx.seatReservation.update({ where: { id }, data: { status: 'Expired' } }),
            ),
          );
        }
      }

      for (const [seatCapacityId, dec] of capacityDecrementCounts.entries()) {
        for (let i = 0; i < dec; i++) {
          await this.capacity.releaseReservation(seatCapacityId, tx);
        }
      }

      if (typeof (tx.application as any).updateMany === 'function') {
        await tx.application.updateMany({
          where: { id: { in: appIds } },
          data: { status: 'OfferExpired' },
        });
      } else {
        await Promise.all(
          appIds.map((id) =>
            tx.application.update({ where: { id }, data: { status: 'OfferExpired' } }),
          ),
        );
      }

      if (typeof (tx as any).auditLog?.createMany === 'function') {
        await tx.auditLog.createMany({
          data: expiredOffers.map((offer) => ({
            entityType: 'Offer',
            entityId: offer.id,
            targetEntity: 'Offer',
            targetId: offer.id,
            eventCategory: 'Admissions',
            action: 'UPDATE',
            actorRole: 'SYSTEM', // scheduled offer-expiry sweep, no human actor
            beforeRedacted: { status: 'OfferIssued' } as any,
            afterRedacted: { status: 'OfferExpired' } as any,
          })),
        });
      } else {
        for (const offer of expiredOffers) {
          await this.audit.log(
            {
              entityType: 'Offer',
              entityId: offer.id,
              action: 'UPDATE',
              actorCode: 'SYSTEM' as any,
              beforeState: { status: 'OfferIssued' },
              afterState: { status: 'OfferExpired' },
            },
            tx,
          );
        }
      }
    });

    this.logger.log(`Expired ${expiredOffers.length} overdue admission offer(s) and released seats.`);
    return expiredOffers.length;
  }
}
