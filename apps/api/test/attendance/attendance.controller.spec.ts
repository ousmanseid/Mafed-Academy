import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AttendanceController } from '../../src/attendance/attendance.controller.js';
import type { DailyAttendanceService } from '../../src/attendance/daily-attendance.service.js';
import type { PeriodAttendanceService } from '../../src/attendance/period-attendance.service.js';
import type { AttendanceAbsenceThresholdService } from '../../src/attendance/attendance-absence-threshold.service.js';
import type { AttendanceCorrectionService } from '../../src/attendance/attendance-correction.service.js';
import type { SmisSession } from '../../src/auth/session.service.js';
import type { PrismaService } from '../../src/database/prisma.service.js';
import { ActorCode, SmisDomainError } from '@mafed/shared';

describe('AttendanceController (MOD-07, UC-21, UC-22, TC-024..TC-030)', () => {
  let controller: AttendanceController;
  let mockDailyService: any;
  let mockPeriodService: any;
  let mockThresholdService: any;
  let mockCorrectionService: any;
  let mockPrisma: any;

  const sessionFor = (actorCode: ActorCode, userId = 'user-123', roles: string[] = []): SmisSession =>
    ({
      id: 'sess-1',
      userId,
      personId: `person-${userId}`,
      actorCode,
      roles,
      permissions: [],
      mfaVerified: false,
      createdAt: new Date(),
      lastActivityAt: new Date(),
    }) as SmisSession;
  const mockSession = sessionFor(ActorCode.ACT_08);

  // Synthetic ownership graph: student-1 (user-s1) owns OWN; classmate (user-s2) owns CLASSMATE;
  // OTHER_GRADE belongs to a third student. parent-1 (user-p1) has a verified, active, academic link to
  // student-1 only.
  const OWN = '0a000000-0000-4000-8000-000000000001';
  const CLASSMATE = '0a000000-0000-4000-8000-000000000002';
  const OTHER_GRADE = '0a000000-0000-4000-8000-000000000003';
  const MISSING = '0a000000-0000-4000-8000-0000000000ff';
  const enrollmentOwner: Record<string, { studentUser: string; verifiedParents: string[] }> = {
    [OWN]: { studentUser: 'user-s1', verifiedParents: ['user-p1'] },
    [CLASSMATE]: { studentUser: 'user-s2', verifiedParents: ['user-p2'] },
    [OTHER_GRADE]: { studentUser: 'user-s3', verifiedParents: [] },
  };

  beforeEach(() => {
    mockDailyService = {
      recordDailyAttendance: vi.fn().mockResolvedValue({ count: 2 }),
      getSectionDailyAttendance: vi.fn().mockResolvedValue({ records: [] }),
    };

    mockPeriodService = {
      recordPeriodAttendance: vi.fn().mockResolvedValue({ count: 2 }),
      getSectionPeriodAttendance: vi.fn().mockResolvedValue({ records: [] }),
    };

    mockThresholdService = {
      evaluateStudentAbsences: vi.fn().mockResolvedValue({ absenceRatePercentage: 10 }),
      scanSectionAbsenceThresholds: vi.fn().mockResolvedValue([]),
      generateStudentAbsenceAlerts: vi.fn().mockResolvedValue({ status: 'ALERT_RECORDED' }),
      generateSectionAbsenceAlerts: vi.fn().mockResolvedValue([]),
    };

    mockPrisma = {
      // Teacher person-user-123 is employee emp-own, actively assigned to sec-1 / sub-1 only.
      employee: {
        findUnique: vi.fn(async ({ where }: any) =>
          where.personId === 'person-user-123' ? { id: 'emp-own' } : null,
        ),
      },
      teacherAssignment: {
        findFirst: vi.fn(async ({ where }: any) =>
          where.employeeId === 'emp-own' &&
          where.sectionId === 'sec-1' &&
          (where.subjectId === undefined || where.subjectId === 'sub-1') &&
          where.isActive === true
            ? { id: 'ta-1' }
            : null,
        ),
      },
      attendanceRecord: {
        findUnique: vi.fn(async ({ where }: any) =>
          ({ 'rec-own': { sectionId: 'sec-1' }, 'rec-other': { sectionId: 'sec-9' } } as any)[where.id] ?? null,
        ),
      },
      studentEnrollment: {
        // Evaluates the ownership `where` the access check builds against the synthetic graph above.
        count: vi.fn(async ({ where }: any) => {
          const owner = enrollmentOwner[where.id];
          if (!owner) return 0;
          const owns = (clause: any) => {
            const studentUser = clause.student?.person?.userAccount?.is?.id;
            if (studentUser) return owner.studentUser === studentUser;
            const link = clause.student?.parentStudentLinks?.some;
            if (link) {
              expect(link).toMatchObject({ verificationStatus: 'Verified', academicAccess: true, isActive: true });
              return owner.verifiedParents.includes(link.guardian.person.userAccount.is.id);
            }
            throw new Error('unexpected ownership query');
          };
          return (where.OR ?? [where]).some(owns) ? 1 : 0;
        }),
      },
    };

    mockCorrectionService = {
      correctAttendanceStatus: vi.fn().mockResolvedValue({ id: 'corr-1' }),
      getRecordCorrections: vi.fn().mockResolvedValue({ id: 'rec-1' }),
      submitAbsenceExplanation: vi.fn().mockResolvedValue({ id: 'exp-1' }),
      reviewAbsenceExplanation: vi.fn().mockResolvedValue({ id: 'exp-1', status: 'Approved' }),
    };

    controller = new AttendanceController(
      mockDailyService as unknown as DailyAttendanceService,
      mockPeriodService as unknown as PeriodAttendanceService,
      mockThresholdService as unknown as AttendanceAbsenceThresholdService,
      mockCorrectionService as unknown as AttendanceCorrectionService,
      mockPrisma as unknown as PrismaService,
    );
  });

  it('should delegate recordDailyAttendance to DailyAttendanceService', async () => {
    const dto = {
      sectionId: 'sec-1',
      attendanceDate: '2026-10-01',
      entries: [{ studentEnrollmentId: 'enr-1', status: 'Present' as const }],
    };

    const result = await controller.recordDailyAttendance(dto, mockSession);
    expect(mockDailyService.recordDailyAttendance).toHaveBeenCalledWith(dto, 'user-123');
    expect(result).toEqual({ count: 2 });
  });

  it('should delegate recordPeriodAttendance to PeriodAttendanceService', async () => {
    const dto = {
      sectionId: 'sec-1',
      subjectId: 'sub-1',
      periodNo: 2,
      attendanceDate: '2026-10-01',
      entries: [{ studentEnrollmentId: 'enr-1', status: 'Present' as const }],
    };

    const result = await controller.recordPeriodAttendance(dto as any, mockSession);
    // The teacher's own employee id is bound from the session, never from the client.
    expect(mockPeriodService.recordPeriodAttendance).toHaveBeenCalledWith(
      { ...dto, employeeId: 'emp-own' },
      'user-123',
    );
    expect(result).toEqual({ count: 2 });
  });

  describe('teacher attendance scope (BR-017)', () => {
    const periodDto = {
      sectionId: 'sec-1',
      subjectId: 'sub-1',
      academicYearId: 'ay-1',
      periodNo: 2,
      attendanceDate: '2026-10-01',
      entries: [{ studentEnrollmentId: 'enr-1', status: 'Present' as const }],
    };

    it('a teacher cannot record period attendance as another employee', async () => {
      await expect(
        controller.recordPeriodAttendance({ ...periodDto, employeeId: 'emp-other' } as any, mockSession),
      ).rejects.toMatchObject({ subCode: 'ATTENDANCE_EMPLOYEE_MISMATCH' });
      expect(mockPeriodService.recordPeriodAttendance).not.toHaveBeenCalled();
    });

    it('a teacher without an employee record is denied', async () => {
      await expect(
        controller.recordPeriodAttendance(periodDto as any, sessionFor(ActorCode.ACT_08, 'user-none')),
      ).rejects.toMatchObject({ subCode: 'TEACHER_EMPLOYEE_NOT_FOUND' });
    });

    it('a supervisory actor keeps the supplied employee id (assignment still checked by the service)', async () => {
      const dto = { ...periodDto, employeeId: 'emp-x' };
      await controller.recordPeriodAttendance(dto as any, sessionFor(ActorCode.ACT_10, 'user-hog'));
      expect(mockPeriodService.recordPeriodAttendance).toHaveBeenCalledWith(dto, 'user-hog');
    });

    it('a teacher reads period attendance only for an assigned section and subject', async () => {
      mockPeriodService.getPeriodAttendance = vi.fn().mockResolvedValue([]);
      await expect(controller.getPeriodAttendance('sec-1', '2026-10-01', '2', 'sub-1', mockSession)).resolves.toEqual([]);
      await expect(
        controller.getPeriodAttendance('sec-9', '2026-10-01', '2', 'sub-1', mockSession),
      ).rejects.toMatchObject({ subCode: 'UNASSIGNED_TEACHER_ATTENDANCE_ACCESS' });
      await expect(
        controller.getPeriodAttendance('sec-1', '2026-10-01', '2', 'sub-9', mockSession),
      ).rejects.toMatchObject({ subCode: 'UNASSIGNED_TEACHER_ATTENDANCE_ACCESS' });
      expect(mockPeriodService.getPeriodAttendance).toHaveBeenCalledTimes(1);
    });

    it('a department head is scoped like a teacher; the registrar is not', async () => {
      mockPeriodService.getPeriodAttendance = vi.fn().mockResolvedValue([]);
      await expect(
        controller.getPeriodAttendance('sec-9', '2026-10-01', '2', 'sub-1', sessionFor(ActorCode.ACT_09)),
      ).rejects.toMatchObject({ subCode: 'UNASSIGNED_TEACHER_ATTENDANCE_ACCESS' });
      await expect(
        controller.getPeriodAttendance('sec-9', '2026-10-01', '2', 'sub-1', sessionFor(ActorCode.ACT_04, 'user-reg')),
      ).resolves.toEqual([]);
    });

    it('daily attendance read and write are limited to assigned sections for teachers', async () => {
      mockDailyService.getDailyAttendance = vi.fn().mockResolvedValue([]);
      await expect(controller.getDailyAttendance('sec-1', '2026-10-01', mockSession)).resolves.toEqual([]);
      await expect(controller.getDailyAttendance('sec-9', '2026-10-01', mockSession)).rejects.toMatchObject({
        subCode: 'UNASSIGNED_TEACHER_ATTENDANCE_ACCESS',
      });
      await expect(
        controller.recordDailyAttendance({ sectionId: 'sec-9', attendanceDate: '2026-10-01', entries: [] }, mockSession),
      ).rejects.toMatchObject({ subCode: 'UNASSIGNED_TEACHER_ATTENDANCE_ACCESS' });
      expect(mockDailyService.recordDailyAttendance).not.toHaveBeenCalled();
    });

    it('correction history is limited to records in assigned sections for teachers', async () => {
      await expect(controller.getRecordCorrections('rec-own', mockSession)).resolves.toEqual({ id: 'rec-1' });
      await expect(controller.getRecordCorrections('rec-other', mockSession)).rejects.toMatchObject({
        subCode: 'UNASSIGNED_TEACHER_ATTENDANCE_ACCESS',
      });
      await expect(controller.getRecordCorrections('rec-missing', mockSession)).rejects.toBeInstanceOf(SmisDomainError);
    });
  });

  it('should delegate evaluateStudentAbsences to AttendanceAbsenceThresholdService', async () => {
    const result = await controller.evaluateStudentAbsences('enr-1', undefined, undefined, undefined, mockSession);
    expect(mockThresholdService.evaluateStudentAbsences).toHaveBeenCalledWith('enr-1', {
      startDate: undefined,
      endDate: undefined,
      subjectId: undefined,
    });
    expect(result).toEqual({ absenceRatePercentage: 10 });
  });

  describe('GET thresholds/student/:enrollmentId ownership (students and parents)', () => {
    const call = (enrollmentId: string, session?: SmisSession) =>
      controller.evaluateStudentAbsences(enrollmentId, undefined, undefined, undefined, session);
    const expectStatus = async (p: Promise<unknown>, status: number, code?: string) => {
      const err = await p.then(
        () => null,
        (e) => e,
      );
      expect(err).toBeInstanceOf(SmisDomainError);
      expect(err.httpStatus).toBe(status);
      if (code) expect(err.subCode).toBe(code);
      expect(mockThresholdService.evaluateStudentAbsences).not.toHaveBeenCalled();
    };

    it('student: own enrollment is allowed', async () => {
      await call(OWN, sessionFor(ActorCode.ACT_11, 'user-s1'));
      expect(mockThresholdService.evaluateStudentAbsences).toHaveBeenCalledWith(OWN, expect.any(Object));
    });

    it('student: classmate enrollment is rejected', async () => {
      await expectStatus(call(CLASSMATE, sessionFor(ActorCode.ACT_11, 'user-s1')), 403, 'ENROLLMENT_ACCESS_DENIED');
    });

    it('student: another grade enrollment is rejected', async () => {
      await expectStatus(call(OTHER_GRADE, sessionFor(ActorCode.ACT_11, 'user-s1')), 403, 'ENROLLMENT_ACCESS_DENIED');
    });

    it('student: nonexistent and malformed ids are rejected identically (no existence oracle)', async () => {
      await expectStatus(call(MISSING, sessionFor(ActorCode.ACT_11, 'user-s1')), 403, 'ENROLLMENT_ACCESS_DENIED');
      await expectStatus(call("' OR 1=1 --", sessionFor(ActorCode.ACT_11, 'user-s1')), 403, 'ENROLLMENT_ACCESS_DENIED');
    });

    it('parent: verified linked child is allowed', async () => {
      await call(OWN, sessionFor(ActorCode.ACT_12, 'user-p1'));
      expect(mockThresholdService.evaluateStudentAbsences).toHaveBeenCalledWith(OWN, expect.any(Object));
    });

    it('parent: unrelated students are rejected', async () => {
      await expectStatus(call(CLASSMATE, sessionFor(ActorCode.ACT_12, 'user-p1')), 403, 'ENROLLMENT_ACCESS_DENIED');
      await expectStatus(call(OTHER_GRADE, sessionFor(ActorCode.ACT_12, 'user-p1')), 403, 'ENROLLMENT_ACCESS_DENIED');
    });

    it('a student account cannot use parent-style access to a sibling, nor a parent student-style', async () => {
      await expectStatus(call(OWN, sessionFor(ActorCode.ACT_11, 'user-p1')), 403);
      await expectStatus(call(OWN, sessionFor(ActorCode.ACT_12, 'user-s1')), 403);
    });

    it.each([
      ['teacher', ActorCode.ACT_08],
      ['department head', ActorCode.ACT_09],
      ['head of grade', ActorCode.ACT_10],
      ['registrar', ActorCode.ACT_04],
      ['director', ActorCode.ACT_03],
      ['superadmin', ActorCode.ACT_01],
    ])('%s keeps existing access to any enrollment', async (_label, actor) => {
      await call(OTHER_GRADE, sessionFor(actor, 'staff-user'));
      expect(mockThresholdService.evaluateStudentAbsences).toHaveBeenCalledWith(OTHER_GRADE, expect.any(Object));
      expect(mockPrisma.studentEnrollment.count).not.toHaveBeenCalled();
    });

    it('a non-staff primary actor holding a parent role is ownership-checked, not waved through', async () => {
      // e.g. a finance officer who is also a parent: the guard admits them via ACT-12, so they get parent scope.
      const financeParent = sessionFor(ActorCode.ACT_07, 'user-p1', [ActorCode.ACT_07, ActorCode.ACT_12]);
      await expectStatus(call(CLASSMATE, financeParent), 403, 'ENROLLMENT_ACCESS_DENIED');
      await call(OWN, financeParent);
      expect(mockThresholdService.evaluateStudentAbsences).toHaveBeenCalledWith(OWN, expect.any(Object));
    });

    it('a parent session that also holds a staff role keeps the staff access', async () => {
      await call(OTHER_GRADE, sessionFor(ActorCode.ACT_12, 'user-p1', [ActorCode.ACT_12, ActorCode.ACT_08]));
      expect(mockThresholdService.evaluateStudentAbsences).toHaveBeenCalledWith(OTHER_GRADE, expect.any(Object));
      expect(mockPrisma.studentEnrollment.count).not.toHaveBeenCalled();
    });

    it('an actor that is neither listed staff nor student/parent is denied (fails closed)', async () => {
      await expectStatus(call(OWN, sessionFor(ActorCode.ACT_07, 'finance-user', [ActorCode.ACT_07])), 403);
      await expectStatus(call(OWN, sessionFor(ActorCode.ACT_06, 'hr-user')), 403);
    });

    it('no session is rejected with 401', async () => {
      await expectStatus(call(OWN, undefined), 401);
    });
  });

  it('alert endpoints delegate to the explicit workflow with the acting user', async () => {
    const session = sessionFor(ActorCode.ACT_10, 'gradehead-user');
    await controller.generateStudentAbsenceAlerts(OWN, session);
    expect(mockThresholdService.generateStudentAbsenceAlerts).toHaveBeenCalledWith(OWN, {
      userId: 'gradehead-user',
      actorCode: ActorCode.ACT_10,
    });
    await controller.generateSectionAbsenceAlerts('sec-1', session);
    expect(mockThresholdService.generateSectionAbsenceAlerts).toHaveBeenCalledWith('sec-1', {
      userId: 'gradehead-user',
      actorCode: ActorCode.ACT_10,
    });
  });

  it('section scan GET is read-only (does not call the alert workflow)', async () => {
    await controller.scanSectionAbsenceThresholds('sec-1');
    expect(mockThresholdService.scanSectionAbsenceThresholds).toHaveBeenCalledWith('sec-1');
    expect(mockThresholdService.generateSectionAbsenceAlerts).not.toHaveBeenCalled();
  });

  it('should delegate correctAttendanceStatus to AttendanceCorrectionService', async () => {
    const dto = {
      attendanceRecordId: 'rec-1',
      correctedStatus: 'AbsentExcused' as const,
      reason: 'Valid doctor certificate provided',
    };

    const result = await controller.correctAttendanceStatus(dto, mockSession);
    expect(mockCorrectionService.correctAttendanceStatus).toHaveBeenCalledWith(dto, 'user-123');
    expect(result).toEqual({ id: 'corr-1' });
  });

  it('should delegate submitAbsenceExplanation to AttendanceCorrectionService', async () => {
    const dto = {
      attendanceRecordId: 'rec-1',
      explanationText: 'Medical checkup',
    };

    const result = await controller.submitAbsenceExplanation(dto, mockSession);
    expect(mockCorrectionService.submitAbsenceExplanation).toHaveBeenCalledWith(dto, 'user-123');
    expect(result).toEqual({ id: 'exp-1' });
  });

  it('should delegate reviewAbsenceExplanation to AttendanceCorrectionService', async () => {
    const body = { status: 'Approved' as const, reviewReason: 'Verified' };
    const result = await controller.reviewAbsenceExplanation('exp-1', body, mockSession);
    expect(mockCorrectionService.reviewAbsenceExplanation).toHaveBeenCalledWith(
      { explanationId: 'exp-1', status: 'Approved', reviewReason: 'Verified' },
      'user-123',
    );
    expect(result).toEqual({ id: 'exp-1', status: 'Approved' });
  });
});
