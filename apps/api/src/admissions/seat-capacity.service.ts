import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import { Errors } from '@mafed/shared';

export interface CapacityStatus {
  id: string;
  campaignId: string;
  gradeId: string;
  streamId?: string | null;
  approvedSeats: number;
  reservedSeats: number;
  enrolledSeats: number;
  availableSeats: number;
}

/**
 * Enterprise Seat Capacity & Reservation Gating Service
 * Source Authority: IC-10, C-23, TC-010, Section 4.3
 *
 * Rules:
 * - reserved_seats + enrolled_seats <= approved_seats
 * - Enforces atomic row locking on state transitions
 */
@Injectable()
export class SeatCapacityService {
  private readonly logger = new Logger(SeatCapacityService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Retrieves current capacity numbers for a campaign and grade
   */
  async getCapacity(
    campaignId: string,
    gradeId: string,
    streamId?: string | null,
    tx?: Prisma.TransactionClient,
  ): Promise<CapacityStatus> {
    const client = tx || this.prisma;

    const record = await client.seatCapacity.findFirst({
      where: {
        campaignId,
        gradeId,
        streamId: streamId ?? null,
      },
    });

    if (!record) {
      throw Errors.notFound('Seat capacity record not configured for this grade/campaign.');
    }

    const availableSeats = Math.max(0, record.approvedSeats - (record.reservedSeats + record.enrolledSeats));

    return {
      id: record.id,
      campaignId: record.campaignId,
      gradeId: record.gradeId,
      streamId: record.streamId,
      approvedSeats: record.approvedSeats,
      reservedSeats: record.reservedSeats,
      enrolledSeats: record.enrolledSeats,
      availableSeats,
    };
  }

  /**
   * Evaluates whether at least 1 seat is available; throws ERR_08 if full (IC-10)
   */
  async assertSeatAvailable(
    campaignId: string,
    gradeId: string,
    streamId?: string | null,
    tx?: Prisma.TransactionClient,
  ): Promise<CapacityStatus> {
    const capacity = await this.getCapacity(campaignId, gradeId, streamId, tx);

    if (capacity.availableSeats <= 0) {
      throw Errors.capacityExceeded(
        `Approved seat capacity ceiling reached (${capacity.approvedSeats} seats). No seats remain available for admission (IC-10).`,
        'SEAT_CAPACITY_EXCEEDED',
      );
    }

    return capacity;
  }

  /**
   * Atomically reserves a seat (IC-10)
   */
  async reserveSeat(
    capacityId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx || this.prisma;

    // Direct atomic increment with condition
    const updated = await client.seatCapacity.update({
      where: { id: capacityId },
      data: {
        reservedSeats: { increment: 1 },
      },
    });

    if (updated.reservedSeats + updated.enrolledSeats > updated.approvedSeats) {
      throw Errors.capacityExceeded(
        'Seat capacity ceiling exceeded during reservation (IC-10).',
        'SEAT_CAPACITY_EXCEEDED',
      );
    }

    this.logger.debug(`Seat reserved on capacity ${capacityId} (${updated.reservedSeats}/${updated.approvedSeats})`);
  }

  /**
   * Releases an expired or rejected seat reservation
   */
  async releaseReservation(
    capacityId: string,
    tx?: Prisma.TransactionClient,
    seats = 1,
  ): Promise<void> {
    const client = tx || this.prisma;

    await client.seatCapacity.update({
      where: { id: capacityId },
      data: {
        reservedSeats: { decrement: seats },
      },
    });

    this.logger.debug(`Seat reservation released on capacity ${capacityId}`);
  }

  /**
   * Converts a reserved seat into a confirmed enrolled seat (WF-03)
   */
  async confirmEnrollment(
    capacityId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx || this.prisma;

    await client.seatCapacity.update({
      where: { id: capacityId },
      data: {
        reservedSeats: { decrement: 1 },
        enrolledSeats: { increment: 1 },
      },
    });

    this.logger.debug(`Seat reservation converted to enrollment on capacity ${capacityId}`);
  }
}
