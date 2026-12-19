import { describe, expect, it, vi, beforeEach } from 'vitest';
import { openEntryWindowsFor } from '../helpers/open-entry-windows.js';

// The Registrar has opened every mark-entry period for these happy-path tests.
vi.mock('../../src/examinations/assessment-entry-windows.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/examinations/assessment-entry-windows.js')>()),
  loadEntryWindows: async (_db: unknown, ids: string[]) => openEntryWindowsFor(ids),
}));
import { withScopedReviewMocks } from '../helpers/marks-review-mocks.js';
import { AcademicYearService } from '../../src/academics/academic-year.service.js';
import { CurriculumService } from '../../src/academics/curriculum.service.js';
import { ClassroomService } from '../../src/academics/classroom.service.js';
import { TimetableClashValidator } from '../../src/academics/timetable-clash.validator.js';
import { TimetableService } from '../../src/academics/timetable.service.js';
import { StaffProfileService } from '../../src/staff/staff-profile.service.js';
import { LeadershipAppointmentService } from '../../src/staff/leadership-appointment.service.js';
import { TeacherSubjectAssignmentService } from '../../src/staff/teacher-subject-assignment.service.js';
import { DailyAttendanceService } from '../../src/attendance/daily-attendance.service.js';
import { PeriodAttendanceService } from '../../src/attendance/period-attendance.service.js';
import { AttendanceAbsenceThresholdService } from '../../src/attendance/attendance-absence-threshold.service.js';
import { AttendanceCorrectionService } from '../../src/attendance/attendance-correction.service.js';
import { AssessmentWeightingService } from '../../src/examinations/assessment-weighting.service.js';
import { GradeScaleService } from '../../src/examinations/grade-scale.service.js';
import { MarkEntryService } from '../../src/examinations/mark-entry.service.js';
import { MarkVerificationService } from '../../src/examinations/mark-verification.service.js';
import { MarksLockService } from '../../src/examinations/marks-lock.service.js';
import { StudentReportCardService } from '../../src/examinations/student-report-card.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { SmisDomainError } from '@mafed/shared';
import { Prisma } from '@prisma/client';

describe('Academic Operations & Teaching Lifecycle E2E Suite (WF-05, WF-06, WF-07, WF-13, IC-05, IC-06, IC-11, IC-14, BR-004..BR-020)', () => {
  let prisma: PrismaService;
  let audit: AuditLogService;
  let outbox: OutboxService;

  let academicYearService: AcademicYearService;
  let curriculumService: CurriculumService;
  let classroomService: ClassroomService;
  let clashValidator: TimetableClashValidator;
  let timetableService: TimetableService;

  let staffProfileService: StaffProfileService;
  let appointmentService: LeadershipAppointmentService;
  let assignmentService: TeacherSubjectAssignmentService;

  let dailyAttendanceService: DailyAttendanceService;
  let periodAttendanceService: PeriodAttendanceService;
  let thresholdService: AttendanceAbsenceThresholdService;
  let correctionService: AttendanceCorrectionService;

  let weightingService: AssessmentWeightingService;
  let gradeScaleService: GradeScaleService;
  let markEntryService: MarkEntryService;
  let markVerificationService: MarkVerificationService;
  let marksLockService: MarksLockService;
  let reportCardService: StudentReportCardService;

  const academicYearId = 'ay-2026';
  const gradeId = 'grade-9';
  const sectionId = 'sec-9a';
  const classroomId = 'room-101';
  const subjectId = 'sub-math';
  const teacherUserId = 'user-teacher-1';
  const teacherEmployeeId = 'emp-teacher-1';
  const deptHeadUserId = 'user-dept-head-2';
  const gradeHeadUserId = 'user-grade-head-3';
  const registrarUserId = 'user-registrar-4';
  const studentEnrollmentId = 'enr-student-1';
  const examId = 'exam-term1';

  beforeEach(() => {
    outbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    } as unknown as OutboxService;

    audit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    gradeScaleService = new GradeScaleService();

    prisma = {
      academicYear: {
        findUnique: vi.fn().mockResolvedValue({ id: academicYearId, status: 'Active', name: '2026/2027' }),
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
      },
      term: {
        create: vi.fn(),
      },
      curriculum: {
        findUnique: vi.fn().mockResolvedValue({ id: 'curr-1', status: 'Active' }),
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
      },
      subject: {
        findUnique: vi.fn().mockResolvedValue({ id: subjectId, name: 'Mathematics', code: 'MATH-09' }),
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
      },
      curriculumSubject: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
      },
      classroom: {
        findUnique: vi.fn().mockResolvedValue({ id: classroomId, deskCapacity: 40 }),
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
      },
      section: {
        findUnique: vi.fn().mockResolvedValue({
          id: sectionId,
          name: 'Section 9A',
          gradeId,
          academicYearId,
          maxCapacity: 35,
        }),
      },
      timetable: {
        findUnique: vi.fn().mockResolvedValue({ id: 'tt-1', academicYearId, status: 'Draft' }),
        create: vi.fn(),
        update: vi.fn(),
      },
      timetableSlot: {
        findFirst: vi.fn().mockResolvedValue(null), // No clash
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn(),
      },
      employee: {
        findUnique: vi.fn().mockResolvedValue({ id: teacherEmployeeId, userId: teacherUserId }),
        count: vi.fn().mockResolvedValue(10),
        create: vi.fn(),
      },
      appointment: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'app-dept-head',
          employeeId: teacherEmployeeId,
          role: 'DepartmentHead',
          status: 'Active',
          startDate: new Date('2026-09-01'),
          endDate: new Date('2027-08-31'),
        }),
        findFirst: vi.fn().mockResolvedValue({
          id: 'app-dept-head',
          status: 'Active',
          startDate: new Date('2026-09-01'),
          endDate: new Date('2027-08-31'),
        }),
        create: vi.fn(),
      },
      teacherAssignment: {
        findFirst: vi.fn().mockResolvedValue({ id: 'ta-1', employeeId: teacherEmployeeId }),
        create: vi.fn(),
      },
      studentCourseRegistration: {
        findMany: vi.fn().mockResolvedValue([{ studentEnrollmentId }]),
      },
      studentEnrollment: {
        findUnique: vi.fn().mockResolvedValue({
          id: studentEnrollmentId,
          sectionId,
          student: {
            id: 'stu-1',
            studentCode: 'MAFED/2026/0001',
            person: { firstName: 'Bereket', fatherName: 'Alemu', gender: 'Male' },
          },
          section: {
            id: sectionId,
            name: 'Section 9A',
            grade: { name: 'Grade 9' },
            academicYear: { name: '2026/2027' },
          },
        }),
        findMany: vi.fn().mockResolvedValue([{ id: studentEnrollmentId, status: 'Active' }]),
      },
      attendanceRecord: {
        findFirst: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([
          { id: 'att-1', status: 'Present', attendanceDate: new Date('2026-10-01') },
          { id: 'att-2', status: 'Present', attendanceDate: new Date('2026-10-02') },
        ]),
        findUnique: vi.fn().mockResolvedValue({ id: 'att-1', status: 'AbsentUnexcused' }),
        create: vi.fn(),
        update: vi.fn(),
      },
      attendanceCorrection: {
        create: vi.fn(),
      },
      absenceExplanation: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      examination: {
        findUnique: vi.fn().mockResolvedValue({
          id: examId,
          academicYearId,
          name: 'First Term Examination',
          status: 'Active',
        }),
      },
      assessmentComponent: {
        findMany: vi.fn().mockResolvedValue([
          // The school's marking policy: Test + Assignment + Final Examination (out of 60) = 100.
          {
            id: 'c-mid',
            examinationId: examId,
            subjectId,
            name: 'Test',
            maxScore: new Prisma.Decimal(20),
            weightPercent: new Prisma.Decimal(20),
          },
          {
            id: 'c-asg',
            examinationId: examId,
            subjectId,
            name: 'Assignment',
            maxScore: new Prisma.Decimal(20),
            weightPercent: new Prisma.Decimal(20),
          },
          {
            id: 'c-fin',
            examinationId: examId,
            subjectId,
            name: 'Final Examination',
            maxScore: new Prisma.Decimal(60),
            weightPercent: new Prisma.Decimal(60),
          },
        ]),
        findUnique: vi.fn().mockResolvedValue({
          id: 'c-mid',
          examinationId: examId,
          subjectId,
          name: 'Test',
          maxScore: new Prisma.Decimal(20),
          weightPercent: new Prisma.Decimal(20),
        }),
        create: vi.fn(),
        delete: vi.fn(),
      },
      studentMark: {
        upsert: vi.fn().mockResolvedValue({ id: 'sm-1', status: 'Draft' }),
        findUnique: vi.fn().mockResolvedValue({ id: 'sm-1', rawScore: new Prisma.Decimal(45) }),
        findMany: vi.fn(async ({ where }: any) =>
          (where.assessmentComponentId.in as string[]).flatMap((componentId) =>
            (where.studentEnrollmentId.in as string[]).map((enrollmentId) => ({
              id: `sm-${enrollmentId}-${componentId}`,
              studentEnrollmentId: enrollmentId,
              assessmentComponentId: componentId,
              rawScore: new Prisma.Decimal(45),
            })),
          ),
        ),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      markSubmission: {
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn().mockResolvedValue({
          id: 'ms-1',
          examinationId: examId,
          sectionId,
          subjectId,
          submittedByUserId: teacherUserId,
          status: 'Submitted',
        }),
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'ms-1',
            examinationId: examId,
            sectionId,
            subjectId,
            status: 'GradeApproved',
            markSubmissionLines: [
              {
                studentEnrollmentId,
                totalWeightedScore: new Prisma.Decimal(90),
                componentBreakdown: {},
              },
            ],
          },
        ]),
        create: vi.fn().mockResolvedValue({ id: 'ms-1', status: 'Submitted' }),
        update: vi.fn().mockImplementation((args) => ({ id: args.where.id, ...args.data })),
        count: vi.fn().mockResolvedValue(0),
      },
      markSubmissionLine: {
        create: vi.fn().mockResolvedValue({ id: 'msl-1' }),
      },
      markApproval: {
        create: vi.fn().mockImplementation((args) => ({ id: 'appr-1', ...args.data })),
      },
      resultPublication: {
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn().mockResolvedValue({
          id: 'pub-1',
          examinationId: examId,
          gradeId,
          sectionId,
          versionNo: 1,
          isCurrent: true,
        }),
        create: vi.fn().mockImplementation((args) => ({ id: 'pub-1', ...args.data })),
        updateMany: vi.fn(),
        update: vi.fn(),
      },
      publishedResult: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'pres-1',
            studentEnrollmentId,
            subjectId,
            finalScore: new Prisma.Decimal(90),
            letterGrade: 'A',
            subject: { name: 'Mathematics', code: 'MATH-09' },
          },
        ]),
        create: vi.fn().mockImplementation((args) => ({ id: 'pres-1', ...args.data })),
      },
      $transaction: vi.fn(async (cb) => cb(prisma)),
    } as unknown as PrismaService;

    academicYearService = new AcademicYearService(prisma, audit);
    curriculumService = new CurriculumService(prisma, audit);
    classroomService = new ClassroomService(prisma, audit);
    clashValidator = new TimetableClashValidator(prisma);
    timetableService = new TimetableService(prisma, audit, clashValidator);

    staffProfileService = new StaffProfileService(prisma, audit);
    appointmentService = new LeadershipAppointmentService(prisma, audit, outbox);
    assignmentService = new TeacherSubjectAssignmentService(prisma, audit);

    dailyAttendanceService = new DailyAttendanceService(prisma, audit);
    periodAttendanceService = new PeriodAttendanceService(prisma, audit, assignmentService);
    thresholdService = new AttendanceAbsenceThresholdService(prisma, outbox, audit);
    correctionService = new AttendanceCorrectionService(prisma, audit);

    weightingService = new AssessmentWeightingService(prisma, audit);
    markEntryService = new MarkEntryService(prisma, audit, outbox, assignmentService, weightingService);
    withScopedReviewMocks(prisma);
    markVerificationService = new MarkVerificationService(prisma, audit, appointmentService);
    marksLockService = new MarksLockService(prisma, audit, outbox, gradeScaleService);
    reportCardService = new StudentReportCardService(prisma, gradeScaleService, thresholdService);
  });

  it('should successfully execute the complete academic teaching and publication pipeline end-to-end', async () => {
    // Stage 1: Timetable Clash Validation (IC-05, TC-021..TC-023)
    await expect(
      clashValidator.assertNoClash({
        timetableId: 'tt-1',
        dayOfWeek: 1,
        periodNo: 2,
        teacherEmployeeId,
        classroomId,
        sectionId,
        subjectId,
      }),
    ).resolves.toBeUndefined();

    // Stage 2: Temporal Appointment Verification (IC-11, WF-13)
    const isAppointed = await appointmentService.hasActiveAppointment(teacherEmployeeId, 'DepartmentHead');
    expect(isAppointed.active).toBe(true);

    // Stage 3: Teacher Assignment Verification (BR-017)
    const isTeacherAssigned = await assignmentService.isTeacherAssigned(
      teacherEmployeeId,
      sectionId,
      subjectId,
      academicYearId,
    );
    expect(isTeacherAssigned).toBe(true);

    // Stage 4: Attendance Recording & Threshold Monitoring (WF-06, BR-008)
    const dailyAtt = await dailyAttendanceService.recordDailyAttendance(
      {
        sectionId,
        attendanceDate: '2026-10-01',
        entries: [{ studentEnrollmentId, status: 'Present' }],
      },
      teacherUserId,
    );
    expect(dailyAtt.totalRecorded).toBe(1);

    const periodAtt = await periodAttendanceService.recordPeriodAttendance(
      {
        academicYearId,
        sectionId,
        subjectId,
        periodNo: 2,
        attendanceDate: '2026-10-01',
        employeeId: teacherEmployeeId,
        entries: [{ studentEnrollmentId, status: 'Present' }],
      },
      teacherUserId,
    );
    expect(periodAtt.totalRecorded).toBe(1);

    const metrics = await thresholdService.evaluateStudentAbsences(studentEnrollmentId);
    expect(metrics.isWarningThresholdExceeded).toBe(false);

    // Stage 5: Examination Assessment & Mark Entry (WF-07, BR-004, EV-05)
    const weightingCheck = await weightingService.validateSubjectWeighting(examId, subjectId);
    expect(weightingCheck.isValid).toBe(true);

    const markEntry = await markEntryService.saveDraftMarks(
      {
        examinationId: examId,
        sectionId,
        subjectId,
        assessmentComponentId: 'c-mid',
        employeeId: teacherEmployeeId,
        scores: [{ studentEnrollmentId, rawScore: 18 }],
      },
      teacherUserId,
    );
    expect(markEntry.count).toBe(1);

    const markSubmission = await markEntryService.submitMarksForReview(
      {
        examinationId: examId,
        sectionId,
        subjectId,
        employeeId: teacherEmployeeId,
      },
      teacherUserId,
    );
    expect(markSubmission.submission.status).toBe('Submitted');
    expect(outbox.emit).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'marks.submitted' }),
      expect.anything(),
    );

    // Stage 6: Sequential Multi-Tier Approval (BR-018, IC-05, SC-06, UAT-04)
    // Dept Head approval
    const deptApproval = await markVerificationService.reviewDepartmentSubjectMarks(
      {
        markSubmissionId: 'ms-1',
        decision: 'Approved',
      },
      deptHeadUserId,
    );
    expect(deptApproval.submission.status).toBe('SubjectApproved');

    // Head of Grade approval
    (prisma.markSubmission.findUnique as any).mockResolvedValue({
      id: 'ms-1',
      submittedByUserId: teacherUserId,
      status: 'SubjectApproved',
    });
    const gradeApproval = await markVerificationService.reviewHeadOfGradeMarks(
      {
        markSubmissionId: 'ms-1',
        decision: 'Approved',
      },
      gradeHeadUserId,
    );
    expect(gradeApproval.submission.status).toBe('GradeApproved');

    // Stage 7: Official Publication & Immutability Freezing (IC-06, BR-019, EV-06)
    const publication = await marksLockService.publishExaminationResults(
      {
        examinationId: examId,
        gradeId,
        sectionId,
      },
      registrarUserId,
    );
    expect(publication.publishedCount).toBe(1);
    expect(publication.publication.versionNo).toBe(1);
    expect(outbox.emit).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'results.published' }),
      expect.anything(),
    );

    // Stage 8: Student Report Card Generation (UC-33, TC-036)
    const reportCard = await reportCardService.generateReportCard(studentEnrollmentId, examId);
    expect(reportCard.student.fullName).toBe('Bereket Alemu');
    expect(reportCard.summary.averagePercentage).toBe(90);
    expect(reportCard.summary.sectionRank).toBe(1);
    expect(reportCard.summary.isPromotedEligible).toBe(true);
  });
});
