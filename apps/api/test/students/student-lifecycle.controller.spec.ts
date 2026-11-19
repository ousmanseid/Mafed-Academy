import { describe, expect, it, vi, beforeEach } from 'vitest';
import { StudentLifecycleController } from '../../src/students/student-lifecycle.controller.js';
import { RegistrarEnrollmentService } from '../../src/students/registrar-enrollment.service.js';
import { ReturningStudentService } from '../../src/students/returning-student.service.js';
import { StreamPlacementService } from '../../src/students/stream-placement.service.js';
import { SectionPlacementService } from '../../src/students/section-placement.service.js';
import { StudentLifecycleService } from '../../src/students/student-lifecycle.service.js';
import { StudentArchiveService } from '../../src/students/student-archive.service.js';
import { ActorCode, SmisDomainError } from '@mafed/shared';

describe('StudentLifecycleController (MOD-03, UC-12..UC-16)', () => {
  let controller: StudentLifecycleController;
  let mockEnrollment: RegistrarEnrollmentService;
  let mockReturning: ReturningStudentService;
  let mockStream: StreamPlacementService;
  let mockSection: SectionPlacementService;
  let mockLifecycle: StudentLifecycleService;
  let mockArchive: StudentArchiveService;

  beforeEach(() => {
    mockEnrollment = {
      confirmEnrollment: vi.fn().mockResolvedValue({
        student: { id: 'stud_1', studentCode: 'MAFED/2026/0001' },
        enrollment: { id: 'enr_1' },
      }),
    } as unknown as RegistrarEnrollmentService;

    mockReturning = {
      reEnrollStudent: vi.fn().mockResolvedValue({ id: 'enr_returning', pathway: 'Returning' }),
    } as unknown as ReturningStudentService;

    mockStream = {
      recordPreferences: vi.fn().mockResolvedValue({ recordedAt: new Date().toISOString() }),
      assignStream: vi.fn().mockResolvedValue({ id: 'enr_1', streamId: 'stream_1' }),
    } as unknown as StreamPlacementService;

    mockSection = {
      assignSection: vi.fn().mockResolvedValue({ id: 'enr_1', sectionId: 'sec_1' }),
    } as unknown as SectionPlacementService;

    mockLifecycle = {
      transitionStatus: vi.fn().mockResolvedValue({ id: 'stud_1', currentLifecycleStatus: 'Suspended' }),
    } as unknown as StudentLifecycleService;

    mockArchive = {
      deleteStudent: vi.fn().mockRejectedValue(new SmisDomainError('Illegal deletion', 'ERR-05', 409)),
      getStudentHistoricalPortfolio: vi.fn().mockResolvedValue({ id: 'stud_1', studentCode: 'MAFED/2024/0001' }),
    } as unknown as StudentArchiveService;

    controller = new StudentLifecycleController(
      mockEnrollment,
      mockReturning,
      mockStream,
      mockSection,
      mockLifecycle,
      mockArchive,
    );
  });

  it('delegates enrollment confirmation to RegistrarEnrollmentService (UC-13)', async () => {
    const fakeSession = { userId: 'reg_1', actorCode: ActorCode.ACT_03 } as any;
    const res = await controller.confirmEnrollment(
      {
        applicationId: '123e4567-e89b-12d3-a456-426614174000',
        academicYearId: '123e4567-e89b-12d3-a456-426614174001',
        gradeId: '123e4567-e89b-12d3-a456-426614174002',
      },
      fakeSession,
    );
    expect(res.student.studentCode).toBe('MAFED/2026/0001');
    expect(mockEnrollment.confirmEnrollment).toHaveBeenCalled();
  });

  it('delegates returning student re-enrollment (WF-03)', async () => {
    const fakeSession = { userId: 'reg_1', actorCode: ActorCode.ACT_03 } as any;
    const res = await controller.reEnrollReturning(
      {
        studentId: '123e4567-e89b-12d3-a456-426614174000',
        academicYearId: '123e4567-e89b-12d3-a456-426614174001',
        targetGradeId: '123e4567-e89b-12d3-a456-426614174002',
      },
      fakeSession,
    );
    expect(res.pathway).toBe('Returning');
  });

  it('delegates section placement with capacity check (UC-14)', async () => {
    const fakeSession = { userId: 'reg_1', actorCode: ActorCode.ACT_03 } as any;
    const res = await controller.assignSection(
      {
        studentId: 'stud_1',
        academicYearId: 'year_2026',
        sectionId: 'sec_1',
      },
      fakeSession,
    );
    expect(res.sectionId).toBe('sec_1');
  });

  it('delegates lifecycle status transition (WF-18)', async () => {
    const fakeSession = { userId: 'dir_1', actorCode: ActorCode.ACT_02 } as any;
    const res = await controller.transitionStatus(
      'stud_1',
      {
        targetStatus: 'Suspended',
        reason: 'Violated academic examination integrity code',
      },
      fakeSession,
    );
    expect(res.currentLifecycleStatus).toBe('Suspended');
  });

  it('blocks hard deletion of student record via StudentArchiveService (IC-01)', async () => {
    await expect(controller.deleteStudent('stud_1')).rejects.toThrow(SmisDomainError);
    expect(mockArchive.deleteStudent).toHaveBeenCalledWith('stud_1');
  });
});
