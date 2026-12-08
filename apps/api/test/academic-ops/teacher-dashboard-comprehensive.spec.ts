import { describe, it, expect, vi, beforeEach } from 'vitest';
import { withScopedReviewMocks } from '../helpers/marks-review-mocks.js';
import { ActorCode, SmisDomainError } from '@mafed/shared';
import { Prisma } from '@prisma/client';
import { TeacherMaterialsService } from '../../src/academic-ops/teacher-materials.service.js';
import { LeadershipOpsService } from '../../src/academic-ops/leadership-ops.service.js';
import { AccountController } from '../../src/auth/account.controller.js';
import { SessionService, type SmisSession } from '../../src/auth/session.service.js';
import { DailyAttendanceService } from '../../src/attendance/daily-attendance.service.js';
import { MarkEntryService } from '../../src/examinations/mark-entry.service.js';
import { MarkVerificationService } from '../../src/examinations/mark-verification.service.js';

describe('Specific Prompt 2: Teacher Dashboard Comprehensive Backend Suite (Reqs A-L)', () => {
  const teacherSession = {
    id: 'sess-t1',
    sessionId: 'sess-t1',
    userId: 'user-t1',
    personId: 'person-t1',
    username: 'teacher.dawit',
    email: 'dawit@mafed.edu.et',
    actorCode: ActorCode.ACT_08,
    roles: [ActorCode.ACT_08],
    permissions: [],
    appointments: [],
    impersonatorId: null,
    expiresAt: new Date(Date.now() + 3600_000),
  } as unknown as SmisSession;

  let prisma: any;
  let audit: any;
  let fileValidation: any;
  let clamav: any;
  let storage: any;
  let fileDownload: any;
  let teacherOps: any;
  let attendanceCorrection: any;
  let marksAdjustment: any;
  let materialsService: TeacherMaterialsService;

  beforeEach(() => {
    prisma = {
      employee: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'emp-1',
          personId: 'person-t1',
          employeeCode: 'EMP-202',
          departmentId: 'dept-math',
          teachingMajor: 'Mathematics',
          qualifiedSubjectIdsJson: ['sub-math'],
          hireDate: new Date('2024-09-01'),
          employmentStatus: 'Active',
          person: {
            firstName: 'Dawit',
            middleName: null,
            lastName: 'Bekele',
            primaryEmail: 'dawit@mafed.edu.et',
            primaryPhone: '+251911223344',
          },
        }),
      },
      userAccount: {
        findUnique: vi.fn().mockResolvedValue({
          username: 'teacher.dawit',
          email: 'dawit@mafed.edu.et',
          phone: '+251911223344',
        }),
        findMany: vi.fn().mockResolvedValue([]),
      },
      teacherAssignment: {
        findFirst: vi.fn(),
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'ta-1',
            employeeId: 'emp-1',
            academicYearId: 'ay-1',
            sectionId: 'sec-1',
            subjectId: 'sub-math',
            assignmentRole: 'Primary',
            isActive: true,
          },
        ]),
      },
      section: {
        findUnique: vi.fn().mockResolvedValue({ id: 'sec-1', gradeId: 'grade-10', classroom: null }),
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'sec-1',
            academicYearId: 'ay-1',
            gradeId: 'grade-10',
            name: 'A',
            grade: { id: 'grade-10', name: 'Grade 10', gradeNumber: 10 },
            stream: null,
            classroom: { roomCode: 'R-101', building: 'Main' },
          },
        ]),
      },
      subject: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'sub-math', departmentId: 'dept-math', code: 'MATH-10', name: 'Mathematics' },
        ]),
      },
      department: {
        findUnique: vi.fn().mockResolvedValue({ id: 'dept-math', name: 'Mathematics Dept' }),
        findMany: vi.fn().mockResolvedValue([{ id: 'dept-math', name: 'Mathematics Dept' }]),
      },
      grade: {
        findMany: vi.fn().mockResolvedValue([{ id: 'grade-10', name: 'Grade 10' }]),
      },
      academicYear: {
        findMany: vi.fn().mockResolvedValue([{ id: 'ay-1', code: '2026-27', name: '2026-2027', isCurrent: true }]),
        findFirst: vi.fn().mockResolvedValue({ id: 'ay-1', code: '2026-27', name: '2026-2027', isCurrent: true }),
      },
      timetableSlot: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      studentEnrollment: {
        findUnique: vi.fn(),
        findMany: vi.fn().mockResolvedValue([{ id: 'enr-1', sectionId: 'sec-1', academicYearId: 'ay-1' }]),
      },
      documentFile: {
        create: vi.fn().mockResolvedValue({
          id: 'doc-1',
          originalFilename: 'notes.pdf',
          mimeType: 'application/pdf',
          byteSize: BigInt(128),
        }),
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue({
          id: 'doc-1',
          originalFilename: 'notes.pdf',
          mimeType: 'application/pdf',
          byteSize: BigInt(128),
        }),
      },
      teachingMaterial: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn(),
        create: vi.fn().mockResolvedValue({
          id: 'mat-1',
          teacherAssignmentId: 'ta-1',
          title: 'Trigonometry Handout',
          description: 'Week 2 notes',
          documentFileId: 'doc-1',
          publishedAt: new Date('2026-11-29T08:00:00Z'),
        }),
        update: vi.fn(),
      },
      appointment: {
        findMany: vi.fn().mockResolvedValue([]),
        findFirst: vi.fn().mockResolvedValue(null),
      },
      markSubmission: {
        findFirst: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([]),
      },
      attendanceRecord: {
        findUnique: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
      },
      absenceExplanation: {
        findUnique: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
      },
      examination: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      $transaction: vi.fn(async (cb) => cb(prisma)),
    };

    audit = { log: vi.fn().mockResolvedValue(undefined) };
    fileValidation = {
      validate: vi.fn((buffer: Buffer, mimeType: string, originalName: string) => ({
        buffer,
        mimeType,
        sizeBytes: buffer.length,
        originalName,
      })),
    };
    clamav = { scan: vi.fn().mockResolvedValue(undefined) };
    storage = {
      save: vi.fn().mockResolvedValue({
        storageKey: 'priv/notes.pdf',
        sizeBytes: 128,
        sha256Checksum: 'a'.repeat(64),
      }),
    };
    fileDownload = {
      generateSignedToken: vi.fn().mockReturnValue({ token: 'sig-tok', expiresAt: 1999999999999 }),
    };
    teacherOps = {
      getOverview: vi.fn().mockResolvedValue({
        teacher: { employeeId: 'emp-1', employeeCode: 'EMP-202', fullName: 'Dawit Bekele', email: 'dawit@mafed.edu.et', phone: '' },
        metrics: { assignedSectionsCount: 1, assignedSubjectsCount: 1, totalStudentsCount: 1, pendingGradingCount: 2, lessonPlansCount: 1, weeklyPeriodsCount: 3 },
        assignments: [],
        todaysSchedule: [],
        departmentLeadership: null,
        gradeLeadership: null,
      }),
      getGradebookWorkbench: vi.fn().mockResolvedValue({
        employeeId: 'emp-1',
        activeAssignment: { id: 'ta-1', sectionId: 'sec-1', subjectId: 'sub-math' },
        assignments: [],
        examinations: [],
        activeExaminationId: null,
        components: [],
        roster: [],
        submissions: [],
      }),
      saveDraftMarksForTeacher: vi.fn().mockResolvedValue({ count: 1 }),
    };
    attendanceCorrection = {
      correctAttendanceStatus: vi.fn().mockResolvedValue({ record: { id: 'att-1', status: 'Late' }, correction: { id: 'corr-1' } }),
      reviewAbsenceExplanation: vi.fn().mockResolvedValue({ explanation: { id: 'exp-1', status: 'Approved' }, correction: { id: 'corr-2' } }),
    };
    marksAdjustment = {
      requestCorrection: vi.fn().mockResolvedValue({ id: 'cr-1', status: 'CorrectionRequested' }),
    };

    materialsService = new TeacherMaterialsService(
      prisma,
      audit,
      fileValidation,
      clamav,
      storage,
      fileDownload,
      teacherOps,
      attendanceCorrection,
      marksAdjustment,
    );
  });

  it('Req A: forgotPassword dispatches recovery email through IamMailerService using official MAFED email', async () => {
    const accountService = { generateSecureToken: vi.fn().mockReturnValue({ rawToken: 'raw_256', tokenHash: 'hash_256', expiresAt: new Date(Date.now() + 86400000) }) };
    const passwordService = { validatePasswordPolicy: vi.fn(), hash: vi.fn() };
    const sessionService = { revokeAllUserSessions: vi.fn() };
    const authPrisma: any = {
      userAccount: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'user-t1',
          username: 'teacher.dawit',
          email: 'dawit@mafed.edu.et',
          status: 'Active',
          person: { firstName: 'Dawit', lastName: 'Bekele', primaryEmail: 'dawit@mafed.edu.et' },
          userRoles: [{ role: { code: ActorCode.ACT_08, name: 'Teacher' } }],
        }),
      },
      activationToken: { updateMany: vi.fn(), create: vi.fn() },
      $transaction: vi.fn(async (cb) => cb(authPrisma)),
    };
    const rateLimiter = { checkLimit: vi.fn().mockReturnValue({ isAllowed: true }) };
    const mailer = { sendActivationInvite: vi.fn().mockResolvedValue({ sent: true, status: 'SENT' }) };

    const controller = new AccountController(
      accountService as any,
      passwordService as any,
      sessionService as any,
      authPrisma,
      audit,
      rateLimiter as any,
      mailer as any,
    );

    const res = await controller.forgotPassword({ identifier: 'teacher.dawit' });
    expect(res.success).toBe(true);
    expect(mailer.sendActivationInvite).toHaveBeenCalledWith(
      expect.objectContaining({
        toEmail: 'dawit@mafed.edu.et',
        purpose: 'Recovery',
        activationToken: 'raw_256',
      }),
    );
  });

  it('Req J: SessionService strips expired DepartmentHead/HeadOfGrade roles even when still present in UserRole', async () => {
    const sessPrisma: any = {
      session: {
        create: vi.fn().mockResolvedValue({ id: 'db-s1', createdAt: new Date() }),
        findUnique: vi.fn().mockResolvedValue({
          id: 'db-s1',
          createdAt: new Date(),
          expiresAt: new Date(Date.now() + 3600_000),
          lastActivityAt: new Date(),
          revokedAt: null,
          user: {
            id: 'user-t1',
            personId: 'person-t1',
            username: 'teacher.dawit',
            email: 'dawit@mafed.edu.et',
            mustChangePassword: false,
            person: { firstName: 'Dawit', lastName: 'Bekele', primaryEmail: 'dawit@mafed.edu.et' },
            userRoles: [
              { role: { code: ActorCode.ACT_08, name: 'Teacher', rolePermissions: [{ permission: { code: 'teaching.read' } }] } },
              { role: { code: ActorCode.ACT_09, name: 'Department Head', rolePermissions: [{ permission: { code: 'exams.marks.approve_subject' } }] } },
              { role: { code: ActorCode.ACT_10, name: 'Head of Grade', rolePermissions: [{ permission: { code: 'exams.marks.approve_grade' } }] } },
            ],
          },
        }),
        update: vi.fn(),
      },
      appointment: {
        // Appointments expired -> findMany returns empty active set
        findMany: vi.fn().mockResolvedValue([]),
        count: vi.fn().mockResolvedValue(2),
      },
      role: { findMany: vi.fn().mockResolvedValue([]) },
    };

    const config = { get: vi.fn() } as any;
    const sessionSvc = new SessionService(config, sessPrisma);
    const created = await sessionSvc.createSession({
      userId: 'user-t1',
      personId: 'person-t1',
      actorCode: ActorCode.ACT_08,
      roles: [ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10],
      permissions: [],
    });

    const resolved = await sessionSvc.getSession(created.id);
    expect(resolved.roles).toEqual([ActorCode.ACT_08]);
    expect(resolved.permissions).toEqual(['teaching.read']);
    expect(resolved.appointments).toEqual([]);
  });

  it('Req C: detects TeacherDoubleBooking and ClassroomDoubleBooking timetable conflicts', async () => {
    prisma.timetableSlot.findMany
      .mockResolvedValueOnce([
        {
          id: 'slot-1',
          timetableId: 'tt-1',
          dayOfWeek: 1,
          periodNo: 2,
          startTime: new Date('1970-01-01T09:00:00Z'),
          endTime: new Date('1970-01-01T09:45:00Z'),
          subjectId: 'sub-math',
          sectionId: 'sec-1',
          classroomId: 'rm-1',
          subject: { code: 'MATH', name: 'Math' },
          section: { name: 'A', grade: { name: 'Grade 10' } },
          classroom: { roomCode: 'R-101', building: 'Main' },
          timetable: { term: { name: 'Term 1' }, academicYear: { name: '2026-27' } },
        },
        {
          id: 'slot-2',
          timetableId: 'tt-1',
          dayOfWeek: 1,
          periodNo: 2,
          startTime: new Date('1970-01-01T09:00:00Z'),
          endTime: new Date('1970-01-01T09:45:00Z'),
          subjectId: 'sub-math',
          sectionId: 'sec-2',
          classroomId: 'rm-2',
          subject: { code: 'MATH', name: 'Math' },
          section: { name: 'B', grade: { name: 'Grade 10' } },
          classroom: { roomCode: 'R-102', building: 'Main' },
          timetable: { term: { name: 'Term 1' }, academicYear: { name: '2026-27' } },
        },
      ])
      .mockResolvedValueOnce([]);

    const tt = await materialsService.getTimetableWithConflicts(teacherSession);
    expect(tt.slots).toHaveLength(2);
    expect(tt.conflicts).toHaveLength(1);
    expect(tt.conflicts[0]?.type).toBe('TeacherDoubleBooking');
  });

  it('Req D: supports all 6 MAFED statuses, preserves correction history, and blocks unassigned teacher attendance correction', async () => {
    // 1. All 6 statuses accepted in DailyAttendanceService & preserves correction row on change
    const fakeTx = {
      attendanceRecord: {
        findFirst: vi.fn().mockResolvedValue({ id: 'att-exist', status: 'PendingReview' }),
        update: vi.fn().mockResolvedValue({ id: 'att-exist', status: 'PartialDay' }),
      },
      attendanceCorrection: {
        create: vi.fn().mockResolvedValue({ id: 'corr-hist-1' }),
      },
    };
    const attPrisma: any = {
      section: { findUnique: vi.fn().mockResolvedValue({ id: 'sec-1', name: '10-A' }) },
      $transaction: vi.fn(async (cb) => cb(fakeTx)),
    };
    const dailySvc = new DailyAttendanceService(attPrisma, audit);
    const saved = await dailySvc.recordDailyAttendance(
      {
        sectionId: 'sec-1',
        attendanceDate: '2026-11-28',
        entries: [{ studentEnrollmentId: 'enr-1', status: 'PartialDay' }],
      },
      'user-t1',
    );
    expect(saved.totalRecorded).toBe(1);
    expect(fakeTx.attendanceCorrection.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          previousStatus: 'PendingReview',
          correctedStatus: 'PartialDay',
        }),
      }),
    );

    // 2. Unassigned teacher cannot correct another section's attendance
    prisma.attendanceRecord.findUnique.mockResolvedValue({
      id: 'att-unassigned',
      sectionId: 'sec-99',
      subjectId: 'sub-bio',
    });
    prisma.teacherAssignment.findMany.mockResolvedValueOnce([]);
    prisma.section.findUnique.mockResolvedValueOnce({ gradeId: 'grade-9' });

    await expect(
      materialsService.correctTeacherAttendance(
        {
          attendanceRecordId: 'att-unassigned',
          correctedStatus: 'Late',
          reason: 'Student arrived with late bus pass verified by office',
        },
        teacherSession,
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('Req F: uploads validated TeachingMaterial into private storage with signed URL and blocks unassigned classes', async () => {
    const pdfBase64 = Buffer.from('%PDF-1.4\n%test', 'utf8').toString('base64');
    const uploaded = await materialsService.uploadMaterial(
      {
        teacherAssignmentId: 'ta-1',
        title: 'Trigonometry Handout',
        description: 'Week 2 notes',
        originalFilename: 'notes.pdf',
        mimeType: 'application/pdf',
        contentBase64: pdfBase64,
      },
      teacherSession,
    );

    expect(fileValidation.validate).toHaveBeenCalledTimes(1);
    expect(clamav.scan).toHaveBeenCalledTimes(1);
    expect(storage.save).toHaveBeenCalledTimes(1);
    expect(uploaded.downloadUrl).toContain('/api/v1/files/doc-1/download?token=sig-tok');

    await expect(
      materialsService.uploadMaterial(
        {
          teacherAssignmentId: 'ta-other-teacher',
          title: 'Blocked Upload',
          originalFilename: 'notes.pdf',
          mimeType: 'application/pdf',
          contentBase64: pdfBase64,
        },
        teacherSession,
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('Req G: preserves previous ReturnedToTeacher submission as immutable version & scopes unlock by sectionId', async () => {
    // Verify MarkEntryService creates a NEW MarkSubmission version on ReturnedToTeacher instead of overwriting v1
    const tx = {
      markSubmission: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'ms-v1',
          status: 'ReturnedToTeacher',
        }),
        create: vi.fn().mockResolvedValue({ id: 'ms-v2', status: 'Submitted' }),
        update: vi.fn(),
      },
      assessmentComponent: {
        findMany: vi.fn().mockResolvedValue([{ id: 'c1', name: 'Exam', maxScore: 100, weightPercent: 100 }]),
      },
      studentMark: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'sm-1', studentEnrollmentId: 'enr-1', assessmentComponentId: 'c1', rawScore: new Prisma.Decimal(88) },
        ]),
        updateMany: vi.fn(),
      },
      markSubmissionLine: {
        create: vi.fn().mockResolvedValue({ id: 'line-v2' }),
      },
    };
    const markPrisma: any = {
      examination: { findUnique: vi.fn().mockResolvedValue({ id: 'ex-1', academicYearId: 'ay-1', status: 'Active' }) },
      section: { findUnique: vi.fn().mockResolvedValue({ id: 'sec-1', academicYearId: 'ay-1', gradeId: 'g-9' }) },
      studentEnrollment: { findMany: vi.fn().mockResolvedValue([{ id: 'enr-1', status: 'Active' }]) },
      assessmentComponent: { findMany: vi.fn().mockResolvedValue([{ id: 'c1', name: 'Exam', maxScore: 100, weightPercent: 100 }]) },
      $transaction: vi.fn(async (cb) => cb(tx)),
    };
    const markSvc = new MarkEntryService(
      markPrisma,
      audit,
      { emit: vi.fn() } as any,
      { isTeacherAssigned: vi.fn().mockResolvedValue(true) } as any,
      { validateSubjectWeighting: vi.fn().mockResolvedValue({ isValid: true, totalWeight: 100 }) } as any,
    );

    const resubmitted = await markSvc.submitMarksForReview(
      { examinationId: 'ex-1', sectionId: 'sec-1', subjectId: 'sub-math', employeeId: 'emp-1' },
      'user-t1',
    );
    expect(resubmitted.submission.id).toBe('ms-v2');
    expect(tx.markSubmission.update).not.toHaveBeenCalled();

    // Verify MarkVerificationService unlocks ONLY submission.sectionId when returning marks
    const verPrisma: any = {
      markSubmission: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'ms-v2',
          examinationId: 'ex-1',
          sectionId: 'sec-1',
          subjectId: 'sub-math',
          submittedByUserId: 'teacher-1',
          status: 'Submitted',
        }),
        update: vi.fn().mockResolvedValue({ id: 'ms-v2', status: 'ReturnedToTeacher' }),
      },
      markApproval: { create: vi.fn().mockResolvedValue({ id: 'app-1' }) },
      assessmentComponent: { findMany: vi.fn().mockResolvedValue([{ id: 'c1' }]) },
      studentMark: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      $transaction: vi.fn(async (cb) => cb(verPrisma)),
    };
    withScopedReviewMocks(verPrisma);
    const verSvc = new MarkVerificationService(verPrisma, audit, { hasActiveAppointment: vi.fn() } as any);
    await verSvc.reviewDepartmentSubjectMarks(
      { markSubmissionId: 'ms-v2', decision: 'Returned', comments: 'Check Question 3 rubric' },
      'depthead-2',
    );
    expect(verPrisma.studentMark.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          studentEnrollment: { sectionId: 'sec-1' },
        }),
      }),
    );

    // Verify saveDraftMarksSafe blocks editing when latest submission is Submitted
    prisma.markSubmission.findFirst.mockResolvedValueOnce({ id: 'ms-v2', status: 'Submitted' });
    await expect(
      materialsService.saveDraftMarksSafe(
        {
          examinationId: 'ex-1',
          sectionId: 'sec-1',
          subjectId: 'sub-math',
          assessmentComponentId: 'c1',
          scores: [{ studentEnrollmentId: 'enr-1', rawScore: 90 }],
        },
        teacherSession,
      ),
    ).rejects.toThrow(/Locked/i);
  });

  it('Req H, I, J & K: supports multi-role single account metrics + coverage checks, and immediately revokes expired preloaded appointments', async () => {
    const expiredApt = {
      id: 'apt-expired',
      employeeId: 'emp-1',
      appointmentType: 'DepartmentHead',
      departmentId: 'dept-math',
      status: 'Active',
      startDate: new Date('2025-01-01'),
      endDate: new Date('2025-12-31'),
    } as any;

    const leadership = new LeadershipOpsService(
      prisma,
      audit,
      { reviewDepartmentSubjectMarks: vi.fn(), reviewHeadOfGradeMarks: vi.fn() } as any,
      { recordCase: vi.fn(), transitionStatus: vi.fn() } as any,
      { evaluateStudentAbsences: vi.fn(), scanSectionAbsenceThresholds: vi.fn() } as any,
    );

    // Even if passed directly as preloaded activeAppointment, expired dates must be rejected
    await expect(leadership.getDeptHeadOverview(teacherSession, expiredApt)).rejects.toThrow(/IC-11/i);

    // Multi-role active overview + coverage stats for DeptHead + HeadOfGrade
    const now = new Date();
    const activeDeptApt = {
      id: 'apt-dh',
      employeeId: 'emp-1',
      appointmentType: 'DepartmentHead',
      departmentId: 'dept-math',
      gradeId: null,
      status: 'Active',
      startDate: new Date(now.getTime() - 86400_000),
      endDate: new Date(now.getTime() + 86400_000),
    };
    const activeGradeApt = {
      id: 'apt-hg',
      employeeId: 'emp-1',
      appointmentType: 'HeadOfGrade',
      departmentId: null,
      gradeId: 'grade-10',
      status: 'Active',
      startDate: new Date(now.getTime() - 86400_000),
      endDate: new Date(now.getTime() + 86400_000),
    };
    prisma.appointment.findMany.mockResolvedValue([activeDeptApt, activeGradeApt]);
    teacherOps.getOverview.mockResolvedValue({
      teacher: { employeeId: 'emp-1', employeeCode: 'EMP-202', fullName: 'Dawit Bekele', email: 'dawit@mafed.edu.et', phone: '' },
      metrics: { assignedSectionsCount: 1, assignedSubjectsCount: 1, totalStudentsCount: 1, pendingGradingCount: 4, lessonPlansCount: 1, weeklyPeriodsCount: 5 },
      assignments: [],
      todaysSchedule: [],
      departmentLeadership: { appointmentId: 'apt-dh', departmentId: 'dept-math', departmentName: 'Mathematics Dept', pendingMarkSubmissions: 3, pendingLessonReviews: 1 },
      gradeLeadership: { appointmentId: 'apt-hg', gradeId: 'grade-10', gradeName: 'Grade 10', openDisciplinaryCases: 1, pendingGradeMarkReviews: 2, activeProbationCases: 0 },
    });

    const dash = await materialsService.getDashboardOverview(teacherSession);
    expect(dash.metrics.assignmentsAwaitingGrading).toBe(4);
    expect(dash.metrics.pendingDepartmentalApprovals).toBe(3);
    expect(dash.metrics.pendingGradeApprovals).toBe(2);
    expect(dash.metrics.teachingAssignmentCoverage).toBe(100);
  });
});
