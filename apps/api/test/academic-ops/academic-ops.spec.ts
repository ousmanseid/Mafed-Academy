import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TeacherOpsService } from '../../src/academic-ops/teacher-ops.service.js';
import { LeadershipOpsService } from '../../src/academic-ops/leadership-ops.service.js';
import type { SmisSession } from '../../src/auth/session.service.js';

describe('Stage 2 Academic Operations & Integrated Leadership Governance', () => {
  const teacherSession = {
    sessionId: 'sess-t1',
    userId: 'user-t1',
    personId: 'person-t1',
    actorCode: 'ACT-08',
    roles: ['ACT-08', 'ACT-09', 'ACT-10'],
    permissions: [],
    appointments: [],
    impersonatorId: null,
    expiresAt: new Date(Date.now() + 3600_000),
  } as unknown as SmisSession;

  let prisma: any;
  let audit: any;
  let markEntry: any;
  let markVerification: any;
  let disciplinary: any;
  let absenceThreshold: any;
  let teacherOps: TeacherOpsService;
  let leadershipOps: LeadershipOpsService;

  beforeEach(() => {
    prisma = {
      employee: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'emp-1',
          personId: 'person-t1',
          employeeCode: 'EMP-001',
          hireDate: new Date('2024-09-01'),
          employmentStatus: 'Active',
          person: { firstName: 'Abebe', middleName: null, lastName: 'Tadesse', primaryEmail: 'abebe@mafed.edu.et', primaryPhone: '+251911000001' },
        }),
        findMany: vi.fn().mockResolvedValue([]),
      },
      teacherAssignment: {
        findFirst: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([]),
      },
      studentEnrollment: {
        findUnique: vi.fn().mockResolvedValue(null),
        findFirst: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([]),
        count: vi.fn().mockResolvedValue(0),
      },
      teacherPastoralNote: {
        create: vi.fn().mockResolvedValue({ id: 'note-1' }),
      },
      assignmentSubmission: {
        findUnique: vi.fn(),
        count: vi.fn().mockResolvedValue(0),
      },
      appointment: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
      markSubmission: {
        findUnique: vi.fn(),
      },
      subject: {
        findUnique: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
      },
      section: {
        findUnique: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn(),
      },
      lessonPlan: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      houseRecord: {
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockResolvedValue({ id: 'hr-1', houseName: 'Abay House', points: 25 }),
      },
    };
    audit = { log: vi.fn().mockResolvedValue(undefined) };
    markEntry = { saveDraftMarks: vi.fn(), submitMarksForReview: vi.fn() };
    markVerification = {
      reviewDepartmentSubjectMarks: vi.fn().mockResolvedValue({ submission: { status: 'SubjectApproved' } }),
      reviewHeadOfGradeMarks: vi.fn().mockResolvedValue({ submission: { status: 'GradeApproved' } }),
    };
    disciplinary = { recordCase: vi.fn(), transitionStatus: vi.fn() };
    absenceThreshold = { evaluateStudentAbsences: vi.fn(), scanSectionAbsenceThresholds: vi.fn() };

    teacherOps = new TeacherOpsService(prisma, audit, markEntry);
    leadershipOps = new LeadershipOpsService(
      prisma,
      audit,
      markVerification,
      disciplinary,
      absenceThreshold,
    );
  });

  it('blocks Teacher pastoral note for student in unassigned section (BR-017)', async () => {
    prisma.studentEnrollment.findUnique.mockResolvedValue({
      id: 'enr-other',
      sectionId: 'sec-other',
      academicYearId: 'ay-1',
    });
    prisma.teacherAssignment.findFirst.mockResolvedValue(null);

    await expect(
      teacherOps.addPastoralNote(
        { studentEnrollmentId: 'enr-other', summary: 'Needs extra support in lab', noteType: 'Academic' },
        teacherSession,
      ),
    ).rejects.toThrow(/assigned sections/i);
  });

  it('blocks grading submission score exceeding maxScore', async () => {
    prisma.assignmentSubmission.findUnique.mockResolvedValue({
      id: 'sub-1',
      assignment: { maxScore: 20, title: 'Quiz 1', teacherAssignment: { employeeId: 'emp-1' } },
      studentEnrollment: { student: { personId: 'stu-p1' }, studentId: 'stu-1' },
    });

    await expect(
      teacherOps.gradeSubmission('sub-1', { score: 25, comment: 'Too high' }, teacherSession),
    ).rejects.toThrow(/between 0 and 20/i);
  });

  it('rejects Department Head moderation when appointment is missing or expired (IC-11)', async () => {
    prisma.appointment.findFirst.mockResolvedValue(null);
    await expect(leadershipOps.getDeptHeadOverview(teacherSession)).rejects.toThrow(/IC-11/i);
  });

  it('prevents Department Head from moderating a subject outside their appointed department', async () => {
    prisma.appointment.findFirst.mockResolvedValue({
      id: 'apt-dh-1',
      employeeId: 'emp-1',
      appointmentType: 'DepartmentHead',
      departmentId: 'dept-math',
      status: 'Active',
      startDate: new Date(Date.now() - 86400_000),
      endDate: new Date(Date.now() + 86400_000),
    });
    prisma.markSubmission.findUnique.mockResolvedValue({
      id: 'msub-1',
      subjectId: 'sub-bio',
      submittedByUserId: 'user-other',
    });
    prisma.subject.findUnique.mockResolvedValue({ id: 'sub-bio', departmentId: 'dept-science' });

    await expect(
      leadershipOps.reviewDeptModeration(
        { markSubmissionId: 'msub-1', decision: 'Approved' },
        teacherSession,
      ),
    ).rejects.toThrow(/appointed department/i);
  });

  it('prevents Department Head from approving their own lesson plan (IC-05)', async () => {
    prisma.appointment.findFirst.mockResolvedValue({
      id: 'apt-dh-1',
      employeeId: 'emp-1',
      appointmentType: 'DepartmentHead',
      departmentId: 'dept-math',
      status: 'Active',
      startDate: new Date(Date.now() - 86400_000),
      endDate: new Date(Date.now() + 86400_000),
    });
    prisma.lessonPlan.findUnique.mockResolvedValue({
      id: 'lp-1',
      status: 'Submitted',
      teacherAssignment: { subjectId: 'sub-math', employee: { personId: 'person-t1' } },
    });
    prisma.subject.findUnique.mockResolvedValue({ id: 'sub-math', departmentId: 'dept-math' });

    await expect(
      leadershipOps.reviewDeptLessonPlan(
        { lessonPlanId: 'lp-1', decision: 'Approved' },
        teacherSession,
      ),
    ).rejects.toThrow(/IC-05/i);
  });

  it('records real HouseRecord in PostgreSQL without calling prisma.section.create', async () => {
    prisma.appointment.findFirst.mockResolvedValue({
      id: 'apt-hg-1',
      employeeId: 'emp-1',
      appointmentType: 'HeadOfGrade',
      gradeId: 'grade-10',
      status: 'Active',
      startDate: new Date(Date.now() - 86400_000),
      endDate: new Date(Date.now() + 86400_000),
    });

    const created = await leadershipOps.createHouseRecord(
      { houseName: 'Abay House', points: 25, category: 'Conduct', reason: 'Inter-house science fair win' },
      teacherSession,
    );

    expect(created.houseName).toBe('Abay House');
    expect(prisma.houseRecord.create).toHaveBeenCalledTimes(1);
    expect(prisma.section.create).not.toHaveBeenCalled();
  });
});
