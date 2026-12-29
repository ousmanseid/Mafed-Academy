/**
 * MAFED Academy SMIS — Admissions Offer-Expiry & Seat Release Sweeper Worker
 * Enforces IC-10 (Strict 7-Day Offer Validity) and WF-01 (Admissions Lifecycle).
 * Automatically expires overdue offers and releases reserved seats back to grade capacity.
 */

import { QueueService, Job } from '../queue/queue.service.js';
import { OutboxEventType } from '@mafed/shared';
import type { WorkerDbClient } from '../db/prisma.js';
import { enqueueApplicantSms } from './sms-outbox.js';

export interface AdmissionOfferRecord {
  id: string;
  applicationId: string;
  gradeId: string;
  applicantName: string;
  parentPhone: string;
  offeredAt: Date;
  expiresAt: Date;
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'DECLINED';
}

export interface SeatCapacityRecord {
  gradeId: string;
  totalCapacity: number;
  enrolledSeats: number;
  reservedSeats: number;
}

export interface SweeperRunResult {
  scannedCount: number;
  expiredCount: number;
  seatsReleased: number;
  expiredOfferIds: string[];
}

export class OfferExpirySweeperWorker {
  private readonly queueService: QueueService;
  private readonly prisma?: WorkerDbClient | null;
  private readonly offers = new Map<string, AdmissionOfferRecord>();
  private readonly capacities = new Map<string, SeatCapacityRecord>();

  constructor(queueService: QueueService, prisma?: WorkerDbClient | null) {
    this.queueService = queueService;
    this.prisma = prisma;
    this.registerWorker();
  }

  private registerWorker(): void {
    this.queueService.registerWorker('offer-expiry-queue', async (_job: Job) => {
      return this.sweepExpiredOffers();
    });
  }

  public registerOffer(offer: AdmissionOfferRecord): void {
    this.offers.set(offer.id, offer);
  }

  public registerCapacity(capacity: SeatCapacityRecord): void {
    this.capacities.set(capacity.gradeId, capacity);
  }

  public getCapacity(gradeId: string): SeatCapacityRecord | undefined {
    return this.capacities.get(gradeId);
  }

  public getOffer(id: string): AdmissionOfferRecord | undefined {
    return this.offers.get(id);
  }

  /**
   * Main sweep routine: finds pending offers where expiresAt <= asOfDate,
   * expires them, and releases reserved seats (IC-10).
   */
  public async sweepExpiredOffers(asOfDate: Date = new Date()): Promise<SweeperRunResult> {
    if (this.prisma) {
      return this.sweepExpiredOffersDb(asOfDate);
    }

    const result: SweeperRunResult = {
      scannedCount: 0,
      expiredCount: 0,
      seatsReleased: 0,
      expiredOfferIds: [],
    };

    const pendingOffers = Array.from(this.offers.values()).filter((o) => o.status === 'PENDING');
    result.scannedCount = pendingOffers.length;

    for (const offer of pendingOffers) {
      if (offer.expiresAt.getTime() <= asOfDate.getTime()) {
        offer.status = 'EXPIRED';
        result.expiredCount += 1;
        result.expiredOfferIds.push(offer.id);

        const capacity = this.capacities.get(offer.gradeId);
        if (capacity && capacity.reservedSeats > 0) {
          capacity.reservedSeats -= 1;
          result.seatsReleased += 1;
        }

      }
    }

    return result;
  }

  private async sweepExpiredOffersDb(asOfDate: Date): Promise<SweeperRunResult> {
    const prisma = this.prisma!;
    const result: SweeperRunResult = {
      scannedCount: 0,
      expiredCount: 0,
      seatsReleased: 0,
      expiredOfferIds: [],
    };

    const issuedOffers = await prisma.offer.findMany({
      where: { status: 'OfferIssued', expiresAt: { lte: asOfDate } },
      include: {
        seatReservation: true,
        application: true,
      },
      orderBy: { expiresAt: 'asc' },
      take: 200, // the rest follow in the next run
    });

    result.scannedCount = issuedOffers.length;

    for (const offer of issuedOffers) {
      if (new Date(offer.expiresAt).getTime() > asOfDate.getTime()) continue;

      let released = false;
      const expired = await prisma.$transaction(async (tx) => {
        // The family may have accepted or declined since the list was read: only an offer still open expires.
        const claimed = await tx.offer.updateMany({
          where: { id: offer.id, status: 'OfferIssued' },
          data: { status: 'OfferExpired' },
        });
        if (claimed.count === 0) return false;
        await tx.application?.updateMany?.({
          where: { id: offer.applicationId, status: 'OfferIssued' },
          data: { status: 'OfferExpired' },
        });

        if (offer.seatReservation && offer.seatReservation.status === 'Active') {
          await tx.seatReservation.update({
            where: { id: offer.seatReservation.id },
            data: { status: 'Expired' },
          });
          await tx.seatCapacity.updateMany({
            where: {
              id: offer.seatReservation.seatCapacityId,
              reservedSeats: { gt: 0 },
            },
            data: {
              reservedSeats: { decrement: 1 },
            },
          });
          released = true;
        }

        await tx.outboxEvent.create({
          data: {
            eventType: OutboxEventType.EV_02_ADMISSION_DECISION_OR_OFFER,
            aggregateType: 'Offer',
            aggregateId: offer.id,
            payload: {
              offerId: offer.id,
              applicationId: offer.applicationId,
              status: 'OfferExpired',
              expiredAt: asOfDate.toISOString(),
            },
            status: 'Pending',
          },
        });
        return true;
      });
      if (!expired) continue;

      result.expiredCount += 1;
      if (released) result.seatsReleased += 1;
      result.expiredOfferIds.push(offer.id);

      const app = offer.application;
      if (app?.applicantPhone) {
        await enqueueApplicantSms(prisma, {
          phone: app.applicantPhone,
          key: `offer-expired:${offer.id}`,
          template: 'OFFER_EXPIRED',
          body: `Mafed Academy: The admission offer for application ${app.applicationNumber || offer.applicationId} has expired.`,
        }).catch((err: any) => console.warn(`[OfferSweeper] SMS for offer ${offer.id} not stored: ${err?.code || err?.name}`));
      }
      if (app?.applicantEmail || app?.submittedByUserId) {
        await this.queueService.add('notification-queue', 'send-email-sms', {
          type: 'OFFER_EXPIRED',
          recipientEmail: app.applicantEmail || undefined,
          recipientUserId: app.submittedByUserId || undefined,
          category: 'Announcement',
          title: 'Admission Offer Expired (IC-10)',
          message: `MAFED Academy: The admission offer for application ${app.applicationNumber || offer.applicationId} has expired after the 7-day validity window.`,
        });
      }
    }

    return result;
  }
}
