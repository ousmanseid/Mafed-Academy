import { describe, expect, it, vi, beforeEach } from 'vitest';
import { openEntryWindowsFor } from '../helpers/open-entry-windows.js';

// The Registrar has opened every mark-entry period for these happy-path tests.
vi.mock('../../src/examinations/assessment-entry-windows.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/examinations/assessment-entry-windows.js')>()),
  loadEntryWindows: async (_db: unknown, ids: string[]) => openEntryWindowsFor(ids),
}));
import { withScopedReviewMocks } from '../helpers/marks-review-mocks.js';
import { AssessmentWeightingService } from '../../src/examinations/assessment-weighting.service.js';
import { GradeScaleService } from '../../src/examinations/grade-scale.service.js';
import { MarkEntryService } from '../../src/examinations/mark-entry.service.js';
import { MarkVerificationService } from '../../src/examinations/mark-verification.service.js';
import { MarksLockService } from '../../src/examinations/marks-lock.service.js';
import { MarksAuditAdjustmentService } from '../../src/examinations/marks-audit-adjustment.service.js';
import { StudentReportCardService } from '../../src/examinations/student-report-card.service.js';
import type { TeacherSubjectAssignmentService } from '../../src/staff/teacher-subject-assignment.service.js';
import type { LeadershipAppointmentService } from '../../src/staff/leadership-appointment.service.js';
import type { AttendanceAbsenceThresholdService } from '../../src/attendance/attendance-absence-threshold.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { SmisDomainError } from '@mafed/shared';
import { Prisma } from '@prisma/client';

describe('Marks Workflow & Security Integration Suite (MOD-08, WF-07, IC-05, IC-06, BR-018, BR-019, TC-030..TC-039, UAT-04)', () => {
  let prisma: PrismaService;
  let audit: AuditLogService;
  let outbox: OutboxService;
  let teacherAssignment: TeacherSubjectAssignmentService;
  let appointmentService: LeadershipAppointmentService;
  let thresholdService: AttendanceAbsenceThresholdService;
  let gradeScale: GradeScaleService;

  let weightingService: AssessmentWeightingService;
  let entryService: MarkEntryService;
  let verificationService: MarkVerificationService;
  let lockService: MarksLockService;
  let adjustmentService: MarksAuditAdjustmentService;
  let reportCardService: StudentReportCardService;

  const examId = 'exam-2026-s1';
  const gradeId = 'grade-9';
  const sectionId = 'sec-9a';
  const subjectId = 'sub-math';
  const teacherUserId = 'user-teacher-1';
  const teacherEmployeeId = 'emp-teacher-1';
  const deptHeadUserId = 'user-dept-head-2';
  const gradeHeadUserId = 'user-grade-head-3';
  const registrarUserId = 'user-registrar-4';
  const directorUserId = 'user-director-5';
  const studentEnrollmentId = 'enr-student-1';

  beforeEach(() => {
    outbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    } as unknown as OutboxService;

    audit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    teacherAssignment = {
      isTeacherAssigned: vi.fn().mockResolvedValue(true),
    } as unknown as TeacherSubjectAssignmentService;

    appointmentService = {
      hasActiveAppointment: vi.fn().mockResolvedValue(true),
    } as unknown as LeadershipAppointmentService;

    thresholdService = {
      evaluateStudentAbsences: vi.fn().mockResolvedValue({
        totalSessions: 30,
        presentCount: 29,
        absentUnexcusedCount: 1,
        absentExcusedCount: 0,
        lateCount: 0,
      }),
    } as unknown as AttendanceAbsenceThresholdService;

    gradeScale = new GradeScaleService();

    // Mock in-memory state for integration test
    const components = [
      // The school's marking policy: Test + Assignment + Final Examination (out of 60) = 100.
      {
        id: 'comp-midterm',
        examinationId: examId,
        subjectId,
        name: 'Test',
        maxScore: new Prisma.Decimal(20),
        weightPercent: new Prisma.Decimal(20),
      },
      {
        id: 'comp-assignment',
        examinationId: examId,
        subjectId,
        name: 'Assignment',
        maxScore: new Prisma.Decimal(20),
        weightPercent: new Prisma.Decimal(20),
      },
      {
        id: 'comp-final',
        examinationId: examId,
        subjectId,
        name: 'Final Examination',
        maxScore: new Prisma.Decimal(60),
        weightPercent: new Prisma.Decimal(60),
      },
    ];

    prisma = {
      examination: {
        findUnique: vi.fn().mockResolvedValue({
          id: examId,
          academicYearId: 'ay-2026',
          name: 'Semester 1 Final Exam',
          status: 'Active',
        }),
      },
      section: {
        findUnique: vi.fn().mockResolvedValue({ id: sectionId, academicYearId: 'ay-2026', gradeId: 'grade-9' }),
      },
      subject: {
        findUnique: vi.fn().mockResolvedValue({ id: subjectId, name: 'Mathematics', code: 'MATH-09' }),
      },
      assessmentComponent: {
        findMany: vi.fn().mockResolvedValue(components),
        findUnique: vi.fn().mockImplementation((args) => {
          const found = components.find((c) => c.id === args.where.id);
          return Promise.resolve(found || null);
        }),
        create: vi.fn(),
      },
      markSubmission: {
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn().mockResolvedValue({
          id: 'sub-1',
          examinationId: examId,
          sectionId,
          subjectId,
          submittedByUserId: teacherUserId,
          status: 'Submitted',
        }),
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'sub-1',
            examinationId: examId,
            sectionId,
            subjectId,
            status: 'GradeApproved',
            markSubmissionLines: [
              {
                studentEnrollmentId,
                totalWeightedScore: new Prisma.Decimal(88),
                componentBreakdown: { midterm: 36, final: 52 },
              },
            ],
          },
        ]),
        create: vi.fn().mockResolvedValue({ id: 'sub-1', status: 'Submitted' }),
        update: vi.fn().mockImplementation((args) => ({ id: args.where.id, ...args.data })),
        count: vi.fn().mockResolvedValue(0),
      },
      studentMark: {
        upsert: vi.fn().mockResolvedValue({ id: 'sm-1', status: 'Draft' }),
        findUnique: vi.fn().mockResolvedValue({
          id: 'sm-1',
          rawScore: new Prisma.Decimal(45),
        }),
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
      studentCourseRegistration: {
        findMany: vi.fn().mockResolvedValue([{ studentEnrollmentId }]),
      },
      studentEnrollment: {
        findMany: vi.fn().mockResolvedValue([{ id: studentEnrollmentId, status: 'Active' }]),
        findUnique: vi.fn().mockResolvedValue({
          id: studentEnrollmentId,
          sectionId,
          student: {
            id: 'stu-1',
            studentCode: 'MAFED/2026/0001',
            person: { firstName: 'Solomon', fatherName: 'Desta', gender: 'Male' },
          },
          section: {
            id: sectionId,
            name: 'Section 9A',
            grade: { name: 'Grade 9' },
            academicYear: { name: '2026' },
          },
        }),
      },
      markSubmissionLine: {
        create: vi.fn().mockResolvedValue({ id: 'line-1' }),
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
          publishedResults: [
            {
              studentEnrollmentId,
              subjectId,
              finalScore: new Prisma.Decimal(88),
              componentSnapshotJson: {},
            },
          ],
        }),
        updateMany: vi.fn(),
        update: vi.fn().mockImplementation((args) => ({ id: args.where.id, ...args.data })),
        create: vi.fn().mockImplementation((args) => ({ id: 'pub-1', ...args.data })),
      },
      publishedResult: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'pr-1',
            studentEnrollmentId,
            subjectId,
            finalScore: new Prisma.Decimal(88),
            letterGrade: 'A',
            subject: { name: 'Mathematics', code: 'MATH-09' },
          },
        ]),
        findFirst: vi.fn().mockResolvedValue({
          id: 'pr-1',
          finalScore: new Prisma.Decimal(88),
          letterGrade: 'A',
        }),
        create: vi.fn().mockImplementation((args) => ({ id: 'pr-1', ...args.data })),
      },
      correctionRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'corr-req-1',
          resultPublicationId: 'pub-1',
          studentEnrollmentId,
          subjectId,
          proposedScore: new Prisma.Decimal(92),
          status: 'Approved',
          requestedByUserId: teacherUserId,
          resultPublication: {
            id: 'pub-1',
            examinationId: examId,
            gradeId,
            sectionId,
            versionNo: 1,
            publishedResults: [
              {
                studentEnrollmentId,
                subjectId,
                finalScore: new Prisma.Decimal(88),
                componentSnapshotJson: {},
              },
            ],
          },
        }),
        create: vi.fn().mockImplementation((args) => ({ id: 'corr-req-1', ...args.data })),
        update: vi.fn().mockImplementation((args) => ({ id: args.where.id, ...args.data })),
      },
      $transaction: vi.fn(async (cb) => {
        const tx = {
          ...prisma,
          assessmentComponent: {
            create: vi.fn().mockResolvedValue({ id: 'c-new' }),
            delete: vi.fn(),
          },
          studentMark: {
            upsert: vi.fn().mockResolvedValue({ id: 'sm-1' }),
            update: vi.fn(),
            updateMany: vi.fn(),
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
          },
          markSubmission: {
            findFirst: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockResolvedValue({ id: 'sub-1', status: 'Submitted' }),
            update: vi.fn().mockImplementation((args) => ({ id: args.where.id, ...args.data })),
            // Guarded review transitions act on the shared submission row.
            updateMany: (args: any) => prisma.markSubmission.updateMany(args),
            findUnique: (args: any) => prisma.markSubmission.findUnique(args),
          },
          markSubmissionLine: {
            create: vi.fn().mockResolvedValue({ id: 'line-1' }),
          },
          markApproval: {
            create: vi.fn().mockImplementation((args) => ({ id: 'appr-1', ...args.data })),
          },
          resultPublication: {
            findFirst: vi.fn().mockResolvedValue(null),
            updateMany: vi.fn(),
            update: vi.fn().mockImplementation((args) => ({ id: args.where.id, ...args.data })),
            create: vi.fn().mockImplementation((args) => ({ id: 'pub-1', ...args.data })),
          },
          publishedResult: {
            create: vi.fn().mockImplementation((args) => ({ id: 'pr-1', ...args.data })),
          },
          outboxEvent: { createMany: vi.fn() },
          correctionRequest: {
            create: vi.fn().mockImplementation((args) => ({ id: 'corr-req-1', ...args.data })),
            update: vi.fn().mockImplementation((args) => ({ id: args.where.id, ...args.data })),
          },
        };
        return cb(tx);
      }),
    } as unknown as PrismaService;

    weightingService = new AssessmentWeightingService(prisma, audit);
    entryService = new MarkEntryService(prisma, audit, outbox, teacherAssignment, weightingService);
    withScopedReviewMocks(prisma);
    verificationService = new MarkVerificationService(prisma, audit, appointmentService);
    lockService = new MarksLockService(prisma, audit, outbox, gradeScale);
    adjustmentService = new MarksAuditAdjustmentService(prisma, audit, outbox, gradeScale);
    reportCardService = new StudentReportCardService(prisma, gradeScale, thresholdService);
  });

  describe('Full Sequential Marks Publishing Lifecycle (WF-07, UAT-04)', () => {
    it('should validate 100% component weighting and submit marks for review (EV-05)', async () => {
      // 1. Validate 100% weighting (40% + 60% = 100%)
      const weighting = await weightingService.validateSubjectWeighting(examId, subjectId);
      expect(weighting.isValid).toBe(true);
      expect(weighting.totalWeight).toBe(100);

      // 2. Teacher saves draft marks
      const draftResult = await entryService.saveDraftMarks(
        {
          examinationId: examId,
          sectionId,
          subjectId,
          assessmentComponentId: 'comp-midterm',
          employeeId: teacherEmployeeId,
          scores: [{ studentEnrollmentId, rawScore: 18 }],
        },
        teacherUserId,
      );
      expect(draftResult.count).toBe(1);

      // 3. Teacher submits marks for review -> emits EV-05
      const submitResult = await entryService.submitMarksForReview(
        {
          examinationId: examId,
          sectionId,
          subjectId,
          employeeId: teacherEmployeeId,
        },
        teacherUserId,
      );
      expect(submitResult.submission.status).toBe('Submitted');
      expect(outbox.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'marks.submitted',
        }),
        expect.anything(),
      );
    });

    it('should strictly enforce IC-05 & SC-06 self-approval separation of duties (TC-037)', async () => {
      // Submitter cannot approve own marks as Department Head
      (prisma.markSubmission.findUnique as any).mockResolvedValue({
        id: 'sub-1',
        submittedByUserId: teacherUserId,
        status: 'Submitted',
      });

      await expect(
        verificationService.reviewDepartmentSubjectMarks(
          {
            markSubmissionId: 'sub-1',
            decision: 'Approved',
          },
          teacherUserId, // Same as submitter!
        ),
      ).rejects.toThrow(SmisDomainError);
    });

    it('should progress through Dept Head and Head of Grade approval to publication (EV-06)', async () => {
      // Tier 1: Dept Head approves
      (prisma.markSubmission.findUnique as any).mockResolvedValue({
        id: 'sub-1',
        submittedByUserId: teacherUserId,
        status: 'Submitted',
        subject: { name: 'Math' },
      });

      const deptReview = await verificationService.reviewDepartmentSubjectMarks(
        {
          markSubmissionId: 'sub-1',
          decision: 'Approved',
        },
        deptHeadUserId,
      );
      expect(deptReview.submission.status).toBe('SubjectApproved');

      // Tier 2: Head of Grade approves
      (prisma.markSubmission.findUnique as any).mockResolvedValue({
        id: 'sub-1',
        submittedByUserId: teacherUserId,
        status: 'SubjectApproved',
      });

      const gradeReview = await verificationService.reviewHeadOfGradeMarks(
        {
          markSubmissionId: 'sub-1',
          decision: 'Approved',
        },
        gradeHeadUserId,
      );
      expect(gradeReview.submission.status).toBe('GradeApproved');

      // Publication by Registrar
      const pubResult = await lockService.publishExaminationResults(
        {
          examinationId: examId,
          gradeId,
          sectionId,
        },
        registrarUserId,
      );
      expect(pubResult.publishedCount).toBe(1);
      expect(pubResult.publication.isCurrent).toBe(true);
      expect(outbox.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'results.published',
        }),
        expect.anything(),
      );
    });

    it('should generate official report card from published results and calculate rank (UC-33, TC-036)', async () => {
      const card = await reportCardService.generateReportCard(studentEnrollmentId, examId);

      expect(card.student.fullName).toBe('Solomon Desta');
      expect(card.subjects[0].finalScore).toBe(88);
      expect(card.subjects[0].performanceLabel).toBe('Very Good');
      expect(card.summary.averagePercentage).toBe(88);
      expect(card.summary.sectionRank).toBe(1);
      expect(card.summary.isPromotedEligible).toBe(true);
    });

    it('should manage post-publication mark revision through dual approval minting version 2 (WF-16, PR-05)', async () => {
      // 1. Submit correction request
      const req = await adjustmentService.requestCorrection(
        {
          resultPublicationId: 'pub-1',
          studentEnrollmentId,
          subjectId,
          proposedScore: 92,
          reason: 'Correction of midterm rubric tabulation error verified by department',
        },
        teacherUserId,
      );
      expect(req.status).toBe('CorrectionRequested');

      // 2. Director reviews & approves
      (prisma.correctionRequest.findUnique as any).mockResolvedValue({
        id: 'corr-req-1',
        requestedByUserId: teacherUserId,
        status: 'CorrectionRequested',
      });

      const approvedReq = await adjustmentService.reviewCorrectionRequest(
        {
          requestId: 'corr-req-1',
          decision: 'Approved',
        },
        directorUserId,
      );
      expect(approvedReq.status).toBe('Approved');

      // 3. Publish revised version 2
      (prisma.correctionRequest.findUnique as any).mockResolvedValue({
        id: 'corr-req-1',
        studentEnrollmentId,
        subjectId,
        proposedScore: new Prisma.Decimal(92),
        status: 'Approved',
        requestedByUserId: teacherUserId,
        resultPublication: {
          id: 'pub-1',
          examinationId: examId,
          gradeId,
          sectionId,
          versionNo: 1,
          publishedResults: [
            {
              studentEnrollmentId,
              subjectId,
              finalScore: new Prisma.Decimal(88),
              componentSnapshotJson: {},
            },
          ],
        },
      });

      const revision = await adjustmentService.publishCorrectionRevision('corr-req-1', registrarUserId);
      expect(revision.publication.versionNo).toBe(2);
      expect(revision.publication.isCurrent).toBe(true);
      expect(outbox.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'results.published',
          aggregateId: revision.publication.id,
        }),
        expect.anything(),
      );
    });
  });
});
