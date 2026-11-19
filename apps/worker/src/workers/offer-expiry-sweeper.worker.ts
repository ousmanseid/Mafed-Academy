/**
 * MAFED Academy SMIS — Admissions Offer-Expiry & Seat Release Sweeper Worker
 * Enforces IC-10 (Strict 7-Day Offer Validity) and WF-01 (Admissions Lifecycle).
 * Automatically expires overdue offers and releases reserved seats back to grade capacity.
 */

import { QueueService, Job } from '../queue/queue.service.js';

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
  private readonly offers = new Map<string, AdmissionOfferRecord>();
  private readonly capacities = new Map<string, SeatCapacityRecord>();

  constructor(queueService: QueueService) {
    this.queueService = queueService;
    this.registerWorker();
  }

  private registerWorker(): void {
    this.queueService.registerWorker('offer-expiry-queue', async (job: Job) => {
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
   * Main sweep routine: finds all PENDING offers where expiresAt <= now,
   * updates status to EXPIRED, and releases reserved seats (IC-10).
   */
  public async sweepExpiredOffers(asOfDate: Date = new Date()): Promise<SweeperRunResult> {
    const result: SweeperRunResult = {
      scannedCount: 0,
      expiredCount: 0,
      seatsReleased: 0,
      expiredOfferIds: [],
    };

    const pendingOffers = Array.from(this.offers.values()).filter(
      (o) => o.status === 'PENDING'
    );

    result.scannedCount = pendingOffers.length;

    for (const offer of pendingOffers) {
      if (offer.expiresAt.getTime() <= asOfDate.getTime()) {
        // Offer is expired!
        offer.status = 'EXPIRED';
        result.expiredCount += 1;
        result.expiredOfferIds.push(offer.id);

        // Enforce IC-10: Release seat reservation
        const capacity = this.capacities.get(offer.gradeId);
        if (capacity && capacity.reservedSeats > 0) {
          capacity.reservedSeats -= 1;
          result.seatsReleased += 1;
        }

        // Notify parent that offer has expired
        await this.queueService.add('notification-queue', 'send-email-sms', {
          type: 'OFFER_EXPIRED',
          recipientPhone: offer.parentPhone,
          message: `MAFED Academy: The admission offer for ${offer.applicantName} has expired (IC-10). The reserved seat has been released.`,
        });
      }
    }

    return result;
  }
}
