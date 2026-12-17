import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AcademicYearService } from '../../src/academics/academic-year.service.js';
import { CurriculumService } from '../../src/academics/curriculum.service.js';
import { ClassroomService } from '../../src/academics/classroom.service.js';
import { TimetablePeriodService } from '../../src/academics/timetable-period.service.js';
import { TimetableClashValidator } from '../../src/academics/timetable-clash.validator.js';
import { TimetableService } from '../../src/academics/timetable.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('Academic Structure & Timetable Integration Suite (WF-05, IC-05, BR-004, TC-020..TC-023)', () => {
  let prisma: PrismaService;
  let audit: AuditLogService;

  let yearService: AcademicYearService;
  let curriculumService: CurriculumService;
  let classroomService: ClassroomService;
  let periodService: TimetablePeriodService;
  let clashValidator: TimetableClashValidator;
  let timetableService: TimetableService;

  beforeEach(() => {
    prisma = {
      academicYear: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      term: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      department: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      subject: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      grade: {
        findUnique: vi.fn(),
        findMany: vi.fn().mockResolvedValue([{ id: 'g9', gradeNumber: 9, name: 'Grade 9', isActive: true }]),
      },
      curriculum: {
        create: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        findFirst: vi.fn().mockResolvedValue(null),
      },
      streamGrade: { findUnique: vi.fn().mockResolvedValue(null) },
      classroom: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        findMany: vi.fn(),
      },
      timetable: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      timetableSlot: {
        findFirst: vi.fn(),
        create: vi.fn(),
        findMany: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => {
        const tx = {
          academicYear: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
            update: vi.fn().mockResolvedValue({ id: 'ay_1', isCurrent: true }),
            create: vi.fn().mockResolvedValue({
              id: 'ay_1',
              code: '2026-2027',
              name: 'Academic Year 2026/2027',
              isCurrent: true,
            }),
          },
          timetable: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
            update: vi.fn().mockResolvedValue({ id: 'tt_1', status: 'Published' }),
          },
        };
        return await cb(tx);
      }),
    } as unknown as PrismaService;

    audit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    yearService = new AcademicYearService(prisma, audit);
    curriculumService = new CurriculumService(prisma, audit);
    classroomService = new ClassroomService(prisma, audit);
    periodService = new TimetablePeriodService();
    clashValidator = new TimetableClashValidator(prisma);
    timetableService = new TimetableService(prisma, audit, clashValidator, periodService);
  });

  it('End-to-End Academic Setup: Year -> Term -> Dept & Subject -> Curriculum -> Room -> Timetable Clash & Publish', async () => {
    // 1. Create Academic Year (BR-015, TC-020)
    vi.spyOn(prisma.academicYear, 'findUnique').mockResolvedValue(null);

    const year = await yearService.createAcademicYear(
      {
        code: '2026-2027',
        name: 'Academic Year 2026/2027',
        startDate: '2026-09-01',
        endDate: '2027-06-30',
        isCurrent: true,
      },
      'admin_1',
    );
    expect(year.code).toBe('2026-2027');

    // 2. Create Term
    vi.spyOn(prisma.academicYear, 'findUnique').mockResolvedValue({
      id: 'ay_1',
      code: '2026-2027',
      startDate: new Date('2026-09-01'),
      endDate: new Date('2027-06-30'),
    } as never);
    vi.spyOn(prisma.term, 'findUnique').mockResolvedValue(null);
    vi.spyOn(prisma.term, 'create').mockResolvedValue({
      id: 'term_1',
      name: 'Semester 1',
      sequenceNo: 1,
    } as never);

    const term = await yearService.createTerm(
      {
        academicYearId: 'ay_1',
        name: 'Semester 1',
        sequenceNo: 1,
        startDate: '2026-09-15',
        endDate: '2027-01-30',
      },
      'admin_1',
    );
    expect(term.name).toBe('Semester 1');

    // 3. Create Department & Subject
    vi.spyOn(prisma.department, 'findUnique').mockResolvedValue({ id: 'dept_math', name: 'Mathematics' } as never);
    vi.spyOn(prisma.subject, 'findUnique').mockResolvedValue(null);
    vi.spyOn(prisma.subject, 'create').mockResolvedValue({
      id: 'sub_math',
      code: 'MATH-G9',
      name: 'Grade 9 Mathematics',
    } as never);

    const subject = await curriculumService.createSubject(
      {
        code: 'MATH-G9',
        name: 'Grade 9 Mathematics',
        departmentId: 'dept_math',
        gradeIds: ['g9'],
      },
      'admin_1',
    );
    expect(subject.code).toBe('MATH-G9');
    expect(prisma.subject.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ gradeLinks: { create: [{ gradeId: 'g9' }] } }) }),
    );

    // 4. Map Curriculum (BR-004: Grade 9 general education, no stream)
    vi.spyOn(prisma.grade, 'findUnique').mockResolvedValue({
      id: 'g9',
      name: 'Grade 9',
      requiresStream: false,
    } as never);
    vi.spyOn(prisma.subject, 'findUnique').mockResolvedValue({
      id: 'sub_math',
      code: 'MATH-G9',
      name: 'Grade 9 Mathematics',
    } as never);
    vi.spyOn(prisma.curriculum, 'create').mockResolvedValue({
      id: 'curr_1',
      weeklyPeriods: 5,
    } as never);

    const curriculum = await curriculumService.mapCurriculumSubject(
      {
        academicYearId: 'ay_1',
        gradeId: 'g9',
        subjectId: 'sub_math',
        weeklyPeriods: 5,
      },
      'admin_1',
    );
    expect(curriculum.weeklyPeriods).toBe(5);

    // 5. Create Classroom Facility
    vi.spyOn(prisma.classroom, 'findUnique').mockResolvedValue(null);
    vi.spyOn(prisma.classroom, 'create').mockResolvedValue({
      id: 'room_101',
      roomCode: 'R101',
      building: 'Main Hall',
      capacity: 40,
    } as never);

    const classroom = await classroomService.createClassroom(
      {
        roomCode: 'R101',
        building: 'Main Hall',
        capacity: 40,
      },
      'admin_1',
    );
    expect(classroom.roomCode).toBe('R101');

    // 6. Create Draft Timetable (WF-05)
    vi.spyOn(prisma.timetable, 'findFirst').mockResolvedValue(null);
    vi.spyOn(prisma.timetable, 'create').mockResolvedValue({
      id: 'tt_1',
      versionNo: 1,
      status: 'Draft',
    } as never);

    const timetable = await timetableService.createTimetable('ay_1', 'term_1', 'vp_1');
    expect(timetable.versionNo).toBe(1);

    // 7. Verify IC-05 Clash Detection: Teacher Double-Booking (TC-021)
    vi.spyOn(prisma.timetable, 'findUnique').mockResolvedValue({
      id: 'tt_1',
      status: 'Draft',
    } as never);

    // Simulate teacher clash
    vi.spyOn(prisma.timetableSlot, 'findFirst').mockResolvedValueOnce({
      id: 'slot_busy',
      section: { name: 'Section 9B' },
      subject: { name: 'Grade 9 Mathematics' },
    } as never);

    await expect(
      timetableService.addSlot(
        {
          timetableId: 'tt_1',
          sectionId: 'sec_9a',
          subjectId: 'sub_math',
          teacherEmployeeId: 'teacher_1',
          classroomId: 'room_101',
          dayOfWeek: 1,
          periodNo: 1,
        },
        'vp_1',
      ),
    ).rejects.toMatchObject({
      subCode: 'TEACHER_DOUBLE_BOOKED',
    });

    // 8. Schedule Valid Slot when no clash exists
    vi.spyOn(prisma.timetableSlot, 'findFirst').mockResolvedValue(null); // No conflict!
    vi.spyOn(prisma.timetableSlot, 'create').mockResolvedValue({
      id: 'slot_1',
      dayOfWeek: 1,
      periodNo: 1,
      section: { name: 'Section 9A' },
      subject: { code: 'MATH-G9' },
      classroom: { roomCode: 'R101' },
    } as never);

    const scheduledSlot = await timetableService.addSlot(
      {
        timetableId: 'tt_1',
        sectionId: 'sec_9a',
        subjectId: 'sub_math',
        teacherEmployeeId: 'teacher_1',
        classroomId: 'room_101',
        dayOfWeek: 1,
        periodNo: 1,
      },
      'vp_1',
    );
    expect(scheduledSlot.id).toBe('slot_1');

    // 9. Publish Timetable (WF-05)
    vi.spyOn(prisma.timetable, 'findUnique').mockResolvedValue({
      id: 'tt_1',
      academicYearId: 'ay_1',
      termId: 'term_1',
      versionNo: 1,
      timetableSlots: [{ id: 'slot_1' }],
    } as never);

    const published = await timetableService.publishTimetable('tt_1', 'dir_1');
    expect(published.status).toBe('Published');
  });
});
