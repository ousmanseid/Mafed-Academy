import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ClassroomService } from '../../src/academics/classroom.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('ClassroomService (MOD-04, IC-05)', () => {
  let service: ClassroomService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  beforeEach(() => {
    mockPrisma = {
      classroom: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        findMany: vi.fn(),
      },
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    service = new ClassroomService(mockPrisma, mockAudit);
  });

  it('rejects creation if capacity is less than 10 or greater than 200', async () => {
    await expect(
      service.createClassroom(
        {
          roomCode: 'R101',
          building: 'Main Block',
          capacity: 5, // Invalid!
        },
        'user_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects creation if room code already exists', async () => {
    vi.spyOn(mockPrisma.classroom, 'findUnique').mockResolvedValue({ id: 'room_exist' } as never);

    await expect(
      service.createClassroom(
        {
          roomCode: 'R101',
          building: 'Main Block',
          capacity: 40,
        },
        'user_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('creates classroom successfully with audit log', async () => {
    vi.spyOn(mockPrisma.classroom, 'findUnique').mockResolvedValue(null);
    vi.spyOn(mockPrisma.classroom, 'create').mockResolvedValue({
      id: 'room_1',
      roomCode: 'R101',
      building: 'Main Block',
      capacity: 40,
      roomType: 'Standard',
    } as never);

    const room = await service.createClassroom(
      {
        roomCode: 'R101',
        building: 'Main Block',
        capacity: 40,
      },
      'user_1',
    );

    expect(room.roomCode).toBe('R101');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'Classroom',
        action: 'CREATE',
      }),
    );
  });

  it('updates classroom capacity and writes audit log', async () => {
    vi.spyOn(mockPrisma.classroom, 'findUnique').mockResolvedValue({
      id: 'room_1',
      roomCode: 'R101',
      building: 'Main Block',
      capacity: 40,
      roomType: 'Standard',
    } as never);

    vi.spyOn(mockPrisma.classroom, 'update').mockResolvedValue({
      id: 'room_1',
      capacity: 45,
      roomType: 'Standard',
    } as never);

    const updated = await service.updateClassroom('room_1', { capacity: 45 }, 'user_1');
    expect(updated.capacity).toBe(45);
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'Classroom',
        action: 'UPDATE',
      }),
    );
  });
});
