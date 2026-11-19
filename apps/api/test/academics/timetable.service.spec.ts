import { describe, expect, it, vi, beforeEach } from 'vitest';
import { TimetableService } from '../../src/academics/timetable.service.js';
import { TimetableClashValidator } from '../../src/academics/timetable-clash.validator.js';
import { TimetablePeriodService } from '../../src/academics/timetable-period.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('TimetableService (WF-05, BR-004, UC-20, IC-05)', () => {
  let service: TimetableService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;
  let mockClashValidator: TimetableClashValidator;
  let periodService: TimetablePeriodService;

  beforeEach(() => {
    mockPrisma = {
      timetable: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      timetableSlot: {
        create: vi.fn(),
        findMany: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => {
        const fakeTx = {
          timetable: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
            update: vi.fn().mockResolvedValue({ id: 'tt_1', status: 'Published' }),
          },
        };
        return await cb(fakeTx);
      }),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    mockClashValidator = {
      assertNoClash: vi.fn().mockResolvedValue(undefined),
    } as unknown as TimetableClashValidator;

    periodService = new TimetablePeriodService();

    service = new TimetableService(mockPrisma, mockAudit, mockClashValidator, periodService);
  });

  it('creates draft timetable with auto-incremented version number (WF-05)', async () => {
    vi.spyOn(mockPrisma.timetable, 'findFirst').mockResolvedValue({
      id: 'tt_v1',
      versionNo: 1,
    } as never);

    vi.spyOn(mockPrisma.timetable, 'create').mockResolvedValue({
      id: 'tt_v2',
      versionNo: 2,
      status: 'Draft',
    } as never);

    const tt = await service.createTimetable('ay_1', 'term_1', 'admin_1');
    expect(tt.versionNo).toBe(2);
    expect(tt.status).toBe('Draft');
  });

  it('rejects slot addition if timetable is already Published', async () => {
    vi.spyOn(mockPrisma.timetable, 'findUnique').mockResolvedValue({
      id: 'tt_published',
      status: 'Published', // Not editable!
    } as never);

    await expect(
      service.addSlot(
        {
          timetableId: 'tt_published',
          sectionId: 'sec_1',
          subjectId: 'sub_1',
          teacherEmployeeId: 'emp_1',
          classroomId: 'room_1',
          dayOfWeek: 1,
          periodNo: 1,
        },
        'admin_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects slot addition if period is a break slot', async () => {
    vi.spyOn(mockPrisma.timetable, 'findUnique').mockResolvedValue({
      id: 'tt_draft',
      status: 'Draft',
    } as never);

    await expect(
      service.addSlot(
        {
          timetableId: 'tt_draft',
          sectionId: 'sec_1',
          subjectId: 'sub_1',
          teacherEmployeeId: 'emp_1',
          classroomId: 'room_1',
          dayOfWeek: 1,
          periodNo: 3, // Morning Break per TimetablePeriodService!
        },
        'admin_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('validates conflicts with TimetableClashValidator and saves slot (IC-05, UC-20)', async () => {
    vi.spyOn(mockPrisma.timetable, 'findUnique').mockResolvedValue({
      id: 'tt_draft',
      status: 'Draft',
    } as never);

    vi.spyOn(mockPrisma.timetableSlot, 'create').mockResolvedValue({
      id: 'slot_1',
      dayOfWeek: 1,
      periodNo: 1,
      section: { name: 'Section 9A' },
      subject: { code: 'MATH' },
      classroom: { roomCode: 'R101' },
    } as never);

    const slot = await service.addSlot(
      {
        timetableId: 'tt_draft',
        sectionId: 'sec_1',
        subjectId: 'sub_math',
        teacherEmployeeId: 'emp_1',
        classroomId: 'room_1',
        dayOfWeek: 1,
        periodNo: 1,
      },
      'admin_1',
    );

    expect(slot.id).toBe('slot_1');
    expect(mockClashValidator.assertNoClash).toHaveBeenCalled();
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'TimetableSlot',
        action: 'CREATE',
      }),
    );
  });

  it('rejects publishing empty timetable without scheduled slots', async () => {
    vi.spyOn(mockPrisma.timetable, 'findUnique').mockResolvedValue({
      id: 'tt_empty',
      status: 'Draft',
      timetableSlots: [], // Empty!
    } as never);

    await expect(service.publishTimetable('tt_empty', 'admin_1')).rejects.toThrow(
      SmisDomainError,
    );
  });

  it('publishes timetable and archives previous version (WF-05)', async () => {
    vi.spyOn(mockPrisma.timetable, 'findUnique').mockResolvedValue({
      id: 'tt_valid',
      status: 'Draft',
      versionNo: 2,
      academicYearId: 'ay_1',
      termId: 'term_1',
      timetableSlots: [{ id: 'slot_1' }],
    } as never);

    const published = await service.publishTimetable('tt_valid', 'admin_1');
    expect(published.status).toBe('Published');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'Timetable',
        action: 'APPROVE',
      }),
      expect.anything(),
    );
  });
});
