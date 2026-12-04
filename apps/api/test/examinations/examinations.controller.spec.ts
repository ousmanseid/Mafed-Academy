import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ExaminationsController } from '../../src/examinations/examinations.controller.js';
import type { AssessmentWeightingService } from '../../src/examinations/assessment-weighting.service.js';
import type { GradeScaleService } from '../../src/examinations/grade-scale.service.js';
import type { MarkEntryService } from '../../src/examinations/mark-entry.service.js';
import type { MarkVerificationService } from '../../src/examinations/mark-verification.service.js';
import type { MarksLockService } from '../../src/examinations/marks-lock.service.js';
import type { MarksAuditAdjustmentService } from '../../src/examinations/marks-audit-adjustment.service.js';
import type { StudentReportCardService } from '../../src/examinations/student-report-card.service.js';
import type { SmisSession } from '../../src/auth/session.service.js';

describe('ExaminationsController (MOD-08, UC-24..UC-28, UC-33..UC-37)', () => {
  let controller: ExaminationsController;
  let mockWeighting: any;
  let mockGradeScale: any;
  let mockMarkEntry: any;
  let mockMarkVerification: any;
  let mockMarksLock: any;
  let mockMarksAdjustment: any;
  let mockReportCardService: any;

  const mockSession: SmisSession = {
    sessionId: 'sess-1',
    userId: 'user-123',
    primaryActorCode: 'ACT_08',
    actorCodes: ['ACT_08'],
    sessionExpiresAt: new Date(Date.now() + 3600000),
    impersonatorId: null,
  };

  beforeEach(() => {
    mockWeighting = {
      createComponent: vi.fn().mockResolvedValue({ id: 'comp-1' }),
      validateSubjectWeighting: vi.fn().mockResolvedValue({ isValid: true }),
      deleteComponent: vi.fn().mockResolvedValue({ deleted: true }),
    };

    mockGradeScale = {
      getGradeBands: vi.fn().mockReturnValue([{ letterGrade: 'A', gpaPoint: 4.0 }]),
    };

    mockMarkEntry = {
      saveDraftMarks: vi.fn().mockResolvedValue({ count: 5 }),
      submitMarksForReview: vi.fn().mockResolvedValue({ totalLines: 5 }),
    };

    mockMarkVerification = {
      reviewDepartmentSubjectMarks: vi.fn().mockResolvedValue({ status: 'SubjectApproved' }),
      reviewHeadOfGradeMarks: vi.fn().mockResolvedValue({ status: 'GradeApproved' }),
      getSubmissionApprovals: vi.fn().mockResolvedValue({ id: 'sub-1' }),
    };

    mockMarksLock = {
      publishExaminationResults: vi.fn().mockResolvedValue({ publishedCount: 10 }),
      getStudentPublishedResults: vi.fn().mockResolvedValue([]),
    };

    mockMarksAdjustment = {
      requestCorrection: vi.fn().mockResolvedValue({ id: 'req-1' }),
      reviewCorrectionRequest: vi.fn().mockResolvedValue({ id: 'req-1', status: 'Approved' }),
      publishCorrectionRevision: vi.fn().mockResolvedValue({ publication: { versionNo: 2 } }),
    };

    mockReportCardService = {
      generateReportCard: vi.fn().mockResolvedValue({ student: { fullName: 'Abebe' } }),
    };

    controller = new ExaminationsController(
      mockWeighting as unknown as AssessmentWeightingService,
      mockGradeScale as unknown as GradeScaleService,
      mockMarkEntry as unknown as MarkEntryService,
      mockMarkVerification as unknown as MarkVerificationService,
      mockMarksLock as unknown as MarksLockService,
      mockMarksAdjustment as unknown as MarksAuditAdjustmentService,
      mockReportCardService as unknown as StudentReportCardService,
      {
        employee: {
          findUnique: vi.fn(async ({ where }: any) =>
            where.personId === mockSession.personId ? { id: 'emp-session' } : null,
          ),
        },
      } as any,
    );
  });

  it('should return grade scale bands', () => {
    const bands = controller.getGradeScale();
    expect(mockGradeScale.getGradeBands).toHaveBeenCalled();
    expect(bands).toHaveLength(1);
  });

  it('should delegate createComponent to AssessmentWeightingService', async () => {
    const dto = {
      examinationId: 'exam-1',
      subjectId: 'sub-1',
      name: 'Midterm',
      maxScore: 50,
      weightPercent: 40,
    };
    const result = await controller.createComponent(dto, mockSession);
    expect(mockWeighting.createComponent).toHaveBeenCalledWith(dto, 'user-123');
    expect(result).toEqual({ id: 'comp-1' });
  });

  it('should delegate saveDraftMarks to MarkEntryService', async () => {
    const dto = {
      examinationId: 'exam-1',
      sectionId: 'sec-1',
      subjectId: 'sub-1',
      assessmentComponentId: 'c1',
      employeeId: 'emp-1',
      scores: [{ studentEnrollmentId: 'enr-1', rawScore: 45 }],
    };
    const result = await controller.saveDraftMarks(dto, mockSession);
    // The client-supplied employeeId ('emp-1') is replaced by the session's own employee profile.
    expect(mockMarkEntry.saveDraftMarks).toHaveBeenCalledWith(
      { ...dto, employeeId: 'emp-session' },
      'user-123',
    );
    expect(result).toEqual({ count: 5 });
  });

  it('rejects mark entry when the session has no employee profile', async () => {
    await expect(
      controller.saveDraftMarks(
        {
          examinationId: 'exam-1',
          sectionId: 'sec-1',
          subjectId: 'sub-1',
          assessmentComponentId: 'c1',
          employeeId: 'emp-1',
          scores: [],
        },
        { ...mockSession, personId: 'person-without-employee' } as any,
      ),
    ).rejects.toThrow(/No active employee profile/);
    expect(mockMarkEntry.saveDraftMarks).not.toHaveBeenCalled();
  });

  it('should delegate publishResults to MarksLockService', async () => {
    const dto = {
      examinationId: 'exam-1',
      gradeId: 'grade-9',
    };
    const result = await controller.publishResults(dto, mockSession);
    expect(mockMarksLock.publishExaminationResults).toHaveBeenCalledWith(dto, 'user-123');
    expect(result).toEqual({ publishedCount: 10 });
  });

  it('should delegate getReportCard to StudentReportCardService', async () => {
    const result = await controller.getReportCard('enr-1', 'exam-1');
    expect(mockReportCardService.generateReportCard).toHaveBeenCalledWith('enr-1', 'exam-1');
    expect(result.student.fullName).toBe('Abebe');
  });
});
