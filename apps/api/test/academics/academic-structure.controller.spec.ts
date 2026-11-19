import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AcademicStructureController } from '../../src/academics/academic-structure.controller.js';
import { AcademicYearService } from '../../src/academics/academic-year.service.js';
import { CurriculumService } from '../../src/academics/curriculum.service.js';
import { ClassroomService } from '../../src/academics/classroom.service.js';
import { TimetableService } from '../../src/academics/timetable.service.js';
import { ActorCode } from '@mafed/shared';

describe('AcademicStructureController (MOD-04, UC-20..UC-23)', () => {
  let controller: AcademicStructureController;
  let mockYear: AcademicYearService;
  let mockCurriculum: CurriculumService;
  let mockClassroom: ClassroomService;
  let mockTimetable: TimetableService;

  beforeEach(() => {
    mockYear = {
      createAcademicYear: vi.fn().mockResolvedValue({ id: 'ay_1', code: '2026-2027' }),
      getCurrentAcademicYear: vi.fn().mockResolvedValue({ id: 'ay_1', code: '2026-2027', isCurrent: true }),
      setCurrentAcademicYear: vi.fn().mockResolvedValue({ id: 'ay_1', isCurrent: true }),
      createTerm: vi.fn().mockResolvedValue({ id: 'term_1', name: 'Semester 1' }),
    } as unknown as AcademicYearService;

    mockCurriculum = {
      createDepartment: vi.fn().mockResolvedValue({ id: 'dept_1', code: 'MATH' }),
      createSubject: vi.fn().mockResolvedValue({ id: 'sub_1', code: 'MATH' }),
      mapCurriculumSubject: vi.fn().mockResolvedValue({ id: 'curr_1', weeklyPeriods: 5 }),
      getCurriculumForGrade: vi.fn().mockResolvedValue([{ id: 'curr_1' }]),
    } as unknown as CurriculumService;

    mockClassroom = {
      createClassroom: vi.fn().mockResolvedValue({ id: 'room_1', roomCode: 'R101' }),
      listClassrooms: vi.fn().mockResolvedValue([{ id: 'room_1', roomCode: 'R101' }]),
    } as unknown as ClassroomService;

    mockTimetable = {
      createTimetable: vi.fn().mockResolvedValue({ id: 'tt_1', versionNo: 1, status: 'Draft' }),
      addSlot: vi.fn().mockResolvedValue({ id: 'slot_1', dayOfWeek: 1, periodNo: 1 }),
      publishTimetable: vi.fn().mockResolvedValue({ id: 'tt_1', status: 'Published' }),
      getSectionTimetable: vi.fn().mockResolvedValue([{ id: 'slot_1' }]),
    } as unknown as TimetableService;

    controller = new AcademicStructureController(
      mockYear,
      mockCurriculum,
      mockClassroom,
      mockTimetable,
    );
  });

  it('delegates academic year creation to AcademicYearService', async () => {
    const session = { userId: 'admin_1', actorCode: ActorCode.ACT_02 } as any;
    const res = await controller.createYear({ code: '2026-2027', name: '2026/2027' }, session);
    expect(res.code).toBe('2026-2027');
    expect(mockYear.createAcademicYear).toHaveBeenCalled();
  });

  it('delegates current academic year lookup', async () => {
    const res = await controller.getCurrentYear();
    expect(res.isCurrent).toBe(true);
    expect(mockYear.getCurrentAcademicYear).toHaveBeenCalled();
  });

  it('delegates timetable slot addition with IC-05 check (UC-20)', async () => {
    const session = { userId: 'vp_1', actorCode: ActorCode.ACT_05 } as any;
    const res = await controller.addSlot(
      {
        timetableId: 'tt_1',
        sectionId: 'sec_1',
        subjectId: 'sub_1',
        teacherEmployeeId: 'emp_1',
        classroomId: 'room_1',
        dayOfWeek: 1,
        periodNo: 1,
      },
      session,
    );
    expect(res.id).toBe('slot_1');
    expect(mockTimetable.addSlot).toHaveBeenCalled();
  });

  it('delegates timetable publishing (WF-05)', async () => {
    const session = { userId: 'dir_1', actorCode: ActorCode.ACT_02 } as any;
    const res = await controller.publishTimetable('tt_1', session);
    expect(res.status).toBe('Published');
    expect(mockTimetable.publishTimetable).toHaveBeenCalledWith('tt_1', 'dir_1');
  });
});
