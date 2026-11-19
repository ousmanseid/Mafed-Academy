import { describe, expect, it, vi, beforeEach } from 'vitest';
import { SeatCapacityService } from '../../src/admissions/seat-capacity.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('SeatCapacityService (IC-10, C-23, TC-010)', () => {
  let service: SeatCapacityService;
  let mockPrisma: PrismaService;

  beforeEach(() => {
    mockPrisma = {
      seatCapacity: {
        findFirst: vi.fn(),
        update: vi.fn(),
      },
    } as unknown as PrismaService;

    service = new SeatCapacityService(mockPrisma);
  });

  it('computes available seats accurately', async () => {
    vi.spyOn(mockPrisma.seatCapacity, 'findFirst').mockResolvedValue({
      id: 'cap_grade_9',
      campaignId: 'camp_1',
      gradeId: 'grade_9',
      streamId: null,
      approvedSeats: 70,
      reservedSeats: 15,
      enrolledSeats: 50,
    } as never);

    const cap = await service.getCapacity('camp_1', 'grade_9');
    expect(cap.availableSeats).toBe(5); // 70 - 65 = 5
  });

  it('throws capacity exceeded error when available seats reach 0 (IC-10, TC-010)', async () => {
    vi.spyOn(mockPrisma.seatCapacity, 'findFirst').mockResolvedValue({
      id: 'cap_grade_9_full',
      campaignId: 'camp_1',
      gradeId: 'grade_9',
      streamId: null,
      approvedSeats: 70,
      reservedSeats: 20,
      enrolledSeats: 50,
    } as never);

    try {
      await service.assertSeatAvailable('camp_1', 'grade_9');
      expect.fail('Expected capacity exceeded error');
    } catch (err) {
      expect(err).toBeInstanceOf(SmisDomainError);
      expect((err as SmisDomainError).subCode).toBe('SEAT_CAPACITY_EXCEEDED');
      expect((err as SmisDomainError).httpStatus).toBe(409);
    }
  });

  it('reserves seat and validates ceiling', async () => {
    vi.spyOn(mockPrisma.seatCapacity, 'update').mockResolvedValue({
      id: 'cap_1',
      approvedSeats: 50,
      reservedSeats: 10,
      enrolledSeats: 30,
    } as never);

    await expect(service.reserveSeat('cap_1')).resolves.not.toThrow();
    expect(mockPrisma.seatCapacity.update).toHaveBeenCalledWith({
      where: { id: 'cap_1' },
      data: { reservedSeats: { increment: 1 } },
    });
  });

  it('releases seat reservation and decrements reserved count', async () => {
    await service.releaseReservation('cap_1');

    expect(mockPrisma.seatCapacity.update).toHaveBeenCalledWith({
      where: { id: 'cap_1' },
      data: { reservedSeats: { decrement: 1 } },
    });
  });

  it('converts reserved seat to confirmed enrollment', async () => {
    await service.confirmEnrollment('cap_1');

    expect(mockPrisma.seatCapacity.update).toHaveBeenCalledWith({
      where: { id: 'cap_1' },
      data: {
        reservedSeats: { decrement: 1 },
        enrolledSeats: { increment: 1 },
      },
    });
  });
});
