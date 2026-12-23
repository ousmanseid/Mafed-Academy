import { describe, expect, it, vi, beforeEach } from 'vitest';
import { SeatReservationService } from '../../src/admissions/seat-reservation.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { SeatCapacityService } from '../../src/admissions/seat-capacity.service.js';
import { OutboxEventType, SmisDomainError } from '@mafed/shared';

describe('SeatReservationService (UC-09, IC-10, WF-01, TC-010)', () => {
  let service: SeatReservationService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;
  let mockOutbox: OutboxService;
  let mockCapacity: SeatCapacityService;

  beforeEach(() => {
    mockPrisma = {
      application: { findUnique: vi.fn() },
      offer: { findMany: vi.fn() },
      $transaction: vi.fn(async (cb) => {
        const fakeTx = {
          seatReservation: {
            create: vi.fn().mockResolvedValue({ id: 'res_1' }),
            update: vi.fn(),
          },
          offer: {
            create: vi.fn().mockResolvedValue({ id: 'off_1' }),
            update: vi.fn(),
          },
          application: { update: vi.fn() },
        };
        return await cb(fakeTx);
      }),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    mockOutbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    } as unknown as OutboxService;

    mockCapacity = {
      assertSeatAvailable: vi.fn().mockResolvedValue({ id: 'cap_grade_9' }),
      reserveSeat: vi.fn().mockResolvedValue(undefined),
      releaseReservation: vi.fn().mockResolvedValue(undefined),
    } as unknown as SeatCapacityService;

    service = new SeatReservationService(mockPrisma, mockAudit, mockOutbox, mockCapacity);
  });

  it('rejects offer issuance if application is not in Accepted status (WF-01)', async () => {
    vi.spyOn(mockPrisma.application, 'findUnique').mockResolvedValue({
      id: 'app_submitted_only',
      status: 'Submitted', // Not accepted
    } as never);

    await expect(service.issueOffer('app_submitted_only', 'officer_1')).rejects.toThrow(
      SmisDomainError,
    );
  });

  it('issues offer atomically, reserves seat, and emits EV-02 outbox event (IC-10, TC-010)', async () => {
    vi.spyOn(mockPrisma.application, 'findUnique').mockResolvedValue({
      id: 'app_accepted_1',
      campaignId: 'camp_1',
      targetGradeId: 'grade_9',
      status: 'Accepted',
    } as never);

    const result = await service.issueOffer('app_accepted_1', 'officer_1', 7);

    expect(result.offerId).toBe('off_1');
    expect(result.reservationId).toBe('res_1');
    expect(mockCapacity.assertSeatAvailable).toHaveBeenCalledTimes(1);
    expect(mockCapacity.reserveSeat).toHaveBeenCalledWith('cap_grade_9', expect.anything());
    expect(mockOutbox.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: OutboxEventType.EV_02_ADMISSION_DECISION_OR_OFFER,
        aggregateType: 'Offer',
      }),
      expect.anything(),
    );
    expect(mockAudit.log).toHaveBeenCalledTimes(1);
  });

  it('expires overdue offers and releases reserved seats', async () => {
    vi.spyOn(mockPrisma.offer, 'findMany').mockResolvedValue([
      {
        id: 'off_expired_1',
        applicationId: 'app_overdue',
        seatReservationId: 'res_overdue',
        seatReservation: { seatCapacityId: 'cap_grade_9' },
      },
    ] as never);

    const expiredCount = await service.expireOverdueOffers();

    expect(expiredCount).toBe(1);
    expect(mockCapacity.releaseReservation).toHaveBeenCalledWith('cap_grade_9', expect.anything(), 1);
  });
});
