import { describe, expect, it, vi, beforeEach } from 'vitest';
import { TimetableClashValidator } from '../../src/academics/timetable-clash.validator.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('TimetableClashValidator (IC-05, WF-05, TC-021..TC-023)', () => {
  let validator: TimetableClashValidator;
  let mockPrisma: PrismaService;

  beforeEach(() => {
    mockPrisma = {
      timetableSlot: {
        findFirst: vi.fn(),
      },
    } as unknown as PrismaService;

    validator = new TimetableClashValidator(mockPrisma);
  });

  const baseCandidate = {
    timetableId: 'tt_1',
    sectionId: 'sec_1',
    subjectId: 'sub_math',
    teacherEmployeeId: 'emp_teacher_1',
    classroomId: 'room_101',
    dayOfWeek: 1, // Monday
    periodNo: 2,  // Period 2
  };

  it('TC-021: rejects slot if teacher is already booked in another section (IC-05)', async () => {
    // 1st query is teacher clash check
    vi.spyOn(mockPrisma.timetableSlot, 'findFirst').mockResolvedValueOnce({
      id: 'existing_slot_1',
      section: { name: 'Section 9B' },
      subject: { name: 'Physics' },
    } as never);

    await expect(validator.assertNoClash(baseCandidate)).rejects.toMatchObject({
      subCode: 'TEACHER_DOUBLE_BOOKED',
    });
  });

  it('TC-022: rejects slot if classroom is already occupied by another section (IC-05)', async () => {
    // Teacher ok (null), Room clash
    vi.spyOn(mockPrisma.timetableSlot, 'findFirst')
      .mockResolvedValueOnce(null) // No teacher conflict
      .mockResolvedValueOnce({
        id: 'existing_slot_2',
        classroom: { roomCode: 'R101' },
        section: { name: 'Section 10A' },
      } as never);

    await expect(validator.assertNoClash(baseCandidate)).rejects.toMatchObject({
      subCode: 'CLASSROOM_DOUBLE_BOOKED',
    });
  });

  it('TC-023: rejects slot if section already has a class scheduled in this period (IC-05)', async () => {
    // Teacher ok, Room ok, Section clash
    vi.spyOn(mockPrisma.timetableSlot, 'findFirst')
      .mockResolvedValueOnce(null) // No teacher conflict
      .mockResolvedValueOnce(null) // No room conflict
      .mockResolvedValueOnce({
        id: 'existing_slot_3',
        section: { name: 'Section 9A' },
        subject: { name: 'Biology' },
      } as never);

    await expect(validator.assertNoClash(baseCandidate)).rejects.toMatchObject({
      subCode: 'SECTION_DOUBLE_BOOKED',
    });
  });

  it('allows candidate slot when no conflict exists across teacher, room, and section', async () => {
    vi.spyOn(mockPrisma.timetableSlot, 'findFirst').mockResolvedValue(null);

    await expect(validator.assertNoClash(baseCandidate)).resolves.toBeUndefined();
  });
});
